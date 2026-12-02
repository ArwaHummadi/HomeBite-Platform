"use server";
// «تحديث البيانات وإعادة الإرسال»: a rejected cook corrects the registration and sends it again.
// Same checks as the registration; the permit is optional here (the old one stays).
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { zodFields, type FormState } from "@/components/auth/formState";
import { COOK_PROFILE_LIMITS, isHttpUrl } from "@/domain/limits";
import { checkUpload, idSchema, latSchema, lngSchema, nameSchema, phoneSchema } from "@/lib/validation";
import { requireCook } from "@/server/auth";
import { flashNotice } from "@/server/notice";
import { resubmitCookRegistration } from "@/server/services/cook-resubmit";
import { serviceFormState, str } from "../../_shared/actions";

const schema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  phone: phoneSchema,
  kitchenName: z.string().trim().min(COOK_PROFILE_LIMITS.kitchenNameMin).max(COOK_PROFILE_LIMITS.kitchenNameMax),
  bio: z.string().trim().min(COOK_PROFILE_LIMITS.bioMin).max(COOK_PROFILE_LIMITS.bioMax),
  cityId: idSchema,
  district: z.string().trim().min(COOK_PROFILE_LIMITS.districtMin).max(COOK_PROFILE_LIMITS.districtMax),
  latitude: z.preprocess((v) => (v === "" ? undefined : v), latSchema),
  longitude: z.preprocess((v) => (v === "" ? undefined : v), lngSchema),
  mapsLink: z.string().trim().max(COOK_PROFILE_LIMITS.mapsLinkMax).optional(),
});

export async function resubmitCookAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireCook("/cook/pending");
  const parsed = schema.safeParse({
    firstName: str(fd, "firstName"),
    lastName: str(fd, "lastName"),
    phone: str(fd, "phone"),
    kitchenName: str(fd, "kitchenName"),
    bio: str(fd, "bio"),
    cityId: str(fd, "cityId"),
    district: str(fd, "district"),
    latitude: str(fd, "latitude"),
    longitude: str(fd, "longitude"),
    mapsLink: str(fd, "maps_link") || undefined,
  });
  const fields: Record<string, string> = parsed.success ? {} : zodFields(parsed.error);
  if (parsed.success && parsed.data.mapsLink && !isHttpUrl(parsed.data.mapsLink)) fields.latitude = "location";
  const permitRaw = fd.get("permit");
  const permit = permitRaw instanceof File && permitRaw.size > 0 ? permitRaw : null;
  if (permit) {
    const problem = await checkUpload(permit, "document");
    if (problem) fields.permit = problem;
  }
  if (!parsed.success || Object.keys(fields).length) return { fields };
  try {
    await resubmitCookRegistration(cook.id, { ...parsed.data, permitFile: permit });
  } catch (e) {
    unstable_rethrow(e);
    return serviceFormState(e);
  }
  await flashNotice("cook.auth.resubmitted");
  revalidatePath("/cook/pending");
  redirect("/cook/pending");
}
