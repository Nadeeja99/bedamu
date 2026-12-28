import type { Group } from "@bedamu/shared";
import { expect, it } from "vitest";
import {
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

it("keeps names with special characters and the whole link", () => {
  const message = "Amal & Bimal + 1\nhttps://example.com/g#abc";
  const link = new URL(getWhatsAppLink(message));

  expect(link.protocol).toBe("whatsapp:");
  expect(link.searchParams.get("text")).toBe(message);
});
