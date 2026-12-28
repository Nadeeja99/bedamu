import { expect, it } from "vitest";
import { nightOut } from "./nightOut.ts";
import { getPersonSummary } from "./person.ts";

it("lists what Bimal pays for, adding up to the payment", () => {
  const summary = getPersonSummary(nightOut, "Bimal");

  expect(
    summary.items.map(({ expense, amount }) => [expense.title, amount]),
  ).toEqual([
    ["Cigarettes", 33_300],
    ["Tonic", 30_000],
    ["Food", 149_000],
    ["Gin bottle", 183_300],
  ]);
  expect(summary.itemsTotal).toBe(395_600);
  expect(summary.openTotal).toBe(395_600);
  expect(summary.pays).toEqual([
    { from: "Bimal", to: "Amal", amount: 395_600 },
  ]);
});

it("shows both sides for someone who also paid", () => {
  const summary = getPersonSummary(nightOut, "Chathu");

  expect(summary.itemsTotal).toBe(294_300);
  expect(summary.paidFor.map(({ title }) => title)).toEqual(["Cigarettes"]);
  expect(summary.paidForTotal).toBe(100_000);
  expect(summary.openTotal).toBe(194_300);
});

it("adds up what the one who paid gets back", () => {
  const summary = getPersonSummary(nightOut, "Amal");

  expect(summary.pays).toEqual([]);
  expect(summary.getsBack).toHaveLength(3);
  expect(summary.openTotal).toBe(952_100);
});

it("always explains the result: paid for, minus share, plus and minus payments", () => {
  const group = {
    ...nightOut,
    payments: [
      {
        id: "payment",
        from_member_id: "Bimal",
        to_member_id: "Amal",
        amount: 395_600,
        currency: "LKR",
        expense_version: 5,
      },
    ],
  };
  for (const { id } of group.members) {
    const summary = getPersonSummary(group, id);
    const payments = summary.payments.reduce(
      (sum, { from_member_id, amount }) =>
        from_member_id === id ? sum + amount : sum - amount,
      0,
    );
    const open =
      summary.pays.length > 0 ? -summary.openTotal : summary.openTotal;
    expect(summary.paidForTotal - summary.itemsTotal + payments).toBe(open);
  }
  expect(getPersonSummary(group, "Bimal").payments).toHaveLength(1);
  expect(getPersonSummary(group, "Dilini").payments).toEqual([]);
});
