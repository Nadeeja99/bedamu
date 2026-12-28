import type { Group } from "@bedamu/shared";
import type { ExpenseInput, NewGroup } from "./api.ts";

/** Stands in for the online database in tests. It keeps one group. */
export function createFakeDatabase() {
  let group: Group | null = null;
  const deleted = new Map<string, Group["expenses"][number]>();
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const fake = { calls, offline: false, change, getGroup: () => group, fetch };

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
    if (name === "create_group") {
      const input = body as unknown as NewGroup;
      group = {
        id: input.id,
        name: input.name,
        currency: input.currency,
        version: 1,
        expense_version: 1,
        members: input.members,
        expenses: [],
        payments: [],
      };
      return group;
    }
    if (!group) return fail("not_found");
    if (name === "get_group")
      return body.since === group.version ? null : group;
    if (name === "save_member") {
      const member = {
        id: String(body.id),
        name: String(body.name).trim(),
      };
      if (group.members.some((other) => other.name === member.name)) {
        return fail("name_taken");
      }
      return change((old) => ({ ...old, members: [...old.members, member] }));
    }

    const id = String(body.id);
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
      return changeExpenses([expense, ...others]);
    }
    if (body.version !== null && !old) return fail("not_found");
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
    return Promise.resolve(
      result instanceof Response ? result : Response.json(result),
    );
  }

  return fake;
}

function fail(code: string): Response {
  return Response.json({ code }, { status: code === "not_found" ? 404 : 409 });
}
