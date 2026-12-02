// Dispatch (D2 I.5 step 8 and I.6 "Package delivery", I.7,
// - 18): instant delivery orders are offered to the
// nearest eligible drivers in waves; the first to accept wins. Eligible = approved, active,
// available, a location fresher than the "location freshness time", inside the "driver offer
// radius" around the cook and below the "maximum active deliveries" (rules in
// src/domain/dispatch-rules.ts). When no candidate is left the order waits one timeout (the
// cooldown; customer and cook are told that no driver has accepted yet) and a new cycle starts
// without the drivers who explicitly rejected. Scheduled and package orders are claimed ahead of
// time from the drivers' scheduled page, one order at a time; waves start for them only when the
// cook presses ready. Order columns used: dispatch_state (null | waving | cooldown | assigned |
// stopped), dispatch_cycles, no_driver_notified_at (also the start of the current cooldown).
//
// Concurrency: a wave is created inside a transaction that locks the order row, re-reads it
// and refuses to start a second wave while one is still open, so the web process (accept, reject,
// start) and the worker tick can never create two waves or two offers for the same driver at once.
// Accepting and claiming lock the driver row, so the maximum of active deliveries holds under races.
import type { Prisma } from "@prisma/client";
import { publish, room } from "@/server/events";
import { getSettings } from "@/server/settings";
import { int, num, type SettingsMap } from "@/domain/settings";
import { ACTIVE_DELIVERY_STATUSES, activeDeliveriesOn, atDeliveryLimit, isLocationFresh, noDriverYet, type AssignedOrderFacts, type DriverFacts, type OfferRules } from "@/domain/dispatch-rules";
import { offerExpiry, rankCandidates, selectWave, type RankedCandidate } from "@/domain/waves";
import { haversineKm, roundKm, type LatLng } from "@/lib/geo";
import { displayName, NAME_SELECT } from "@/domain/names";
import { toNumber } from "@/lib/money";
import { addDays, dateOnly, riyadhDateString, toDbDate } from "@/lib/time";
import { ServiceError } from "./errors";
import { notify, ping } from "./notifications";
import { dateVar } from "@/server/mail/templates";
import { deliveryReleasedWhere, prisma, type Db } from "./shared";
import { deliveryReleasable } from "@/domain/package-day";

/** How many days ahead the scheduled page lists unclaimed orders. */
const SCHEDULED_HORIZON_DAYS = 14;

const DISPATCHABLE = ["preparing", "ready"] as const;
const ACTIVE_STATUSES = [...ACTIVE_DELIVERY_STATUSES];

/** The three offer settings of. */
export function offerRules(settings: SettingsMap): OfferRules {
  return {
    radiusKm: num(settings, "driver_offer_radius_km"),
    freshnessMinutes: int(settings, "location_freshness_minutes"),
    maxActiveDeliveries: int(settings, "max_active_deliveries_per_driver"),
  };
}

// ---------------------------------------------------------------- driver facts

type AssignedRow = { driverId: number | null; status: string; orderType: "instant" | "scheduled" | "package"; scheduledDate: Date | null };

function assignedFacts(rows: AssignedRow[]): Map<number, AssignedOrderFacts[]> {
  const byDriver = new Map<number, AssignedOrderFacts[]>();
  for (const r of rows) {
    if (r.driverId === null) continue;
    const list = byDriver.get(r.driverId) ?? [];
    list.push({ status: r.status, orderType: r.orderType, scheduledDate: r.scheduledDate ? dateOnly(r.scheduledDate) : null });
    byDriver.set(r.driverId, list);
  }
  return byDriver;
}

/** The orders assigned to one driver that are still deliveries to do (any day). */
export async function assignedOrders(db: Db, driverId: number): Promise<AssignedOrderFacts[]> {
  const rows = await db.order.findMany({ where: { driverId, status: { in: ACTIVE_STATUSES } }, select: { driverId: true, status: true, orderType: true, scheduledDate: true } });
  return assignedFacts(rows).get(driverId) ?? [];
}

/** Active deliveries of one driver on a day (YYYY-MM-DD, Riyadh). */
export async function activeDeliveryCount(db: Db, driverId: number, day: string, now: Date = new Date()): Promise<number> {
  return activeDeliveriesOn(await assignedOrders(db, driverId), day, riyadhDateString(now));
}

