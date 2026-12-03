// Test cards of the built-in payment page and the expiry rule.
import { describe, expect, it } from "vitest";
import { expiryValid, groupCardNumber, TEST_CARDS, testCardOutcome } from "@/domain/test-cards";

/** Luhn check, written again here so the test does not trust the code under test. */
function luhn(n: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = Number(n[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

describe("test cards", () => {
  it("are valid card numbers with one outcome each", () => {
    for (const c of TEST_CARDS) expect(luhn(c.number)).toBe(true);
    expect(new Set(TEST_CARDS.map((c) => c.outcome)).size).toBe(TEST_CARDS.length);
  });

  it("are recognised with or without spaces", () => {
    expect(testCardOutcome("4000 0000 0000 0002")).toBe("declined");
    expect(testCardOutcome("4111111111111111")).toBe("success");
    expect(testCardOutcome("5555 5555 5555 4444")).toBeNull();
  });

  it("group the number by four digits", () => {
    expect(groupCardNumber("4000000000009995")).toBe("4000 0000 0000 9995");
  });
});

describe("expiryValid", () => {
  const now = new Date("2026-11-15T10:00:00Z");
  it("accepts this month and later", () => {
    expect(expiryValid("11 / 26", now)).toBe(true);
    expect(expiryValid("01/27", now)).toBe(true);
  });
  it("refuses past months and impossible months", () => {
    expect(expiryValid("10/26", now)).toBe(false);
    expect(expiryValid("13/27", now)).toBe(false);
    expect(expiryValid("1/27", now)).toBe(false);
  });
});
