"use server";
// Driver account actions (D2 use case "Update Profile"; password change per D3 3.1). The vehicle and
// the plate are not part of the profile form any more: they are locked after approval and changed by
// the administrator only.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { zodFields, type FormState } from "@/components/auth/formState";
import { setLangCookie } from "@/components/auth/handlers";
import { languageSchema, nameSchema, passwordSchema, phoneSchema } from "@/lib/validation";
import { requireApprovedDriver } from "@/server/auth";
import { accounts } from "@/server/services";
import { errorCode, isServiceError } from "@/server/services/errors";

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

const profileSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  phone: phoneSchema,
  preferredLanguage: languageSchema,
});

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireApprovedDriver();
  const parsed = profileSchema.safeParse({
    firstName: str(formData, "firstName"),
    lastName: str(formData, "lastName"),
    phone: str(formData, "phone"),
    preferredLanguage: str(formData, "preferredLanguage"),
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  try {
    await accounts.updateDriverProfile(driver.id, parsed.data);
  } catch (e) {
    return { error: errorCode(e) };
  }
  if (parsed.data.preferredLanguage !== driver.preferredLanguage) await setLangCookie(parsed.data.preferredLanguage); // D2 NFR 4
  revalidatePath("/driver/account");
  return { ok: "saved" };
}

const passwordFormSchema = z
  .object({ current: z.string().min(1), password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "match" });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireApprovedDriver();
  const parsed = passwordFormSchema.safeParse({ current: str(formData, "current"), password: str(formData, "password"), confirm: str(formData, "confirm") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  try {
    await accounts.changePassword("driver", driver.id, parsed.data.current, parsed.data.password);
  } catch (e) {
    if (isServiceError(e) && e.code === "validation") {
      const field = e.detail?.field === "next" ? "password" : typeof e.detail?.field === "string" ? e.detail.field : "current";
      const code = typeof e.detail?.code === "string" ? e.detail.code : "invalid";
      return { fields: { [field]: code } };
    }
    return { error: errorCode(e) };
  }
  return { ok: "passwordChanged" };
}
