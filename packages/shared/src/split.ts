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

/**
 * Adds a service charge or tax to what each person ordered. Who ordered more pays more of it.
 * Leftover cents go to the largest remainders first, and then in list order.
 */
export function addInProportion(
  extra: number,
  ordered: readonly Share[],
): Share[] {
  assertAmount(extra);
  for (const share of ordered) assertAmount(share.amount);
  const total = ordered.reduce((sum, share) => sum + BigInt(share.amount), 0n);
  if (total === 0n) throw new Error("Nobody ordered anything");

  // Whole numbers of any size, because two large amounts are multiplied.
  const parts = ordered.map((share, index) => {
    const product = BigInt(extra) * BigInt(share.amount);
    return {
      index,
      whole: Number(product / total),
      remainder: product % total,
    };
  });
  const leftover = extra - parts.reduce((sum, part) => sum + part.whole, 0);
  const getOneMore = new Set(
    parts
      .toSorted((a, b) =>
        a.remainder === b.remainder
          ? a.index - b.index
          : a.remainder > b.remainder
            ? -1
            : 1,
      )
      .slice(0, leftover)
      .map((part) => part.index),
  );
  return ordered.map(({ memberId, amount }, index) => ({
    memberId,
    amount:
      amount + (parts[index]?.whole ?? 0) + (getOneMore.has(index) ? 1 : 0),
  }));
}

/** Turns a typed percentage, up to 100, into hundredths: 12.5 is 1250. Null if it is not valid. */
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole = "", fraction = ""] = match;
  const hundredths = Number(whole + fraction.padEnd(2, "0"));
  return hundredths <= 10_000 ? hundredths : null;
}

/** A percentage of an amount, to the nearest minor unit. The percentage is in hundredths. */
export function percentOf(amount: number, hundredths: number): number {
  assertAmount(amount);
  return Number((BigInt(amount) * BigInt(hundredths) + 5_000n) / 10_000n);
}
