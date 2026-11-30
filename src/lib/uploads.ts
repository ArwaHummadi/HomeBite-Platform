// Upload rules in one place, shared by the browser (<FileInput> checks and
// compresses before sending) and the server (checkUpload in validation.ts, saveUpload in storage).
// These are technical constants of the application, not business settings.

export type UploadKind = "image" | "document";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const DOCUMENT_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export type UploadType = (typeof DOCUMENT_TYPES)[number];

export const MB = 1024 * 1024;
/** Largest meal photo or logo the server keeps (after the browser made it smaller). */
export const MAX_IMAGE_MB = 5;
/** Largest permit, ID, licence or registration document (image or PDF). */
export const MAX_DOCUMENT_MB = 8;
export const MAX_IMAGE_BYTES = MAX_IMAGE_MB * MB;
export const MAX_DOCUMENT_BYTES = MAX_DOCUMENT_MB * MB;

/** Photos above this size, or wider than their max side, are re-encoded in the browser. */
export const COMPRESS_ABOVE_BYTES = 1 * MB;
/** Longest side of a meal photo or a logo after compression, in pixels. */
export const PHOTO_MAX_SIDE = 1600;
/** Longest side of a photographed document; larger so that IDs and permits stay readable. */
export const DOCUMENT_PHOTO_MAX_SIDE = 2200;
/** JPEG / WebP quality used by the browser compression (0 to 1). */
export const PHOTO_QUALITY = 0.82;

/** The most files one form sends (driver registration: three documents). */
export const MAX_FILES_PER_FORM = 3;
/** Room for the text fields of a form, on top of its files. */
export const FORM_MARGIN_MB = 2;
/**
 * Request size one Server Action must accept. next.config.ts `serverActions.bodySizeLimit` has to be
 * at least this value (`${ACTION_BODY_LIMIT_MB}mb`); the browser refuses larger forms before sending.
 */
export const ACTION_BODY_LIMIT_MB = MAX_FILES_PER_FORM * MAX_DOCUMENT_MB + FORM_MARGIN_MB;
export const ACTION_BODY_LIMIT_BYTES = ACTION_BODY_LIMIT_MB * MB;

const EXTENSION_TYPES: Record<string, UploadType> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

export function allowedTypes(kind: UploadKind): readonly string[] {
  return kind === "image" ? IMAGE_TYPES : DOCUMENT_TYPES;
}

export function maxBytes(kind: UploadKind): number {
  return kind === "image" ? MAX_IMAGE_BYTES : MAX_DOCUMENT_BYTES;
}

export function maxMb(kind: UploadKind): number {
  return kind === "image" ? MAX_IMAGE_MB : MAX_DOCUMENT_MB;
}

/** Type the browser reports, or the one its extension suggests when the browser reports none. */
export function declaredType(file: { type: string; name: string }): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? "";
}

/**
 * Browser-side check of a picked file before it is sent. Returns a field error code
 * ("image_type", "file_type", "file_big:<MB>") or null. The server checks the real bytes again.
 */
export function clientFileProblem(file: { type: string; name: string; size: number }, kind: UploadKind): string | null {
  if (!allowedTypes(kind).includes(declaredType(file))) return kind === "image" ? "image_type" : "file_type";
  if (file.size > maxBytes(kind)) return `file_big:${maxMb(kind)}`;
  return null;
}

/** True for the photo types the browser can re-encode. PDFs are sent as they are. */
export function isPhotoType(type: string): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(type);
}

/** Width and height scaled down (never up) so that the longest side is at most `maxSide`. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest <= 0) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Whether a photo is worth re-encoding: it is heavy, or larger than the max side. */
export function shouldCompress(type: string, size: number, width: number, height: number, maxSide: number): boolean {
  if (!isPhotoType(type)) return false;
  return size > COMPRESS_ABOVE_BYTES || Math.max(width, height) > maxSide;
}

/**
 * Real type of a file from its first bytes (never from the name or the browser's claim):
 * JPEG FF D8 FF, PNG 89 50 4E 47 0D 0A 1A 0A, WebP "RIFF....WEBP", PDF "%PDF-" in the first 1 KB.
 */
export function sniffFileType(bytes: Uint8Array): UploadType | null {
  const b = bytes;
  const at = (i: number, s: string) => s.split("").every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && at(1, "PNG") && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 12 && at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  const head = Math.min(b.length, 1024);
  for (let i = 0; i + 5 <= head; i++) if (b[i] === 0x25 && at(i, "%PDF-")) return "application/pdf";
  return null;
}
