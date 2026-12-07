import { createHash, randomInt, timingSafeEqual } from "node:crypto";

// Crockford base32: no I, L, O or U, so a code copied by hand can't be misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GROUPS = 5;
const GROUP_LEN = 5;

/** A new owner recovery code: 25 random characters (125 bits) in groups of five, e.g. "7K2QF-M9XRT-…". */
export function createRecoveryCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g++) {
    let s = "";
    for (let i = 0; i < GROUP_LEN; i++) s += ALPHABET[randomInt(ALPHABET.length)];
    groups.push(s);
  }
  return groups.join("-");
}

/** Upper-cased, spaces and dashes dropped, and the look-alikes Crockford allows read as digits (O→0, I/L→1). */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** What is stored: the code is random and long, so a plain SHA-256 is enough. */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
}

export function checkRecoveryCode(input: string, storedHash: string): boolean {
  const a = Buffer.from(hashRecoveryCode(input), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
