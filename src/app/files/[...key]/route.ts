// Serves uploaded files from the configured storage. Public keys are open; private keys need a
// valid signature produced by storageProvider().signedUrl() (15-minute links by default).
import { NextResponse, type NextRequest } from "next/server";
import { fileSignatureOk, storageProvider } from "@/server/providers/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ key: string[] }> }) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  if (!/^(public|private)\/[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) return new NextResponse("Not found", { status: 404 });
  if (key.startsWith("private/")) {
    const exp = Number(req.nextUrl.searchParams.get("exp"));
    const sig = req.nextUrl.searchParams.get("sig") ?? "";
    if (!fileSignatureOk(key, exp, sig)) return new NextResponse("Forbidden", { status: 403 });
  }
  const file = await storageProvider().read(key);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": key.startsWith("public/") ? "public, max-age=86400" : "private, no-store",
      "Content-Disposition": "inline",
    },
  });
}
