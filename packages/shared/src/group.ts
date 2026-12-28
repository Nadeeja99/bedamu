import {
  getBalances,
  whoPaysWhom,
  type GroupMoney,
  type PaymentLine,
} from "./settle.ts";

/** A group as the database sends it. Amounts are whole minor units in the currency beside them. */
export interface Group {
  id: string;
  name: string;
  currency: string;
  /** Goes up with every change. */
  version: number;
  /** Goes up when an expense changes in a way that affects who pays whom. */
  expense_version: number;
  /** If not, only the owner can change the group. */
  friends_can_edit: boolean;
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
  return whoPaysWhom(toGroupMoney(group));
}

function toGroupMoney(group: Group): GroupMoney {
  return {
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
  };
}

/** Where one person stands. They either pay or get back, never both. */
export interface PersonBalance {
  member: Member;
  /** What they paid for the group, and their share of all expenses. */
  paid: number;
  share: number;
  /** What is still open, after the payments that are marked as paid. */
  pays: number;
  getsBack: number;
}

/** Everyone in the group, in list order. */
export function getPersonBalances(group: Group): PersonBalance[] {
  const money = toGroupMoney(group);
  const open = getBalances(money);
  return group.members.map((member) => {
    let paid = 0;
    let share = 0;
    for (const expense of money.expenses) {
      if (expense.paidBy === member.id) paid += expense.amount;
      for (const one of expense.shares) {
        if (one.memberId === member.id) share += one.amount;
      }
    }
    const balance = open.get(member.id) ?? 0;
    return {
      member,
      paid,
      share,
      pays: Math.max(-balance, 0),
      getsBack: Math.max(balance, 0),
    };
  });
}