/** What the offer rules read about the drivers that match `where` (two queries for any number; also the Test Lab map). */
export async function driverFacts(db: Db, where: Prisma.DriverWhereInput, now: Date): Promise<DriverFacts[]> {
  const drivers = await db.driver.findMany({ where, select: { id: true, approvalStatus: true, accountStatus: true, isAvailable: true, lastLatitude: true, lastLongitude: true, lastLocationAt: true } });
  if (!drivers.length) return [];
  const today = riyadhDateString(now);
  const rows = await db.order.findMany({ where: { driverId: { in: drivers.map((d) => d.id) }, status: { in: ACTIVE_STATUSES } }, select: { driverId: true, status: true, orderType: true, scheduledDate: true } });
  const assigned = assignedFacts(rows);
  return drivers.map((d) => ({
    driverId: d.id,
    approved: d.approvalStatus === "approved",
    active: d.accountStatus === "active",
    available: d.isAvailable,
    location: d.lastLatitude !== null && d.lastLongitude !== null ? { lat: toNumber(d.lastLatitude), lng: toNumber(d.lastLongitude) } : null,
    locationAt: d.lastLocationAt,
    activeDeliveries: activeDeliveriesOn(assigned.get(d.id) ?? [], today, today),
  }));
}

/** Locks one row until the end of the transaction (serialises waves of an order, claims of a driver). */
async function lockOrderRow(tx: Db, orderId: number): Promise<void> {
  await tx.$queryRaw`SELECT order_id FROM "order" WHERE order_id = ${orderId} FOR UPDATE`;
}
async function lockDriverRow(tx: Db, driverId: number): Promise<void> {
  await tx.$queryRaw`SELECT driver_id FROM "driver" WHERE driver_id = ${driverId} FOR UPDATE`;
}

// ---------------------------------------------------------------- waves

/** Starts the first wave for a delivery order without a driver. Idempotent while a dispatch runs. */
export async function startDispatch(orderId: number, now: Date = new Date()): Promise<void> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { fulfillmentType: true, orderType: true, driverId: true, status: true, dispatchState: true, dispatchCycles: true, payment: { select: { status: true } } } });
  if (!o || o.fulfillmentType !== "delivery" || o.driverId !== null || !(DISPATCHABLE as readonly string[]).includes(o.status)) return;
  // A package day switched to delivery waits for its fee payment before any offer
  if (!deliveryReleasable({ orderType: o.orderType, fulfillmentType: o.fulfillmentType, paymentStatus: o.payment?.status ?? null })) return;
  if (o.dispatchState === "waving" || o.dispatchState === "cooldown") return;
  const upd = await prisma.order.updateMany({ where: { id: orderId, driverId: null, OR: [{ dispatchState: null }, { dispatchState: { notIn: ["waving", "cooldown"] } }] }, data: { dispatchState: "waving", dispatchCycles: Math.max(1, o.dispatchCycles) } });
  if (upd.count === 0) return; // another process started it a moment ago
  await runWave(orderId, now);
}

/** Stops a running dispatch (order switched to pickup or finished) and expires its pending offers. */
export async function stopDispatch(orderId: number, now: Date = new Date()): Promise<void> {
  const pending = await prisma.deliveryOffer.findMany({ where: { orderId, response: "pending" }, select: { driverId: true } });
  await prisma.$transaction([
    prisma.deliveryOffer.updateMany({ where: { orderId, response: "pending" }, data: { response: "expired", respondedAt: now } }),
    prisma.order.updateMany({ where: { id: orderId, dispatchState: { in: ["waving", "cooldown"] } }, data: { dispatchState: "stopped" } }),
  ]);
  if (pending.length) await publish({ type: "offer", rooms: pending.map((p) => room.driver(p.driverId)), data: { orderId, event: "withdrawn" } });
}

type WaveOutcome =
  | { kind: "none" }
  | { kind: "wave"; driverIds: number[]; waveNumber: number; cycle: number; expiresAt: Date; cookId: number }
  | { kind: "cooldown"; customerId: number; cookId: number; lastNotified: Date | null };

