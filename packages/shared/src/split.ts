import { assertAmount } from "./amount.ts";
import { getPayableStep } from "./currency.ts";

export interface Share {
  memberId: string;
  /** Can be zero, for example when one rupee is split between three people. */
  amount: number;
}

interface EqualSplit {
  expenseId: string;
  amount: number;
  currency: string;
  /** The people sharing, in the group's list order. The order decides who gets leftovers. */
  memberIds: readonly string[];
}

/** Splits an amount equally. The shares always add up to it exactly. */
export function splitEqually({
  expenseId,
  amount,
  currency,
  memberIds,
}: EqualSplit): Share[] {
  assertAmount(amount);
  const count = memberIds.length;
  if (count === 0) throw new Error("Nobody shares this expense");
  if (new Set(memberIds).size !== count) throw new Error("Repeated member");

  const payableStep = getPayableStep(currency);
  const step = amount % payableStep === 0 ? payableStep : 1;
  const steps = amount / step;
  const leftover = steps % count;
  const base = (steps - leftover) / count;
  const first = firstLeftoverIndex(expenseId, count);

  return memberIds.map((memberId, index) => {
    const turn = (index - first + count) % count;
    return { memberId, amount: (base + (turn < leftover ? 1 : 0)) * step };
  });
}

/** Varies with the expense, so the same person does not always pay the extra rupee. */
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
