"use server";
// Customer account actions (D2 I.3 "Update Profile": name, phone, language, allergies, dietary
// notes; password change per D3 3.1). The interface language follows the preferred language (NFR 4).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { zodFields, type FormState } from "@/components/auth/formState";
import { setLangCookie } from "@/components/auth/handlers";
import { ALLERGIES } from "@/domain/lists";
import { languageSchema, nameSchema, passwordSchema, phoneSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { changePassword, updateCustomerProfile } from "@/server/services/accounts";
import { errorCode, isServiceError } from "@/server/services/errors";

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

const allergyKeys = ALLERGIES.map((a) => a.key) as [string, ...string[]];

const profileSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  phone: phoneSchema,
  preferredLanguage: languageSchema,
  allergies: z.array(z.enum(allergyKeys)).max(allergyKeys.length),
  dietaryNotes: z.string().trim().max(500),
});

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer("/account");
  const parsed = profileSchema.safeParse({
    firstName: str(formData, "firstName"),
    lastName: str(formData, "lastName"),
    phone: str(formData, "phone"),
    preferredLanguage: str(formData, "preferredLanguage"),
    allergies: Array.from(new Set(formData.getAll("allergies").filter((v): v is string => typeof v === "string"))),
    dietaryNotes: str(formData, "dietaryNotes"),
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  try {
    await updateCustomerProfile(me.id, { firstName: d.firstName, lastName: d.lastName, phone: d.phone, preferredLanguage: d.preferredLanguage, allergies: d.allergies, dietaryNotes: d.dietaryNotes || null });
  } catch (e) {
    return { error: errorCode(e) };
  }
  if (d.preferredLanguage !== me.preferredLanguage) await setLangCookie(d.preferredLanguage); // D2 NFR 4
  revalidatePath("/account");
  return { ok: "saved" };
}

const passwordFormSchema = z
  .object({ current: z.string().min(1), password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "match" });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer("/account");
  const parsed = passwordFormSchema.safeParse({ current: str(formData, "current"), password: str(formData, "password"), confirm: str(formData, "confirm") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  try {
    await changePassword("customer", me.id, parsed.data.current, parsed.data.password);
  } catch (e) {
    if (isServiceError(e) && e.code === "validation") {
      // accounts.changePassword: field "current" code "wrong", or field "next" code "too_small"
      const field = e.detail?.field === "next" ? "password" : "current";
      const code = typeof e.detail?.code === "string" ? e.detail.code : "invalid";
      return { fields: { [field]: code } };
    }
    return { error: errorCode(e) };
  }
  return { ok: "passwordChanged" };
}
