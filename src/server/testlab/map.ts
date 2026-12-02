// Data of the Test Lab map: every cook, every driver coloured by the
// state the offer rules see, and for a chosen order its kitchen, the customer's address, the
// driver's trail and "who gets the next wave and why not" (dispatch.previewWave). The driver states
// come from the same pure rule as the waves (offerEligibility, here without the radius), so the map
// can never disagree with the dispatch.
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { int, num } from "@/domain/settings";
import { NAME_SELECT, displayName } from "@/domain/names";
import { offerEligibility, type OfferBlock, type OfferRules } from "@/domain/dispatch-rules";
import { toNumber } from "@/lib/money";
import { haversineKm, roundKm, type LatLng } from "@/lib/geo";
import { driverFacts, offerRules, previewWave, type WavePreview } from "@/server/services/dispatch";
import { orderTrail } from "@/server/services/locations";
import { listLabHolds, type HoldMode } from "./hold";
import { simulatedDriverIds } from "./simulator";

/** Map colour: green available + fresh, grey unavailable, red ring stale or no location, purple at the delivery limit, dim not approved or suspended. */
export type DriverMapState = "available" | "unavailable" | "stale" | "busy" | "inactive";

export interface MapDriver {
  id: number;
  name: string;
  state: DriverMapState;
  /** the first offer rule that blocks this driver anywhere (radius aside), null when none */
  reason: OfferBlock | null;
  available: boolean;
  approval: string;
  account: string;
  position: LatLng | null;
  locationAt: string | null;
  loggedOutAt: string | null;
  activeDeliveries: number;
  /** orders of this driver in progress */
  orders: { id: number; status: string }[];
  hold: { mode: HoldMode; by: string } | null;
  simulating: boolean;
  /** distance to the selected kitchen, km */
  distanceKm: number | null;
}

export interface MapCook {
  id: number;
  name: string;
  district: string;
  position: LatLng;
  approved: boolean;
  open: boolean;
}

export interface MapOrder {
  id: number;
  status: string;
  orderType: string;
  fulfillmentType: string;
  dispatchState: string | null;
  cycle: number;
  cook: { id: number; name: string; position: LatLng };
  customer: { name: string; district: string; position: LatLng } | null;
  driver: { id: number; name: string } | null;
}

export interface MapState {
  now: string;
  rules: OfferRules;
  searchRadiusKm: number;
  locationIntervalSeconds: number;
  cooks: MapCook[];
  drivers: MapDriver[];
  selectedCookId: number | null;
  order: MapOrder | null;
  preview: WavePreview | null;
  trail: LatLng[];
}

function stateOf(reason: OfferBlock | null): DriverMapState {
  switch (reason) {
    case null:
      return "available";
    case "unavailable":
      return "unavailable";
    case "no_location":
    case "stale_location":
      return "stale";
    case "busy":
      return "busy";
    default:
      return "inactive";
  }
}

const point = (lat: unknown, lng: unknown): LatLng => ({ lat: toNumber(lat), lng: toNumber(lng) });

async function loadOrder(orderId: number): Promise<MapOrder | null> {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      orderType: true,
      fulfillmentType: true,
      dispatchState: true,
      dispatchCycles: true,
      cook: { select: { id: true, kitchenName: true, latitude: true, longitude: true } },
      customer: { select: NAME_SELECT },
      address: { select: { district: true, latitude: true, longitude: true } },
      driver: { select: { id: true, ...NAME_SELECT } },
    },
  });
  if (!o) return null;
  return {
    id: o.id,
    status: o.status,
    orderType: o.orderType,
    fulfillmentType: o.fulfillmentType,
    dispatchState: o.dispatchState,
    cycle: Math.max(1, o.dispatchCycles),
    cook: { id: o.cook.id, name: o.cook.kitchenName, position: point(o.cook.latitude, o.cook.longitude) },
    customer: o.address ? { name: displayName(o.customer), district: o.address.district, position: point(o.address.latitude, o.address.longitude) } : null,
    driver: o.driver ? { id: o.driver.id, name: displayName(o.driver) } : null,
  };
}

export async function mapState(input: { orderId?: number | null; cookId?: number | null }, now: Date = new Date()): Promise<MapState> {
  const settings = await getSettings();
  const rules = offerRules(settings);
  const [cookRows, driverRows, facts, inProgress, order] = await Promise.all([
    prisma.homeCook.findMany({ select: { id: true, kitchenName: true, district: true, latitude: true, longitude: true, approvalStatus: true, accountStatus: true, isOpenNow: true }, orderBy: { id: "asc" } }),
    prisma.driver.findMany({ select: { id: true, ...NAME_SELECT, approvalStatus: true, accountStatus: true, loggedOutAt: true }, orderBy: { id: "asc" } }),
    driverFacts(prisma, {}, now),
    prisma.order.findMany({ where: { driverId: { not: null }, status: { in: ["preparing", "ready", "on_the_way"] } }, select: { id: true, driverId: true, status: true } }),
    input.orderId ? loadOrder(input.orderId) : Promise.resolve(null),
  ]);
  const cooks: MapCook[] = cookRows.map((c) => ({ id: c.id, name: c.kitchenName, district: c.district, position: point(c.latitude, c.longitude), approved: c.approvalStatus === "approved" && c.accountStatus === "active", open: c.isOpenNow }));
  const selectedCookId = input.cookId ?? order?.cook.id ?? null;
  const selectedCook = cooks.find((c) => c.id === selectedCookId) ?? null;
  const holds = listLabHolds();
  const simulating = simulatedDriverIds();
  const factsById = new Map(facts.map((f) => [f.driverId, f]));
  const anyRadius = { ...rules, radiusKm: Number.POSITIVE_INFINITY };

  const drivers: MapDriver[] = driverRows.map((d) => {
    const f = factsById.get(d.id);
    const e = f ? offerEligibility(f, f.location ?? { lat: 0, lng: 0 }, anyRadius, now) : null;
    const reason = e ? e.reason : "not_approved";
    const hold = holds.get(d.id);
    return {
      id: d.id,
      name: displayName(d),
      state: stateOf(reason),
      reason,
      available: f?.available ?? false,
      approval: d.approvalStatus,
      account: d.accountStatus,
      position: f?.location ?? null,
      locationAt: f?.locationAt ? f.locationAt.toISOString() : null,
      loggedOutAt: d.loggedOutAt ? d.loggedOutAt.toISOString() : null,
      activeDeliveries: f?.activeDeliveries ?? 0,
      orders: inProgress.filter((o) => o.driverId === d.id).map((o) => ({ id: o.id, status: o.status })),
      hold: hold ? { mode: hold.mode, by: hold.by } : null,
      simulating: simulating.has(d.id),
      distanceKm: selectedCook && f?.location ? roundKm(haversineKm(f.location, selectedCook.position)) : null,
    };
  });

  const delivery = order?.fulfillmentType === "delivery";
  const [preview, trail] = await Promise.all([
    order && delivery ? previewWave(order.id, now) : Promise.resolve(null),
    order && delivery ? orderTrail(order.id) : Promise.resolve([]),
  ]);

  return {
    now: now.toISOString(),
    rules,
    searchRadiusKm: num(settings, "customer_search_radius_km"),
    locationIntervalSeconds: int(settings, "location_update_interval_seconds"),
    cooks,
    drivers,
    selectedCookId,
    order,
    preview,
    trail: trail.map((p) => ({ lat: p.lat, lng: p.lng })),
  };
}
