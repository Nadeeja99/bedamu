import {
  getPaymentLines,
  type Expense,
  type Group,
  type Payment,
} from "./group.ts";
import type { PaymentLine } from "./settle.ts";

/** Everything that explains what one person pays or gets back. */
export interface PersonSummary {
  /** The person's part of each expense they share. */
  items: { expense: Expense; amount: number }[];
  itemsTotal: number;
  /** The expenses this person paid for. */
  paidFor: Expense[];
  paidForTotal: number;
  /** Payments to or from this person that are marked as paid. */
  payments: Payment[];
  /** Payments still open. A person either pays or gets back, never both. */
  pays: PaymentLine[];
  getsBack: PaymentLine[];
  /** The total of the open payments. */
  openTotal: number;
}

export function getPersonSummary(
  group: Group,
  memberId: string,
): PersonSummary {
  const items = group.expenses.flatMap((expense) => {
    const share = expense.shares.find((one) => one.member_id === memberId);
    return share ? [{ expense, amount: share.amount }] : [];
  });
  const paidFor = group.expenses.filter(
    (expense) => expense.paid_by_member_id === memberId,
  );
  const lines = getPaymentLines(group);
  const pays = lines.filter(({ from }) => from === memberId);
  const getsBack = lines.filter(({ to }) => to === memberId);

  return {
    items,
    itemsTotal: sum(items),
    paidFor,
    paidForTotal: sum(paidFor),
    payments: group.payments.filter(
      (payment) =>
        payment.from_member_id === memberId ||
        payment.to_member_id === memberId,
    ),
    pays,
    getsBack,
    openTotal: sum([...pays, ...getsBack]),
  };
}

function sum(list: readonly { amount: number }[]): number {
  return list.reduce((total, { amount }) => total + amount, 0);
}