/** Creates the next wave of the current cycle, or enters the cooldown when no candidate is left. */
async function runWave(orderId: number, now: Date): Promise<void> {
  const settings = await getSettings();
  const rules = offerRules(settings);
  const outcome = await prisma.$transaction(async (tx): Promise<WaveOutcome> => {
    await lockOrderRow(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { cook: { select: { latitude: true, longitude: true } }, offers: { select: { driverId: true, cycle: true, waveNumber: true, response: true, expiresAt: true } } } });
    if (!o || o.driverId !== null || o.dispatchState !== "waving" || !(DISPATCHABLE as readonly string[]).includes(o.status)) return { kind: "none" };
    if (o.offers.some((x) => x.response === "pending" && x.expiresAt.getTime() > now.getTime())) return { kind: "none" }; // a wave is still open
    const cycle = Math.max(1, o.dispatchCycles);
    const alreadyOffered = new Set(o.offers.filter((x) => x.cycle === cycle).map((x) => x.driverId));
    const excluded = new Set(o.offers.filter((x) => x.response === "rejected").map((x) => x.driverId));
    const candidates = await driverFacts(tx, { approvalStatus: "approved", accountStatus: "active", isAvailable: true }, now);
    const sel = selectWave({ pickup: { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) }, candidates, alreadyOffered, excluded, rules, now, waveSize: int(settings, "offer_wave_size") });
    if (sel.exhausted) {
      await tx.order.update({ where: { id: o.id }, data: { dispatchState: "cooldown", noDriverNotifiedAt: now } });
      return { kind: "cooldown", customerId: o.customerId, cookId: o.cookId, lastNotified: o.noDriverNotifiedAt };
    }
    const waveNumber = o.offers.filter((x) => x.cycle === cycle).reduce((m, x) => Math.max(m, x.waveNumber), 0) + 1;
    const expiresAt = offerExpiry(now, int(settings, "offer_timeout_seconds"));
    await tx.deliveryOffer.createMany({ data: sel.driverIds.map((driverId) => ({ orderId: o.id, driverId, waveNumber, cycle, offeredAt: now, expiresAt })) });
    return { kind: "wave", driverIds: sel.driverIds, waveNumber, cycle, expiresAt, cookId: o.cookId };
  });
  if (outcome.kind === "cooldown") await announceCooldown(orderId, outcome.customerId, outcome.cookId, outcome.lastNotified, now);
  if (outcome.kind === "wave") {
    await publish({ type: "offer", rooms: outcome.driverIds.map((id) => room.driver(id)), data: { orderId, event: "new", expiresAt: outcome.expiresAt.toISOString() } });
    await publish({ type: "order", rooms: [room.order(orderId), room.cook(outcome.cookId)], data: { orderId, event: "wave", waveNumber: outcome.waveNumber, cycle: outcome.cycle } });
  }
}

/**
 * Cycle exhausted, or nobody inside the offer radius: the order waits one timeout,
 * then restarts. Customer and cook are told on site at every cycle; the e-mail is sent once per
 * order, so an empty driver pool does not flood the inbox.
 */
async function announceCooldown(orderId: number, customerId: number, cookId: number, lastNotified: Date | null, now: Date): Promise<void> {
  const mail = lastNotified === null; // One e-mail per order, the first time nobody is found
  if (mail) {
    await notify("customer", customerId, "no_driver", { id: orderId, path: `/orders/${orderId}` });
    await notify("cook", cookId, "no_driver", { id: orderId, path: `/cook/orders/${orderId}` });
  } else {
    await ping("customer", customerId, "no_driver", { orderId });
    await ping("cook", cookId, "no_driver", { orderId });
  }
  await publish({ type: "order", rooms: [room.order(orderId), room.cook(cookId)], data: { orderId, event: "no_driver" } });
}

