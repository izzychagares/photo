import crypto from "node:crypto";

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export const newToken = () => crypto.randomBytes(32).toString("base64url");

/** Invite codes: 6 characters, no look-alikes (0/O, 1/I/L). */
/** Space codes are 6 characters; album and group links use 8. No look-alike characters. */
export function newInviteCode(length = 6) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.randomBytes(length), (b) => alphabet[b % alphabet.length]).join("");
}

export const THEMES = ["butter", "lilac", "matcha", "peach", "ocean", "cherry"] as const;

/** "MM-DD" for a real calendar day (Feb 29 allowed), or null. */
export function normalizeBirthday(raw: unknown) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(raw ?? ""));
  if (!m) return null;
  const month = Number(m[1]), day = Number(m[2]);
  const daysIn = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return daysIn && day >= 1 && day <= daysIn ? m[0] : null;
}

/** Lowercased email, or null if it doesn't look like one. */
export function normalizeEmail(raw: unknown) {
  const email = String(raw ?? "").trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null;
}

/**
 * Phone in E.164 (+ and 8–15 digits), or null. Numbers without a country code
 * are read as US/Canada: 10 digits, or 11 starting with 1.
 */
export function normalizePhone(raw: unknown) {
  const text = String(raw ?? "").trim();
  if (!/^[+\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}
