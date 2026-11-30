// Daily quantity of a meal: an optional limit the cook sets per meal, for one
// business day. null means no limit. Pure rules shared by the cook's menu list and the customer side.

/** Smallest and largest daily quantity the cook can set (technical bounds of the form). */
export const DAILY_QUANTITY_MIN = 1;
export const DAILY_QUANTITY_MAX = 1000;

/**
 * Portions still available today: the daily quantity minus what today's orders already hold
 * (orders that are not cancelled or rejected). null when the meal has no daily limit.
 */
export function portionsLeft(daily: number | null | undefined, orderedToday: number): number | null {
  if (daily === null || daily === undefined) return null;
  return Math.max(0, daily - Math.max(0, orderedToday));
}

// ---- Customer cart: limits of one order ----

/**
 * Technical cap of one meal in one order. It has no business meaning (the cook's daily quantity is
 * the real limit); it keeps the browser cart, the cart cookie and the server quote in step, so a
 * cart can never hold more than the server accepts.
 */
export const MAX_QTY_PER_MEAL_IN_ORDER = 50;

/** Technical cap of different meals in one cart (same reason as above). */
export const MAX_CART_LINES = 30;

/** The menu shows «المتبقي اليوم: n» when a daily quantity is set and fewer portions than this are left. */
export const PORTIONS_LEFT_HINT_BELOW = 10;

/** Highest quantity of one meal the customer may put in one order: the portions left, within the technical cap. */
export function maxOrderable(left: number | null): number {
  return left === null ? MAX_QTY_PER_MEAL_IN_ORDER : Math.min(MAX_QTY_PER_MEAL_IN_ORDER, Math.max(0, left));
}

/** True when the menu should show how many portions are left (a limit is set, some are left, and few). */
export function showPortionsLeft(left: number | null): boolean {
  return left !== null && left > 0 && left < PORTIONS_LEFT_HINT_BELOW;
}

/** Why a quantity cannot be ordered: more than the portions left that day, or more than one order may hold. */
export function quantityProblem(qty: number, left: number | null): "daily_quantity" | "per_order" | null {
  if (left !== null && qty > left) return "daily_quantity";
  if (qty > MAX_QTY_PER_MEAL_IN_ORDER) return "per_order";
  return null;
}

/** A quantity brought inside 0..cap (used when the cart is written, so a stale cart heals itself). */
export function clampQuantity(qty: number, max: number = MAX_QTY_PER_MEAL_IN_ORDER): number {
  if (!Number.isFinite(qty)) return 0;
  return Math.max(0, Math.min(Math.floor(qty), max));
}
