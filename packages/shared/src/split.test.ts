import { describe, expect, it } from "vitest";
import { getPayableStep } from "./currency.ts";
import { leftToAssign, splitEqually } from "./split.ts";
import { expenseIdStartingAt, randomFrom } from "./testing.ts";

describe("splitEqually", () => {
  const split = (amount: number, currency: string, people: number, first = 0) =>
    splitEqually({
      expenseId: expenseIdStartingAt(first),
      amount,
      currency,
      memberIds: Array.from({ length: people }, (_, i) => `m${String(i)}`),
    }).map((share) => share.amount);

  it.each([
    [550_000, "LKR", [183_400, 183_300, 183_300]],
    [125_050, "LKR", [41_684, 41_683, 41_683]],
    [1_000, "USD", [334, 333, 333]],
    [1_000, "JPY", [334, 333, 333]],
  ])("splits %i %s between 3", (amount, currency, shares) => {
    expect(split(amount, currency, 3)).toEqual(shares);
  });

  it("starts the leftovers at a person chosen by the expense ID", () => {
    expect(split(1_100, "USD", 3, 2)).toEqual([367, 366, 367]);
  });

  it("gives everything to a single person", () => {
    expect(split(112_000, "LKR", 1)).toEqual([112_000]);
  });

  it("can leave someone with nothing when the amount is tiny", () => {
    expect(split(100, "LKR", 3)).toEqual([100, 0, 0]);
  });

  it("rejects bad input", () => {
    const valid = {
      expenseId: expenseIdStartingAt(0),
      amount: 100,
      currency: "LKR",
      memberIds: ["a", "b"],
    };
    expect(() => splitEqually({ ...valid, memberIds: [] })).toThrow();
    expect(() => splitEqually({ ...valid, memberIds: ["a", "a"] })).toThrow();
    expect(() => splitEqually({ ...valid, amount: 0.5 })).toThrow();
    expect(() => splitEqually({ ...valid, expenseId: "not-an-id" })).toThrow();
  });

  it("always adds up, and nobody pays more than one step extra", () => {
    const random = randomFrom(1);
    for (let i = 0; i < 10_000; i++) {
      const currency = random.pick(["LKR", "USD", "JPY", "KWD"]);
      const amount = random.int(1, 10 ** random.int(1, 12));
      const shares = split(
        amount,
        currency,
        random.int(1, 50),
        random.int(0, 49),
      );
      const step = getPayableStep(currency);

      expect(shares.reduce((a, b) => a + b, 0)).toBe(amount);
      expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(
        amount % step === 0 ? step : 1,
      );
    }
  });
});

describe("leftToAssign", () => {
  const shares = [
    { memberId: "a", amount: 300 },
    { memberId: "b", amount: 700 },
  ];

  it("tells whether exact amounts are complete, short or too much", () => {
    expect(leftToAssign(1_000, shares)).toBe(0);
    expect(leftToAssign(1_200, shares)).toBe(200);
    expect(leftToAssign(900, shares)).toBe(-100);
  });

  it("rejects negative shares, even if the total is right", () => {
    expect(() =>
      leftToAssign(100, [
        { memberId: "a", amount: 200 },
        { memberId: "b", amount: -100 },
      ]),
    ).toThrow();
  });
});
