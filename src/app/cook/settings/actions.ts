"use server";
// Cook settings (D2 "Update Profile", "Manage Kitchen Profile and Location", logo):
// kitchen profile with logo and location, owner data and language, password change.
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { zodFields } from "@/components/auth/formState";
import { setLangCookie } from "@/components/auth/handlers";
import { checkUpload, idSchema, languageSchema, latSchema, lngSchema, nameSchema, passwordSchema, phoneSchema } from "@/lib/validation";
import { requireApprovedCook } from "@/server/auth";
import * as accounts from "@/server/services/accounts";
import { file, refreshCook, serviceFormState, str } from "../_shared/actions";

const kitchenForm = z.object({
  kitchenName: z.string().trim().min(2).max(100),
  bio: z.string().trim().min(1).max(1000),
  cityId: idSchema,
  district: z.string().trim().min(2).max(100),
  latitude: z.preprocess((v) => (v === "" ? undefined : v), latSchema),
  longitude: z.preprocess((v) => (v === "" ? undefined : v), lngSchema),
  mapsLink: z.string().trim().max(500).optional(),
});

export async function saveKitchenAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const parsed = kitchenForm.safeParse({ kitchenName: str(fd, "kitchenName"), bio: str(fd, "bio"), cityId: str(fd, "cityId"), district: str(fd, "district"), latitude: str(fd, "latitude"), longitude: str(fd, "longitude"), mapsLink: str(fd, "maps_link") || undefined });
  const fields = parsed.success ? {} : zodFields(parsed.error);
  const logo = file(fd, "logo");
  const logoProblem = logo ? await checkUpload(logo, "image") : null; // real type and size
  if (logoProblem) fields.logo = logoProblem;
  if (!parsed.success || Object.keys(fields).length) return { fields };
  const d = parsed.data;
  try {
    await accounts.updateCookProfile(cook.id, { kitchenName: d.kitchenName, bio: d.bio, cityId: d.cityId, district: d.district, latitude: d.latitude, longitude: d.longitude, mapsLink: d.mapsLink || undefined, logoFile: logo });
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "saved" };
}

const ownerForm = z.object({ firstName: nameSchema, lastName: nameSchema, phone: phoneSchema, preferredLanguage: languageSchema });

export async function saveOwnerAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const parsed = ownerForm.safeParse({ firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), phone: str(fd, "phone"), preferredLanguage: str(fd, "preferredLanguage") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  try {
    await accounts.updateCookProfile(cook.id, parsed.data);
  } catch (e) {
    return serviceFormState(e);
  }
  await setLangCookie(parsed.data.preferredLanguage); // the interface follows the account language (D2 NFR 4)
  refreshCook();
  return { ok: "saved" };
}

const passwordForm = z
  .object({ current: z.string().min(1), next: passwordSchema, confirm: z.string() })
  .refine((d) => d.next === d.confirm, { path: ["confirm"], message: "match" });

export async function changePasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const parsed = passwordForm.safeParse({ current: str(fd, "current"), next: str(fd, "next"), confirm: str(fd, "confirm") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  try {
    await accounts.changePassword("cook", cook.id, parsed.data.current, parsed.data.next);
  } catch (e) {
    return serviceFormState(e);
  }
  return { ok: "passwordChanged" };
}
