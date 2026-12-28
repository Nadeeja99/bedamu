import { expect, it } from "vitest";
import { getPaymentLines, type Expense, type Group } from "./group.ts";
import { splitEqually } from "./split.ts";
import { expenseIdStartingAt } from "./testing.ts";

const everyone = ["Amal", "Bimal", "Chathu", "Dilini"];

function expense(
  title: string,
  rupees: number,
  paidBy: string,
  memberIds: string[],
  first = 0,
): Expense {
  const id = expenseIdStartingAt(first);
  const amount = rupees * 100;
  return {
    id,
    title,
    spent_on: "2027-02-15",
    amount,
    currency: "LKR",
    paid_by_member_id: paidBy,
    split_type: "equal",
    version: 1,
    shares: splitEqually({
      expenseId: id,
      amount,
      currency: "LKR",
      memberIds,
    }).map((share) => ({ member_id: share.memberId, amount: share.amount })),
  };
}

const nightOut: Group = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Night out",
  currency: "LKR",
  version: 6,
  expense_version: 5,
  members: everyone.map((name) => ({ id: name, name })),
  expenses: [
    expense("Cigarettes", 1_000, "Chathu", ["Amal", "Bimal", "Chathu"], 2),
    expense("Tonic", 900, "Amal", ["Amal", "Bimal", "Dilini"]),
    expense("Food", 5_957, "Amal", everyone, 1),
    expense("Beer", 1_120, "Amal", ["Chathu"]),
    expense("Gin bottle", 5_500, "Amal", ["Amal", "Bimal", "Dilini"]),
  ],
  payments: [],
};

const expected = [
  { from: "Bimal", to: "Amal", amount: 395_600 },
  { from: "Dilini", to: "Amal", amount: 362_200 },
  { from: "Chathu", to: "Amal", amount: 194_300 },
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
