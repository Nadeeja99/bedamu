import { expect, it } from "vitest";
import { getPaymentLines, getPersonBalances, type Group } from "./group.ts";
import { everyone, expense, nightOut } from "./nightOut.ts";
import { expenseIdStartingAt } from "./testing.ts";

const expected = [
  { from: "Bimal", to: "Amal", amount: 395_591 },
  { from: "Dilini", to: "Amal", amount: 362_258 },
  { from: "Chathu", to: "Amal", amount: 194_259 },
];

const allPaid = expected.map((line, index) => ({
  id: expenseIdStartingAt(index),
  from_member_id: line.from,
  to_member_id: line.to,
  amount: line.amount,
  currency: "LKR",
  expense_version: 5,
}));

it("gives the three payments of the night out", () => {
  expect(getPaymentLines(nightOut)).toEqual(expected);
});

it("removes only the payment that was made", () => {
  expect(
    getPaymentLines({ ...nightOut, payments: allPaid.slice(1, 2) }),
  ).toEqual([expected[0], expected[2]]);
});

it("is empty when everyone has paid", () => {
  expect(getPaymentLines({ ...nightOut, payments: allPaid })).toEqual([]);
});

it("asks for the difference when the food changes after everyone paid", () => {
  expect(
    getPaymentLines({
      ...nightOut,
      expense_version: 6,
      expenses: nightOut.expenses.map((item) =>
        item.title === "Food"
          ? expense("Food", 6_357, "Amal", everyone, 1)
          : item,
      ),
      payments: allPaid,
    }),
  ).toEqual([
    { from: "Bimal", to: "Amal", amount: 10_000 },
    { from: "Chathu", to: "Amal", amount: 10_000 },
    { from: "Dilini", to: "Amal", amount: 10_000 },
  ]);
});

it("does not change other payments when one is made", () => {
  // The same case as in settle.test.ts, where starting again would swap who C and E pay.
  const bill = (id: string, paidBy: string, shares: [string, number][]) => ({
    ...expense("Bill", 1, paidBy, [paidBy]),
    id,
    amount: shares.reduce((total, [, amount]) => total + amount, 0),
    shares: shares.map(([member_id, amount]) => ({ member_id, amount })),
  });
  const group: Group = {
    ...nightOut,
    version: 3,
    expense_version: 2,
    members: ["A", "B", "C", "D", "E"].map((name) => ({ id: name, name })),
    expenses: [
      bill(expenseIdStartingAt(1), "A", [
        ["C", 1300],
        ["B", 600],
      ]),
      bill(expenseIdStartingAt(2), "D", [
        ["E", 1300],
        ["B", 300],
      ]),
    ],
  };
  const lines = getPaymentLines(group);
  const paid = lines.filter(({ from, to }) => from === "B" && to === "D");
  expect(paid).toHaveLength(1);

  expect(
    getPaymentLines({
      ...group,
      version: 4,
      payments: paid.map((line) => ({
        id: expenseIdStartingAt(3),
        from_member_id: line.from,
        to_member_id: line.to,
        amount: line.amount,
        currency: "LKR",
        expense_version: 2,
      })),
    }),
  ).toEqual(lines.filter((line) => !paid.includes(line)));
});

it("shows what everyone paid, their share, and what is still open", () => {
  const rows = (group: Group) =>
    getPersonBalances(group).map(({ member, paid, share, pays, getsBack }) => [
      member.name,
      paid,
      share,
      pays,
      getsBack,
    ]);

  expect(rows(nightOut)).toEqual([
    ["Amal", 1_347_700, 395_592, 0, 952_108],
    ["Bimal", 0, 395_591, 395_591, 0],
    ["Chathu", 100_000, 294_259, 194_259, 0],
    ["Dilini", 0, 362_258, 362_258, 0],
  ]);

  const afterBimal = { ...nightOut, payments: allPaid.slice(0, 1) };
  expect(rows(afterBimal).slice(0, 2)).toEqual([
    ["Amal", 1_347_700, 395_592, 0, 556_517],
    ["Bimal", 0, 395_591, 0, 0],
  ]);
});
