// Offer eligibility, active deliveries, logout grace, "no driver yet" and tracking freshness.
import { describe, expect, it } from "vitest";
import {
  activeDeliveriesOn,
  atDeliveryLimit,
  countsAsActiveDelivery,
  isLocationFresh,
  logoutGraceCutoff,
  logoutGraceEndsAt,
  logoutGraceOver,
  minutesSince,
  noDriverYet,
  offerEligibility,
  shouldShareLocation,
  trackingStale,
  type DriverFacts,
} from "@/domain/dispatch-rules";

const now = new Date("2026-11-28T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const rules = { radiusKm: 10, freshnessMinutes: 30, maxActiveDeliveries: 2 };
const cook = { lat: 27.021, lng: 49.629 };
const near = { lat: 27.02, lng: 49.62 };
const ok: DriverFacts = { driverId: 1, approved: true, active: true, available: true, location: near, locationAt: minutesAgo(1), activeDeliveries: 0 };

describe("isLocationFresh", () => {
  it("is fresh up to the freshness time and stale after it", () => {
    expect(isLocationFresh(minutesAgo(30), now, 30)).toBe(true);
    expect(isLocationFresh(minutesAgo(31), now, 30)).toBe(false);
    expect(isLocationFresh(null, now, 30)).toBe(false);
  });
  it("counts whole minutes", () => {
    expect(minutesSince(minutesAgo(45.7), now)).toBe(45);
    expect(minutesSince(new Date(now.getTime() + 60_000), now)).toBe(0);
  });
});

describe("offerEligibility", () => {
  it("accepts an approved, active, available, fresh driver inside the radius below the limit", () => {
    const e = offerEligibility(ok, cook, rules, now);
    expect(e.eligible).toBe(true);
    expect(e.reason).toBeNull();
    expect(e.distanceKm).toBeGreaterThan(0);
  });
  it("names the first blocking rule in order", () => {
    expect(offerEligibility({ ...ok, approved: false, available: false }, cook, rules, now).reason).toBe("not_approved");
    expect(offerEligibility({ ...ok, active: false }, cook, rules, now).reason).toBe("suspended");
    expect(offerEligibility({ ...ok, available: false }, cook, rules, now).reason).toBe("unavailable");
    expect(offerEligibility({ ...ok, location: null, locationAt: null }, cook, rules, now).reason).toBe("no_location");
    expect(offerEligibility({ ...ok, locationAt: minutesAgo(31) }, cook, rules, now).reason).toBe("stale_location");
    expect(offerEligibility({ ...ok, location: { lat: 26.43, lng: 50.1 } }, cook, rules, now).reason).toBe("outside_radius");
    expect(offerEligibility({ ...ok, activeDeliveries: 2 }, cook, rules, now).reason).toBe("busy");
  });
  it("keeps the distance of a blocked driver (Test Lab view)", () => {
    expect(offerEligibility({ ...ok, available: false }, cook, rules, now).distanceKm).toBeGreaterThan(0);
  });
});

describe("active deliveries", () => {
  const today = "2026-11-28";
  it("today counts instant orders in progress, today's and late scheduled orders, and anything on the way", () => {
    expect(countsAsActiveDelivery({ status: "preparing", orderType: "instant", scheduledDate: null }, today, today)).toBe(true);
    expect(countsAsActiveDelivery({ status: "ready", orderType: "scheduled", scheduledDate: today }, today, today)).toBe(true);
    expect(countsAsActiveDelivery({ status: "preparing", orderType: "package", scheduledDate: "2026-11-27" }, today, today)).toBe(true);
    expect(countsAsActiveDelivery({ status: "on_the_way", orderType: "scheduled", scheduledDate: today }, today, today)).toBe(true);
  });
  it("claims for later days do not count today, and count on their own day", () => {
    const later = { status: "preparing", orderType: "scheduled" as const, scheduledDate: "2026-12-01" };
    expect(countsAsActiveDelivery(later, today, today)).toBe(false);
    expect(countsAsActiveDelivery(later, "2026-12-01", today)).toBe(true);
    expect(countsAsActiveDelivery(later, "2026-12-02", today)).toBe(false);
  });
  it("finished or pending orders never count", () => {
    for (const status of ["pending", "delivered", "cancelled", "rejected"]) expect(countsAsActiveDelivery({ status, orderType: "instant", scheduledDate: null }, today, today)).toBe(false);
  });
  it("counts per day and applies the maximum", () => {
    const orders = [
      { status: "on_the_way", orderType: "instant" as const, scheduledDate: null },
      { status: "preparing", orderType: "scheduled" as const, scheduledDate: "2026-12-01" },
      { status: "ready", orderType: "package" as const, scheduledDate: today },
    ];
    expect(activeDeliveriesOn(orders, today, today)).toBe(2);
    expect(activeDeliveriesOn(orders, "2026-12-01", today)).toBe(1);
    expect(atDeliveryLimit(2, 2)).toBe(true);
    expect(atDeliveryLimit(1, 2)).toBe(false);
    expect(atDeliveryLimit(0, 0)).toBe(false); // a limit below one is read as one
    expect(atDeliveryLimit(1, 0)).toBe(true);
  });
});

describe("location sharing", () => {
  it("shares while available, or while a delivery is in progress even when unavailable", () => {
    expect(shouldShareLocation(true, [])).toBe(true);
    expect(shouldShareLocation(false, [])).toBe(false);
    expect(shouldShareLocation(false, [{ status: "on_the_way", orderType: "scheduled", scheduledDate: null }])).toBe(true);
    expect(shouldShareLocation(false, [{ status: "ready", orderType: "package", scheduledDate: null }])).toBe(true);
    expect(shouldShareLocation(false, [{ status: "preparing", orderType: "instant", scheduledDate: null }])).toBe(true);
    // a claim for later in "preparing" does not make an unavailable driver share all day
    expect(shouldShareLocation(false, [{ status: "preparing", orderType: "scheduled", scheduledDate: "2026-12-01" }])).toBe(false);
  });
});

describe("logout grace", () => {
  it("ends the grace time after the setting's minutes", () => {
    const out = minutesAgo(60);
    expect(logoutGraceEndsAt(out, 60).getTime()).toBe(now.getTime());
    expect(logoutGraceOver(out, now, 60)).toBe(true);
    expect(logoutGraceOver(minutesAgo(59), now, 60)).toBe(false);
    expect(logoutGraceOver(null, now, 60)).toBe(false);
  });
  it("gives the worker cutoff", () => {
    expect(logoutGraceCutoff(now, 60).getTime()).toBe(minutesAgo(60).getTime());
  });
});

describe("noDriverYet", () => {
  const waiting = { fulfillmentType: "delivery" as const, driverId: null, status: "ready", dispatchState: "waving", noDriverNotifiedAt: null };
  it("shows after a cycle without a driver, during the cooldown and after it", () => {
    expect(noDriverYet(waiting)).toBe(false);
    expect(noDriverYet({ ...waiting, dispatchState: "cooldown", noDriverNotifiedAt: now })).toBe(true);
    expect(noDriverYet({ ...waiting, dispatchState: "waving", noDriverNotifiedAt: now })).toBe(true);
  });
  it("never shows once a driver is assigned, for pickup or for a finished order", () => {
    expect(noDriverYet({ ...waiting, driverId: 4, noDriverNotifiedAt: now })).toBe(false);
    expect(noDriverYet({ ...waiting, fulfillmentType: "pickup", noDriverNotifiedAt: now })).toBe(false);
    expect(noDriverYet({ ...waiting, status: "delivered", noDriverNotifiedAt: now })).toBe(false);
  });
});

describe("trackingStale", () => {
  it("is stale after two update intervals without a point", () => {
    expect(trackingStale(new Date(now.getTime() - 29_000), now, 15)).toBe(false);
    expect(trackingStale(new Date(now.getTime() - 31_000), now, 15)).toBe(true);
    expect(trackingStale(null, now, 15)).toBe(true);
  });
});
