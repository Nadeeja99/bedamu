import { assertAmount } from "./amount.ts";

export interface Share {
  memberId: string;
  /** Can be zero, for example when one cent is split between three people. */
  amount: number;
}

interface EqualSplit {
  expenseId: string;
  /** In minor units, such as cents. Shares are exact to one minor unit. */
  amount: number;
  /** The people sharing, in the group's list order. The order decides who gets leftovers. */
  memberIds: readonly string[];
}

/** Splits an amount equally. The shares always add up to it exactly. */
export function splitEqually({
  expenseId,
  amount,
  memberIds,
}: EqualSplit): Share[] {
  assertAmount(amount);
  const count = memberIds.length;
  if (count === 0) throw new Error("Nobody shares this expense");
  if (new Set(memberIds).size !== count) throw new Error("Repeated member");

  const leftover = amount % count;
  const base = (amount - leftover) / count;
  const first = firstLeftoverIndex(expenseId, count);

  return memberIds.map((memberId, index) => {
    const turn = (index - first + count) % count;
    return { memberId, amount: base + (turn < leftover ? 1 : 0) };
  });
}

/** Varies with the expense, so the same person does not always pay the extra cent. */
function firstLeftoverIndex(expenseId: string, count: number): number {
  const tail = expenseId.slice(-8);
  if (!/^[0-9a-f]{8}$/i.test(tail)) throw new Error("Invalid expense ID");
  return Number.parseInt(tail, 16) % count;
}

/**
 * What is still to be assigned when people enter exact amounts.
 * Zero means the split is complete. Below zero means too much is assigned.
 */
export function leftToAssign(amount: number, shares: readonly Share[]): number {
  assertAmount(amount);
  return shares.reduce((left, share) => {
    assertAmount(share.amount);
    return left - share.amount;
  }, amount);
}
