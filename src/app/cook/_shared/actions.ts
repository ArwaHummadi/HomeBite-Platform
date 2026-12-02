// Helpers shared by the cook portal's Server Actions: form reading, ServiceError -> FormState and
// the revalidation of the portal after a mutation.
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/formState";
import { errorCode, isServiceError } from "@/server/services/errors";

export function str(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
}

export function strs(fd: FormData, name: string): string[] {
  return fd.getAll(name).filter((v): v is string => typeof v === "string");
}

export function file(fd: FormData, name: string): File | null {
  const v = fd.get(name);
  return v instanceof File && v.size > 0 ? v : null;
}

/** Maps a ServiceError to form codes: validation details become field errors, other codes form errors. */
export function serviceFormState(e: unknown): FormState {
  if (isServiceError(e) && e.code === "validation") {
    const field = typeof e.detail?.field === "string" ? e.detail.field : null;
    const code = typeof e.detail?.code === "string" ? e.detail.code : "invalid";
    return field ? { fields: { [field]: code } } : { error: "validation" };
  }
  return { error: errorCode(e) };
}

/** Every cook page is dynamic; after a mutation the whole portal (badges included) is re-rendered. */
export function refreshCook(): void {
  revalidatePath("/cook", "layout");
}
