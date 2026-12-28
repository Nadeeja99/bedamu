import { getPaymentLines, type Group, type PaymentLine } from "@bedamu/shared";
import { getGroup, savePayment, toProblem } from "./api.ts";

/**
 * Marks one line as paid, and returns the new group.
 *
 * The database refuses this if the group changed since it was loaded, because the line may be
 * different now. When a friend only changed something else, the line is still the same, so it is
 * tried again. Two people who tap "Paid" on the same line still save one payment.
 */
export async function markAsPaid(
  code: string,
  id: string,
  line: PaymentLine,
  group: Group,
): Promise<Group> {
  try {
    return await savePayment(code, id, line, group);
  } catch (error) {
    if (toProblem(error).code !== "stale") throw error;
    const newest = await getGroup(code, null);
    if (!newest || !hasLine(newest, line)) throw error;
    return savePayment(code, id, line, newest);
  }
}

function hasLine(group: Group, line: PaymentLine): boolean {
  return getPaymentLines(group).some(
    ({ from, to, amount }) =>
      from === line.from && to === line.to && amount === line.amount,
  );
}
