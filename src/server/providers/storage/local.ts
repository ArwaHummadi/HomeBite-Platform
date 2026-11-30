import fs from "node:fs/promises";
import path from "node:path";
import { extensionFor, newKey, signFileKey, type StorageProvider } from "./index";

const root = () => path.join(process.cwd(), "data", "uploads");

function safePath(key: string): string {
  const p = path.normalize(path.join(root(), key));
  if (!p.startsWith(root())) throw new Error("invalid key");
  return p;
}

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

export const localStorageProvider: StorageProvider = {
  name: "local",
  async save(input) {
    const key = newKey(input.visibility, input.folder, extensionFor(input.contentType, input.originalName));
    const p = safePath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, input.data);
    return { key };
  },
  publicUrl(key) {
    return `/files/${key}`;
  },
  async signedUrl(key, ttlSeconds) {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return `/files/${key}?exp=${exp}&sig=${signFileKey(key, exp)}`;
  },
  async read(key) {
    try {
      const data = await fs.readFile(safePath(key));
      const ext = key.split(".").pop()?.toLowerCase() ?? "";
      return { data, contentType: TYPES[ext] ?? "application/octet-stream" };
    } catch {
      return null;
    }
  },
  async delete(key) {
    try {
      await fs.unlink(safePath(key));
    } catch {
      /* ignore */
    }
  },
};
