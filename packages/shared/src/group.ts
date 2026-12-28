import { whoPaysWhom, type PaymentLine } from "./settle.ts";

/** A group as the database sends it. Amounts are whole minor units in the currency beside them. */
export interface Group {
  id: string;
  name: string;
  currency: string;
  /** Goes up with every change. */
  version: number;
  /** Goes up when an expense changes in a way that affects who pays whom. */
  expense_version: number;
  /** In list order. */
  members: Member[];
  /** Newest first. */
  expenses: Expense[];
  payments: Payment[];
}

export interface Member {
  id: string;
  name: string;
}

export interface Expense {
  id: string;
  title: string;
  /** Such as 2027-02-15. */
  spent_on: string;
  amount: number;
  currency: string;
  paid_by_member_id: string;
  split_type: "equal" | "exact";
  version: number;
  shares: { member_id: string; amount: number }[];
}

export interface Payment {
  id: string;
  from_member_id: string;
  to_member_id: string;
  amount: number;
  currency: string;
  expense_version: number;
}

export function getMemberName(group: Group, memberId: string): string {
  return group.members.find(({ id }) => id === memberId)?.name ?? "";
}

/** What the whole group spent. */
export function getTotal(group: Group): number {
  return group.expenses.reduce((sum, { amount }) => sum + amount, 0);
}

/** The payments that are still open in a group. Empty when it is settled. */
export function getPaymentLines(group: Group): PaymentLine[] {
  return whoPaysWhom({
    memberIds: group.members.map((member) => member.id),
    expenses: group.expenses.map((expense) => ({
      amount: expense.amount,
      paidBy: expense.paid_by_member_id,
      shares: expense.shares.map((share) => ({
        memberId: share.member_id,
        amount: share.amount,
      })),
    })),
    payments: group.payments.map((payment) => ({
      from: payment.from_member_id,
      to: payment.to_member_id,
      amount: payment.amount,
      expenseVersion: payment.expense_version,
    })),
    expenseVersion: group.expense_version,
  });
}
