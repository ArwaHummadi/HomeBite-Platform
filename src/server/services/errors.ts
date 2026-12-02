// Errors thrown by services. Actions catch them and show t("err.<code>") to the user.
export type ServiceErrorCode =
  | "not_found"
  | "forbidden"
  | "invalid_state"
  | "capacity_full"
  | "cook_closed"
  | "day_closed"
  | "out_of_radius"
  | "lead_time"
  | "cutoff_passed"
  | "no_credit"
  | "meal_unavailable"
  | "quantity_used"
  | "bad_pin"
  | "already_rated"
  | "payment_pending"
  | "amount_exceeds"
  // 2026-12 review: an order that is still running is cancelled first, not refunded
  | "order_running"
  | "offer_taken"
  | "driver_unavailable"
  | "validation"
  // a featured ad of the same cook already covers part of the dates
  | "featured_overlap"
  // Too many requests in a short time (chat)
  | "rate_limited"
  // More portions than the meal has left that day (MEAL.daily_quantity)
  | "daily_quantity"
  // The driver already has the maximum of active deliveries
  | "driver_busy"
  // A package day whose separately paid delivery fee was refunded cannot be a delivery again
  | "day_fee_refunded"
  // The last address cannot be deleted; an address of an active package cannot be deleted; one booking per day
  | "last_address"
  | "address_in_package"
  | "day_booked"
  // A payout above the wallet balance
  | "exceeds_balance"
  // A refund is being processed by another request
  | "refund_busy"
  // the home cook's account is suspended: nothing new is offered, or (with no grace) nothing is served
  | "account_suspended";

export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    public readonly detail?: Record<string, unknown>,
  ) {
    super(code);
    this.name = "ServiceError";
  }
}

export function isServiceError(e: unknown): e is ServiceError {
  return e instanceof ServiceError || (typeof e === "object" && e !== null && (e as { name?: string }).name === "ServiceError");
}

/** Converts an unknown error into a form error code. Unknown errors become "generic" and are logged. */
export function errorCode(e: unknown): string {
  if (isServiceError(e)) return e.code;
  console.error(e);
  return "generic";
}
