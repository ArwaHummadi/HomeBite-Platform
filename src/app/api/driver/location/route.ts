// Driver live location (D2 I.7): the driver portal's one location sender
// (DriverRuntime) POSTs {lat, lng} every `location_update_interval_seconds`. The server decides
// whether the point is kept (driver available, or a delivery in progress), links it to the orders on
// the way and tells their rooms (services/locations.ts reportDriverLocation). GET answers whether
// the browser should send at all, so the sender can start and stop without a page reload.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentDriver } from "@/server/auth";
import { locationTracking, reportDriverLocation } from "@/server/services/locations";
import { locationAllowed } from "@/server/rate-limit";
import { latSchema, lngSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

// orderId is accepted for older pages and ignored: the server links the point to the orders on the way
const schema = z.object({ lat: latSchema, lng: lngSchema, orderId: z.unknown().optional() });

async function approvedDriver() {
  const driver = await currentDriver();
  return driver && driver.approvalStatus === "approved" && driver.accountStatus === "active" ? driver : null;
}

export async function GET() {
  const driver = await approvedDriver();
  if (!driver) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  return NextResponse.json({ ok: true, tracking: await locationTracking(driver.id) });
}

export async function POST(req: NextRequest) {
  const driver = await approvedDriver();
  if (!driver) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  // Points faster than the setting allows are refused; the next regular point goes through
  if (!(await locationAllowed(driver.id))) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "validation" }, { status: 400 });
  const r = await reportDriverLocation(driver.id, parsed.data.lat, parsed.data.lng);
  return NextResponse.json({ ok: true, stored: r.stored, tracking: r.tracking, at: r.at?.toISOString() ?? null, orderIds: r.orderIds });
}
