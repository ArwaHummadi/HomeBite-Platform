"use server";
// Package calendar actions (D2 I.6 "Booking days"): book a day (window + meal), move a booking to
// another day/window/meal or cancel it before the cut-off. The packages service re-checks every
// rule (lead time, capacity, daily quantity, weekday, fixed quantity, credit, ownership).
// A day may be received by the other method than the purchase, at booking time or
// later until the cut-off; a delivery day of a pickup package answers with the payment page (payUrl).
import { z } from "zod";
import type { BookingResult } from "@/components/customer/types";
import { dateSchema, hhmmSchema, idSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { errorCode } from "@/server/services/errors";
import { bookDay, cancelBooking, rescheduleBooking, switchPackageDay } from "@/server/services/packages";

const methodSchema = z.enum(["delivery", "pickup"]);
const optionalId = z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : v), idSchema.optional());
const bookSchema = z.object({ purchaseId: idSchema, date: dateSchema, windowStart: hhmmSchema, mealId: idSchema, method: methodSchema, addressId: optionalId });
const moveSchema = z.object({ purchaseId: idSchema, orderId: idSchema, date: dateSchema, windowStart: hhmmSchema, mealId: idSchema });
const cancelSchema = z.object({ purchaseId: idSchema, orderId: idSchema });
const switchSchema = z.object({ purchaseId: idSchema, orderId: idSchema, method: methodSchema, addressId: optionalId });

export async function bookPackageDayAction(purchaseId: number, date: string, windowStart: string, mealId: number, method: "delivery" | "pickup", addressId: number | null): Promise<BookingResult> {
  const me = await requireCustomer(`/packages/${purchaseId}`);
  const parsed = bookSchema.safeParse({ purchaseId, date, windowStart, mealId, method, addressId });
  if (!parsed.success) return { ok: false, error: "validation" };
  const d = parsed.data;
  try {
    const r = await bookDay(me.id, d.purchaseId, d.date, d.windowStart, d.mealId, { method: d.method, addressId: d.addressId ?? null });
    return { ok: true, orderId: r.orderId, payUrl: r.payUrl };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}

export async function reschedulePackageDayAction(purchaseId: number, orderId: number, date: string, windowStart: string, mealId: number): Promise<BookingResult> {
  const me = await requireCustomer(`/packages/${purchaseId}`);
  const parsed = moveSchema.safeParse({ purchaseId, orderId, date, windowStart, mealId });
  if (!parsed.success) return { ok: false, error: "validation" };
  const d = parsed.data;
  try {
    await rescheduleBooking(me.id, d.orderId, d.date, d.windowStart, d.mealId);
    return { ok: true, orderId: d.orderId };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}

export async function cancelPackageDayAction(purchaseId: number, orderId: number): Promise<BookingResult> {
  const me = await requireCustomer(`/packages/${purchaseId}`);
  const parsed = cancelSchema.safeParse({ purchaseId, orderId });
  if (!parsed.success) return { ok: false, error: "validation" };
  try {
    const r = await cancelBooking(me.id, parsed.data.orderId);
    return { ok: true, refund: r.refund };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}

/** One booked day switches between delivery and pickup until the cut-off. */
export async function switchPackageDayAction(purchaseId: number, orderId: number, method: "delivery" | "pickup", addressId: number | null): Promise<BookingResult> {
  const me = await requireCustomer(`/packages/${purchaseId}`);
  const parsed = switchSchema.safeParse({ purchaseId, orderId, method, addressId });
  if (!parsed.success) return { ok: false, error: "validation" };
  const d = parsed.data;
  try {
    const r = await switchPackageDay(me.id, d.orderId, d.method, d.addressId ?? null);
    return { ok: true, orderId: d.orderId, payUrl: r.payUrl };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}
