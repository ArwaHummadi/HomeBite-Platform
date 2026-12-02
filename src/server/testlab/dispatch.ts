// Test Lab dispatch inspector and controls. Shows the offers and waves of
// one order and "who gets the next wave and why not" (dispatch.previewWave), and drives the real
// dispatch without copying its logic: start = startDispatch; next wave / expire = the pending
// offers' expiry is moved to now, then the worker's own tick() runs; end cooldown = the cooldown
// start is moved back by the offer timeout, then tick(); stop = stopDispatch; accept and reject as
// a driver = respondToOffer. tick() handles every order exactly as the worker would on its next
// run, and its conditional updates make a parallel worker run harmless.
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { NAME_SELECT, displayName } from "@/domain/names";
import { noDriverYet } from "@/domain/dispatch-rules";
import { toNumber } from "@/lib/money";
import { haversineKm, roundKm } from "@/lib/geo";
import { previewWave, respondToOffer, startDispatch, stopDispatch, tick, type WavePreview } from "@/server/services/dispatch";
import { ServiceError } from "@/server/services/errors";
import { labAudit } from "./audit";
import { LabError } from "./errors";

export interface LabOffer {
  id: number;
  driverId: number;
  driverName: string;
  cycle: number;
  waveNumber: number;
  offeredAt: string;
  expiresAt: string;
  response: string;
  respondedAt: string | null;
  /** driver's last position to the kitchen now, km */
  distanceKm: number | null;
}

export interface DispatchView {
  now: string;
  order: {
    id: number;
    status: string;
    orderType: string;
    fulfillmentType: string;
    dispatchState: string | null;
    cycle: number;
    noDriverNotifiedAt: string | null;
    cooldownEndsAt: string | null;
    noDriverYet: boolean;
    cook: string;
    customer: string;
    driver: { id: number; name: string } | null;
    /** whether the real flow would run waves for it now, with the reason when not */
    dispatchable: boolean;
    whyNot: string | null;
  };
  offers: LabOffer[];
  preview: WavePreview | null;
  offerTimeoutSeconds: number;
  waveSize: number;
}

/** The real flow starts waves for a delivery order without a driver: instant once accepted, scheduled/package once ready. */
function dispatchability(o: { fulfillmentType: string; driverId: number | null; status: string; orderType: string }): string | null {
  if (o.fulfillmentType !== "delivery") return "pickup order: no driver needed";
  if (o.driverId !== null) return "a driver is already assigned";
  if (o.status !== "preparing" && o.status !== "ready") return `status is ${o.status} (the cook must accept it first)`;
  if (o.orderType !== "instant" && o.status !== "ready") return "scheduled and package orders are dispatched once the cook presses «جاهز»";
  return null;
}

async function loadOrder(orderId: number) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      cook: { select: { kitchenName: true, latitude: true, longitude: true } },
      customer: { select: NAME_SELECT },
      driver: { select: { id: true, ...NAME_SELECT } },
      offers: { include: { driver: { select: { ...NAME_SELECT, lastLatitude: true, lastLongitude: true } } }, orderBy: [{ cycle: "asc" }, { waveNumber: "asc" }, { id: "asc" }] },
    },
  });
  if (!o) throw new ServiceError("not_found");
  return o;
}

export async function dispatchView(orderId: number, now: Date = new Date()): Promise<DispatchView> {
  const [o, settings] = await Promise.all([loadOrder(orderId), getSettings()]);
  const timeout = int(settings, "offer_timeout_seconds");
  const cookPos = { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) };
  const whyNot = dispatchability(o);
  return {
    now: now.toISOString(),
    order: {
      id: o.id,
      status: o.status,
      orderType: o.orderType,
      fulfillmentType: o.fulfillmentType,
      dispatchState: o.dispatchState,
      cycle: Math.max(1, o.dispatchCycles),
      noDriverNotifiedAt: o.noDriverNotifiedAt?.toISOString() ?? null,
      cooldownEndsAt: o.dispatchState === "cooldown" && o.noDriverNotifiedAt ? new Date(o.noDriverNotifiedAt.getTime() + timeout * 1000).toISOString() : null,
      noDriverYet: noDriverYet(o),
      cook: o.cook.kitchenName,
      customer: displayName(o.customer),
      driver: o.driver ? { id: o.driver.id, name: displayName(o.driver) } : null,
      dispatchable: whyNot === null,
      whyNot,
    },
    offers: o.offers.map((x) => ({
      id: x.id,
      driverId: x.driverId,
      driverName: displayName(x.driver),
      cycle: x.cycle,
      waveNumber: x.waveNumber,
      offeredAt: x.offeredAt.toISOString(),
      expiresAt: x.expiresAt.toISOString(),
      response: x.response,
      respondedAt: x.respondedAt?.toISOString() ?? null,
      distanceKm: x.driver.lastLatitude !== null && x.driver.lastLongitude !== null ? roundKm(haversineKm({ lat: toNumber(x.driver.lastLatitude), lng: toNumber(x.driver.lastLongitude) }, cookPos)) : null,
    })),
    preview: o.fulfillmentType === "delivery" ? await previewWave(o.id, now) : null,
    offerTimeoutSeconds: timeout,
    waveSize: int(settings, "offer_wave_size"),
  };
}

