"use server";
// Saved addresses (D2 I.3, ADDRESS entity): add, edit, make default and delete (soft delete keeps
// past orders intact). Ownership is checked by the accounts service with the session's customer id.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/components/customer/ConfirmSheet";
import { zodFields, type FormState } from "@/components/auth/formState";
import { idSchema, latSchema, lngSchema } from "@/lib/validation";
import { requireCustomer, safeNextPath } from "@/server/auth";
import { flashNotice } from "@/server/notice";
import { addAddress, deleteAddress, setDefaultAddress, updateAddress } from "@/server/services/accounts";
import { errorCode, isServiceError } from "@/server/services/errors";

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

const schema = z.object({
  label: z.string().trim().min(1).max(40),
  cityId: idSchema,
  district: z.string().trim().min(2).max(80),
  streetDetails: z.string().trim().min(2).max(200),
  latitude: z.preprocess(blankToUndefined, latSchema),
  longitude: z.preprocess(blankToUndefined, lngSchema),
  mapsLink: z.preprocess(blankToUndefined, z.string().trim().url().max(500).optional()),
  isDefault: z.boolean(),
});

/** Creates (addressId null) or updates an address, then returns to `next` (checkout, package purchase, account). */
export async function saveAddressAction(addressId: number | null, next: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer("/account/addresses");
  const parsed = schema.safeParse({
    label: str(formData, "label"),
    cityId: str(formData, "cityId"),
    district: str(formData, "district"),
    streetDetails: str(formData, "streetDetails"),
    latitude: str(formData, "latitude"),
    longitude: str(formData, "longitude"),
    mapsLink: str(formData, "maps_link"),
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  let createdId: number | null = null;
  try {
    if (addressId === null) createdId = (await addAddress(me.id, d)).id;
    else await updateAddress(me.id, addressId, d);
  } catch (e) {
    if (isServiceError(e) && e.code === "validation" && typeof e.detail?.field === "string") return { fields: { [e.detail.field]: "invalid" } };
    return { error: errorCode(e) };
  }
  revalidatePath("/account");
  revalidatePath("/account/addresses");
  await flashNotice("cust.addr.saved"); // toast on the next page
  const back = safeNextPath(next, "/account/addresses");
  // an address added from the checkout is the one the customer wants to use now: select it there
  if (createdId !== null && (back === "/checkout" || back.startsWith("/checkout?"))) redirect(`/checkout?address=${createdId}`);
  redirect(back);
}

export async function deleteAddressAction(addressId: number): Promise<ActionResult> {
  const me = await requireCustomer("/account/addresses");
  if (!idSchema.safeParse(addressId).success) return { error: "not_found" };
  try {
    await deleteAddress(me.id, addressId);
  } catch (e) {
    if (isServiceError(e) && e.code === "address_in_package") return { error: e.code, vars: { package: String(e.detail?.package ?? "") } };
    return { error: errorCode(e) };
  }
  revalidatePath("/account");
  revalidatePath("/account/addresses");
  return { ok: true, redirect: "/account/addresses" };
}

/** Makes an address the default one; the outcome is shown as a toast. */
export async function setDefaultAddressAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer("/account/addresses");
  const id = idSchema.safeParse(formData.get("addressId"));
  if (!id.success) return { error: "not_found" };
  try {
    await setDefaultAddress(me.id, id.data);
  } catch (e) {
    return { error: errorCode(e) };
  }
  revalidatePath("/account");
  revalidatePath("/account/addresses");
  return { ok: "defaultSet" };
}
