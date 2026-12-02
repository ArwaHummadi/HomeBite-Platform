"use server";
// Buy a package (D2 I.6 "Buying a package"): the packages service re-quotes, creates the pending
// purchase and its card payment in one transaction and returns the payment page; after payment the
// pay page comes back to /packages/<purchaseId>.
import { z } from "zod";
import { redirect } from "next/navigation";
import { zodFields, type FormState } from "@/components/auth/formState";
import { idSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { errorCode } from "@/server/services/errors";
import { buyPackage } from "@/server/services/packages";

const schema = z.object({
  packageId: idSchema,
  fulfillment: z.enum(["delivery", "pickup"]),
  addressId: z.preprocess((v) => (v === "" || v === null ? undefined : v), idSchema.optional()),
});

export async function buyPackageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse({ packageId: formData.get("packageId"), fulfillment: formData.get("fulfillment"), addressId: formData.get("addressId") });
  const me = await requireCustomer(parsed.success ? `/packages/buy/${parsed.data.packageId}` : "/packages");
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  if (d.fulfillment === "delivery" && !d.addressId) return { error: "validation", fields: { addressId: "required" } };
  let url: string;
  try {
    const r = await buyPackage(me.id, d.packageId, d.fulfillment, d.fulfillment === "delivery" ? d.addressId : null);
    url = r.redirectUrl;
  } catch (e) {
    return { error: errorCode(e) };
  }
  redirect(url);
}
