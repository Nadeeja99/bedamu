// Source: ISO 4217 list one, published 2026-09-17, without fund codes.
// Browsers and Node can disagree about decimals, so do not take them from Intl.
const CODES_BY_DECIMALS = new Map([
  [0, "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF"],
  [
    2,
    "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD UYU UZS VED VES WST XCD XCG YER ZAR ZMW ZWG",
  ],
  [3, "BHD IQD JOD KWD LYD OMR TND"],
]);

const decimalsByCode = new Map<string, number>();
for (const [decimals, codes] of CODES_BY_DECIMALS) {
  for (const code of codes.split(" ")) decimalsByCode.set(code, decimals);
}

/** Every supported currency code, in alphabetical order. */
export const CURRENCIES: readonly string[] = [...decimalsByCode.keys()].sort();

export function isCurrency(code: string): boolean {
  return decimalsByCode.has(code);
}

/** How many decimal places the currency has: LKR 2, JPY 0, KWD 3. */
export function getDecimals(currency: string): number {
  const decimals = decimalsByCode.get(currency);
  if (decimals === undefined) throw new Error("Unknown currency");
  return decimals;
}

/**
 * The smallest amount people really pay, in minor units.
 * Nobody pays cents in Sri Lanka, so LKR uses whole rupees.
 */
export function getPayableStep(currency: string): number {
  return currency === "LKR" ? 10 ** getDecimals(currency) : 1;
}
