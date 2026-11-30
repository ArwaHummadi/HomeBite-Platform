// Shared authentication handlers called by the four portals' Server Actions (login, forgot, reset,
// logout, registration). They validate with Zod, call src/server/auth.ts or the accounts service,
// and return FormState codes; successful steps redirect.
import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { HOME_PATH, LOGIN_PATH, login, logout, requestPasswordReset, resetPassword, safeNextPath } from "@/server/auth";
import { createSession, type Portal } from "@/server/session";
import { prisma } from "@/server/db";
import { getLocale } from "@/i18n/server";
import { LOCALE_COOKIE } from "@/i18n/config";
import { checkUpload, emailSchema, idSchema, languageSchema, latSchema, lngSchema, nameSchema, passwordSchema, phoneSchema } from "@/lib/validation";
import { COOK_PROFILE_LIMITS, isHttpUrl } from "@/domain/limits";
import { ALLERGIES } from "@/domain/lists";
import { checkVehicleFields } from "@/domain/vehicle";
import { plateTaken } from "@/server/services/vehicles";
import { registerCook, registerCustomer, registerDriver } from "@/server/services/accounts";
import { errorCode, isServiceError } from "@/server/services/errors";
import { registerLimit } from "@/server/rate-limit";
import { zodFields, type FormState } from "./formState";

const YEAR = 60 * 60 * 24 * 365;

/** Interface language follows the account at login (D2 NFR 4). */
export async function setLangCookie(lang: "ar" | "en"): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, lang, { path: "/", maxAge: YEAR, sameSite: "lax" });
}

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

// ---------------------------------------------------------------- login / logout

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  remember: z.boolean(),
  next: z.string().optional(),
});

export async function handleLogin(portal: Portal, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: str(formData, "email"),
    password: str(formData, "password"),
    remember: formData.get("remember") === "on",
    next: str(formData, "next") || undefined,
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const r = await login(portal, parsed.data.email, parsed.data.password, parsed.data.remember);
  if (!r.ok) return { error: r.error, vars: r.minutes ? { minutes: r.minutes } : undefined };
  await setLangCookie(r.preferredLanguage);
  // Cooks and drivers that are not approved yet land on their pending page (D3 09 / 13 notes).
  if (portal === "cook" || portal === "driver") {
    const status = await approvalOf(portal, r.id);
    if (status !== "approved") redirect(`/${portal}/pending`);
  }
  redirect(safeNextPath(parsed.data.next, HOME_PATH[portal]));
}

async function approvalOf(portal: "cook" | "driver", id: number): Promise<string | null> {
  const row = portal === "cook" ? await prisma.homeCook.findUnique({ where: { id }, select: { approvalStatus: true } }) : await prisma.driver.findUnique({ where: { id }, select: { approvalStatus: true } });
  return row?.approvalStatus ?? null;
}

export async function handleLogout(portal: Portal): Promise<never> {
  await logout(portal);
  redirect(portal === "customer" ? "/" : LOGIN_PATH[portal]);
}

// ---------------------------------------------------------------- password reset

export async function handleForgot(portal: Portal, formData: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(str(formData, "email"));
  if (!email.success) return { fields: { email: "email" } };
  const sent = await requestPasswordReset(portal, email.data, await getLocale());
  if (!sent.ok) return { error: "rate_limited", vars: { minutes: sent.minutes } };
  return { ok: "sent" }; // same answer whether or not the e-mail exists
}

const resetSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "match" });

