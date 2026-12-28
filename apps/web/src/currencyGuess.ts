/** Phones in Sri Lanka are often set to US or UK English, so the time zone is the better clue. */
const BY_TIME_ZONE: Record<string, string> = {
  "Asia/Colombo": "LKR",
  "Asia/Kolkata": "INR",
  "Asia/Calcutta": "INR",
  "Asia/Dubai": "AED",
  "Asia/Qatar": "QAR",
  "Asia/Singapore": "SGD",
  "Asia/Kuala_Lumpur": "MYR",
  "Asia/Bangkok": "THB",
  "Asia/Tokyo": "JPY",
  "Asia/Dhaka": "BDT",
  "Asia/Karachi": "PKR",
  "Indian/Maldives": "MVR",
  "Australia/Sydney": "AUD",
  "Australia/Melbourne": "AUD",
  "Europe/London": "GBP",
  "Europe/Paris": "EUR",
  "Europe/Berlin": "EUR",
  "Europe/Rome": "EUR",
  "Europe/Madrid": "EUR",
};

export function guessCurrency(
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  return BY_TIME_ZONE[timeZone] ?? "USD";
}
