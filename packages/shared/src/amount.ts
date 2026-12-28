import { getDecimals } from "./currency.ts";

/**
 * Amounts are whole minor units, such as cents, held in a number.
 * This limit keeps every total in a group far below 2^53, where whole numbers stop being exact.
 */
export const MAX_AMOUNT = 1_000_000_000_000;

/** Whether the value is a whole, non-negative amount within the limit. */
export function isAmount(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_AMOUNT;
}

export function assertAmount(value: number): void {
  if (!isAmount(value)) throw new Error("Invalid amount");
}

// Accepts 5500, 5,500, 1,00,000 and 1250.50, but not 12,50.
const TYPED_AMOUNT = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d*))?$/;

/** Turns typed text into minor units. Returns null if it is not a valid amount. */
export function parseAmount(text: string, currency: string): number | null {
  const decimals = getDecimals(currency);
  const match = TYPED_AMOUNT.exec(text.trim());
  if (!match) return null;

  const [, whole = "", fraction = ""] = match;
  if (fraction.length > decimals) return null;

  // Joining the digits avoids multiplying a decimal number.
  const amount = Number(
    whole.replaceAll(",", "") + fraction.padEnd(decimals, "0"),
  );
  return isAmount(amount) ? amount : null;
}

/**
 * Shows an amount without its currency: 3,956 or 1,250.50. Hides decimals when they are zero.
 * Totals and payments can be larger than one expense, so MAX_AMOUNT does not apply here.
 */
export function formatNumber(amount: number, currency: string): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("Invalid amount");
  }
  const decimals = getDecimals(currency);
  const digits = String(amount).padStart(decimals + 1, "0");
  const split = digits.length - decimals;
  const whole = digits.slice(0, split).replace(/\B(?=(\d{3})+$)/g, ",");
  const fraction = digits.slice(split);

  return /[1-9]/.test(fraction) ? `${whole}.${fraction}` : whole;
}

/** Shows an amount with its currency: LKR 3,956. */
export function formatMoney(amount: number, currency: string): string {
  return `${currency} ${formatNumber(amount, currency)}`;
}