/** Worker, every few seconds: expire finished waves, start the next wave, restart after cooldown, tidy up. */
export async function tick(now: Date = new Date()): Promise<{ waves: number; restarted: number }> {
  const settings = await getSettings();
  const timeoutMs = int(settings, "offer_timeout_seconds") * 1000;
  let waves = 0;
  let restarted = 0;

  // orders that gained a driver or ended while a dispatch was running
  const stray = await prisma.order.findMany({ where: { dispatchState: { in: ["waving", "cooldown"] }, OR: [{ driverId: { not: null } }, { status: { notIn: [...DISPATCHABLE] } }, { fulfillmentType: "pickup" }] }, select: { id: true, driverId: true } });
  for (const s of stray) {
    await prisma.deliveryOffer.updateMany({ where: { orderId: s.id, response: "pending" }, data: { response: "expired", respondedAt: now } });
    await prisma.order.update({ where: { id: s.id }, data: { dispatchState: s.driverId ? "assigned" : "stopped" } });
  }

  const waving = await prisma.order.findMany({ where: { dispatchState: "waving", driverId: null, status: { in: [...DISPATCHABLE] } }, include: { offers: { where: { response: "pending" }, select: { id: true, expiresAt: true } } } });
  for (const o of waving) {
    const live = o.offers.filter((x) => x.expiresAt.getTime() > now.getTime());
    if (live.length > 0) continue; // the wave is still open
    if (o.offers.length) await prisma.deliveryOffer.updateMany({ where: { orderId: o.id, response: "pending", expiresAt: { lte: now } }, data: { response: "expired", respondedAt: now } });
    await runWave(o.id, now);
    waves++;
  }

  const cooling = await prisma.order.findMany({ where: { dispatchState: "cooldown", driverId: null, status: { in: [...DISPATCHABLE] } }, select: { id: true, noDriverNotifiedAt: true, dispatchCycles: true } });
  for (const o of cooling) {
    const since = o.noDriverNotifiedAt?.getTime() ?? 0;
    if (now.getTime() - since < timeoutMs) continue;
    // conditional update: a parallel tick (or the Test Lab) restarting the same cycle is a no-op
    const upd = await prisma.order.updateMany({ where: { id: o.id, dispatchState: "cooldown", dispatchCycles: o.dispatchCycles }, data: { dispatchState: "waving", dispatchCycles: o.dispatchCycles + 1 } });
    if (upd.count === 0) continue;
    await runWave(o.id, now);
    restarted++;
  }
  return { waves, restarted };
}

/**
 * The driver can no longer answer offers (switched to unavailable, or the logout grace time ran
 * out): the pending offers are withdrawn (expired, not rejected, so the order may come back in a
 * later cycle) and the next wave starts at once for every order that has no live offer left.
 */
export async function withdrawDriverOffers(driverId: number, now: Date = new Date()): Promise<number> {
  const pending = await prisma.deliveryOffer.findMany({ where: { driverId, response: "pending" }, select: { id: true, orderId: true } });
  if (!pending.length) return 0;
  const upd = await prisma.deliveryOffer.updateMany({ where: { id: { in: pending.map((p) => p.id) }, response: "pending" }, data: { response: "expired", respondedAt: now } });
  const orderIds = [...new Set(pending.map((p) => p.orderId))];
  for (const orderId of orderIds) await publish({ type: "offer", rooms: [room.driver(driverId)], data: { orderId, event: "withdrawn" } });
  for (const orderId of orderIds) {
    const live = await prisma.deliveryOffer.count({ where: { orderId, response: "pending", expiresAt: { gt: now } } });
    if (live === 0) await runWave(orderId, now);
  }
  return upd.count;
}

/**
 * A suspended driver: the orders assigned to that driver but not yet collected from the kitchen go
 * back to dispatch. The pending offers are withdrawn, the order loses its driver, and a new wave
 * starts where waves apply (instant orders, and scheduled or package orders that are ready); the
 * others show again on the drivers' scheduled page. Orders already on the way stay with the driver.
 */
export async function releaseDriverOrders(driverId: number, now: Date = new Date()): Promise<number> {
  await withdrawDriverOffers(driverId, now);
  const held = await prisma.order.findMany({ where: { driverId, status: { in: [...DISPATCHABLE] } }, select: { id: true, customerId: true, cookId: true, status: true, orderType: true } });
  let n = 0;
  for (const o of held) {
    const upd = await prisma.order.updateMany({ where: { id: o.id, driverId, status: { in: [...DISPATCHABLE] } }, data: { driverId: null, dispatchState: null } });
    if (upd.count === 0) continue; // collected or reassigned a moment ago
    n++;
    await publish({ type: "order", rooms: [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.driver(driverId), room.admin()], data: { orderId: o.id, status: o.status, event: "driver_released" } });
    if (o.orderType === "instant" || o.status === "ready") await startDispatch(o.id, now);
  }
  return n;
}

// ---------------------------------------------------------------- Test Lab and status helpers

