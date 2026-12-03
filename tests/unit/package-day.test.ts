// Package day method rules (spec I.6 "Switching one day between delivery and pickup", rule 20).
import { describe, expect, it } from "vitest";
import { canSwitchDay, dayFeeState, deliveryReleasable, packageDayFee, switchEffect, type SwitchInput } from "@/domain/package-day";

describe("dayFeeState", () => {
  it("no separate payment is none", () => {
    expect(dayFeeState(null)).toBe("none");
  });
  it("pending is due, failed is none (the attempt ran out)", () => {
    expect(dayFeeState({ status: "pending", hasRefund: false })).toBe("due");
    expect(dayFeeState({ status: "failed", hasRefund: false })).toBe("none");
  });
  it("paid without a refund is paid; any refund makes it refunded", () => {
    expect(dayFeeState({ status: "paid", hasRefund: false })).toBe("paid");
    expect(dayFeeState({ status: "paid", hasRefund: true })).toBe("refunded");
    expect(dayFeeState({ status: "partially_refunded", hasRefund: true })).toBe("refunded");
    expect(dayFeeState({ status: "refunded", hasRefund: true })).toBe("refunded");
  });
});

describe("packageDayFee", () => {
  it("delivery package, delivery day: the prepaid fee, nothing to pay now", () => {
    expect(packageDayFee({ purchaseMethod: "delivery", dayMethod: "delivery", prepaidFeePerDelivery: 12, feeNow: null })).toEqual({ orderFee: 12, payNow: 0, keptPrepaid: 0 });
  });
  it("delivery package, pickup day: no fee on the order, the prepaid fee is kept", () => {
    expect(packageDayFee({ purchaseMethod: "delivery", dayMethod: "pickup", prepaidFeePerDelivery: 12, feeNow: null })).toEqual({ orderFee: 0, payNow: 0, keptPrepaid: 12 });
  });
  it("pickup package, pickup day: nothing", () => {
    expect(packageDayFee({ purchaseMethod: "pickup", dayMethod: "pickup", prepaidFeePerDelivery: 0, feeNow: 15 })).toEqual({ orderFee: 0, payNow: 0, keptPrepaid: 0 });
  });
  it("pickup package, delivery day: the fee computed now is paid now", () => {
    expect(packageDayFee({ purchaseMethod: "pickup", dayMethod: "delivery", prepaidFeePerDelivery: 0, feeNow: 15.5 })).toEqual({ orderFee: 15.5, payNow: 15.5, keptPrepaid: 0 });
    expect(packageDayFee({ purchaseMethod: "pickup", dayMethod: "delivery", prepaidFeePerDelivery: 0, feeNow: null }).payNow).toBe(0);
  });
});

describe("canSwitchDay", () => {
  // window 13:00 (Riyadh); cut-off 4 hours
  const base: SwitchInput = { status: "preparing", date: "2026-12-10", windowStart: "13:00", cutoffHours: 4, now: new Date("2026-12-10T05:00:00+03:00"), from: "pickup", to: "delivery", feeState: "none" };

  it("allows a switch before the cut-off", () => {
    expect(canSwitchDay(base)).toBeNull();
    expect(canSwitchDay({ ...base, status: "pending" })).toBeNull();
  });
  it("refuses after the cut-off (the same cut-off as a reschedule)", () => {
    expect(canSwitchDay({ ...base, now: new Date("2026-12-10T09:30:00+03:00") })).toBe("cutoff_passed");
    expect(canSwitchDay({ ...base, now: new Date("2026-12-10T09:00:00+03:00") })).toBeNull(); // exactly 4 hours before
  });
  it("refuses once the day is ready, on the way or final", () => {
    for (const status of ["ready", "on_the_way", "delivered", "cancelled", "rejected"]) expect(canSwitchDay({ ...base, status })).toBe("invalid_state");
  });
  it("refuses a switch to the same method", () => {
    expect(canSwitchDay({ ...base, to: "pickup" })).toBe("same_method");
  });
  it("a day with a paid (not refunded) separate fee can go back to delivery", () => {
    expect(canSwitchDay({ ...base, feeState: "paid" })).toBeNull();
  });
  it("a day whose separate fee was refunded cannot go back to delivery", () => {
    expect(canSwitchDay({ ...base, feeState: "refunded" })).toBe("day_fee_refunded");
    expect(canSwitchDay({ ...base, from: "delivery", to: "pickup", feeState: "refunded" })).toBeNull();
  });
});

