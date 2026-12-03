// Upload rules of the: browser checks, compression sizes, real file type.
import { describe, expect, it } from "vitest";
import { ACTION_BODY_LIMIT_MB, clientFileProblem, declaredType, fitWithin, MAX_DOCUMENT_MB, MAX_FILES_PER_FORM, MB, PHOTO_MAX_SIDE, shouldCompress, sniffFileType } from "@/lib/uploads";
import { checkUpload } from "@/lib/validation";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16];
const WEBP = [..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."WEBP"].map((c) => c.charCodeAt(0)));
const PDF = [..."%PDF-1.7\n"].map((c) => c.charCodeAt(0));
const HTML = [..."<html><script>alert(1)</script>"].map((c) => c.charCodeAt(0));

describe("sniffFileType", () => {
  it("recognises the four accepted types from their first bytes", () => {
    expect(sniffFileType(new Uint8Array(PNG))).toBe("image/png");
    expect(sniffFileType(new Uint8Array(JPEG))).toBe("image/jpeg");
    expect(sniffFileType(new Uint8Array(WEBP))).toBe("image/webp");
    expect(sniffFileType(new Uint8Array(PDF))).toBe("application/pdf");
  });

  it("finds a PDF header after a few leading bytes, but refuses anything else", () => {
    expect(sniffFileType(new Uint8Array([0x0a, 0x0a, ...PDF]))).toBe("application/pdf");
    expect(sniffFileType(new Uint8Array(HTML))).toBeNull();
    expect(sniffFileType(new Uint8Array([]))).toBeNull();
    expect(sniffFileType(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});

describe("clientFileProblem", () => {
  it("checks the type for the kind of upload", () => {
    expect(clientFileProblem({ name: "a.jpg", type: "image/jpeg", size: 100 }, "image")).toBeNull();
    expect(clientFileProblem({ name: "a.pdf", type: "application/pdf", size: 100 }, "image")).toBe("image_type");
    expect(clientFileProblem({ name: "a.pdf", type: "application/pdf", size: 100 }, "document")).toBeNull();
    expect(clientFileProblem({ name: "a.gif", type: "image/gif", size: 100 }, "document")).toBe("file_type");
  });

  it("uses the extension when the browser gives no type", () => {
    expect(declaredType({ name: "scan.PDF", type: "" })).toBe("application/pdf");
    expect(clientFileProblem({ name: "photo.jpeg", type: "", size: 100 }, "image")).toBeNull();
    expect(clientFileProblem({ name: "notes.txt", type: "", size: 100 }, "document")).toBe("file_type");
  });

  it("gives the size limit in MB with the code", () => {
    expect(clientFileProblem({ name: "a.png", type: "image/png", size: 6 * MB }, "image")).toBe("file_big:5");
    expect(clientFileProblem({ name: "a.pdf", type: "application/pdf", size: 9 * MB }, "document")).toBe("file_big:8");
    expect(clientFileProblem({ name: "a.pdf", type: "application/pdf", size: 8 * MB }, "document")).toBeNull();
  });
});

describe("photo compression sizes", () => {
  it("scales the longest side down to the max, never up", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("compresses heavy or oversized photos only", () => {
    expect(shouldCompress("image/jpeg", 4 * MB, 1200, 900, PHOTO_MAX_SIDE)).toBe(true);
    expect(shouldCompress("image/jpeg", 200_000, 4000, 3000, PHOTO_MAX_SIDE)).toBe(true);
    expect(shouldCompress("image/jpeg", 200_000, 1200, 900, PHOTO_MAX_SIDE)).toBe(false);
    expect(shouldCompress("application/pdf", 7 * MB, 0, 0, PHOTO_MAX_SIDE)).toBe(false);
  });

  it("sizes the Server Action body for the largest form", () => {
    expect(ACTION_BODY_LIMIT_MB).toBeGreaterThanOrEqual(MAX_FILES_PER_FORM * MAX_DOCUMENT_MB);
  });
});

describe("checkUpload (server)", () => {
  const file = (bytes: number[], name: string, type: string) => new File([new Uint8Array(bytes)], name, { type });

  it("accepts a real image and a real PDF", async () => {
    expect(await checkUpload(file(PNG, "a.png", "image/png"), "image")).toBeNull();
    expect(await checkUpload(file(PDF, "a.pdf", "application/pdf"), "document")).toBeNull();
  });

  it("trusts the bytes, not the claimed type or name", async () => {
    expect(await checkUpload(file(HTML, "a.png", "image/png"), "image")).toBe("image_type");
    expect(await checkUpload(file(PDF, "a.png", "image/png"), "image")).toBe("image_type");
    expect(await checkUpload(file(HTML, "a.pdf", "application/pdf"), "document")).toBe("file_type");
  });

  it("asks for a file when none was sent", async () => {
    expect(await checkUpload(null, "document")).toBe("required");
    expect(await checkUpload(file([], "empty.png", "image/png"), "image")).toBe("required");
  });
});
