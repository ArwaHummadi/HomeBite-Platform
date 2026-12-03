// File storage. Local folder data/uploads by default; Cloudflare R2 when configured.
// Public files (meal photos, logos) are served at /files/public/<key>. Private documents
// (permits, IDs, licences) are reachable only through short-lived signed links (D3 3.2).
import crypto from "node:crypto";
import { localStorageProvider } from "./local";
import { r2StorageProvider } from "./r2";
import { sniffFileType } from "@/lib/uploads";

export type Visibility = "public" | "private";

export interface SaveFileInput {
  data: Buffer;
  contentType: string;
  visibility: Visibility;
  /** folder such as "meals", "logos", "documents/cooks" */
  folder: string;
  originalName?: string;
}

export interface StorageProvider {
  readonly name: "local" | "r2";
  save(input: SaveFileInput): Promise<{ key: string }>;
  /** Permanent URL of a public file */
  publicUrl(key: string): string;
  /** Temporary URL of a private file */
  signedUrl(key: string, ttlSeconds: number): Promise<string>;
  /** Raw bytes (local serving) */
  read(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

export function storageProvider(): StorageProvider {
  const want = (process.env.STORAGE_PROVIDER ?? "local").toLowerCase();
  if (want === "r2" && process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID) return r2StorageProvider;
  return localStorageProvider;
}

export function extensionFor(contentType: string, originalName?: string): string {
  const map: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
  if (map[contentType]) return map[contentType];
  const ext = originalName?.split(".").pop()?.toLowerCase();
  return ext && /^[a-z0-9]{1,5}$/.test(ext) ? ext : "bin";
}

export function newKey(visibility: Visibility, folder: string, ext: string): string {
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "");
  return `${visibility}/${safeFolder}/${crypto.randomUUID()}.${ext}`;
}

/** Key -> URL usable in <img src>. Public files are direct; private ones get a 15-minute signed link. */
export async function fileUrl(key: string | null | undefined, ttlSeconds = 900): Promise<string | null> {
  if (!key) return null;
  if (/^https?:\/\//.test(key)) return key;
  const p = storageProvider();
  return key.startsWith("private/") ? p.signedUrl(key, ttlSeconds) : p.publicUrl(key);
}

/** Secret of the signed links. No default: the startup check requires 32+ characters. */
function signingSecret(): string {
  const s = process.env.FILE_SIGNING_SECRET;
  if (!s || s.length < 32) throw new Error("FILE_SIGNING_SECRET must be set (32+ characters). Run `npm run dev` once or `npx tsx scripts/create-env.ts`.");
  return s;
}

export function signFileKey(key: string, exp: number): string {
  return crypto.createHmac("sha256", signingSecret()).update(`${key}|${exp}`).digest("hex");
}

export function fileSignatureOk(key: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
  const expected = signFileKey(key, exp);
  return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

/**
 * Stores an uploaded file. The content type (and so the extension and the type it is served with)
 * comes from the file's first bytes, never from the browser's claim; a file
 * that is not a JPEG, PNG, WebP or PDF is refused (the forms check this before with checkUpload).
 */
export async function saveUpload(file: File, visibility: Visibility, folder: string): Promise<string> {
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = sniffFileType(data.subarray(0, 1024));
  if (!contentType) throw new Error("saveUpload: unsupported file type");
  const { key } = await storageProvider().save({ data, contentType, visibility, folder, originalName: file.name });
  return key;
}
