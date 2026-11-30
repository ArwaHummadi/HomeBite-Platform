// Shared Zod pieces (D3 3.1: e-mail, Saudi phone, prices, times and dates) and the server check of
// uploaded files. Messages are field codes (see src/lib/formCodes.ts), turned into texts by the form.
import { z } from "zod";
import { isSaudiMobile } from "./formCodes";
import { passwordOk } from "./password";
import { allowedTypes, maxBytes, maxMb, sniffFileType, type UploadKind } from "./uploads";

export { DOCUMENT_TYPES, IMAGE_TYPES, MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from "./uploads";

export const emailSchema = z.string().trim().toLowerCase().email().max(190);
export const phoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .refine((s) => isSaudiMobile(s), { message: "phone" })
  .transform((s) => (s.startsWith("05") ? "+966" + s.slice(1) : s.startsWith("966") ? "+" + s : s));
/** New passwords: PASSWORD_MIN+ characters with a letter and a digit; code "password". */
export const passwordSchema = z.string().refine((s) => passwordOk(s), { message: "password" });
export const nameSchema = z.string().trim().min(2).max(100);
export const priceSchema = z.coerce.number().positive().max(99999);
export const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const idSchema = z.coerce.number().int().positive();
export const latSchema = z.coerce.number().min(-90).max(90);
export const lngSchema = z.coerce.number().min(-180).max(180);
export const starsSchema = z.coerce.number().int().min(1).max(5);
export const languageSchema = z.enum(["ar", "en"]);

/**
 * Server check of an uploaded file (the authority; the browser checked it already). The type comes
 * from the file's first bytes, never from its name or the browser's claim. Returns a field
 * code ("required", "file_big:<MB>", "image_type", "file_type") or null when the file is fine.
 */
export async function checkUpload(file: File | null | undefined, kind: UploadKind): Promise<string | null> {
  if (!file || file.size === 0) return "required";
  if (file.size > maxBytes(kind)) return `file_big:${maxMb(kind)}`;
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const real = sniffFileType(head);
  if (!real || !allowedTypes(kind).includes(real)) return kind === "image" ? "image_type" : "file_type";
  return null;
}

/** Flattens a Zod error into {field: code} for the form components. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const k = issue.path.join(".") || "_";
    if (!out[k]) out[k] = issue.message === "phone" ? "phone" : issue.code;
  }
  return out;
}
