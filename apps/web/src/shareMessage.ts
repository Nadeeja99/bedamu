import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  getTotal,
  type Group,
} from "@bedamu/shared";

export interface MessageLine {
  text: string;
  /** Bold is for who pays whom, because that is what friends look for. The link is in italics. */
  style: "plain" | "bold" | "italic";
}

/** The message friends get. It says the same as the screen. */
export function getShareMessage(group: Group, link: string): MessageLine[] {
  const plain = (text: string): MessageLine => ({ text, style: "plain" });
  const bold = (text: string): MessageLine => ({ text, style: "bold" });
  const italic = (text: string): MessageLine => ({ text, style: "italic" });
  if (group.expenses.length === 0) {
    const invitation = group.friends_can_edit
      ? "Add what you paid"
      : "See who pays whom";
    return [plain(group.name), italic(`${invitation}: ${link}`)];
  }
  const lines = getPaymentLines(group).map(
    ({ from, to, amount }) =>
      `${getMemberName(group, from)} pays ${getMemberName(group, to)} ${formatMoney(amount, group.currency)}`,
  );
  return [
    plain(`${group.name}: ${formatMoney(getTotal(group), group.currency)}`),
    plain(""),
    ...(lines.length > 0 ? lines : ["All settled"]).map(bold),
    plain(""),
    italic(`Details: ${link}`),
  ];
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
