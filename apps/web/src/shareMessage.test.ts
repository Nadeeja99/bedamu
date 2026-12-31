import type { Group } from "@bedamu/shared";
import { expect, it } from "vitest";
import {
  getPersonMessage,
  getShareMessage,
  getWhatsAppLink,
  toPlainText,
  toWhatsAppText,
} from "./shareMessage.ts";

const empty: Group = {
  id: "group",
  name: "Night out",
  currency: "LKR",
  version: 1,
  expense_version: 1,
  friends_can_edit: true,
  members: [{ id: "a", name: "Amal" }],
  expenses: [],
  payments: [],
};

it("invites friends to a group without expenses", () => {
  expect(toWhatsAppText(getShareMessage(empty, "LINK"))).toBe(
    "Night out\n_Add what you paid: LINK_",
  );
  const viewOnly = { ...empty, friends_can_edit: false };
  expect(toWhatsAppText(getShareMessage(viewOnly, "LINK"))).toBe(
    "Night out\n_See who pays whom: LINK_",
  );
});

it("says when nobody has to pay", () => {
  const expense = {
    id: "expense",
    title: "",
    spent_on: "2027-02-15",
    amount: 50000,
    currency: "LKR",
    paid_by_member_id: "a",
    split_type: "equal" as const,
    version: 1,
    shares: [{ member_id: "a", amount: 50000 }],
  };
  const message = getShareMessage({ ...empty, expenses: [expense] }, "LINK");
  expect(toPlainText(message)).toBe(
    "Night out: LKR 500.00\n\nAll settled\n\nDetails: LINK",
  );
  expect(toWhatsAppText(message)).toBe(
    "Night out: LKR 500.00\n\n*All settled*\n\n_Details: LINK_",
  );
});

it("tells one person only what they pay, to everyone they pay", () => {
  // Amal and Bimal paid. Chathu pays only Amal, and Dilini pays both.
  const names = { a: "Amal", b: "Bimal", c: "Chathu", d: "Dilini" };
  const members = Object.entries(names).map(([id, name]) => ({ id, name }));
  const paid = (by: string, shares: Record<string, number>) => ({
    id: `expense ${by}`,
    title: "",
    spent_on: "2027-02-15",
    amount: Object.values(shares).reduce((total, one) => total + one, 0),
    currency: "LKR",
    paid_by_member_id: by,
    split_type: "exact" as const,
    version: 1,
    shares: Object.entries(shares).map(([member_id, amount]) => ({
      member_id,
      amount,
    })),
  });
  const group: Group = {
    ...empty,
    members,
    expenses: [paid("a", { c: 100050, d: 50000 }), paid("b", { c: 20000 })],
  };
  const text = (id: string) =>
    toWhatsAppText(getPersonMessage(group, id, "LINK"));

  expect(text("c")).toBe(
    "Night out\n\n*Chathu pays Amal LKR 1,200.50*\n\n_Details: LINK_",
  );
  expect(text("d")).toBe(
    "Night out\n\n*Dilini pays Amal LKR 300.00*\n*Dilini pays Bimal LKR 200.00*\n\n_Details: LINK_",
  );
});

it("adds bank details once, and only for people who still get money", () => {
  const shares = ["a", "b", "c"].map((id) => ({ member_id: id, amount: 100 }));
  const group: Group = {
    ...empty,
    members: [
      { id: "a", name: "Amal" },
      { id: "b", name: "Bimal" },
      { id: "c", name: "Chathu" },
    ],
    expenses: [
      {
        id: "expense",
        title: "",
        spent_on: "2027-02-15",
        amount: 300,
        currency: "LKR",
        paid_by_member_id: "a",
        split_type: "equal",
        version: 1,
        shares,
      },
    ],
  };
  const details = { a: "Bank A, 001, A. Perera", b: "Bank B, 002, B. Silva" };
  const forAmal = "Bank details for Amal: Bank A, 001, A. Perera";

  expect(toWhatsAppText(getShareMessage(group, "LINK", details))).toBe(
    [
      "Night out: LKR 3.00",
      "",
      "*Bimal pays Amal LKR 1.00*",
      "*Chathu pays Amal LKR 1.00*",
      "",
      forAmal,
      "",
      "_Details: LINK_",
    ].join("\n"),
  );
  expect(toPlainText(getPersonMessage(group, "b", "LINK", details))).toBe(
    `Night out\n\nBimal pays Amal LKR 1.00\n\n${forAmal}\n\nDetails: LINK`,
  );

  const payments = ["b", "c"].map((id) => ({
    id: `payment ${id}`,
    from_member_id: id,
    to_member_id: "a",
    amount: 100,
    currency: "LKR",
    expense_version: 1,
  }));
  const settled = getShareMessage({ ...group, payments }, "LINK", details);
  expect(toPlainText(settled)).toBe(
    "Night out: LKR 3.00\n\nAll settled\n\nDetails: LINK",
  );
});

it("keeps names with special characters and the whole link", () => {
  const message = "Amal & Bimal + 1\nhttps://example.com/g#abc";
  const link = new URL(getWhatsAppLink(message));

  expect(link.protocol).toBe("whatsapp:");
  expect(link.searchParams.get("text")).toBe(message);
});