export interface WavePreview {
  orderId: number;
  dispatchState: string | null;
  cycle: number;
  rules: OfferRules;
  waveSize: number;
  /** every driver with the reason they are (not) in the next wave, eligible ones first */
  candidates: (RankedCandidate & { name: string })[];
}

/** "Who gets the next wave and why not" for one order (Test Lab; read only). */
export async function previewWave(orderId: number, now: Date = new Date()): Promise<WavePreview> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { cook: { select: { latitude: true, longitude: true } }, offers: { select: { driverId: true, cycle: true, response: true } } } });
  if (!o) throw new ServiceError("not_found");
  const settings = await getSettings();
  const rules = offerRules(settings);
  const cycle = Math.max(1, o.dispatchCycles);
  const facts = await driverFacts(prisma, {}, now);
  const names = new Map((await prisma.driver.findMany({ select: { id: true, ...NAME_SELECT } })).map((d) => [d.id, displayName(d)]));
  const ranked = rankCandidates({
    pickup: { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) },
    candidates: facts,
    alreadyOffered: new Set(o.offers.filter((x) => x.cycle === cycle).map((x) => x.driverId)),
    excluded: new Set(o.offers.filter((x) => x.response === "rejected").map((x) => x.driverId)),
    rules,
    now,
  });
  return { orderId, dispatchState: o.dispatchState, cycle, rules, waveSize: int(settings, "offer_wave_size"), candidates: ranked.map((r) => ({ ...r, distanceKm: r.distanceKm === null ? null : roundKm(r.distanceKm), name: names.get(r.driverId) ?? `#${r.driverId}` })) };
}

/** Which of these orders show «لم يقبل أي سائق الطلب بعد» (customer and cook order pages). */
export async function noDriverYetFor(orderIds: number[]): Promise<Set<number>> {
  if (!orderIds.length) return new Set();
  const rows = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, fulfillmentType: true, driverId: true, status: true, dispatchState: true, noDriverNotifiedAt: true } });
  return new Set(rows.filter((r) => noDriverYet(r)).map((r) => r.id));
}

// ---------------------------------------------------------------- driver responses

async function approvedDriver(driverId: number) {
  const d = await prisma.driver.findUnique({ where: { id: driverId } });
  if (!d || d.approvalStatus !== "approved" || d.accountStatus !== "active") throw new ServiceError("forbidden");
  return d;
}

/** Inside a transaction: refuses when the driver already has the maximum of active deliveries on `day`. */
async function assertBelowLimit(tx: Db, driverId: number, day: string, now: Date): Promise<void> {
  const max = int(await getSettings(), "max_active_deliveries_per_driver");
  const count = await activeDeliveryCount(tx, driverId, day, now);
  if (atDeliveryLimit(count, max)) throw new ServiceError("driver_busy", { max });
}

/** After an accept or a claim: a driver now at the maximum loses the other pending offers at once. */
async function withdrawIfAtLimit(driverId: number, now: Date): Promise<void> {
  const max = int(await getSettings(), "max_active_deliveries_per_driver");
  const count = await activeDeliveryCount(prisma, driverId, riyadhDateString(now), now);
  if (atDeliveryLimit(count, max)) await withdrawDriverOffers(driverId, now);
}

async function announceAssignment(orderId: number, driverId: number): Promise<void> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { driver: { select: NAME_SELECT } } });
  if (!o) return;
  await publish({ type: "order", rooms: [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.driver(driverId), room.admin()], data: { orderId: o.id, status: o.status, event: "driver_assigned", driverId } });
  const day = o.scheduledDate ? dateVar(o.scheduledDate) : null;
  const slot = `${o.windowStart ?? ""}–${o.windowEnd ?? ""}`;
  const when = day ? { ar: `${day.ar}، ${slot}`, en: `${day.en}, ${slot}` } : { ar: "الآن", en: "now" };
  await notify("customer", o.customerId, "driver_assigned", { id: o.id, driver: o.driver ? displayName(o.driver) : "", when, path: `/orders/${o.id}` });
}

/**
 * Accept = atomic assignment; the order locks for the others (D3 4.2). Refused when the driver is
 * no longer available or already at the maximum of active deliveries. Reject = excluded from
 * later cycles.
 */
