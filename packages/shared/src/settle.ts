import type { Share } from "./split.ts";

export interface PaymentLine {
  from: string;
  to: string;
  amount: number;
}

export interface SettledExpense {
  amount: number;
  paidBy: string;
  shares: readonly Share[];
}

export interface RecordedPayment extends PaymentLine {
  /** The group's expense version when the payment was marked as paid. */
  expenseVersion: number;
}

export interface GroupMoney {
  /** Everyone in the group, in list order. The order settles ties the same way on every device. */
  memberIds: readonly string[];
  expenses: readonly SettledExpense[];
  payments: readonly RecordedPayment[];
  /** Goes up each time an expense is added, changed or deleted. */
  expenseVersion: number;
}

/**
 * Each person's position, in minor units. Above zero gets money back, below zero has to pay.
 * All positions add up to zero.
 */
export function getBalances({
  memberIds,
  expenses,
  payments,
}: Pick<GroupMoney, "memberIds" | "expenses" | "payments">): Map<
  string,
  number
> {
  const balances = new Map(memberIds.map((id) => [id, 0]));
  const add = (memberId: string, amount: number) => {
    const balance = balances.get(memberId);
    if (balance === undefined) throw new Error("Unknown member");
    balances.set(memberId, balance + amount);
  };

  for (const { amount, paidBy, shares } of expenses) {
    add(paidBy, amount);
    for (const share of shares) add(share.memberId, -share.amount);
  }
  for (const { from, to, amount } of payments) {
    add(from, amount);
    add(to, -amount);
  }
  return balances;
}

/**
 * The payments still needed to settle the group, never more than one fewer than its people.
 *
 * Recalculating after every payment could change what other people were told to pay. So the list
 * starts from the payments made before the latest expense change, and each later payment only
 * reduces its own line.
 */
export function whoPaysWhom(group: GroupMoney): PaymentLine[] {
  const isLater = (payment: RecordedPayment) =>
    payment.expenseVersion === group.expenseVersion;
  const earlier = group.payments.filter((payment) => !isLater(payment));
  const lines = simplify(getBalances({ ...group, payments: earlier }));

  for (const payment of group.payments.filter(isLater)) {
    const line = lines.find(
      ({ from, to }) => from === payment.from && to === payment.to,
    );
    // Undoing an earlier payment can leave a later one without a line. The amounts still have to
    // be right, so start again from everything that was paid.
    if (!line || payment.amount > line.amount) {
      return simplify(getBalances(group));
    }
    line.amount -= payment.amount;
  }
  return lines.filter((line) => line.amount > 0);
}

function simplify(balances: Map<string, number>): PaymentLine[] {
  const owes: Position[] = [];
  const isOwed: Position[] = [];
  for (const [memberId, balance] of balances) {
    if (balance < 0) owes.push({ memberId, left: -balance });
    if (balance > 0) isOwed.push({ memberId, left: balance });
  }

  const lines: PaymentLine[] = [];
  const pay = (from: Position, to: Position) => {
    const amount = Math.min(from.left, to.left);
    from.left -= amount;
    to.left -= amount;
    lines.push({ from: from.memberId, to: to.memberId, amount });
  };

  for (const from of owes) {
    const match = isOwed.find((to) => to.left === from.left);
    if (match) pay(from, match);
  }

  for (;;) {
    const from = largest(owes);
    const to = largest(isOwed);
    if (!from || !to) return lines;
    pay(from, to);
  }
}

interface Position {
  memberId: string;
  left: number;
}

/** The position with the most left, or the first of them if several are equal. */
function largest(positions: readonly Position[]): Position | undefined {
  let result: Position | undefined;
  for (const position of positions) {
    if (position.left > (result?.left ?? 0)) result = position;
  }
  return result;
}
