"use server";
// Delivery steps of one order (D2 use case "Deliver Order": collected from the cook, then the
// customer's PIN). The service re-checks that the order belongs to the driver of the session.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { toWesternDigits } from "@/lib/digits";
import type { FormState } from "@/components/auth/formState";
import { idSchema } from "@/lib/validation";
import { requireApprovedDriver } from "@/server/auth";
import { orders } from "@/server/services";
import { errorCode } from "@/server/services/errors";

function refresh(orderId: number): void {
  revalidatePath(`/driver/orders/${orderId}`);
  revalidatePath("/driver");
}

/** "استلمت من الأسرة": ready -> on_the_way (D2 I.5 step 10). */
export async function collectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireApprovedDriver();
  const parsed = idSchema.safeParse(formData.get("orderId"));
  if (!parsed.success) return { error: "validation" };
  try {
    await orders.collectOrder(driver.id, parsed.data);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refresh(parsed.data);
  return { ok: "collected" };
}

const deliverSchema = z.object({ orderId: idSchema, pin: z.string().trim().transform(toWesternDigits).pipe(z.string().regex(/^\d{3,8}$/)) });

/** The customer's PIN confirms the delivery (D2 I.5 step 11, D3 3.1 exact match). */
export async function deliverAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireApprovedDriver();
  const parsed = deliverSchema.safeParse({ orderId: formData.get("orderId"), pin: formData.get("pin") });
  if (!parsed.success) return { fields: { pin: "pin" } };
  try {
    await orders.deliverOrder(driver.id, parsed.data.orderId, parsed.data.pin);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refresh(parsed.data.orderId);
  return { ok: "delivered" };
}