describe("switchEffect", () => {
  it("delivery package to pickup keeps the prepaid fee", () => {
    expect(switchEffect({ purchaseMethod: "delivery", to: "pickup", feeState: "none", paidAmount: 0, prepaidFeePerDelivery: 12, feeNow: null })).toEqual({ kind: "prepaid_kept", amount: 12 });
  });
  it("delivery package back to delivery is covered by the prepaid fees", () => {
    expect(switchEffect({ purchaseMethod: "delivery", to: "delivery", feeState: "none", paidAmount: 0, prepaidFeePerDelivery: 12, feeNow: 20 })).toEqual({ kind: "prepaid" });
  });
  it("pickup package to delivery pays the fee computed now", () => {
    expect(switchEffect({ purchaseMethod: "pickup", to: "delivery", feeState: "none", paidAmount: 0, prepaidFeePerDelivery: 0, feeNow: 14 })).toEqual({ kind: "pay_now", amount: 14 });
    expect(switchEffect({ purchaseMethod: "pickup", to: "delivery", feeState: "none", paidAmount: 0, prepaidFeePerDelivery: 0, feeNow: 0 })).toEqual({ kind: "none" });
  });
  it("a separately paid fee is kept, not refunded, when the day goes back to pickup", () => {
    expect(switchEffect({ purchaseMethod: "pickup", to: "pickup", feeState: "paid", paidAmount: 14, prepaidFeePerDelivery: 0, feeNow: null })).toEqual({ kind: "paid_kept", amount: 14 });
  });
  it("a paid fee is reused when the day goes back to delivery, with no new charge", () => {
    expect(switchEffect({ purchaseMethod: "pickup", to: "delivery", feeState: "paid", paidAmount: 14, prepaidFeePerDelivery: 0, feeNow: 20 })).toEqual({ kind: "paid_reused", amount: 14 });
  });
  it("an unpaid fee is dropped when the day goes back to pickup", () => {
    expect(switchEffect({ purchaseMethod: "pickup", to: "pickup", feeState: "due", paidAmount: 14, prepaidFeePerDelivery: 0, feeNow: null })).toEqual({ kind: "drop_unpaid" });
    expect(switchEffect({ purchaseMethod: "pickup", to: "pickup", feeState: "none", paidAmount: 0, prepaidFeePerDelivery: 0, feeNow: null })).toEqual({ kind: "none" });
  });
});

describe("deliveryReleasable", () => {
  it("never releases a pickup day", () => {
    expect(deliveryReleasable({ orderType: "package", fulfillmentType: "pickup", paymentStatus: null })).toBe(false);
  });
  it("releases a prepaid package delivery day (no payment of its own)", () => {
    expect(deliveryReleasable({ orderType: "package", fulfillmentType: "delivery", paymentStatus: null })).toBe(true);
  });
  it("releases a switched day only once its fee is paid", () => {
    expect(deliveryReleasable({ orderType: "package", fulfillmentType: "delivery", paymentStatus: "pending" })).toBe(false);
    expect(deliveryReleasable({ orderType: "package", fulfillmentType: "delivery", paymentStatus: "failed" })).toBe(false);
    expect(deliveryReleasable({ orderType: "package", fulfillmentType: "delivery", paymentStatus: "paid" })).toBe(true);
  });
  it("leaves instant and scheduled delivery orders to their own payment rules", () => {
    expect(deliveryReleasable({ orderType: "instant", fulfillmentType: "delivery", paymentStatus: "pending" })).toBe(true);
    expect(deliveryReleasable({ orderType: "scheduled", fulfillmentType: "delivery", paymentStatus: "paid" })).toBe(true);
  });
});
