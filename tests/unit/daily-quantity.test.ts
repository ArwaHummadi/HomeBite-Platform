// Daily quantity of a meal.
import { describe, expect, it } from "vitest";
import { DAILY_QUANTITY_MAX, DAILY_QUANTITY_MIN, portionsLeft } from "@/domain/daily-quantity";

describe("portionsLeft", () => {
  it("is null without a daily limit", () => {
    expect(portionsLeft(null, 5)).toBeNull();
    expect(portionsLeft(undefined, 0)).toBeNull();
  });

  it("subtracts today's ordered portions", () => {
    expect(portionsLeft(20, 6)).toBe(14);
    expect(portionsLeft(20, 0)).toBe(20);
  });

  it("never goes below zero", () => {
    expect(portionsLeft(10, 10)).toBe(0);
    expect(portionsLeft(10, 14)).toBe(0);
  });

  it("has sane bounds", () => {
    expect(DAILY_QUANTITY_MIN).toBeGreaterThanOrEqual(1);
    expect(DAILY_QUANTITY_MAX).toBeGreaterThan(DAILY_QUANTITY_MIN);
  });
});
