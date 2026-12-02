"use server";
// Home page actions (D2 use cases "Toggle Availability", "Respond to Instant Offer").
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { idSchema } from "@/lib/validation";
import { requireApprovedDriver } from "@/server/auth";
import { dispatch } from "@/server/services";
import { setAvailability } from "@/server/services/availability";
import { errorCode } from "@/server/services/errors";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function setAvailabilityAction(available: unknown): Promise<ActionResult> {
  const driver = await requireApprovedDriver();
  const parsed = z.boolean().safeParse(available);
  if (!parsed.success) return { ok: false, error: "validation" };
  try {
    await setAvailability(driver.id, parsed.data); // switching off withdraws the pending offers
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
  revalidatePath("/driver");
  return { ok: true };
}

const respondSchema = z.object({ offerId: idSchema, accept: z.boolean() });

/** Accept = atomic assignment then the order page; reject = the offer leaves the list. */
export async function respondOfferAction(input: unknown): Promise<ActionResult> {
  const driver = await requireApprovedDriver();
  const parsed = respondSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  let result: { orderId: number; accepted: boolean };
  try {
    result = await dispatch.respondToOffer(driver.id, parsed.data.offerId, parsed.data.accept);
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
  if (result.accepted) redirect(`/driver/orders/${result.orderId}`);
  revalidatePath("/driver");
  return { ok: true };
}
