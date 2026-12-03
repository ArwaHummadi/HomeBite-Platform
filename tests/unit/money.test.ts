// Money helpers: SAR with two decimals.
import { describe, expect, it } from "vitest";
import { fmtAmount, fmtMoney, pct, round2, roundToHalf, toNumber } from "@/lib/money";

describe("round2", () => {
  it("rounds to two decimals and avoids binary artefacts", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(88.4 - 17.68)).toBe(70.72);
    expect(round2(7)).toBe(7);
    expect(round2(-95)).toBe(-95);
  });
});

describe("roundToHalf", () => {
  it("rounds up to the next 0.50", () => {
    expect(roundToHalf(8.2)).toBe(8.5);
    expect(roundToHalf(8.51)).toBe(9);
    expect(roundToHalf(10.6)).toBe(11);
  });

  it("keeps exact halves and whole numbers", () => {
    expect(roundToHalf(8.5)).toBe(8.5);
    expect(roundToHalf(7)).toBe(7);
    expect(roundToHalf(0) === 0).toBe(true); // Math.ceil yields -0 here; numerically it is zero
  });
});

describe("pct", () => {
  it("applies a percentage rate rounded to two decimals", () => {
    expect(pct(88, 20)).toBe(17.6);
    expect(pct(240, 20)).toBe(48);
    expect(pct(0, 20)).toBe(0);
    expect(pct(10, 0)).toBe(0);
    expect(pct(33.33, 20)).toBe(6.67);
  });
});

describe("toNumber / formatting", () => {
  it("converts strings, numbers, Decimal-like objects and nothing", () => {
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined)).toBe(0);
    expect(toNumber("12.5")).toBe(12.5);
    expect(toNumber("abc")).toBe(0);
    expect(toNumber(3)).toBe(3);
    expect(toNumber({ toNumber: () => 42.5 })).toBe(42.5);
  });

  it("formats with two decimals and Western digits", () => {
    expect(fmtAmount(88)).toBe("88.00");
    expect(fmtAmount("7.5")).toBe("7.50");
    expect(fmtAmount({ toNumber: () => 1234.5 })).toBe("1234.50");
    expect(fmtMoney(88, "ar")).toBe("88.00 ر.س");
    expect(fmtMoney(88, "en")).toBe("SAR 88.00");
    expect(fmtMoney(88)).toBe("88.00 ر.س");
  });
});