export async function respondToOffer(driverId: number, offerId: number, accept: boolean): Promise<{ orderId: number; accepted: boolean }> {
  const now = new Date();
  const offer = await prisma.deliveryOffer.findUnique({ where: { id: offerId } });
  if (!offer || offer.driverId !== driverId) throw new ServiceError("not_found");
  if (offer.response !== "pending") throw new ServiceError("invalid_state");
  if (offer.expiresAt.getTime() <= now.getTime()) {
    await prisma.deliveryOffer.update({ where: { id: offerId }, data: { response: "expired", respondedAt: now } });
    throw new ServiceError("invalid_state");
  }
  if (!accept) {
    await prisma.deliveryOffer.update({ where: { id: offerId }, data: { response: "rejected", respondedAt: now } });
    const remaining = await prisma.deliveryOffer.count({ where: { orderId: offer.orderId, response: "pending", expiresAt: { gt: now } } });
    if (remaining === 0) await runWave(offer.orderId, now); // every driver of the wave answered: move on at once
    return { orderId: offer.orderId, accepted: false };
  }
  const driver = await approvedDriver(driverId);
  if (!driver.isAvailable) throw new ServiceError("driver_unavailable");
  const today = riyadhDateString(now);
  const others = await prisma.$transaction(async (tx) => {
    await lockDriverRow(tx, driverId);
    await assertBelowLimit(tx, driverId, today, now);
    const upd = await tx.order.updateMany({ where: { id: offer.orderId, driverId: null, status: { in: [...DISPATCHABLE] } }, data: { driverId, dispatchState: "assigned" } });
    if (upd.count === 0) {
      await tx.deliveryOffer.update({ where: { id: offerId }, data: { response: "expired", respondedAt: now } });
      return null;
    }
    await tx.deliveryOffer.update({ where: { id: offerId }, data: { response: "accepted", respondedAt: now } });
    const rest = await tx.deliveryOffer.findMany({ where: { orderId: offer.orderId, response: "pending" }, select: { driverId: true } });
    await tx.deliveryOffer.updateMany({ where: { orderId: offer.orderId, response: "pending" }, data: { response: "expired", respondedAt: now } });
    return rest.map((r) => r.driverId);
  });
  if (others === null) throw new ServiceError("offer_taken");
  if (others.length) await publish({ type: "offer", rooms: others.map((id) => room.driver(id)), data: { orderId: offer.orderId, event: "taken" } });
  await announceAssignment(offer.orderId, driverId);
  await withdrawIfAtLimit(driverId, now);
  return { orderId: offer.orderId, accepted: true };
}

/** A claim is recorded as an accepted offer (wave 0, cycle 0) so "driver assigned" has a time (rule 18). */
async function recordClaim(tx: Prisma.TransactionClient, orderId: number, driverId: number, now: Date): Promise<void> {
  await tx.deliveryOffer.updateMany({ where: { orderId, response: "pending" }, data: { response: "expired", respondedAt: now } });
  await tx.deliveryOffer.create({ data: { orderId, driverId, waveNumber: 0, cycle: 0, offeredAt: now, expiresAt: now, response: "accepted", respondedAt: now } });
}

const claimableWhere = (today: string): Prisma.OrderWhereInput => ({
  fulfillmentType: "delivery",
  orderType: { in: ["scheduled", "package"] },
  status: { in: [...DISPATCHABLE] },
  driverId: null,
  scheduledDate: { gte: toDbDate(today) },
  // Pickup days are never listed, and a switched delivery day only once its fee is paid
  AND: [deliveryReleasedWhere()],
});

/**
 * Driver claims one scheduled/package order ahead of time (D2 I.6 "Package delivery").
 * Refused at the maximum of active deliveries of that order's day.
 */
export async function claimOrder(driverId: number, orderId: number): Promise<void> {
  await approvedDriver(driverId);
  const now = new Date();
  const today = riyadhDateString(now);
  const target = await prisma.order.findUnique({ where: { id: orderId }, select: { scheduledDate: true } });
  if (!target) throw new ServiceError("not_found");
  const day = target.scheduledDate ? dateOnly(target.scheduledDate) : today;
  const ok = await prisma.$transaction(async (tx) => {
    await lockDriverRow(tx, driverId);
    await assertBelowLimit(tx, driverId, day, now);
    const upd = await tx.order.updateMany({ where: { id: orderId, ...claimableWhere(today) }, data: { driverId, dispatchState: "assigned" } });
    if (upd.count === 0) return false;
    await recordClaim(tx, orderId, driverId, now);
    return true;
  });
  if (!ok) throw new ServiceError("offer_taken");
  await announceAssignment(orderId, driverId);
  if (day === today) await withdrawIfAtLimit(driverId, now);
}

