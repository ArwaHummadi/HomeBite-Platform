// Limits of one order: portions left today, the per-order cap, the menu hint.
import { describe, expect, it } from "vitest";
import { clampQuantity, MAX_CART_LINES, MAX_QTY_PER_MEAL_IN_ORDER, maxOrderable, PORTIONS_LEFT_HINT_BELOW, quantityProblem, showPortionsLeft } from "@/domain/daily-quantity";

describe("maxOrderable", () => {
  it("is the technical cap without a daily quantity", () => {
    expect(maxOrderable(null)).toBe(MAX_QTY_PER_MEAL_IN_ORDER);
  });
  it("is the portions left when fewer than the cap", () => {
    expect(maxOrderable(4)).toBe(4);
    expect(maxOrderable(0)).toBe(0);
  });
  it("never goes above the cap", () => {
    expect(maxOrderable(MAX_QTY_PER_MEAL_IN_ORDER + 100)).toBe(MAX_QTY_PER_MEAL_IN_ORDER);
  });
});

describe("quantityProblem", () => {
  it("accepts a quantity within the portions left", () => {
    expect(quantityProblem(3, 3)).toBeNull();
    expect(quantityProblem(3, null)).toBeNull();
  });
  it("refuses more than the portions left", () => {
    expect(quantityProblem(4, 3)).toBe("daily_quantity");
    expect(quantityProblem(1, 0)).toBe("daily_quantity");
  });
  it("refuses more than the per-order cap", () => {
    expect(quantityProblem(MAX_QTY_PER_MEAL_IN_ORDER + 1, null)).toBe("per_order");
  });
});

describe("showPortionsLeft", () => {
  it("shows only when a limit is set and few portions are left", () => {
    expect(showPortionsLeft(null)).toBe(false);
    expect(showPortionsLeft(0)).toBe(false);
    expect(showPortionsLeft(PORTIONS_LEFT_HINT_BELOW - 1)).toBe(true);
    expect(showPortionsLeft(PORTIONS_LEFT_HINT_BELOW)).toBe(false);
  });
});

describe("clampQuantity", () => {
  it("brings a quantity inside 0..cap", () => {
    expect(clampQuantity(57)).toBe(MAX_QTY_PER_MEAL_IN_ORDER);
    expect(clampQuantity(-2)).toBe(0);
    expect(clampQuantity(2.7)).toBe(2);
    expect(clampQuantity(Number.NaN)).toBe(0);
    expect(clampQuantity(9, 4)).toBe(4);
  });
  it("has sane technical limits", () => {
    expect(MAX_QTY_PER_MEAL_IN_ORDER).toBeGreaterThan(0);
    expect(MAX_CART_LINES).toBeGreaterThan(0);
  });
});
