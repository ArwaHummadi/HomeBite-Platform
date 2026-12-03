// Delivery fee rule: base fee up to the base distance; beyond it the base fee plus
// one extra fee per started kilometre, rounded up to 0.50 SAR.
import { describe, expect, it } from "vitest";
import { deliveryFee, deliveryFeeFromSettings, feeInputs } from "@/domain/fee";
import { settingDefaults } from "@/domain/settings";

const DEFAULTS = { baseFee: 7, baseDistanceKm: 7, extraPerKm: 1.5 };

describe("deliveryFee", () => {
  it("charges the base fee inside the base distance, including zero and the exact boundary", () => {
    expect(deliveryFee(0, DEFAULTS)).toBe(7);
    expect(deliveryFee(3.4, DEFAULTS)).toBe(7);
    expect(deliveryFee(7, DEFAULTS)).toBe(7);
  });

  it("adds one started kilometre just beyond the boundary", () => {
    expect(deliveryFee(7.01, DEFAULTS)).toBe(8.5);
    expect(deliveryFee(8, DEFAULTS)).toBe(8.5);
  });

  it("rounds the extra distance up to whole kilometres", () => {
    expect(deliveryFee(8.0001, DEFAULTS)).toBe(10);
    expect(deliveryFee(9.2, DEFAULTS)).toBe(11.5);
    expect(deliveryFee(12, DEFAULTS)).toBe(14.5);
  });

  it("rounds the result up to the next 0.50 SAR", () => {
    const f = { baseFee: 7, baseDistanceKm: 7, extraPerKm: 1.2 };
    expect(deliveryFee(8, f)).toBe(8.5); // 8.20 -> 8.50
    expect(deliveryFee(9, f)).toBe(9.5); // 9.40 -> 9.50
    expect(deliveryFee(10, f)).toBe(11); // 10.60 -> 11.00
  });

  it("works with other administrator values", () => {
    const f = { baseFee: 10, baseDistanceKm: 5, extraPerKm: 2 };
    expect(deliveryFee(5, f)).toBe(10);
    expect(deliveryFee(5.5, f)).toBe(12);
    expect(deliveryFee(7, f)).toBe(14);
  });
});

describe("feeInputs / deliveryFeeFromSettings", () => {
  it("reads the three settings and falls back to the defaults", () => {
    expect(feeInputs(settingDefaults())).toEqual(DEFAULTS);
    expect(feeInputs({ delivery_base_fee_sar: "8", delivery_base_distance_km: "5", delivery_extra_fee_per_km_sar: "2" })).toEqual({ baseFee: 8, baseDistanceKm: 5, extraPerKm: 2 });
    expect(feeInputs({})).toEqual(DEFAULTS);
  });

  it("computes the fee from a settings map", () => {
    expect(deliveryFeeFromSettings(1.2, settingDefaults())).toBe(7);
    expect(deliveryFeeFromSettings(9.2, settingDefaults())).toBe(11.5);
    expect(deliveryFeeFromSettings(6, { delivery_base_fee_sar: "8", delivery_base_distance_km: "5", delivery_extra_fee_per_km_sar: "2" })).toBe(10);
  });
});
