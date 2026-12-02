// How one booked day of a package is received (spec I.6 "Switching one day between delivery and
// pickup", business rule 20). A package is bought all-delivery or all-pickup;
// every booked day starts with that method and may switch until the package change cut-off (the
// same cut-off as a reschedule). Pure rules only: the packages service applies them, and the
// calendar uses the same functions to explain the effect before the customer confirms.
//
// The money of a day:
// - delivery package, day by delivery: the fee was prepaid with the package (no payment of its own);
// - delivery package, day by pickup: the prepaid fee stays with the platform and is not refunded;
// - pickup package, day by delivery: the day's fee is computed now and paid by card through one
//   PAYMENT linked to that package order (the rule 20 exception); drivers see the day only once paid;
// - a fee paid separately is NOT refunded when the day is switched back to pickup (the customer
//   chose delivery and pays up front, even if pickup is chosen later); it stays paid and linked to the
//   order, and switching the day back to delivery reuses it with no new charge. It is refunded only
//   when the day is cancelled before the cut-off or rejected by the cook (-6).
import { canChangeBooking } from "./packages";

export type DayMethod = "delivery" | "pickup";

/**
 * State of the separate payment of one day's delivery fee:
 * none = no separate payment (or an unpaid attempt that ran out), due = waiting for the card payment,
 * paid = paid and not refunded, refunded = a refund was requested or done (it cannot be paid again).
 */
export type DayFeeState = "none" | "due" | "paid" | "refunded";

export interface DayPaymentFacts {
  status: "pending" | "paid" | "failed" | "partially_refunded" | "refunded";
  /** a refund of this payment is pending or succeeded */
  hasRefund: boolean;
}

export function dayFeeState(payment: DayPaymentFacts | null): DayFeeState {
  if (!payment) return "none";
  if (payment.status === "pending") return "due";
  if (payment.status === "failed") return "none";
  if (payment.status === "paid" && !payment.hasRefund) return "paid";
  return "refunded";
}

export interface DayFeeInput {
  purchaseMethod: DayMethod;
  dayMethod: DayMethod;
  /** fee per delivery frozen on the purchase (0 for a pickup purchase) */
  prepaidFeePerDelivery: number;
  /** fee of this day computed now from the distance (pickup purchase booking a delivery day) */
  feeNow: number | null;
}

export interface DayFee {
  /** the order's delivery_fee (the driver's credit is computed from it) */
  orderFee: number;
  /** amount to pay now by card for this day (0 = nothing to pay) */
  payNow: number;
  /** prepaid fee that stays with the platform because the day is a pickup */
  keptPrepaid: number;
}

/** The fee columns of one package day for a method. */
export function packageDayFee(i: DayFeeInput): DayFee {
  if (i.dayMethod === "pickup") return { orderFee: 0, payNow: 0, keptPrepaid: i.purchaseMethod === "delivery" ? i.prepaidFeePerDelivery : 0 };
  if (i.purchaseMethod === "delivery") return { orderFee: i.prepaidFeePerDelivery, payNow: 0, keptPrepaid: 0 };
  const fee = Math.max(0, i.feeNow ?? 0);
  return { orderFee: fee, payNow: fee, keptPrepaid: 0 };
}

/** Why a booked day may not switch now; null = it may. */
export type SwitchProblem = "invalid_state" | "cutoff_passed" | "same_method" | "day_fee_refunded";

export interface SwitchInput {
  status: string;
  date: string;
  windowStart: string;
  cutoffHours: number;
  now: Date;
  from: DayMethod;
  to: DayMethod;
  feeState: DayFeeState;
}

/**
 * A booked day switches only while it is still waiting or being prepared, and only until the
 * package change cut-off before its window. A day whose separately paid fee was refunded (only an
 * administrator's manual refund can do that now) cannot go back to delivery: an order holds one
 * payment at most, so that day is cancelled and booked again.
 */
export function canSwitchDay(i: SwitchInput): SwitchProblem | null {
  if (i.status !== "pending" && i.status !== "preparing") return "invalid_state";
  if (!canChangeBooking(i.date, i.windowStart, i.cutoffHours, i.now)) return "cutoff_passed";
  if (i.from === i.to) return "same_method";
  if (i.to === "delivery" && i.feeState === "refunded") return "day_fee_refunded";
  return null;
}

/** What a booking or a switch does with the money, shown to the customer before confirming. */
export type SwitchEffect =
  /** pickup package, day by delivery: the fee is paid now by card */
  | { kind: "pay_now"; amount: number }
  /** delivery package, day by delivery: covered by the prepaid fees */
  | { kind: "prepaid" }
  /** delivery package, day by pickup: the prepaid fee is not refunded */
  | { kind: "prepaid_kept"; amount: number }
  /** separately paid fee, day back to pickup: the fee stays paid and is not refunded */
  | { kind: "paid_kept"; amount: number }
  /** pickup package, day back to delivery with a fee already paid: that fee is reused, no new charge */
  | { kind: "paid_reused"; amount: number }
  /** fee not paid yet, day back to pickup: the unpaid payment is dropped */
  | { kind: "drop_unpaid" }
  /** nothing changes in money (pickup package, day by pickup; or a fee of 0) */
  | { kind: "none" };

export interface EffectInput {
  purchaseMethod: DayMethod;
  to: DayMethod;
  /** state of the day's separate payment (none for a new booking) */
  feeState: DayFeeState;
  /** amount of the day's separate payment (0 when there is none) */
  paidAmount: number;
  prepaidFeePerDelivery: number;
  /** fee of the day computed now (pickup package switching to delivery) */
  feeNow: number | null;
}

export function switchEffect(i: EffectInput): SwitchEffect {
  if (i.to === "pickup") {
    if (i.purchaseMethod === "delivery") return { kind: "prepaid_kept", amount: i.prepaidFeePerDelivery };
    if (i.feeState === "paid") return { kind: "paid_kept", amount: i.paidAmount };
    if (i.feeState === "due") return { kind: "drop_unpaid" };
    return { kind: "none" };
  }
  if (i.purchaseMethod === "delivery") return { kind: "prepaid" };
  if (i.feeState === "paid") return { kind: "paid_reused", amount: i.paidAmount };
  const fee = packageDayFee({ purchaseMethod: i.purchaseMethod, dayMethod: "delivery", prepaidFeePerDelivery: i.prepaidFeePerDelivery, feeNow: i.feeNow }).payNow;
  return fee > 0 ? { kind: "pay_now", amount: fee } : { kind: "none" };
}

/**
 * Dispatch gate (spec I.6): a delivery day of a package is offered to drivers only when its fee is
 * settled, i.e. it has no separate payment (prepaid with the package) or that payment is paid. A
 * pickup day is never offered. Instant and scheduled orders are not concerned (they are not
 * dispatched before their own payment confirms them).
 */
export function deliveryReleasable(o: { orderType: string; fulfillmentType: string; paymentStatus: string | null }): boolean {
  if (o.fulfillmentType !== "delivery") return false;
  if (o.orderType !== "package") return true;
  return o.paymentStatus === null || o.paymentStatus === "paid";
}

/** The method a day goes back to when its fee is not paid within the payment time limit. */
export const METHOD_AFTER_UNPAID_FEE: DayMethod = "pickup";
