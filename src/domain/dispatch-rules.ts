// Who may receive a delivery offer, which orders count as a driver's active deliveries, and when a
// logged-out driver stops being available. Pure rules: the services read the rows and the settings,
// these functions decide, so the same rule is used by the waves, the claims and the Test Lab.
import { haversineKm, type LatLng } from "@/lib/geo";

const MINUTE_MS = 60_000;

// ---------------------------------------------------------------- offer eligibility

/** What the offer rules need to know about one driver. */
export interface DriverFacts {
  driverId: number;
  /** approval_status = approved */
  approved: boolean;
  /** account_status = active (not suspended) */
  active: boolean;
  /** is_available */
  available: boolean;
  /** last known position (last_latitude / last_longitude), null when never located */
  location: LatLng | null;
  /** last_location_at */
  locationAt: Date | null;
  /** deliveries in progress today (see countsAsActiveDelivery) */
  activeDeliveries: number;
}

/** The three offer settings: driver_offer_radius_km, location_freshness_minutes, max_active_deliveries_per_driver. */
export interface OfferRules {
  radiusKm: number;
  freshnessMinutes: number;
  maxActiveDeliveries: number;
}

/** Why a driver does not get an offer, in the order the rules are checked. */
export type OfferBlock = "not_approved" | "suspended" | "unavailable" | "no_location" | "stale_location" | "outside_radius" | "busy";

export interface Eligibility {
  eligible: boolean;
  /** the first rule that blocks the driver; null when eligible */
  reason: OfferBlock | null;
  /** straight-line distance from the driver's last position to the cook; null without a position */
  distanceKm: number | null;
}

/** True when the position was recorded within the freshness time (a missing time is never fresh). */
export function isLocationFresh(at: Date | null, now: Date, freshnessMinutes: number): boolean {
  if (!at) return false;
  return now.getTime() - at.getTime() <= freshnessMinutes * MINUTE_MS;
}

/** Whole minutes since a time (0 for a time in the future). */
export function minutesSince(at: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - at.getTime()) / MINUTE_MS));
}

/** True when the driver already has the maximum number of active deliveries. */
export function atDeliveryLimit(activeDeliveries: number, maxActiveDeliveries: number): boolean {
  return activeDeliveries >= Math.max(1, maxActiveDeliveries);
}

/**
 * Spec rule 8: an offer goes only to an approved, active and available driver whose location is
 * fresh, who is inside the offer radius around the cook, and who is below the maximum of active
 * deliveries. The distance is reported even when another rule blocks the driver (Test Lab view).
 */
export function offerEligibility(d: DriverFacts, pickup: LatLng, rules: OfferRules, now: Date): Eligibility {
  const distanceKm = d.location ? haversineKm(d.location, pickup) : null;
  const block = (reason: OfferBlock): Eligibility => ({ eligible: false, reason, distanceKm });
  if (!d.approved) return block("not_approved");
  if (!d.active) return block("suspended");
  if (!d.available) return block("unavailable");
  if (!d.location) return block("no_location");
  if (!isLocationFresh(d.locationAt, now, rules.freshnessMinutes)) return block("stale_location");
  if (distanceKm === null || distanceKm > rules.radiusKm) return block("outside_radius");
  if (atDeliveryLimit(d.activeDeliveries, rules.maxActiveDeliveries)) return block("busy");
  return { eligible: true, reason: null, distanceKm };
}

// ---------------------------------------------------------------- active deliveries

/** Order statuses in which an assigned order is still a delivery to do. */
export const ACTIVE_DELIVERY_STATUSES = ["preparing", "ready", "on_the_way"] as const;

export interface AssignedOrderFacts {
  status: string;
  orderType: "instant" | "scheduled" | "package";
  /** YYYY-MM-DD (Riyadh) for scheduled and package orders, null for instant ones */
  scheduledDate: string | null;
}

