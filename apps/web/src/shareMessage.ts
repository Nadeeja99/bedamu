import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  getTotal,
  type Group,
} from "@bedamu/shared";

/** The message friends get. It says the same as the screen. */
export function getShareMessage(group: Group, link: string): string {
  if (group.expenses.length === 0) {
    const invitation = group.friends_can_edit
      ? "Add what you paid"
      : "See who pays whom";
    return `${group.name}\n${invitation}: ${link}`;
  }
  const lines = getPaymentLines(group).map(
    ({ from, to, amount }) =>
      `${getMemberName(group, from)} pays ${getMemberName(group, to)} ${formatMoney(amount, group.currency)}`,
  );
  return [
    `${group.name}: ${formatMoney(getTotal(group), group.currency)}`,
    ...(lines.length > 0 ? lines : ["All settled"]),
    `Details: ${link}`,
  ].join("\n");
}

/**
 * Opens the WhatsApp app itself. The web address wa.me would send the names, the amounts and the
 * link code to a web server, where they can end up in logs.
 */
export function getWhatsAppLink(message: string): string {
  return `whatsapp://send?text=${encodeURIComponent(message)}`;
}
