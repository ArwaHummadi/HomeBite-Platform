"use server";
// Rate the cook and the driver of a delivered order, once each (D2 I.9, rule 25).
import { z } from "zod";
import { redirect } from "next/navigation";
import { zodFields, type FormState } from "@/components/auth/formState";
import { starsSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { errorCode } from "@/server/services/errors";
import { rateOrder } from "@/server/services/ratings";

const opt = (s: z.ZodTypeAny) => z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : v), s.optional());
const schema = z.object({
  cookStars: opt(starsSchema),
  cookComment: z.string().trim().max(500).optional(),
  driverStars: opt(starsSchema),
  driverComment: z.string().trim().max(500).optional(),
});

export async function rateAction(orderId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer(`/orders/${orderId}/rate`);
  if (!Number.isInteger(orderId) || orderId <= 0) return { error: "not_found" };
  const parsed = schema.safeParse({
    cookStars: formData.get("cookStars"),
    cookComment: formData.get("cookComment") ?? undefined,
    driverStars: formData.get("driverStars"),
    driverComment: formData.get("driverComment") ?? undefined,
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  if (d.cookStars === undefined && d.driverStars === undefined) return { error: "required" }; // the page maps "required" to "choose the stars"
  try {
    await rateOrder(me.id, orderId, { cookStars: d.cookStars, cookComment: d.cookComment, driverStars: d.driverStars, driverComment: d.driverComment });
  } catch (e) {
    return { error: errorCode(e) };
  }
  redirect(`/orders/${orderId}/rate?done=1`);
}
