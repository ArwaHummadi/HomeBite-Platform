// Cloudflare R2 through its S3-compatible API. Public files are served from R2_PUBLIC_URL (a public
// bucket or custom domain); private files get presigned GET links.
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { extensionFor, newKey, type StorageProvider } from "./index";

let client: S3Client | null = null;
function s3(): S3Client {
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
  });
  return client;
}
const bucket = () => process.env.R2_BUCKET!;

/** Writes one object under a known key (also used by the demo seed). */
export async function r2PutObject(key: string, data: Buffer, contentType: string): Promise<void> {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: data, ContentType: contentType }));
}

export const r2StorageProvider: StorageProvider = {
  name: "r2",
  async save(input) {
    const key = newKey(input.visibility, input.folder, extensionFor(input.contentType, input.originalName));
    await r2PutObject(key, input.data, input.contentType);
    return { key };
  },
  publicUrl(key) {
    const base = (process.env.R2_PUBLIC_URL ?? "").trim().replace(/\/$/, "");
    // The S3 endpoint (<account>.r2.cloudflarestorage.com) is not public: a browser gets an error
    // there. Only a public bucket address (r2.dev) or a custom domain is used directly; otherwise the
    // site serves the file itself through /files.
    const direct = base && !/\.r2\.cloudflarestorage\.com$/i.test(base.replace(/^https?:\/\//i, "").split("/")[0]);
    return direct ? `${base}/${key}` : `/files/${key}`;
  },
  async signedUrl(key, ttlSeconds) {
    return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: ttlSeconds });
  },
  async read(key) {
    try {
      const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
      const bytes = await out.Body!.transformToByteArray();
      return { data: Buffer.from(bytes), contentType: out.ContentType ?? "application/octet-stream" };
    } catch {
      return null;
    }
  },
  async delete(key) {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  },
};
