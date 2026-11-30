// Delivery fee: base fee up to the base distance; beyond it, base fee plus
// ceil(extra km) x extra fee per km; the result is rounded up to 0.50 SAR.
import { roundToHalf, round2 } from "@/lib/money";
import { num, type SettingsMap } from "./settings";

export interface FeeInputs {
  baseFee: number;
  baseDistanceKm: number;
  extraPerKm: number;
}

export function feeInputs(settings: SettingsMap): FeeInputs {
  return {
    baseFee: num(settings, "delivery_base_fee_sar"),
    baseDistanceKm: num(settings, "delivery_base_distance_km"),
    extraPerKm: num(settings, "delivery_extra_fee_per_km_sar"),
  };
}

export function deliveryFee(distanceKm: number, f: FeeInputs): number {
  if (distanceKm <= f.baseDistanceKm) return round2(f.baseFee);
  const extraKm = Math.ceil(distanceKm - f.baseDistanceKm - 1e-9);
  return roundToHalf(f.baseFee + extraKm * f.extraPerKm);
}

export function deliveryFeeFromSettings(distanceKm: number, settings: SettingsMap): number {
  return deliveryFee(distanceKm, feeInputs(settings));
}