// ---------------------------------------------------------------- driver pages

export interface OfferView {
  offerId: number;
  orderId: number;
  waveNumber: number;
  cycle: number;
  offeredAt: Date;
  expiresAt: Date;
  orderType: "instant" | "scheduled" | "package";
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  deliveryFee: number;
  itemsCount: number;
  paymentMethod: "card" | "cash" | null;
  cook: { id: number; kitchenName: string; district: string; lat: number; lng: number; mapsLink: string };
  customerDistrict: string | null;
  /** cook → customer, rounded */
  distanceKm: number | null;
  /** driver's last position → cook, rounded; null without a fresh position */
  distanceToCookKm: number | null;
}

/** Filter of the offers a driver can still answer (pending, not expired, order still without a driver). */
const liveOffersWhere = (driverId: number, now: Date): Prisma.DeliveryOfferWhereInput => ({
  driverId,
  response: "pending",
  expiresAt: { gt: now },
  order: { driverId: null, status: { in: [...DISPATCHABLE] } },
});

/** The driver's last position when it is fresh (setting location_freshness_minutes), else null. */
function freshPosition(d: { lastLatitude: Prisma.Decimal | null; lastLongitude: Prisma.Decimal | null; lastLocationAt: Date | null } | null, now: Date, freshnessMinutes: number): LatLng | null {
  if (!d || d.lastLatitude === null || d.lastLongitude === null || !isLocationFresh(d.lastLocationAt, now, freshnessMinutes)) return null;
  return { lat: toNumber(d.lastLatitude), lng: toNumber(d.lastLongitude) };
}

/** Live offers of the driver's home. An unavailable driver has none. */
export async function listOffersForDriver(driverId: number): Promise<OfferView[]> {
  const now = new Date();
  const [driver, settings] = await Promise.all([prisma.driver.findUnique({ where: { id: driverId }, select: { isAvailable: true, lastLatitude: true, lastLongitude: true, lastLocationAt: true } }), getSettings()]);
  if (!driver?.isAvailable) return [];
  const rows = await prisma.deliveryOffer.findMany({
    where: liveOffersWhere(driverId, now),
    include: { order: { include: { cook: { select: { id: true, kitchenName: true, district: true, latitude: true, longitude: true, mapsLink: true } }, address: { select: { district: true } }, payment: { select: { method: true } }, items: { select: { quantity: true } } } } },
    orderBy: { expiresAt: "asc" },
  });
  const me = freshPosition(driver, now, int(settings, "location_freshness_minutes"));
  return rows.map((r) => {
    const o = r.order;
    const cookPos = { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) };
    return {
      offerId: r.id,
      orderId: o.id,
      waveNumber: r.waveNumber,
      cycle: r.cycle,
      offeredAt: r.offeredAt,
      expiresAt: r.expiresAt,
      orderType: o.orderType,
      scheduledDate: o.scheduledDate ? dateOnly(o.scheduledDate) : null,
      windowStart: o.windowStart,
      windowEnd: o.windowEnd,
      deliveryFee: toNumber(o.deliveryFee),
      itemsCount: o.items.reduce((s, i) => s + i.quantity, 0),
      paymentMethod: o.payment?.method ?? null,
      cook: { id: o.cook.id, kitchenName: o.cook.kitchenName, district: o.cook.district, lat: cookPos.lat, lng: cookPos.lng, mapsLink: o.cook.mapsLink },
      customerDistrict: o.address?.district ?? null,
      distanceKm: o.distanceKm === null ? null : roundKm(toNumber(o.distanceKm)),
      distanceToCookKm: me ? roundKm(haversineKm(me, cookPos)) : null,
    };
  });
}

/** Number of live offers (tab bar badge; one count query instead of the full list). */
export async function countOffersForDriver(driverId: number): Promise<number> {
  const now = new Date();
  const driver = await prisma.driver.findUnique({ where: { id: driverId }, select: { isAvailable: true } });
  if (!driver?.isAvailable) return 0;
  return prisma.deliveryOffer.count({ where: liveOffersWhere(driverId, now) });
}

