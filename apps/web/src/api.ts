import type { Group, PaymentLine } from "@bedamu/shared";
import { DATABASE_URL, PUBLIC_KEY } from "./config.ts";

const MESSAGES = {
  offline: "No connection. Check your signal and try again.",
  unavailable: "The app is not answering. Please try again in a moment.",
  too_many_requests:
    "Too many new entries came from your network. Please try again in an hour.",
  not_found: "This group could not be opened. The link may have been reset.",
  stale: "Someone else changed this first.",
  name_taken: "Someone in this group already has that name.",
  member_removed: "Someone in this expense was removed from the group.",
  currency_in_use: "The currency cannot change after the first expense.",
  currency_changed: "The group now uses another currency.",
  too_many_members: "A group can have up to 50 people.",
  too_many_expenses: "This group has reached its limit of 2,000 expenses.",
  too_many_payments: "This group has reached its limit of 2,000 payments.",
  other: "Something went wrong. Please try again.",
};

export type ProblemCode = keyof typeof MESSAGES;

export class Problem extends Error {
  readonly code: ProblemCode;
  /** Nothing is wrong with the request itself, so the same one can be sent again later. */
  readonly canRetry: boolean;

  constructor(code: ProblemCode) {
    super(MESSAGES[code]);
    this.code = code;
    this.canRetry = ["offline", "unavailable", "too_many_requests"].includes(
      code,
    );
  }
}

export function toProblem(error: unknown): Problem {
  return error instanceof Problem ? error : new Problem("other");
}

/** Link codes go in the body. The address of a request can end up in logs. */
async function call(name: string, body: object): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${DATABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Problem("offline");
  }

  const text = await response.text().catch(() => {
    throw new Problem("offline");
  });
  if (response.ok) return text ? JSON.parse(text) : null;
  if (response.status >= 500) throw new Problem("unavailable");
  throw new Problem(readProblemCode(text));
}

function readProblemCode(text: string): ProblemCode {
  try {
    const { code } = JSON.parse(text) as { code?: unknown };
    if (typeof code === "string" && Object.hasOwn(MESSAGES, code)) {
      return code as ProblemCode;
    }
  } catch {
    // Not from our database, for example a page from a network in between.
  }
  return "other";
}

export interface NewGroup {
  id: string;
  name: string;
  currency: string;
  code: string;
  creator_code: string;
  members: { id: string; name: string }[];
}

export interface ExpenseInput {
  id: string;
  title: string;
  spent_on: string;
  amount: number;
  currency: string;
  paid_by_member_id: string;
  split_type: "equal" | "exact";
  shares: { member_id: string; amount: number }[];
  /** The version being edited, or null for a new expense. */
  version: number | null;
}

export const createGroup = (group: NewGroup) =>
  call("create_group", group) as Promise<Group>;

/** Null means that nothing changed since the given version. */
export const getGroup = (code: string, since: number | null) =>
  call("get_group", { code, since }) as Promise<Group | null>;

/** The currency can change only while there are no expenses and payments. */
export const updateGroup = (code: string, group: Group) =>
  call("update_group", {
    code,
    version: group.version,
    name: group.name,
    currency: group.currency,
  }) as Promise<Group>;

/** Sending the same new code again is safe, for when the reply was lost. */
export const resetLink = (code: string, creatorCode: string, newCode: string) =>
  call("reset_link", {
    code,
    creator_code: creatorCode,
    new_code: newCode,
  }) as Promise<Group>;

export const deleteGroup = (code: string, creatorCode: string) =>
  call("delete_group", { code, creator_code: creatorCode }) as Promise<null>;

export const addMember = (code: string, id: string, name: string) =>
  call("save_member", { code, id, name }) as Promise<Group>;

export const saveExpense = (code: string, expense: ExpenseInput) =>
  call("save_expense", { code, ...expense }) as Promise<Group>;

export const deleteExpense = (code: string, id: string, version: number) =>
  call("delete_expense", { code, id, version }) as Promise<Group>;

export const restoreExpense = (code: string, id: string) =>
  call("restore_expense", { code, id }) as Promise<Group>;

/** "group" is the version the line was read from. If it is not the latest, this is refused. */
export const savePayment = (
  code: string,
  id: string,
  line: PaymentLine,
  group: Group,
) =>
  call("save_payment", {
    code,
    id,
    from_member_id: line.from,
    to_member_id: line.to,
    amount: line.amount,
    currency: group.currency,
    version: group.version,
  }) as Promise<Group>;

export const undoPayment = (code: string, id: string) =>
  call("undo_payment", { code, id }) as Promise<Group>;

/** Counts only: never send a name, title or amount. */
export function recordEvent(
  code: string,
  browserId: string,
  name: string,
  properties: Record<string, number | boolean>,
): void {
  call("record_event", {
    code,
    id: crypto.randomUUID(),
    name,
    browser_id: browserId,
    properties,
  }).catch(() => {
    // Losing a count must never disturb anyone.
  });
}
