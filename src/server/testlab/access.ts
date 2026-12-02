// Test Lab access rule. Pure functions, covered by unit tests;
// guard.ts reads the environment and the cookie and asks these functions what to do.
//   production   the Test Lab does not exist: every page and API answers 404
//   test         the key TESTLAB_KEY must be typed once (kept in a signed cookie); without a key on
//                the server the lab stays locked, because the test site is public
//   development  open without a passcode, unless the developer set TESTLAB_KEY to try the lock
import { createHash, timingSafeEqual } from "node:crypto";
import type { AppEnv } from "@/server/env";

/** not_found = 404 · no_key = locked, no key configured · locked = key needed · open = allowed */
export type LabAccess = "not_found" | "no_key" | "locked" | "open";

/** Name of the lab cookie (signed and sealed by iron-session, httpOnly, SameSite=Strict). */
export const LAB_COOKIE = "hb_lab";

/** How long one unlock lasts (a tool constant, not a platform setting). */
export const LAB_COOKIE_HOURS = 12;

/** True when this environment asks for the passcode. */
export function labKeyRequired(env: AppEnv, key: string): boolean {
  if (env === "production") return false;
  return env === "test" || key.length > 0;
}

/** What a request may do, given the environment, the configured key and a valid unlock cookie. */
export function decideLabAccess(i: { env: AppEnv; key: string; unlocked: boolean }): LabAccess {
  if (i.env === "production") return "not_found";
  if (i.env === "test" && !i.key) return "no_key";
  if (!labKeyRequired(i.env, i.key)) return "open";
  return i.unlocked ? "open" : "locked";
}

/** HTTP status of an API request that is not "open". */
export function accessStatus(a: LabAccess): number {
  switch (a) {
    case "not_found":
      return 404;
    case "no_key":
    case "locked":
      return 401;
    case "open":
      return 200;
  }
}

function digest(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

/**
 * Compares the typed passcode with the configured key in constant time: both are hashed first, so
 * the two buffers always have the same length and the comparison never stops at the first wrong
 * character or at a length difference. An empty configured key never matches.
 */
export function keysMatch(typed: string, expected: string): boolean {
  const a = digest(typed);
  const b = digest(expected);
  const same = timingSafeEqual(a, b);
  return same && expected.length > 0;
}

/**
 * Short fingerprint of the configured key, stored in the unlock cookie: when the key is changed on
 * the server, every older unlock stops working.
 */
export function keyFingerprint(key: string): string {
  return createHash("sha256").update(`hb-testlab:${key}`, "utf8").digest("hex").slice(0, 16);
}

/** Contents of the sealed unlock cookie. */
export interface LabCookie {
  v: 1;
  /** keyFingerprint() of the key that was typed */
  kf: string;
  /** unlock time, ms */
  at: number;
}

/** True when a decoded cookie belongs to the current key and is younger than LAB_COOKIE_HOURS. */
export function labCookieValid(c: LabCookie | null | undefined, key: string, now: number): boolean {
  if (!c || c.v !== 1 || typeof c.kf !== "string" || typeof c.at !== "number" || !key) return false;
  if (c.kf !== keyFingerprint(key)) return false;
  const age = now - c.at;
  return age >= 0 && age <= LAB_COOKIE_HOURS * 3_600_000;
}
