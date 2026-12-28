import { describe, expect, it } from "vitest";
import {
  addInProportion,
  leftToAssign,
  parsePercent,
  percentOf,
  splitEqually,
} from "./split.ts";
import { expenseIdStartingAt, randomFrom } from "./testing.ts";

describe("splitEqually", () => {
  const split = (amount: number, people: number, first = 0) =>
    splitEqually({
      expenseId: expenseIdStartingAt(first),
      amount,
      memberIds: Array.from({ length: people }, (_, i) => `m${String(i)}`),
    }).map((share) => share.amount);

  it.each([
    [550_000, [183_334, 183_333, 183_333]],
    [125_050, [41_684, 41_683, 41_683]],
    [1_000, [334, 333, 333]],
  ])("splits %i between 3", (amount, shares) => {
    expect(split(amount, 3)).toEqual(shares);
  });

  it("starts the leftovers at a person chosen by the expense ID", () => {
    expect(split(1_100, 3, 2)).toEqual([367, 366, 367]);
  });

  it("gives everything to a single person", () => {
    expect(split(112_000, 1)).toEqual([112_000]);
  });

  it("can leave someone with nothing when the amount is tiny", () => {
    expect(split(1, 3)).toEqual([1, 0, 0]);
  });

  it("rejects bad input", () => {
    const valid = {
      expenseId: expenseIdStartingAt(0),
      amount: 100,
      memberIds: ["a", "b"],
    };
    expect(() => splitEqually({ ...valid, memberIds: [] })).toThrow();
    expect(() => splitEqually({ ...valid, memberIds: ["a", "a"] })).toThrow();
    expect(() => splitEqually({ ...valid, amount: 0.5 })).toThrow();
    expect(() => splitEqually({ ...valid, expenseId: "not-an-id" })).toThrow();
  });

  it("always adds up, and nobody pays more than one cent extra", () => {
    const random = randomFrom(1);
    for (let i = 0; i < 10_000; i++) {
      const amount = random.int(1, 10 ** random.int(1, 12));
      const shares = split(amount, random.int(1, 50), random.int(0, 49));

      expect(shares.reduce((a, b) => a + b, 0)).toBe(amount);
      expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
    }
  });
});

describe("addInProportion", () => {
  const add = (extra: number, amounts: number[]) =>
    addInProportion(
      extra,
      amounts.map((amount, i) => ({ memberId: `m${String(i)}`, amount })),
    ).map((share) => share.amount);

  it("gives more of the extra to who ordered more", () => {
    expect(add(50_000, [300_000, 150_000, 50_000])).toEqual([
      330_000, 165_000, 55_000,
    ]);
  });

  it("gives leftover cents to the largest remainder first", () => {
    // Exactly 14.29, 28.57 and 57.14.
    expect(add(100, [100, 200, 400])).toEqual([114, 229, 457]);
    expect(add(1, [100, 100])).toEqual([101, 100]);
  });

  it("changes nothing without an extra, and asks nothing of who ordered nothing", () => {
    expect(add(0, [300, 700])).toEqual([300, 700]);
    expect(add(99, [0, 500])).toEqual([0, 599]);
  });

  it("rejects bad input", () => {
    expect(() => add(10, [])).toThrow();
    expect(() => add(10, [0, 0])).toThrow();
    expect(() => add(0.5, [100])).toThrow();
    expect(() => add(-1, [100])).toThrow();
  });

  it("always adds up, and who ordered more never pays less", () => {
    const random = randomFrom(2);
    for (let i = 0; i < 10_000; i++) {
      const amounts = Array.from({ length: random.int(1, 50) }, () =>
        random.int(1, 10 ** random.int(1, 10)),
      );
      const ordered = amounts.reduce((a, b) => a + b, 0);
      const extra = percentOf(ordered, random.int(0, 3_000));
      const result = add(extra, amounts);

      expect(result.reduce((a, b) => a + b, 0)).toBe(ordered + extra);
      const pairs = amounts
        .map((amount, index) => [amount, result[index] ?? NaN] as const)
        .sort(([a], [b]) => a - b);
      // One "expect" for each bill. One for each person takes seconds on a slow computer.
      const wrong = pairs.filter(([amount, pays], index) => {
        const [lessOrdered, lessPays] = pairs[index - 1] ?? [0, 0];
        const isFair = amount === lessOrdered || pays >= lessPays;
        return !(isFair && pays >= amount);
      });
      expect(wrong).toEqual([]);
    }
  });
});

describe("percentages", () => {
  it.each([
    ["10", 1_000],
    ["12.5", 1_250],
    [" 2.56 ", 256],
    ["0", 0],
    ["100", 10_000],
  ])("reads %s", (text, hundredths) => {
    expect(parsePercent(text)).toBe(hundredths);
  });

  it.each(["", "abc", "-5", "100.01", "1000", "1.234", "10%", "1,5"])(
    "refuses %o",
    (text) => {
      expect(parsePercent(text)).toBeNull();
    },
  );

  it("rounds to the nearest cent, and a half goes up", () => {
    expect(percentOf(550_000, 1_000)).toBe(55_000);
    expect(percentOf(104, 1_000)).toBe(10);
    expect(percentOf(105, 1_000)).toBe(11);
    // Larger than a number can multiply exactly.
    expect(percentOf(999_999_999_999, 9_999)).toBe(999_899_999_999);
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
