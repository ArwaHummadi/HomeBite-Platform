import { describe, expect, it } from "vitest";
import { splitLimits, splitProblem, suggestPackageRefund, suggestSplit, type SplitInput } from "@/domain/refund-split";

// an order of 100 meals + 20 delivery; the cook was credited 80 (20 commission), the driver 15
const order: SplitInput = { amount: 120, mealsValue: 100, deliveryValue: 20, itemOnly: false, cookCredited: 80, cookCharged: 0, driverCredited: 15, driverCharged: 0 };

describe("refund split", () => {
  it("full refund: each party gives back what it received, the platform bears the rest", () => {
    expect(suggestSplit(order)).toEqual({ cook: 80, driver: 15, platform: 25 });
  });

  it("partial refund goes to the meals first", () => {
    expect(suggestSplit({ ...order, amount: 50 })).toEqual({ cook: 40, driver: 0, platform: 10 });
  });

  it("an item refund is all meals", () => {
    expect(suggestSplit({ ...order, amount: 30, itemOnly: true })).toEqual({ cook: 24, driver: 0, platform: 6 });
  });

  it("nothing credited yet: the platform bears everything", () => {
    expect(suggestSplit({ ...order, cookCredited: 0, driverCredited: 0 })).toEqual({ cook: 0, driver: 0, platform: 120 });
  });

  it("limits take earlier charges into account", () => {
    expect(splitLimits({ ...order, cookCharged: 70 })).toEqual({ cookMax: 10, driverMax: 15 });
    expect(suggestSplit({ ...order, cookCharged: 70 }).cook).toBe(10);
  });

  it("refuses a choice above the limits", () => {
    expect(splitProblem(order, 81, 0)).toBe("cook_exceeds");
    expect(splitProblem(order, 0, 16)).toBe("driver_exceeds");
    expect(splitProblem({ ...order, amount: 50 }, 40, 15)).toBe("sum_exceeds");
    expect(splitProblem(order, -1, 0)).toBe("negative");
    expect(splitProblem(order, 80, 15)).toBeNull();
  });

  it("package refund: meals value minus consumed, plus unused prepaid deliveries", () => {
    expect(suggestPackageRefund({ mealsAmount: 300, consumedValue: 90, deliveryFeePerDelivery: 10, prepaidDeliveries: 10, usedDeliveries: 3, remaining: 400 })).toBe(280);
    expect(suggestPackageRefund({ mealsAmount: 300, consumedValue: 350, deliveryFeePerDelivery: 0, prepaidDeliveries: 0, usedDeliveries: 0, remaining: 400 })).toBe(0);
    expect(suggestPackageRefund({ mealsAmount: 300, consumedValue: 0, deliveryFeePerDelivery: 0, prepaidDeliveries: 0, usedDeliveries: 0, remaining: 120 })).toBe(120);
  });
});
