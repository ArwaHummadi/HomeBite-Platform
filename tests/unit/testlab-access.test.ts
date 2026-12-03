// Test Lab access rule and passcode check.
import { describe, expect, it, vi } from "vitest";

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

import { timingSafeEqual } from "node:crypto";
import { accessStatus, decideLabAccess, keyFingerprint, keysMatch, LAB_COOKIE_HOURS, labCookieValid, labKeyRequired } from "@/server/testlab/access";

describe("decideLabAccess", () => {
  it("production: the lab does not exist, whatever the key or cookie", () => {
    expect(decideLabAccess({ env: "production", key: "", unlocked: false })).toBe("not_found");
    expect(decideLabAccess({ env: "production", key: "secret", unlocked: true })).toBe("not_found");
    expect(accessStatus("not_found")).toBe(404);
  });

  it("test without a key on the server: locked and cannot be unlocked", () => {
    expect(decideLabAccess({ env: "test", key: "", unlocked: false })).toBe("no_key");
    expect(decideLabAccess({ env: "test", key: "", unlocked: true })).toBe("no_key");
    expect(accessStatus("no_key")).toBe(401);
  });

  it("test with a key: locked until the passcode was typed", () => {
    expect(decideLabAccess({ env: "test", key: "k-123", unlocked: false })).toBe("locked");
    expect(decideLabAccess({ env: "test", key: "k-123", unlocked: true })).toBe("open");
    expect(accessStatus("locked")).toBe(401);
  });

  it("development: open without a key, passcode only when a key is set", () => {
    expect(decideLabAccess({ env: "development", key: "", unlocked: false })).toBe("open");
    expect(decideLabAccess({ env: "development", key: "dev-key", unlocked: false })).toBe("locked");
    expect(decideLabAccess({ env: "development", key: "dev-key", unlocked: true })).toBe("open");
  });

  it("labKeyRequired follows the same rule", () => {
    expect(labKeyRequired("test", "")).toBe(true);
    expect(labKeyRequired("development", "")).toBe(false);
    expect(labKeyRequired("development", "x")).toBe(true);
    expect(labKeyRequired("production", "x")).toBe(false);
  });
});

describe("keysMatch (constant time)", () => {
  it("accepts only the exact key", () => {
    expect(keysMatch("open-sesame", "open-sesame")).toBe(true);
    expect(keysMatch("open-sesamE", "open-sesame")).toBe(false);
    expect(keysMatch("open", "open-sesame")).toBe(false);
    expect(keysMatch("open-sesame-and-more", "open-sesame")).toBe(false);
    expect(keysMatch("", "open-sesame")).toBe(false);
  });

  it("an empty configured key never matches, not even an empty passcode", () => {
    expect(keysMatch("", "")).toBe(false);
    expect(keysMatch("anything", "")).toBe(false);
  });

  it("always compares two equal-length digests with timingSafeEqual (no early exit on length)", () => {
    const spy = vi.mocked(timingSafeEqual);
    spy.mockClear();
    keysMatch("a", "a much longer configured key");
    keysMatch("same", "same");
    expect(spy).toHaveBeenCalledTimes(2);
    for (const [a, b] of spy.mock.calls) {
      expect((a as Buffer).length).toBe(32);
      expect((b as Buffer).length).toBe(32);
    }
  });
});

describe("labCookieValid", () => {
  const now = Date.UTC(2026, 10, 28, 12, 0, 0);
  const cookie = { v: 1 as const, kf: keyFingerprint("k-123"), at: now - 60_000 };

  it("valid for the same key within the lifetime", () => {
    expect(labCookieValid(cookie, "k-123", now)).toBe(true);
  });

  it("a changed key, an old cookie or a broken one is not valid", () => {
    expect(labCookieValid(cookie, "k-456", now)).toBe(false);
    expect(labCookieValid({ ...cookie, at: now - LAB_COOKIE_HOURS * 3_600_000 - 1 }, "k-123", now)).toBe(false);
    expect(labCookieValid({ ...cookie, at: now + 60_000 }, "k-123", now)).toBe(false);
    expect(labCookieValid(null, "k-123", now)).toBe(false);
    expect(labCookieValid(cookie, "", now)).toBe(false);
  });

  it("the fingerprint never contains the key itself", () => {
    expect(keyFingerprint("k-123")).not.toContain("k-123");
    expect(keyFingerprint("k-123")).toHaveLength(16);
  });
});
