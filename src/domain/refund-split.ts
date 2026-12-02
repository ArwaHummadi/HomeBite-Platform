// Who bears a refund (2026-12 review): the administrator chooses, when approving, how much of the
// refund is taken back from the home cook and from the driver; the platform bears the remainder.
// A party is never charged more than it was credited for that order or package.

export interface SplitInput {
  /** amount of the refund */
  amount: number;
  /** meals part of the refunded payment (order subtotal or package meals value; 0 when none) */
  mealsValue: number;
  /** delivery part of the refunded payment */
  deliveryValue: number;
  /** the refund is limited to one order item, so it is all meals */
  itemOnly: boolean;
  /** what the cook was credited for this order or package, and what was already taken back */
  cookCredited: number;
  cookCharged: number;
  /** the same for the driver */
  driverCredited: number;
  driverCharged: number;
}

export interface Split {
  cook: number;
  driver: number;
  platform: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The most each party can be charged for this refund. */
export function splitLimits(i: SplitInput): { cookMax: number; driverMax: number } {
  const cap = (credited: number, charged: number) => r2(Math.max(0, Math.min(i.amount, credited - charged)));
  return { cookMax: cap(i.cookCredited, i.cookCharged), driverMax: cap(i.driverCredited, i.driverCharged) };
}

/**
 * The suggested split: each party gives back the share it received of what is refunded. The meals
 * part goes back from the cook in the proportion the cook was credited, the delivery part from the
 * driver the same way, and the platform bears the rest (its commission and its delivery share).
 */
export function suggestSplit(i: SplitInput): Split {
  const { cookMax, driverMax } = splitLimits(i);
  const mealsPart = i.itemOnly ? i.amount : Math.min(i.amount, i.mealsValue);
  const deliveryPart = Math.max(0, Math.min(i.amount - mealsPart, i.deliveryValue));
  const cook = i.mealsValue > 0 ? Math.min(cookMax, r2((mealsPart * i.cookCredited) / i.mealsValue)) : 0;
  const driver = i.deliveryValue > 0 ? Math.min(driverMax, r2((deliveryPart * i.driverCredited) / i.deliveryValue)) : 0;
  return { cook: r2(cook), driver: r2(driver), platform: r2(i.amount - cook - driver) };
}

export type SplitProblem = "cook_exceeds" | "driver_exceeds" | "sum_exceeds" | "negative";

/** Checks the administrator's choice; null when it is acceptable. */
export function splitProblem(i: SplitInput, cook: number, driver: number): SplitProblem | null {
  if (!(cook >= 0) || !(driver >= 0)) return "negative";
  const { cookMax, driverMax } = splitLimits(i);
  if (cook > cookMax + 1e-9) return "cook_exceeds";
  if (driver > driverMax + 1e-9) return "driver_exceeds";
  if (cook + driver > i.amount + 1e-9) return "sum_exceeds";
  return null;
}

/**
 * Suggested refund of a package: the meals value minus the menu value of the meals already
 * consumed, plus the prepaid delivery fees of the deliveries not used. Never below zero and never
 * above what is left to refund on the payment.
 */
export function suggestPackageRefund(p: { mealsAmount: number; consumedValue: number; deliveryFeePerDelivery: number; prepaidDeliveries: number; usedDeliveries: number; remaining: number }): number {
  const meals = Math.max(0, p.mealsAmount - p.consumedValue);
  const delivery = Math.max(0, p.prepaidDeliveries - p.usedDeliveries) * p.deliveryFeePerDelivery;
  return r2(Math.max(0, Math.min(p.remaining, meals + delivery)));
}
