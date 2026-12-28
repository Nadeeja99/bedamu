import type { Group } from "@bedamu/shared";
import type { ExpenseInput, NewGroup } from "./api.ts";

/** Stands in for the online database in tests. It keeps one group. */
export function createFakeDatabase() {
  let group: Group | null = null;
  let linkCode: unknown;
  let creatorCode: unknown;
  const deleted = new Map<string, Group["expenses"][number]>();
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const fake = {
    calls,
    offline: false,
    /** Saves the next request, but the phone never hears about it. */
    loseNextReply: false,
    change,
    getGroup: () => group,
    fetch,
  };

  /** Changes to expenses also move the version that payments are compared with. */
  function changeExpenses(expenses: Group["expenses"]): Group {
    return change((now) => ({
      ...now,
      expenses,
      expense_version: now.expense_version + 1,
    }));
  }

  /** Changes the group the way a friend on another phone would. */
  function change(update: (group: Group) => Group): Group {
    if (!group) throw new Error("There is no group yet.");
    group = { ...update(group), version: group.version + 1 };
    return group;
  }

  function run(name: string, body: Record<string, unknown>): unknown {
    if (name === "record_event") return null;
    const isOwner = body.creator_code === creatorCode;
    if (name === "create_group") {
      const input = body as unknown as NewGroup;
      linkCode = input.code;
      creatorCode = input.creator_code;
      group = {
        id: input.id,
        name: input.name,
        currency: input.currency,
        version: 1,
        expense_version: 1,
        friends_can_edit: input.friends_can_edit,
        members: input.members,
        expenses: [],
        payments: [],
      };
      return group;
    }
    if (name === "reset_link" && isOwner) {
      if (body.code !== linkCode && body.new_code !== linkCode) {
        return fail("not_found");
      }
      linkCode = body.new_code;
      return change((now) => now);
    }
    if (!group || body.code !== linkCode) return fail("not_found");
    if (name === "delete_group") {
      if (!isOwner) return fail("not_found");
      group = null;
      return null;
    }
    if (name === "set_friends_can_edit") {
      if (!isOwner) return fail("not_found");
      return change((now) => ({
        ...now,
        friends_can_edit: body.friends_can_edit === true,
      }));
    }
    if (name === "get_group")
      return body.since === group.version ? null : group;
    if (!isOwner && !group.friends_can_edit) return fail("owner_only");
    if (name === "update_group") {
      if (body.version !== group.version) return fail("stale");
      return change((now) => ({
        ...now,
        name: String(body.name),
        currency: String(body.currency),
      }));
    }
    if (name === "save_member") {
      const member = {
        id: String(body.id),
        name: String(body.name).trim(),
      };
      const { members } = group;
      if (
        members.some(({ id, name }) => id !== member.id && name === member.name)
      ) {
        return fail("name_taken");
      }
      if (members.some(({ id }) => id === member.id)) {
        if (body.version !== group.version) return fail("stale");
        return change((old) => ({
          ...old,
          members: members.map((one) => (one.id === member.id ? member : one)),
        }));
      }
      return change((old) => ({ ...old, members: [...old.members, member] }));
    }

    const id = String(body.id);
    if (name === "remove_member") {
      const isUsed = group.expenses.some(
        (expense) =>
          expense.paid_by_member_id === id ||
          expense.shares.some((share) => share.member_id === id),
      );
      if (isUsed) return fail("member_in_use");
      return change((now) => ({
        ...now,
        members: now.members.filter((member) => member.id !== id),
      }));
    }
    if (name === "save_payment") {
      if (body.version !== group.version) return fail("stale");
      const payment = {
        ...(body as unknown as Group["payments"][number]),
        expense_version: group.expense_version,
      };
      return change((now) => ({
        ...now,
        payments: [...now.payments, payment],
      }));
    }
    if (name === "undo_payment") {
      return change((now) => ({
        ...now,
        payments: now.payments.filter((payment) => payment.id !== id),
      }));
    }

    const old = group.expenses.find((expense) => expense.id === id);
    const others = group.expenses.filter((expense) => expense.id !== id);
    if (name === "restore_expense") {
      const expense = deleted.get(id);
      if (!expense) return fail("not_found");
      deleted.delete(id);
      return changeExpenses([expense, ...others]);
    }
    if ((body.version !== null && !old) || deleted.has(id)) {
      return fail("not_found");
    }
    if (name === "save_expense" && old && isSame(old, body)) return group;
    if (old && body.version !== old.version) return fail("stale");
    if (name === "delete_expense" && old) {
      deleted.set(id, old);
      return changeExpenses(others);
    }
    const input = body as unknown as ExpenseInput;
    const saved = { ...input, version: (old?.version ?? 0) + 1 };
    return changeExpenses([saved, ...others]);
  }

  function fetch(url: string, options: RequestInit): Promise<Response> {
    if (fake.offline) return Promise.reject(new TypeError("offline"));
    const name = url.split("/").pop() ?? "";
    const body = JSON.parse(options.body as string) as Record<string, unknown>;
    calls.push({ name, body });
    const result = run(name, body);
    if (fake.loseNextReply) {
      fake.loseNextReply = false;
      return Promise.reject(new TypeError("offline"));
    }
    return Promise.resolve(
      result instanceof Response ? result : Response.json(result),
    );
  }

  return fake;
}

function isSame(
  old: Group["expenses"][number],
  body: Record<string, unknown>,
): boolean {
  return (
    old.title === body.title &&
    old.amount === body.amount &&
    old.spent_on === body.spent_on &&
    JSON.stringify(old.shares) === JSON.stringify(body.shares)
  );
}

function fail(code: string): Response {
  const status = { not_found: 404, owner_only: 403 }[code] ?? 409;
  return Response.json({ code }, { status });
}
