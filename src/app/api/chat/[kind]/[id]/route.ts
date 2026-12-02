// Chat polling fallback (D2 I.9 "messages refresh every few seconds", setting
// chat_refresh_interval_seconds) used when the WebSocket is unavailable. GET /api/chat/cook/<customerId>-<cookId>
// or /api/chat/order/<orderId>; optional ?since=<ISO>. Returns the thread's messages for the logged-in
// participant and marks the other side's messages as read.
import { NextResponse, type NextRequest } from "next/server";
import { currentCook, currentCustomer, currentDriver } from "@/server/auth";
import { isServiceError } from "@/server/services/errors";
import { markRead, messages, type ChatThread } from "@/server/services/chat";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await ctx.params;
  let thread: ChatThread;
  if (kind === "cook") {
    const m = id.match(/^(\d+)-(\d+)$/);
    if (!m) return NextResponse.json({ ok: false, error: "bad_thread" }, { status: 400 });
    thread = { kind: "cook", customerId: Number(m[1]), cookId: Number(m[2]) };
  } else if (kind === "order") {
    const orderId = Number(id);
    if (!Number.isInteger(orderId) || orderId <= 0) return NextResponse.json({ ok: false, error: "bad_thread" }, { status: 400 });
    thread = { kind: "order", orderId };
  } else {
    return NextResponse.json({ ok: false, error: "bad_thread" }, { status: 400 });
  }

  // the reader is whichever participant of the thread is logged in (several portals may be open at once)
  const [customer, cook, driver] = await Promise.all([currentCustomer(), currentCook(), currentDriver()]);
  const readers: { role: "customer" | "cook" | "driver"; id: number }[] = [];
  if (thread.kind === "cook") {
    if (customer && customer.id === thread.customerId) readers.push({ role: "customer", id: customer.id });
    if (cook && cook.id === thread.cookId) readers.push({ role: "cook", id: cook.id });
  } else {
    if (customer) readers.push({ role: "customer", id: customer.id });
    if (driver) readers.push({ role: "driver", id: driver.id });
  }
  // Only the thread's own page (a same-origin fetch) marks messages as read, never
  // a link from another site, a preview tool or a prefetch
  const fromOwnPage = req.headers.get("sec-fetch-site") === "same-origin" && req.headers.get("sec-fetch-mode") !== "navigate";
  const sinceRaw = req.nextUrl.searchParams.get("since");
  const since = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? new Date(sinceRaw) : undefined;
  for (const reader of readers) {
    try {
      const view = await messages(thread, reader, since);
      if (fromOwnPage) await markRead(thread, reader.role);
      return NextResponse.json({ ok: true, reader: reader.role, open: view.open, messages: view.messages.map((m) => ({ ...m, sentAt: m.sentAt.toISOString() })) });
    } catch (e) {
      if (!isServiceError(e) || e.code !== "forbidden") throw e;
    }
  }
  return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
}
