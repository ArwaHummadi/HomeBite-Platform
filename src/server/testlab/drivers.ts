// Test Lab driver tools: place a driver, freeze the location, make it
// stale, send a fresh point again, switch availability, mark a logout. Every move goes through the
// real location path (reportDriverLocation), so the offer rules, the order trail and the customer's
// tracking card see exactly what a phone would cause. A driver the real path would not store (not
// approved, or unavailable without a delivery) is placed with recordDriverLocation instead, so the
// map still shows where the tester put them.
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { toNumber } from "@/lib/money";
import { isServiceError, ServiceError } from "@/server/services/errors";
import { recordDriverLocation, reportDriverLocation } from "@/server/services/locations";
import { clearLoggedOut, markLoggedOut, setAvailability } from "@/server/services/availability";
import { labHold, releaseLabHold, setLabHold, type LabHold } from "./hold";

export interface PlaceResult {
  /** "report" = the real phone path (stored, linked to orders on the way, live event); "record" = stored only */
  path: "report" | "record";
  orderIds: number[];
  hold: LabHold | null;
}

async function driverRow(driverId: number) {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { id: true, lastLatitude: true, lastLongitude: true, isAvailable: true } });
  if (!d) throw new ServiceError("not_found");
  return d;
}

/**
 * Puts a driver at a point. `hold`: true = freeze here, false = release, undefined = keep the
 * current hold and move it here (a "silent" hold becomes a normal one, since the point is fresh now).
 */
export async function placeDriver(driverId: number, lat: number, lng: number, opts: { hold?: boolean; by?: LabHold["by"] } = {}): Promise<PlaceResult> {
  await driverRow(driverId);
  const by = opts.by ?? "map";
  let hold: LabHold | null = labHold(driverId);
  if (opts.hold === false) {
    releaseLabHold(driverId);
    hold = null;
  } else if (opts.hold === true || hold) {
    // a hold moves with the driver; "make stale" turns into a normal freeze once the driver is placed again
    const keepBy = hold && hold.by !== "stale" && opts.hold !== true ? hold.by : by;
    hold = setLabHold(driverId, { lat, lng, mode: "pin", by: keepBy });
  }
  try {
    const r = await reportDriverLocation(driverId, lat, lng, new Date(), { fromTestLab: true });
    if (r.stored) return { path: "report", orderIds: r.orderIds, hold };
  } catch (err) {
    if (!(isServiceError(err) && err.code === "forbidden")) throw err;
  }
  await recordDriverLocation(driverId, lat, lng);
  return { path: "record", orderIds: [], hold };
}

/** Freeze (pin) the driver at the current position, or release the hold. */
export async function holdDriver(driverId: number, on: boolean): Promise<LabHold | null> {
  const d = await driverRow(driverId);
  if (!on) {
    releaseLabHold(driverId);
    return null;
  }
  if (d.lastLatitude === null || d.lastLongitude === null) throw new ServiceError("validation", { field: "location", hint: "place the driver on the map first" });
  return setLabHold(driverId, { lat: toNumber(d.lastLatitude), lng: toNumber(d.lastLongitude), mode: "pin", by: "map" });
}

/**
 * Makes the driver's location older than the "location freshness time" setting and keeps it that
 * way: the phone's next points are ignored (silent hold) until the hold is released or the driver
 * is placed again.
 */
export async function makeDriverStale(driverId: number, now: Date = new Date()): Promise<{ lastLocationAt: string; freshnessMinutes: number }> {
  const d = await driverRow(driverId);
  const freshness = int(await getSettings(), "location_freshness_minutes");
  const at = new Date(now.getTime() - (freshness + 1) * 60_000);
  await prisma.driver.update({ where: { id: driverId }, data: { lastLocationAt: at } });
  setLabHold(driverId, { lat: d.lastLatitude === null ? 0 : toNumber(d.lastLatitude), lng: d.lastLongitude === null ? 0 : toNumber(d.lastLongitude), mode: "silent", by: "stale" });
  return { lastLocationAt: at.toISOString(), freshnessMinutes: freshness };
}

/** Sends the driver's current position again with the current time (the location becomes fresh). */
export async function pingDriver(driverId: number): Promise<PlaceResult> {
  const d = await driverRow(driverId);
  if (d.lastLatitude === null || d.lastLongitude === null) throw new ServiceError("validation", { field: "location", hint: "place the driver on the map first" });
  return placeDriver(driverId, toNumber(d.lastLatitude), toNumber(d.lastLongitude));
}

/** The real availability switch (off withdraws pending offers and moves the waves on). */
export async function setDriverAvailable(driverId: number, available: boolean): Promise<void> {
  await driverRow(driverId);
  await setAvailability(driverId, available);
}

/** Simulates the driver logging out (the logout grace time starts) or logging in again. */
export async function setDriverLoggedOut(driverId: number, loggedOut: boolean): Promise<void> {
  await driverRow(driverId);
  if (loggedOut) await markLoggedOut(driverId);
  else await clearLoggedOut(driverId);
}
