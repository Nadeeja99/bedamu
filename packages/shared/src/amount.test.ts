import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatNumber,
  MAX_AMOUNT,
  parseAmount,
} from "./amount.ts";

describe("parseAmount", () => {
  it.each([
    ["5500", "LKR", 550_000],
    ["5,500", "LKR", 550_000],
    ["1,00,000", "LKR", 10_000_000],
    [" 1,250.50 ", "LKR", 125_050],
    ["1250.5", "LKR", 125_050],
    ["12.", "LKR", 1_200],
    ["0", "LKR", 0],
    ["0.29", "USD", 29],
    ["1.15", "USD", 115],
    ["1000", "JPY", 1_000],
    ["1.234", "KWD", 1_234],
  ])("reads %j in %s", (text, currency, amount) => {
    expect(parseAmount(text, currency)).toBe(amount);
  });

  it.each([
    ["", "LKR"],
    ["abc", "LKR"],
    ["-5", "LKR"],
    ["1e3", "LKR"],
    ["12,50", "LKR"],
    ["1.2.3", "LKR"],
    ["10.555", "USD"],
    ["10.5", "JPY"],
    ["99999999999999999999", "LKR"],
  ])("rejects %j in %s", (text, currency) => {
    expect(parseAmount(text, currency)).toBeNull();
  });
});

describe("formatNumber and formatMoney", () => {
  it.each([
    [395_600, "LKR", "3,956.00"],
    [395_591, "LKR", "3,955.91"],
    [125_050, "LKR", "1,250.50"],
    [5, "USD", "0.05"],
    [0, "LKR", "0.00"],
    [1_000, "JPY", "1,000"],
    [1_234, "KWD", "1.234"],
    [10_000, "KWD", "10.000"],
    [MAX_AMOUNT, "LKR", "10,000,000,000.00"],
  ])("shows %i in %s as %s", (amount, currency, text) => {
    expect(formatNumber(amount, currency)).toBe(text);
    expect(formatMoney(amount, currency)).toBe(`${currency} ${text}`);
    expect(parseAmount(text, currency)).toBe(amount);
  });

  it("shows a group's largest possible total", () => {
    expect(formatMoney(2_000 * MAX_AMOUNT, "LKR")).toBe(
      "LKR 20,000,000,000,000.00",
    );
  });

  it("never shows a negative or partial amount", () => {
    expect(() => formatNumber(-1, "LKR")).toThrow();
    expect(() => formatNumber(1.5, "LKR")).toThrow();
  });
});
