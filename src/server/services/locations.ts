// Driver live location (D2 I.7, rule 20). Every point is stored in
// DRIVER_LOCATION and the latest one is kept on the driver row, which is what the offer rules use
// (fresh location, distance to the cook). The server decides whether a point is kept: while the
// driver is available, or while a delivery of the driver is in progress even when "unavailable".
// Points sent while orders are on the way are linked to each of them (rule 20) and
// pushed to the order rooms, so the customer's tracking card moves without a page reload.
import { publish, room } from "@/server/events";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { shouldShareLocation } from "@/domain/dispatch-rules";
import { displayName } from "@/domain/names";
import { toNumber } from "@/lib/money";
import type { LatLng } from "@/lib/geo";
import { labHold } from "@/server/testlab/hold";
import { assignedOrders } from "./dispatch";
import { ServiceError } from "./errors";
import { prisma } from "./shared";

export interface DriverLocationPoint extends LatLng {
  recordedAt: Date;
  orderId: number | null;
}

function checkCoordinates(lat: number, lng: number): void {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ServiceError("validation", { field: "location" });
}

export interface LocationReport {
  /** the point was stored (false: the driver is unavailable with no delivery in progress) */
  stored: boolean;
  /** whether the browser should keep sending points */
  tracking: boolean;
  at: Date | null;
  /** orders on the way the point was linked to */
  orderIds: number[];
}

/** Whether the driver's browser should send its position now (available, or a delivery in progress). */
export async function locationTracking(driverId: number): Promise<boolean> {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { isAvailable: true } });
  if (!d) return false;
  return shouldShareLocation(d.isAvailable, await assignedOrders(prisma, driverId));
}

/**
 * One position from the driver's browser (POST /api/driver/location), and the single path the Test
 * Lab uses to place a driver. Links the point to every order of the driver that is on the way and
 * tells those order rooms. Approved, active drivers only.
 *
 * Test Lab hold (development and test only): while the lab holds a driver, a point from the
 * phone is replaced by the held position ("pin"), or not stored at all ("silent", a location made
 * stale on purpose). The lab's own points pass `fromTestLab` and are never held back.
 */
export async function reportDriverLocation(driverId: number, lat: number, lng: number, now: Date = new Date(), opts: { fromTestLab?: boolean } = {}): Promise<LocationReport> {
  checkCoordinates(lat, lng);
  const hold = opts.fromTestLab ? null : labHold(driverId);
  if (hold?.mode === "silent") return { stored: false, tracking: true, at: null, orderIds: [] };
  if (hold) {
    lat = hold.lat;
    lng = hold.lng;
  }
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { isAvailable: true, approvalStatus: true, accountStatus: true } });
  if (!d || d.approvalStatus !== "approved" || d.accountStatus !== "active") throw new ServiceError("forbidden");
  const orders = await prisma.order.findMany({ where: { driverId, status: { in: ["preparing", "ready", "on_the_way"] } }, select: { id: true, status: true, orderType: true } });
  const facts = orders.map((o) => ({ status: o.status, orderType: o.orderType, scheduledDate: null }));
  if (!shouldShareLocation(d.isAvailable, facts)) return { stored: false, tracking: false, at: null, orderIds: [] };
  const onTheWay = orders.filter((o) => o.status === "on_the_way").map((o) => o.id);
  const rows = onTheWay.length ? onTheWay : [null];
  await prisma.$transaction([
    ...rows.map((orderId) => prisma.driverLocation.create({ data: { driverId, orderId, latitude: lat, longitude: lng, recordedAt: now } })),
    prisma.driver.update({ where: { id: driverId }, data: { lastLatitude: lat, lastLongitude: lng, lastLocationAt: now } }),
  ]);
  for (const orderId of onTheWay) await publish({ type: "location", rooms: [room.order(orderId)], data: { orderId, lat, lng, at: now.toISOString() } });
  return { stored: true, tracking: true, at: now, orderIds: onTheWay };
}

/** Kept for callers that record a point without the tracking rule (the point is linked only to an order of this driver). */
export async function recordDriverLocation(driverId: number, lat: number, lng: number, orderId?: number | null): Promise<DriverLocationPoint> {
  checkCoordinates(lat, lng);
  let linkedOrder: number | null = null;
  if (orderId) {
    // only an order assigned to this driver can be linked (D3 3.1 consistency)
    const o = await prisma.order.findFirst({ where: { id: orderId, driverId }, select: { id: true } });
    linkedOrder = o?.id ?? null;
  }
  const now = new Date();
  const [point] = await prisma.$transaction([
    prisma.driverLocation.create({ data: { driverId, orderId: linkedOrder, latitude: lat, longitude: lng, recordedAt: now } }),
    prisma.driver.update({ where: { id: driverId }, data: { lastLatitude: lat, lastLongitude: lng, lastLocationAt: now } }),
  ]);
  return { lat, lng, recordedAt: point.recordedAt, orderId: linkedOrder };
}

export async function latestLocation(driverId: number): Promise<(LatLng & { at: Date }) | null> {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { lastLatitude: true, lastLongitude: true, lastLocationAt: true } });
  if (!d || d.lastLatitude === null || d.lastLongitude === null || !d.lastLocationAt) return null;
  return { lat: toNumber(d.lastLatitude), lng: toNumber(d.lastLongitude), at: d.lastLocationAt };
}

/** Points recorded for one order, oldest first (Test Lab drive view; the customer card uses the latest point). */
export async function orderTrail(orderId: number, limit = 200): Promise<DriverLocationPoint[]> {
  const rows = await prisma.driverLocation.findMany({ where: { orderId }, orderBy: { recordedAt: "asc" }, take: limit });
  return rows.map((r) => ({ lat: toNumber(r.latitude), lng: toNumber(r.longitude), recordedAt: r.recordedAt, orderId: r.orderId }));
}

export interface CustomerTracking {
  orderId: number;
  driverName: string;
  /** the delivery address */
  destination: LatLng | null;
  /** the driver's latest position, null before the first point */
  point: (LatLng & { at: string }) | null;
  /** setting location_update_interval_seconds (when the card calls a point "not updated") */
  intervalSeconds: number;
}

/**
 * The customer's tracking card: only for the customer's own order while it is on
 * the way, and only the position of that order's driver (D3 3.2 need-to-know).
 */
export async function trackingForCustomer(customerId: number, orderId: number): Promise<CustomerTracking | null> {
  const o = await prisma.order.findFirst({
    where: { id: orderId, customerId },
    select: { id: true, status: true, address: { select: { latitude: true, longitude: true } }, driver: { select: { firstName: true, lastName: true, lastLatitude: true, lastLongitude: true, lastLocationAt: true } } },
  });
  if (!o || o.status !== "on_the_way" || !o.driver) return null;
  const d = o.driver;
  const point = d.lastLatitude !== null && d.lastLongitude !== null && d.lastLocationAt ? { lat: toNumber(d.lastLatitude), lng: toNumber(d.lastLongitude), at: d.lastLocationAt.toISOString() } : null;
  return {
    orderId: o.id,
    driverName: displayName(d),
    destination: o.address ? { lat: toNumber(o.address.latitude), lng: toNumber(o.address.longitude) } : null,
    point,
    intervalSeconds: int(await getSettings(), "location_update_interval_seconds"),
  };
}
