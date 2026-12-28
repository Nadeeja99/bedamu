import type { Group } from "@bedamu/shared";
import { expect, it } from "vitest";
import { listShares } from "./listShares.ts";

const names = [
  "Amal",
  "Bimal",
  "Chathu",
  "Dilini",
  "Eshan",
  "Fathima",
  "Gayan",
];
const group: Group = {
  id: "group",
  name: "Trip",
  currency: "LKR",
  version: 1,
  expense_version: 1,
  friends_can_edit: false,
  members: names.map((name) => ({ id: name, name })),
  expenses: [],
  payments: [],
};
const sharedBy = (people: string[], split_type: "equal" | "exact") => ({
  id: "expense",
  title: "",
  spent_on: "2027-02-15",
  amount: people.length * 10_000,
  currency: "LKR",
  paid_by_member_id: "Amal",
  split_type,
  version: 1,
  shares: people.map((member_id) => ({ member_id, amount: 10_000 })),
});

it("names who shared an expense, and shortens a long list only when asked", () => {
  expect(listShares(group, sharedBy(names, "equal"), 5)).toBe("Everyone");
  expect(listShares(group, sharedBy(names.slice(0, 5), "equal"), 5)).toBe(
    "Amal, Bimal, Chathu, Dilini, Eshan",
  );
  const six = sharedBy(names.slice(0, 6), "equal");
  expect(listShares(group, six, 5)).toBe(
    "Amal, Bimal, Chathu, Dilini and 2 more",
  );
  expect(listShares(group, six)).toContain("Fathima");
});

it("adds the amounts when they were typed", () => {
  expect(listShares(group, sharedBy(["Amal", "Bimal"], "exact"))).toBe(
    "Amal LKR\u00a0100.00, Bimal LKR\u00a0100.00",
  );
});
