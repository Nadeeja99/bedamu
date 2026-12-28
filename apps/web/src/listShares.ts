import { formatMoney, getMemberName, type Group } from "@bedamu/shared";

/**
 * Who shared an expense: everyone by name, and with their amount when it was not split equally.
 * With more people than "max", the last ones are only counted.
 */
export function listShares(
  group: Group,
  { shares, split_type, currency }: Group["expenses"][number],
  max = Infinity,
): string {
  const isExact = split_type === "exact";
  if (!isExact && shares.length === group.members.length) return "Everyone";
  const people = shares.map(({ member_id, amount }) => {
    const name = getMemberName(group, member_id);
    // A space that never starts a new line, so the currency stays with its amount.
    const money = formatMoney(amount, currency).replace(" ", "\u00a0");
    return isExact ? `${name} ${money}` : name;
  });
  if (people.length <= max) return people.join(", ");
  const shown = people.slice(0, max - 1);
  return `${shown.join(", ")} and ${String(people.length - shown.length)} more`;
}
