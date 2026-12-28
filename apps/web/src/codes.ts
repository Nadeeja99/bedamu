const LETTERS = "abcdefghijklmnopqrstuvwxyz234567";

/** A secret of 130 random bits. It opens a group, so never log it or put it in a request address. */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  // 256 is a multiple of 32, so every letter is equally likely.
  return Array.from(bytes, (byte) => LETTERS.charAt(byte % 32)).join("");
}

export function isCode(text: string): boolean {
  return /^[a-z2-7]{26}$/.test(text);
}
