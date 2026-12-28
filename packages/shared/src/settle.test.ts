import { describe, expect, it } from "vitest";
import { MAX_AMOUNT } from "./amount.ts";
import {
  getBalances,
  whoPaysWhom,
  type GroupMoney,
  type PaymentLine,
  type SettledExpense,
} from "./settle.ts";
import { splitEqually } from "./split.ts";
import { expenseIdStartingAt, randomFrom } from "./testing.ts";

const everyone = ["Amal", "Bimal", "Chathu", "Dilini"];

function rupees(
  amount: number,
  paidBy: string,
  memberIds: string[],
  first = 0,
): SettledExpense {
  return {
    amount: amount * 100,
    paidBy,
    shares: splitEqually({
      expenseId: expenseIdStartingAt(first),
      amount: amount * 100,
      currency: "LKR",
      memberIds,
    }),
  };
}

/** The night out from the product spec. */
const gin = rupees(5_500, "Amal", ["Amal", "Bimal", "Dilini"]);
const beer = rupees(1_120, "Amal", ["Chathu"]);
const food = rupees(5_957, "Amal", everyone, 1);
const tonic = rupees(900, "Amal", ["Amal", "Bimal", "Dilini"]);
const cigarettes = rupees(1_000, "Chathu", ["Amal", "Bimal", "Chathu"], 2);

const nightOut: GroupMoney = {
  memberIds: everyone,
  expenses: [gin, beer, food, tonic, cigarettes],
  payments: [],
  expenseVersion: 5,
};
const bimalPays = { from: "Bimal", to: "Amal", amount: 395_600 };
const diliniPays = { from: "Dilini", to: "Amal", amount: 362_200 };
const chathuPays = { from: "Chathu", to: "Amal", amount: 194_300 };

const paidAt = (expenseVersion: number, ...lines: PaymentLine[]) =>
  lines.map((line) => ({ ...line, expenseVersion }));

describe("the night out", () => {
  it("gives the balances in the technical plan", () => {
    expect(Object.fromEntries(getBalances(nightOut))).toEqual({
      Amal: 952_100,
      Bimal: -395_600,
      Chathu: -194_300,
      Dilini: -362_200,
    });
  });

  it("needs three payments", () => {
    expect(whoPaysWhom(nightOut)).toEqual([bimalPays, diliniPays, chathuPays]);
  });

  it("removes only the line that was paid", () => {
    const payments = paidAt(5, diliniPays);
    expect(whoPaysWhom({ ...nightOut, payments })).toEqual([
      bimalPays,
      chathuPays,
    ]);
  });

  it("is settled when everyone has paid", () => {
    const payments = paidAt(5, bimalPays, diliniPays, chathuPays);
    expect(whoPaysWhom({ ...nightOut, payments })).toEqual([]);
  });

  it("asks only for the difference when an expense changes after everyone paid", () => {
    const dearerFood = rupees(6_357, "Amal", everyone, 1);
    expect(
      whoPaysWhom({
        ...nightOut,
        expenses: [gin, beer, dearerFood, tonic, cigarettes],
        payments: paidAt(5, bimalPays, diliniPays, chathuPays),
        expenseVersion: 6,
      }),
    ).toEqual([
      { from: "Bimal", to: "Amal", amount: 10_000 },
      { from: "Chathu", to: "Amal", amount: 10_000 },
      { from: "Dilini", to: "Amal", amount: 10_000 },
    ]);
  });
});

