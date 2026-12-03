// When a stored session still counts.
import { describe, expect, it } from "vitest";
import { BROWSER_SESSION_MAX_HOURS, passwordFingerprint, REMEMBER_DAYS, sessionStillValid } from "@/server/session-rules";

const HOUR = 60 * 60 * 1000;
const hash = "$2a$10$abcdefghijklmnopqrstuv";
const account = { passwordHash: hash, accountStatus: "active" };
const now = Date.UTC(2026, 10, 28, 12);

describe("passwordFingerprint", () => {
  it("is short, stable and changes with the password hash", () => {
    expect(passwordFingerprint(hash)).toHaveLength(16);
    expect(passwordFingerprint(hash)).toBe(passwordFingerprint(hash));
    expect(passwordFingerprint(hash)).not.toBe(passwordFingerprint(`${hash}x`));
  });
});

describe("sessionStillValid", () => {
  const fresh = { id: 1, remember: false, loggedInAt: now - HOUR, pw: passwordFingerprint(hash) };

  it("accepts a fresh session of an active account", () => {
    expect(sessionStillValid(fresh, account, now)).toBe(true);
  });

  it("ends every session after a password change or reset", () => {
    expect(sessionStillValid(fresh, { ...account, passwordHash: "$2a$10$new" }, now)).toBe(false);
    expect(sessionStillValid({ ...fresh, pw: undefined }, account, now)).toBe(false); // a session from before the fingerprint
  });

  it("ends the session of a suspended account", () => {
    expect(sessionStillValid(fresh, { ...account, accountStatus: "suspended" }, now)).toBe(false);
  });

  it("keeps the session of a suspended home cook during the grace only", () => {
    expect(sessionStillValid(fresh, { ...account, accountStatus: "suspended", inGrace: true }, now)).toBe(true);
    expect(sessionStillValid(fresh, { ...account, accountStatus: "suspended", inGrace: false }, now)).toBe(false);
  });

  it("limits a browser-session login to one day on the server", () => {
    expect(sessionStillValid({ ...fresh, loggedInAt: now - (BROWSER_SESSION_MAX_HOURS - 1) * HOUR }, account, now)).toBe(true);
    expect(sessionStillValid({ ...fresh, loggedInAt: now - (BROWSER_SESSION_MAX_HOURS + 1) * HOUR }, account, now)).toBe(false);
  });

  it("keeps a remembered login for 30 days", () => {
    expect(sessionStillValid({ ...fresh, remember: true, loggedInAt: now - (REMEMBER_DAYS - 1) * 24 * HOUR }, account, now)).toBe(true);
    expect(sessionStillValid({ ...fresh, remember: true, loggedInAt: now - (REMEMBER_DAYS + 1) * 24 * HOUR }, account, now)).toBe(false);
  });

  it("refuses a missing or future login time", () => {
    expect(sessionStillValid({ ...fresh, loggedInAt: undefined }, account, now)).toBe(false);
    expect(sessionStillValid({ ...fresh, loggedInAt: now + 24 * HOUR }, account, now)).toBe(false);
  });
});