export interface ScheduledOrderCard {
  orderId: number;
  orderType: "scheduled" | "package";
  status: string;
  customerFirstName: string;
  district: string;
  lat: number;
  lng: number;
  deliveryFee: number;
  distanceFromCookKm: number | null;
  itemsCount: number;
}

export interface ScheduledGroup {
  key: string;
  cookId: number;
  kitchenName: string;
  cookDistrict: string;
  cookLat: number;
  cookLng: number;
  date: string;
  windowStart: string;
  windowEnd: string;
  distanceToCookKm: number | null;
  /** the driver already has the maximum of active deliveries on this day (claims refused) */
  atLimit: boolean;
  orders: ScheduledOrderCard[];
}

export interface ScheduledPage {
  today: string;
  /** setting max_active_deliveries_per_driver */
  maxActiveDeliveries: number;
  groups: ScheduledGroup[];
  mine: { orders: ScheduledOrderCard[] };
}

/** The driver's scheduled page: unclaimed orders grouped by cook/day/window, and what the driver already claimed. */
export async function listScheduledForDriver(driverId: number): Promise<ScheduledPage> {
  const now = new Date();
  const today = riyadhDateString(now);
  const settings = await getSettings();
  const max = int(settings, "max_active_deliveries_per_driver");
  const include = { cook: { select: { id: true, kitchenName: true, district: true, latitude: true, longitude: true } }, address: { select: { district: true, latitude: true, longitude: true } }, customer: { select: { firstName: true } }, items: { select: { quantity: true } } } as const;
  const [driver, open, mine, assigned] = await Promise.all([
    prisma.driver.findUnique({ where: { id: driverId }, select: { lastLatitude: true, lastLongitude: true, lastLocationAt: true } }),
    prisma.order.findMany({ where: { ...claimableWhere(today), scheduledDate: { gte: toDbDate(today), lte: toDbDate(addDays(today, SCHEDULED_HORIZON_DAYS)) } }, include, orderBy: [{ scheduledDate: "asc" }, { windowStart: "asc" }, { id: "asc" }] }),
    prisma.order.findMany({ where: { driverId, orderType: { in: ["scheduled", "package"] }, status: { in: [...DISPATCHABLE, "on_the_way"] } }, include, orderBy: [{ scheduledDate: "asc" }, { windowStart: "asc" }] }),
    assignedOrders(prisma, driverId),
  ]);
  const me = freshPosition(driver, now, int(settings, "location_freshness_minutes"));
  type Row = (typeof open)[number];
  const card = (o: Row): ScheduledOrderCard => ({
    orderId: o.id,
    orderType: o.orderType === "package" ? "package" : "scheduled",
    status: o.status,
    customerFirstName: o.customer.firstName,
    district: o.address?.district ?? "",
    lat: toNumber(o.address?.latitude),
    lng: toNumber(o.address?.longitude),
    deliveryFee: toNumber(o.deliveryFee),
    distanceFromCookKm: o.distanceKm === null ? null : roundKm(toNumber(o.distanceKm)),
    itemsCount: o.items.reduce((s, i) => s + i.quantity, 0),
  });
  const groups = new Map<string, ScheduledGroup>();
  for (const o of open) {
    if (!o.scheduledDate || !o.windowStart || !o.windowEnd || !o.address) continue;
    const date = dateOnly(o.scheduledDate);
    const key = `${o.cookId}|${date}|${o.windowStart}|${o.windowEnd}`;
    let g = groups.get(key);
    if (!g) {
      const cookPos = { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) };
      const atLimit = atDeliveryLimit(activeDeliveriesOn(assigned, date, today), max);
      g = { key, cookId: o.cookId, kitchenName: o.cook.kitchenName, cookDistrict: o.cook.district, cookLat: cookPos.lat, cookLng: cookPos.lng, date, windowStart: o.windowStart, windowEnd: o.windowEnd, distanceToCookKm: me ? roundKm(haversineKm(me, cookPos)) : null, atLimit, orders: [] };
      groups.set(key, g);
    }
    g.orders.push(card(o));
  }
  return {
    today,
    maxActiveDeliveries: max,
    groups: [...groups.values()],
    mine: {
      orders: mine.map(card),
    },
  };
}
