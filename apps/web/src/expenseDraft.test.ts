import { parseAmount, type Group } from "@bedamu/shared";
import { describe, expect, it } from "vitest";
import {
  draftOf,
  newDraft,
  nextDraft,
  readDraft,
  readTotal,
  type Draft,
} from "./expenseDraft.ts";

const group: Group = {
  id: "group",
  name: "Dinner",
  currency: "LKR",
  version: 1,
  expense_version: 1,
  friends_can_edit: true,
  members: ["Amal", "Bimal", "Chathu"].map((name) => ({
    id: name.toLowerCase(),
    name,
  })),
  expenses: [],
  payments: [],
};

function read(changes: Partial<Draft>) {
  return readDraft({ ...newDraft(group, "amal"), ...changes }, group);
}

describe("an equal split", () => {
  it("needs only an amount", () => {
    const { expense, hint } = read({ amount: "900" });

    expect(expense).toMatchObject({ amount: 90000, currency: "LKR" });
    expect(expense?.shares).toHaveLength(3);
    expect(hint).toBe("3 people, LKR 300.00 each");
  });

  it("says about when somebody pays a leftover cent", () => {
    expect(read({ amount: "1000" }).hint).toBe(
      "3 people, about LKR 333.33 each",
    );
  });

  it("leaves out the people who are not chosen", () => {
    const { expense } = read({ amount: "900", sharedBy: ["chathu", "amal"] });

    expect(expense?.shares).toEqual([
      { member_id: "amal", amount: 45000 },
      { member_id: "chathu", amount: 45000 },
    ]);
  });

  it.each([
    [{}, "Enter the amount."],
    [{ amount: "0" }, "The amount must be more than zero."],
    [{ amount: "12abc" }, "Write the amount like 1,250.50."],
    [{ amount: "900", sharedBy: [] }, "Choose at least one person."],
  ])("cannot be saved with %o", (changes, hint) => {
    expect(read(changes)).toEqual({ expense: null, hint });
  });
});

describe("exact amounts", () => {
  const exact = (amounts: Record<string, string>) =>
    read({ amount: "1000", split: "exact", exact: amounts });

  it.each([
    [{}, "LKR 1,000.00 left to assign"],
    [{ amal: "700" }, "LKR 300.00 left to assign"],
    [{ amal: "700", bimal: "350" }, "LKR 50.00 too much"],
    [{ amal: "700", bimal: "x" }, "Write Bimal's amount like 1,250.50."],
  ])("cannot be saved with %o", (amounts, hint) => {
    expect(exact(amounts)).toEqual({ expense: null, hint });
  });

  it("can be saved when it adds up, without the people who pay nothing", () => {
    expect(
      exact({ amal: "700", bimal: "0", chathu: "300" }).expense?.shares,
    ).toEqual([
      { member_id: "amal", amount: 70000 },
      { member_id: "chathu", amount: 30000 },
    ]);
  });
});

describe("service charge or tax", () => {
  it("adds a percentage before splitting equally", () => {
    const { expense, hint } = read({ amount: "5000", extra: "10" });

    expect(expense?.amount).toBe(550_000);
    expect(hint).toBe("3 people, about LKR 1,833.33 each");
  });

  it("adds an amount in proportion to what each person ordered", () => {
    const { expense } = read({
      amount: "5000",
      extra: "500",
      extraIn: "money",
      split: "exact",
      exact: { amal: "3000", bimal: "1500", chathu: "500" },
    });

    expect(expense).toMatchObject({ amount: 550_000, split_type: "exact" });
    expect(expense?.shares).toEqual([
      { member_id: "amal", amount: 330_000 },
      { member_id: "bimal", amount: 165_000 },
      { member_id: "chathu", amount: 55_000 },
    ]);
  });

  it.each([null, "", "0"])("changes nothing when it is %o", (extra) => {
    const draft = { ...newDraft(group, "amal"), amount: "900" };
    expect(readDraft({ ...draft, extra }, group)).toEqual(
      readDraft(draft, group),
    );
    expect(readTotal({ ...draft, extra }, "LKR")).toBeNull();
  });

  it.each([
    [{ extra: "abc" }, "Write the service charge or tax like 10 or 12.5."],
    [{ extra: "550" }, "Write the service charge or tax like 10 or 12.5."],
    [
      { extra: "x", extraIn: "money" as const },
      "Write the service charge or tax like 1,250.50.",
    ],
    [{ amount: "9999999999", extra: "10" }, "The amount is too large."],
  ])("cannot be saved with %o", (changes, hint) => {
    expect(read({ amount: "900", ...changes })).toEqual({
      expense: null,
      hint,
    });
  });

  it("keeps a percentage for the next item, but not an amount", () => {
    const last = { ...newDraft(group, "bimal"), amount: "900", extra: "10" };
    expect(nextDraft(group, last)).toMatchObject({
      amount: "",
      extra: "10",
      paidBy: "bimal",
    });
    expect(nextDraft(group, { ...last, extraIn: "money" }).extra).toBeNull();
  });
});

it("keeps the date for the next item", () => {
  const last = { ...newDraft(group, "bimal"), spentOn: "2027-02-14" };
  expect(nextDraft(group, last).spentOn).toBe("2027-02-14");
});

it.each(["", "0202-02-14", "2100-01-01"])(
  "cannot be saved with the date %o",
  (spentOn) => {
    expect(read({ amount: "900", spentOn })).toEqual({
      expense: null,
      hint: "Choose the date.",
    });
  },
);

it("opens a saved expense without changing it", () => {
  for (const changes of [
    { amount: "1000" },
    { amount: "1000.50", sharedBy: ["bimal"] },
    {
      amount: "10",
      split: "exact" as const,
      exact: { amal: "2.5", chathu: "7.50" },
    },
  ]) {
    const saved = read(changes).expense;
    if (!saved) throw new Error("This draft should be complete.");
    const opened = draftOf({ ...saved, version: 4 });

    expect(parseAmount(opened.amount, "LKR")).toBe(saved.amount);
    expect(readDraft(opened, group).expense).toEqual({ ...saved, version: 4 });
  }
});
