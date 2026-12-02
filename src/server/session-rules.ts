// When a stored session still counts as logged in. Pure, covered by unit tests.
// Session lifetimes stay as decided: "Remember me" keeps the login for 30 days;
// without it the cookie ends when the browser closes, and the server also refuses it after one day.
import crypto from "node:crypto";

export const REMEMBER_DAYS = 30;
export const BROWSER_SESSION_MAX_HOURS = 24;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface StoredSession {
  id?: number;
  remember?: boolean;
  loggedInAt?: number;
  /** short fingerprint of the account's password hash at login */
  pw?: string;
}

export interface SessionAccount {
  passwordHash: string;
  accountStatus: string;
  /** a suspended home cook who still serves active package holders (computed, see services/suspension.ts) */
  inGrace?: boolean;
}

/**
 * Short fingerprint of a password hash (16 hex characters). It changes whenever the password
 * changes, so sessions opened before a password change or reset stop working (no ERD column).
 */
export function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

export function sessionStillValid(s: StoredSession, account: SessionAccount, now: number = Date.now()): boolean {
  if (account.accountStatus === "suspended" && !account.inGrace) return false;
  if (!s.pw || s.pw !== passwordFingerprint(account.passwordHash)) return false;
  if (typeof s.loggedInAt !== "number" || s.loggedInAt > now + 5 * 60_000) return false;
  const maxAge = s.remember ? REMEMBER_DAYS * DAY_MS : BROWSER_SESSION_MAX_HOURS * HOUR_MS;
  return now - s.loggedInAt <= maxAge;
}