export async function handleReset(portal: Portal, token: string, formData: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse({ password: str(formData, "password"), confirm: str(formData, "confirm") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const ok = await resetPassword(portal, token, parsed.data.password);
  return ok ? { ok: "done" } : { error: "reset_invalid" };
}

// ---------------------------------------------------------------- registration

const personSchema = {
  firstName: nameSchema,
  lastName: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  confirm: z.string(),
  preferredLanguage: languageSchema,
};
const matchPasswords: { path: (string | number)[]; message: string } = { path: ["confirm"], message: "match" };

/** Maps a ServiceError of the accounts service to form codes (taken e-mail etc.). */
function serviceFields(e: unknown): FormState {
  if (isServiceError(e) && e.code === "validation") {
    const field = typeof e.detail?.field === "string" ? e.detail.field : null;
    const code = typeof e.detail?.code === "string" ? e.detail.code : "invalid";
    return field ? { fields: { [field]: code } } : { error: "validation" };
  }
  return { error: errorCode(e) };
}

const customerSchema = z
  .object({
    ...personSchema,
    allergies: z.array(z.string()).transform((a) => a.filter((k) => ALLERGIES.some((x) => x.key === k))),
    dietaryNotes: z.string().trim().max(500).optional(),
    next: z.string().optional(),
  })
  .refine((d) => d.password === d.confirm, matchPasswords);

export async function handleRegisterCustomer(formData: FormData): Promise<FormState> {
  const parsed = customerSchema.safeParse({
    firstName: str(formData, "firstName"),
    lastName: str(formData, "lastName"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    password: str(formData, "password"),
    confirm: str(formData, "confirm"),
    preferredLanguage: str(formData, "preferredLanguage"),
    allergies: formData.getAll("allergies").filter((v): v is string => typeof v === "string"),
    dietaryNotes: str(formData, "dietaryNotes") || undefined,
    next: str(formData, "next") || undefined,
  });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  const limited = await registerLimit("customer");
  if (limited) return limited;
  let id: number;
  try {
    ({ id } = await registerCustomer({ firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone, password: d.password, preferredLanguage: d.preferredLanguage, allergies: d.allergies, dietaryNotes: d.dietaryNotes }));
  } catch (e) {
    return serviceFields(e);
  }
  await createSession("customer", id, false);
  await setLangCookie(d.preferredLanguage);
  redirect(safeNextPath(d.next, HOME_PATH.customer));
}

const cookSchema = z
  .object({
    ...personSchema,
    kitchenName: z.string().trim().min(COOK_PROFILE_LIMITS.kitchenNameMin).max(COOK_PROFILE_LIMITS.kitchenNameMax),
    bio: z.string().trim().min(COOK_PROFILE_LIMITS.bioMin).max(COOK_PROFILE_LIMITS.bioMax),
    cityId: idSchema,
    district: z.string().trim().min(COOK_PROFILE_LIMITS.districtMin).max(COOK_PROFILE_LIMITS.districtMax),
    latitude: z.preprocess((v) => (v === "" ? undefined : v), latSchema),
    longitude: z.preprocess((v) => (v === "" ? undefined : v), lngSchema),
    mapsLink: z.string().trim().max(COOK_PROFILE_LIMITS.mapsLinkMax).optional(),
  })
  .refine((d) => d.password === d.confirm, matchPasswords);

export async function handleRegisterCook(formData: FormData): Promise<FormState> {
  const parsed = cookSchema.safeParse({
    firstName: str(formData, "firstName"),
    lastName: str(formData, "lastName"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    password: str(formData, "password"),
    confirm: str(formData, "confirm"),
    preferredLanguage: str(formData, "preferredLanguage"),
    kitchenName: str(formData, "kitchenName"),
    bio: str(formData, "bio"),
    cityId: str(formData, "cityId"),
    district: str(formData, "district"),
    latitude: str(formData, "latitude"),
    longitude: str(formData, "longitude"),
    mapsLink: str(formData, "maps_link") || undefined,
  });
  const fields = parsed.success ? {} : zodFields(parsed.error);
  // the pin link must be a web address; a wrong one asks for the location again
  if (parsed.success && parsed.data.mapsLink && !isHttpUrl(parsed.data.mapsLink)) fields.latitude = "location";
  const permit = formData.get("permit");
  const permitProblem = await checkUpload(permit instanceof File ? permit : null, "document"); // D3 3.1 document rule, real type
  if (permitProblem) fields.permit = permitProblem;
  if (!parsed.success || Object.keys(fields).length) return { fields };
  const d = parsed.data;
  const limited = await registerLimit("cook");
  if (limited) return limited;
  let id: number;
  try {
    ({ id } = await registerCook({
      firstName: d.firstName,
      lastName: d.lastName,
      email: d.email,
      phone: d.phone,
      password: d.password,
      preferredLanguage: d.preferredLanguage,
      kitchenName: d.kitchenName,
      bio: d.bio,
      cityId: d.cityId,
      district: d.district,
      latitude: d.latitude,
      longitude: d.longitude,
      mapsLink: d.mapsLink || `https://www.google.com/maps?q=${d.latitude},${d.longitude}`,
      permitFile: permit as File,
    }));
  } catch (e) {
    return serviceFields(e);
  }
  await createSession("cook", id, false);
  await setLangCookie(d.preferredLanguage);
  redirect("/cook/pending");
}

// The vehicle and the Saudi plate are checked by checkVehicleFields
const driverSchema = z
  .object({
    ...personSchema,
  })
  .refine((d) => d.password === d.confirm, matchPasswords);

export async function handleRegisterDriver(formData: FormData): Promise<FormState> {
  const parsed = driverSchema.safeParse({
    firstName: str(formData, "firstName"),
    lastName: str(formData, "lastName"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    password: str(formData, "password"),
    confirm: str(formData, "confirm"),
    preferredLanguage: str(formData, "preferredLanguage"),
  });
  const fields = parsed.success ? {} : zodFields(parsed.error);
  const vehicle = checkVehicleFields((name) => str(formData, name));
  if (!vehicle.ok) Object.assign(fields, vehicle.fields);
  else if (await plateTaken(vehicle.plateNumber)) fields.plateDigits = "plate_taken";
  const docs = { idFile: formData.get("idFile"), licenseFile: formData.get("licenseFile"), registrationFile: formData.get("registrationFile") };
  for (const [name, f] of Object.entries(docs)) {
    const problem = await checkUpload(f instanceof File ? f : null, "document"); // real type and size
    if (problem) fields[name] = problem;
  }
  if (!parsed.success || !vehicle.ok || Object.keys(fields).length) return { fields };
  const d = parsed.data;
  const limited = await registerLimit("driver");
  if (limited) return limited;
  let id: number;
  try {
    ({ id } = await registerDriver({
      firstName: d.firstName,
      lastName: d.lastName,
      email: d.email,
      phone: d.phone,
      password: d.password,
      preferredLanguage: d.preferredLanguage,
      vehicleType: vehicle.vehicleType,
      plateNumber: vehicle.plateNumber,
      idFile: docs.idFile as File,
      licenseFile: docs.licenseFile as File,
      registrationFile: docs.registrationFile as File,
    }));
  } catch (e) {
    return serviceFields(e);
  }
  await createSession("driver", id, false);
  await setLangCookie(d.preferredLanguage);
  redirect("/driver/pending");
}
