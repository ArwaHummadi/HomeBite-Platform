"use server";
// Cook transitions of an order (D2 "Accept or Reject Order", "Update Order Status"): accept, reject
// with a reason, ready, and the pickup PIN. The session is re-checked here and the cook id comes
// from it; the services enforce ownership and the allowed state.
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { idSchema } from "@/lib/validation";
import { requireApprovedCook } from "@/server/auth";
import * as orders from "@/server/services/orders";
import { refreshCook, serviceFormState, str } from "../_shared/actions";

const idForm = z.object({ orderId: idSchema });

export async function acceptAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = idForm.safeParse({ orderId: str(fd, "orderId") });
  if (!p.success) return { error: "validation" };
  try {
    await orders.acceptOrder(cook.id, p.data.orderId);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "accepted", vars: { id: p.data.orderId } }; // toast
}

const rejectForm = idForm.extend({ reason: z.string().trim().max(300) });

export async function rejectAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = rejectForm.safeParse({ orderId: str(fd, "orderId"), reason: str(fd, "reason") });
  if (!p.success) return { error: "validation" };
  try {
    await orders.rejectOrder(cook.id, p.data.orderId, p.data.reason);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "rejected", vars: { id: p.data.orderId } };
}

export async function readyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = idForm.safeParse({ orderId: str(fd, "orderId") });
  if (!p.success) return { error: "validation" };
  try {
    await orders.markReady(cook.id, p.data.orderId);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "ready", vars: { id: p.data.orderId } };
}

const pinForm = idForm.extend({ pin: z.string().trim().regex(/^\d{3,8}$/) });

export async function pickupPinAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = pinForm.safeParse({ orderId: str(fd, "orderId"), pin: str(fd, "pin") });
  if (!p.success) return { fields: { pin: "required" } };
  try {
    await orders.confirmPickup(cook.id, p.data.orderId, p.data.pin);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "delivered", vars: { id: p.data.orderId } };
}
