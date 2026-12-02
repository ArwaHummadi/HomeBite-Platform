"use server";
// «تحديث البيانات وإعادة الإرسال»: a rejected driver corrects the registration and sends it again.
// Same checks as the registration; the documents are optional here.
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { zodFields, type FormState } from "@/components/auth/formState";
import { checkVehicleFields } from "@/domain/vehicle";
import { checkUpload, nameSchema, phoneSchema } from "@/lib/validation";
import { requireDriver } from "@/server/auth";
import { errorCode, isServiceError } from "@/server/services/errors";
import { flashNotice } from "@/server/notice";
import { resubmitDriverRegistration } from "@/server/services/driver-resubmit";

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

const schema = z.object({ firstName: nameSchema, lastName: nameSchema, phone: phoneSchema });

export async function resubmitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireDriver("/driver/pending");
  const parsed = schema.safeParse({ firstName: str(formData, "firstName"), lastName: str(formData, "lastName"), phone: str(formData, "phone") });
  const fields: Record<string, string> = parsed.success ? {} : zodFields(parsed.error);
  const vehicle = checkVehicleFields((name) => str(formData, name));
  if (!vehicle.ok) Object.assign(fields, vehicle.fields);
  const files: Record<"idFile" | "licenseFile" | "registrationFile", File | null> = { idFile: null, licenseFile: null, registrationFile: null };
  for (const name of Object.keys(files) as Array<keyof typeof files>) {
    const f = formData.get(name);
    if (!(f instanceof File) || f.size === 0) continue; // no new document: the old one stays
    const problem = await checkUpload(f, "document");
    if (problem) fields[name] = problem;
    else files[name] = f;
  }
  if (!parsed.success || !vehicle.ok || Object.keys(fields).length) return { fields };
  try {
    await resubmitDriverRegistration(driver.id, { ...parsed.data, vehicleType: vehicle.vehicleType, plateNumber: vehicle.plateNumber, ...files });
  } catch (e) {
    unstable_rethrow(e);
    if (isServiceError(e) && e.code === "validation" && typeof e.detail?.field === "string") return { fields: { [e.detail.field]: typeof e.detail.code === "string" ? e.detail.code : "invalid" } };
    return { error: errorCode(e) };
  }
  await flashNotice("drv.auth.resubmitted");
  revalidatePath("/driver/pending");
  redirect("/driver/pending");
}