/**
 * Whether an order assigned to a driver counts as one of the driver's active deliveries on `day`
 * (YYYY-MM-DD, Riyadh), `today` being the current Riyadh date. Today counts instant orders in
 * progress, scheduled orders of today (or late ones from earlier days) and anything on the way. A
 * later day counts only the orders claimed for that day. So claims for next week do not block the
 * instant offers of today, and the maximum applies per day.
 */
export function countsAsActiveDelivery(o: AssignedOrderFacts, day: string, today: string): boolean {
  if (!(ACTIVE_DELIVERY_STATUSES as readonly string[]).includes(o.status)) return false;
  if (day === today) {
    if (o.status === "on_the_way") return true;
    return o.scheduledDate === null || o.scheduledDate <= today;
  }
  return o.scheduledDate === day && o.status !== "on_the_way";
}

/** Number of active deliveries on `day` among a driver's assigned orders. */
export function activeDeliveriesOn(orders: AssignedOrderFacts[], day: string, today: string): number {
  return orders.filter((o) => countsAsActiveDelivery(o, day, today)).length;
}

/**
 * While this order is assigned, the driver's browser keeps sending its position even when the
 * driver is "unavailable": the order is on the way or ready to collect, or it is an
 * instant order the driver accepted and is heading to the cook for.
 */
export function needsLocationSharing(o: AssignedOrderFacts): boolean {
  if (o.status === "on_the_way" || o.status === "ready") return true;
  return o.status === "preparing" && o.orderType === "instant";
}

/** The browser sends (and the server stores) positions while the driver is available or delivering. */
export function shouldShareLocation(available: boolean, orders: AssignedOrderFacts[]): boolean {
  return available || orders.some(needsLocationSharing);
}

// ---------------------------------------------------------------- logout grace

/** The time a logged-out driver turns unavailable by itself (setting logout_grace_minutes). */
export function logoutGraceEndsAt(loggedOutAt: Date, graceMinutes: number): Date {
  return new Date(loggedOutAt.getTime() + graceMinutes * MINUTE_MS);
}

/** True once the grace time after logging out has passed (false when not logged out). */
export function logoutGraceOver(loggedOutAt: Date | null, now: Date, graceMinutes: number): boolean {
  if (!loggedOutAt) return false;
  return now.getTime() >= logoutGraceEndsAt(loggedOutAt, graceMinutes).getTime();
}

/** Drivers logged out at or before this time are past the grace time (used by the worker query). */
export function logoutGraceCutoff(now: Date, graceMinutes: number): Date {
  return new Date(now.getTime() - graceMinutes * MINUTE_MS);
}

// ---------------------------------------------------------------- "no driver yet"

export interface DispatchFacts {
  fulfillmentType: "delivery" | "pickup";
  driverId: number | null;
  status: string;
  /** null | waving | cooldown | assigned | stopped */
  dispatchState: string | null;
  /** set when a whole cycle ended without a driver (the start of the cooldown) */
  noDriverNotifiedAt: Date | null;
}

/**
 * «لم يقبل أي سائق الطلب بعد»: a delivery order that still waits for a driver after at least one
 * whole cycle of offers (or with nobody inside the radius at all) ended without an acceptance.
 */
export function noDriverYet(o: DispatchFacts): boolean {
  if (o.fulfillmentType !== "delivery" || o.driverId !== null) return false;
  if (o.status !== "preparing" && o.status !== "ready") return false;
  return o.dispatchState === "cooldown" || o.noDriverNotifiedAt !== null;
}

// ---------------------------------------------------------------- customer tracking

/** The tracking card says "not updated" after this many location intervals without a point. */
export const TRACKING_STALE_INTERVALS = 2;

/** True when the driver's last point is older than TRACKING_STALE_INTERVALS update intervals. */
export function trackingStale(at: Date | null, now: Date, intervalSeconds: number): boolean {
  if (!at) return true;
  return now.getTime() - at.getTime() > TRACKING_STALE_INTERVALS * Math.max(1, intervalSeconds) * 1000;
}