export type DispatchAction = "start" | "next_wave" | "expire_offers" | "end_cooldown" | "stop";

/** Moves the expiry of this order's open offers to just before now (the offers are then over). */
async function expireOpenOffers(orderId: number, now: Date): Promise<number> {
  const r = await prisma.deliveryOffer.updateMany({ where: { orderId, response: "pending", expiresAt: { gt: now } }, data: { expiresAt: new Date(now.getTime() - 1000) } });
  return r.count;
}

/** Moves the start of the cooldown back by the offer timeout (the cooldown is then over). */
async function endCooldown(orderId: number, now: Date): Promise<boolean> {
  const timeout = int(await getSettings(), "offer_timeout_seconds") * 1000;
  const r = await prisma.order.updateMany({ where: { id: orderId, dispatchState: "cooldown" }, data: { noDriverNotifiedAt: new Date(now.getTime() - timeout - 1000) } });
  return r.count > 0;
}

function summary(o: { dispatchState: string | null; dispatchCycles: number; offers: { cycle: number; waveNumber: number }[] }) {
  const cycle = Math.max(1, o.dispatchCycles);
  return { state: o.dispatchState, cycle, wave: o.offers.filter((x) => x.cycle === cycle).reduce((m, x) => Math.max(m, x.waveNumber), 0) };
}

export async function dispatchAction(orderId: number, action: DispatchAction): Promise<{ result: string; before: ReturnType<typeof summary>; after: ReturnType<typeof summary> }> {
  const now = new Date();
  const o = await loadOrder(orderId);
  const before = summary(o);
  const whyNot = dispatchability(o);
  let result: string;

  const runTick = async (prefix: string) => {
    const t = await tick(now);
    return `${prefix}; tick: ${t.waves} wave(s), ${t.restarted} cycle restart(s)`;
  };

  switch (action) {
    case "start":
      if (whyNot) throw new LabError("not_dispatchable", 409, { reason: whyNot });
      await startDispatch(orderId, now);
      result = "startDispatch called";
      break;
    case "next_wave":
      if (o.dispatchState === "waving") result = await runTick(`${await expireOpenOffers(orderId, now)} open offer(s) expired`);
      else if (o.dispatchState === "cooldown") {
        await endCooldown(orderId, now);
        result = await runTick("cooldown ended");
      } else {
        if (whyNot) throw new LabError("not_dispatchable", 409, { reason: whyNot });
        await startDispatch(orderId, now);
        result = "dispatch was not running: startDispatch called";
      }
      break;
    case "expire_offers": {
      const n = await expireOpenOffers(orderId, now);
      if (!n) throw new LabError("no_open_offers", 409);
      result = await runTick(`${n} open offer(s) expired`);
      break;
    }
    case "end_cooldown":
      if (!(await endCooldown(orderId, now))) throw new LabError("not_in_cooldown", 409, { state: o.dispatchState });
      result = await runTick("cooldown ended");
      break;
    case "stop":
      await stopDispatch(orderId, now);
      result = "stopDispatch called";
      break;
  }

  const after = summary(await loadOrder(orderId));
  // the real rules may still decline (for example a package day switched to delivery waits for its fee payment)
  if (action !== "stop" && before.state === after.state && before.cycle === after.cycle && before.wave === after.wave) result += " (no change: the dispatch rules did not start a new wave)";
  await labAudit(`dispatch.${action}`, { type: "order", id: orderId }, { result, before, after });
  return { result, before, after };
}

export type OfferAction = "accept" | "reject" | "expire";

/** Acts on one offer as its driver (accept / reject) or as the clock (expire). */
export async function offerAction(offerId: number, action: OfferAction): Promise<{ result: string; orderId: number }> {
  const offer = await prisma.deliveryOffer.findUnique({ where: { id: offerId }, select: { id: true, orderId: true, driverId: true, response: true } });
  if (!offer) throw new ServiceError("not_found");
  let result: string;
  if (action === "expire") {
    const now = new Date();
    const r = await prisma.deliveryOffer.updateMany({ where: { id: offerId, response: "pending" }, data: { expiresAt: new Date(now.getTime() - 1000) } });
    if (!r.count) throw new LabError("not_pending", 409, { response: offer.response });
    const t = await tick(now);
    result = `offer expired; tick: ${t.waves} wave(s), ${t.restarted} cycle restart(s)`;
  } else {
    const r = await respondToOffer(offer.driverId, offerId, action === "accept");
    result = r.accepted ? `accepted: driver #${offer.driverId} is assigned to order #${r.orderId}` : "rejected (this driver is excluded from later cycles)";
  }
  await labAudit(`offer.${action}`, { type: "offer", id: offerId }, { orderId: offer.orderId, driverId: offer.driverId, result });
  return { result, orderId: offer.orderId };
}
