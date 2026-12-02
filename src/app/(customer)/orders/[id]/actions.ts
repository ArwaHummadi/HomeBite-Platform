"use server";
// Customer actions on one order: cancel while pending (D2 I.5), switch to self-pickup when no
// driver took it (D2 I.5 "No driver accepts"). Ownership is checked by the service.
import type { ActionResult } from "@/components/customer/ConfirmSheet";
import { requireCustomer } from "@/server/auth";
import { errorCode } from "@/server/services/errors";
import { cancelOrder, switchToPickup } from "@/server/services/orders";

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  const me = await requireCustomer(`/orders/${orderId}`);
  if (!Number.isInteger(orderId) || orderId <= 0) return { error: "not_found" };
  try {
    await cancelOrder(me.id, orderId);
  } catch (e) {
    return { error: errorCode(e) };
  }
  return { ok: true, redirect: `/orders/${orderId}?cancelled=1` };
}

export async function switchToPickupAction(orderId: number): Promise<ActionResult> {
  const me = await requireCustomer(`/orders/${orderId}`);
  if (!Number.isInteger(orderId) || orderId <= 0) return { error: "not_found" };
  try {
    await switchToPickup(me.id, orderId);
  } catch (e) {
    return { error: errorCode(e) };
  }
  return { ok: true };
}
