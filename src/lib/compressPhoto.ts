// Browser-only photo compression: a large phone photo is drawn on a canvas at most
// `maxSide` pixels wide or high and re-encoded (WebP when the browser can write it and the photo may
// be transparent, JPEG otherwise). Returns null when the photo is already small, cannot be read, or
// the result would not be smaller; the caller then keeps the original file. No server package needed.
import { fitWithin, PHOTO_QUALITY, shouldCompress } from "./uploads";

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file);
    return { source: bmp, width: bmp.width, height: bmp.height, done: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

function renamed(name: string, type: string): string {
  const ext = type === "image/webp" ? "webp" : "jpg";
  const base = name.replace(/\.[^.]+$/, "") || "photo";
  return `${base}.${ext}`;
}

export async function compressPhoto(file: File, maxSide: number): Promise<File | null> {
  let img: Awaited<ReturnType<typeof decode>>;
  try {
    img = await decode(file);
  } catch {
    return null;
  }
  try {
    if (!shouldCompress(file.type, file.size, img.width, img.height, maxSide)) return null;
    const { width, height } = fitWithin(img.width, img.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) return null;
    const mayBeTransparent = file.type === "image/png" || file.type === "image/webp";
    if (!mayBeTransparent) {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, width, height);
    }
    g.drawImage(img.source, 0, 0, width, height);
    let blob = mayBeTransparent ? await toBlob(canvas, "image/webp", PHOTO_QUALITY) : null;
    if (!blob || blob.type !== "image/webp") {
      // JPEG has no transparency: put the photo on white first
      g.globalCompositeOperation = "destination-over";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, width, height);
      blob = await toBlob(canvas, "image/jpeg", PHOTO_QUALITY);
    }
    if (!blob || blob.size >= file.size) return null;
    return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: Date.now() });
  } finally {
    img.done();
  }
}
