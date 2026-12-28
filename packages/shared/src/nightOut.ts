// For tests only. Not exported from the package.
import type { Expense, Group } from "./group.ts";
import { splitEqually } from "./split.ts";
import { expenseIdStartingAt } from "./testing.ts";

export const everyone = ["Amal", "Bimal", "Chathu", "Dilini"];

export function expense(
  title: string,
  rupees: number,
  paidBy: string,
  memberIds: string[],
  first = 0,
): Expense {
  const id = expenseIdStartingAt(first);
  const amount = rupees * 100;
  return {
    id,
    title,
    spent_on: "2027-02-15",
    amount,
    currency: "LKR",
    paid_by_member_id: paidBy,
    split_type: "equal",
    version: 1,
    shares: splitEqually({
      expenseId: id,
      amount,
      memberIds,
    }).map((share) => ({ member_id: share.memberId, amount: share.amount })),
  };
}

/** The night out from the product spec. */
export const nightOut: Group = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Night out",
  currency: "LKR",
  version: 6,
  expense_version: 5,
  friends_can_edit: false,
  members: everyone.map((name) => ({ id: name, name })),
  expenses: [
    expense("Cigarettes", 1_000, "Chathu", ["Amal", "Bimal", "Chathu"], 2),
    expense("Tonic", 900, "Amal", ["Amal", "Bimal", "Dilini"]),
    expense("Food", 5_957, "Amal", everyone, 1),
    expense("Beer", 1_120, "Amal", ["Chathu"]),
    expense("Gin bottle", 5_500, "Amal", ["Amal", "Bimal", "Dilini"]),
  ],
  payments: [],
};
