import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { isTestEnv } from "@/server/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "up", at: new Date().toISOString() });
  } catch (err) {
    // The details stay in the server log; visitors only see that the database is down.
    console.error("[health] database check failed:", err instanceof Error ? err.message : err);
    const code = err && typeof err === "object" && "errorCode" in err ? String((err as { errorCode?: unknown }).errorCode ?? "") : "";
    return NextResponse.json(isTestEnv() && code ? { ok: false, db: "down", code } : { ok: false, db: "down" }, { status: 503 });
  }
}
