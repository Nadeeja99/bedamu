import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  getTotal,
  type Group,
  type PaymentLine,
} from "@bedamu/shared";
import type { BankDetailsByPerson } from "./storage.ts";

export interface MessageLine {
  text: string;
  /** Bold is for who pays whom, because that is what friends look for. The link is in italics. */
  style: "plain" | "bold" | "italic";
}

const plain = (text: string): MessageLine => ({ text, style: "plain" });
const bold = (text: string): MessageLine => ({ text, style: "bold" });
const italic = (text: string): MessageLine => ({ text, style: "italic" });

/** The message friends get. It says the same as the screen. */
export function getShareMessage(
  group: Group,
  link: string,
  bankDetails: BankDetailsByPerson = {},
): MessageLine[] {
  if (group.expenses.length === 0) {
    const invitation = group.friends_can_edit
      ? "Add what you paid"
      : "See who pays whom";
    return [plain(group.name), italic(`${invitation}: ${link}`)];
  }
  const payments = getPaymentLines(group);
  const lines = payments.map((line) => describe(line, group));
  return [
    plain(`${group.name}: ${formatMoney(getTotal(group), group.currency)}`),
    plain(""),
    ...(lines.length > 0 ? lines : ["All settled"]).map(bold),
    ...describeBanks(payments, group, bankDetails),
    plain(""),
    italic(`Details: ${link}`),
  ];
}

/** For one person who still has to pay. It leaves out what the others pay. */
export function getPersonMessage(
  group: Group,
  memberId: string,
  link: string,
  bankDetails: BankDetailsByPerson = {},
): MessageLine[] {
  const payments = getPaymentLines(group).filter(
    ({ from }) => from === memberId,
  );
  return [
    plain(group.name),
    plain(""),
    ...payments.map((line) => bold(describe(line, group))),
    ...describeBanks(payments, group, bankDetails),
    plain(""),
    italic(`Details: ${link}`),
  ];
}

function describe({ from, to, amount }: PaymentLine, group: Group): string {
  return `${getMemberName(group, from)} pays ${getMemberName(group, to)} ${formatMoney(amount, group.currency)}`;
}

/** Only for people who still get money from these payments, and once for each of them. */
function describeBanks(
  payments: readonly PaymentLine[],
  group: Group,
  bankDetails: BankDetailsByPerson,
): MessageLine[] {
  const lines = [...new Set(payments.map(({ to }) => to))].flatMap((id) => {
    const details = bankDetails[id];
    return details
      ? [plain(`Bank details for ${getMemberName(group, id)}: ${details}`)]
      : [];
  });
  return lines.length > 0 ? [plain(""), ...lines] : [];
}

/** For any app. Most of them would show the signs that WhatsApp uses for bold and italic text. */
export function toPlainText(message: readonly MessageLine[]): string {
  return message.map(({ text }) => text).join("\n");
}

const whatsAppSigns = { plain: "", bold: "*", italic: "_" };

/** WhatsApp reads these signs one line at a time. */
export function toWhatsAppText(message: readonly MessageLine[]): string {
  return message
    .map(({ text, style }) => {
      const sign = whatsAppSigns[style];
      return `${sign}${text}${sign}`;
    })
    .join("\n");
}

/**
 * Opens the WhatsApp app itself. The web address wa.me would send the names, the amounts and the
 * link code to a web server, where they can end up in logs.
 */
export function getWhatsAppLink(message: string): string {
  return `whatsapp://send?text=${encodeURIComponent(message)}`;
}
