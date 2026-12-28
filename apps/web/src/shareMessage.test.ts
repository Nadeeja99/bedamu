import type { Group } from "@bedamu/shared";
import { expect, it } from "vitest";
import { getShareMessage, getWhatsAppLink } from "./shareMessage.ts";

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
  expect(getShareMessage(empty, "LINK")).toBe(
    "Night out\nAdd what you paid: LINK",
  );
  const viewOnly = { ...empty, friends_can_edit: false };
  expect(getShareMessage(viewOnly, "LINK")).toBe(
    "Night out\nSee who pays whom: LINK",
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
  expect(getShareMessage({ ...empty, expenses: [expense] }, "LINK")).toBe(
    "Night out: LKR 500.00\nAll settled\nDetails: LINK",
  );
});

it("keeps names with special characters and the whole link", () => {
  const message = "Amal & Bimal + 1\nhttps://example.com/g#abc";
  const link = new URL(getWhatsAppLink(message));

  expect(link.protocol).toBe("whatsapp:");
  expect(link.searchParams.get("text")).toBe(message);
});