describe("whoPaysWhom", () => {
  it("keeps other lines the same where a full recalculation would change them", () => {
    // Found by random search: recalculating after B pays D would swap who C and E pay.
    const balances = { A: 1900, B: -900, C: -1300, D: 1600, E: -1300 };
    const group: GroupMoney = {
      memberIds: Object.keys(balances),
      expenses: [
        {
          amount: 1900,
          paidBy: "A",
          shares: [
            { memberId: "C", amount: 1300 },
            { memberId: "B", amount: 600 },
          ],
        },
        {
          amount: 1600,
          paidBy: "D",
          shares: [
            { memberId: "E", amount: 1300 },
            { memberId: "B", amount: 300 },
          ],
        },
      ],
      payments: [],
      expenseVersion: 1,
    };
    expect(Object.fromEntries(getBalances(group))).toEqual(balances);

    const lines = whoPaysWhom(group);
    const line = lines.find(({ from, to }) => from === "B" && to === "D");
    expect(line).toBeDefined();
    if (!line) return;
    const others = lines.filter((other) => other !== line);

    expect(whoPaysWhom({ ...group, payments: paidAt(1, line) })).toEqual(
      others,
    );
    // The same payment made before an expense change is part of the starting point instead.
    expect(
      whoPaysWhom({
        ...group,
        payments: paidAt(1, line),
        expenseVersion: 2,
      }),
    ).not.toEqual(others);
  });

  it("stays correct when an earlier payment is undone after a later one", () => {
    // Amal paid Bimal 100, then a dinner made Bimal owe Amal, and Bimal paid. Undoing the first
    // payment leaves the second without a matching line.
    const group: GroupMoney = {
      memberIds: ["Amal", "Bimal"],
      expenses: [
        {
          amount: 100,
          paidBy: "Bimal",
          shares: [{ memberId: "Amal", amount: 100 }],
        },
        {
          amount: 60,
          paidBy: "Amal",
          shares: [{ memberId: "Bimal", amount: 60 }],
        },
      ],
      payments: paidAt(2, { from: "Bimal", to: "Amal", amount: 60 }),
      expenseVersion: 2,
    };
    expect(whoPaysWhom(group)).toEqual([
      { from: "Amal", to: "Bimal", amount: 100 },
    ]);
  });

  it("gives back the extra when a payment is larger than its line", () => {
    const group: GroupMoney = {
      memberIds: ["Amal", "Bimal"],
      expenses: [
        {
          amount: 100,
          paidBy: "Bimal",
          shares: [{ memberId: "Amal", amount: 100 }],
        },
      ],
      payments: paidAt(1, { from: "Amal", to: "Bimal", amount: 150 }),
      expenseVersion: 1,
    };
    expect(whoPaysWhom(group)).toEqual([
      { from: "Bimal", to: "Amal", amount: 50 },
    ]);
  });

  it("has nothing to pay in an empty group", () => {
    expect(
      whoPaysWhom({
        memberIds: everyone,
        expenses: [],
        payments: [],
        expenseVersion: 0,
      }),
    ).toEqual([]);
  });

  it("rejects people who are not in the group", () => {
    expect(() =>
      whoPaysWhom({ ...nightOut, memberIds: ["Amal", "Bimal"] }),
    ).toThrow();
  });

  it("stays exact in the largest allowed group", () => {
    const expense: SettledExpense = {
      amount: MAX_AMOUNT,
      paidBy: "Amal",
      shares: [{ memberId: "Bimal", amount: MAX_AMOUNT }],
    };
    const [line] = whoPaysWhom({
      memberIds: ["Amal", "Bimal"],
      expenses: Array.from({ length: 2_000 }, () => expense),
      payments: [],
      expenseVersion: 1,
    });
    expect(line?.amount).toBe(2_000 * MAX_AMOUNT);
    expect(Number.isSafeInteger(line?.amount)).toBe(true);
  });

  it("settles 10,000 random groups without moving other people's lines", () => {
    const random = randomFrom(2);

    for (let run = 0; run < 10_000; run++) {
      const memberIds = Array.from(
        { length: random.int(2, 9) },
        (_, i) => `m${String(i)}`,
      );
      const group = {
        memberIds,
        expenses: [] as SettledExpense[],
        payments: [] as GroupMoney["payments"][number][],
        expenseVersion: 0,
      };

      for (let round = random.int(1, 4); round > 0; round--) {
        for (let added = random.int(1, 3); added > 0; added--) {
          const amount = random.chance(0.3)
            ? random.int(1, 3_000_000)
            : random.int(1, 30_000) * 100;
          group.expenses.push({
            amount,
            paidBy: random.pick(memberIds),
            shares: splitEqually({
              expenseId: expenseIdStartingAt(random.int(0, 999)),
              amount,
              currency: "LKR",
              memberIds: random.some(memberIds),
            }),
          });
          group.expenseVersion++;
        }

        let lines = whoPaysWhom(group);
        expect(lines.length).toBeLessThan(memberIds.length);

        while (lines.length > 0 && random.chance(0.6)) {
          const line = random.pick(lines);
          group.payments.push(...paidAt(group.expenseVersion, line));
          const others = lines.filter((other) => other !== line);
          lines = whoPaysWhom(group);
          expect(lines).toEqual(others);
        }
      }

      const rest = paidAt(group.expenseVersion, ...whoPaysWhom(group));
      expect(rest.every(({ amount }) => amount > 0)).toBe(true);
      const settled = getBalances({
        ...group,
        payments: [...group.payments, ...rest],
      });
      expect([...settled.values()].every((balance) => balance === 0)).toBe(
        true,
      );
    }
  });
});
