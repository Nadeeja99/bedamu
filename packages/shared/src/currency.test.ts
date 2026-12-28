import { expect, it } from "vitest";
import { CURRENCIES, getDecimals, isCurrency } from "./currency.ts";

it.each([
  ["LKR", 2],
  ["USD", 2],
  ["JPY", 0],
  ["KWD", 3],
])("knows that %s has %i decimals", (currency, decimals) => {
  expect(getDecimals(currency)).toBe(decimals);
});

it("lists each currency once", () => {
  expect(CURRENCIES).toHaveLength(155);
  expect(new Set(CURRENCIES).size).toBe(155);
  expect(CURRENCIES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
});

it("rejects unknown currencies", () => {
  expect(isCurrency("LKR")).toBe(true);
  expect(isCurrency("lkr")).toBe(false);
  expect(isCurrency("XXX")).toBe(false);
  expect(() => getDecimals("XXX")).toThrow();
});
