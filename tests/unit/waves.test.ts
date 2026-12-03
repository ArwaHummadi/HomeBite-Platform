// Dispatch waves (D2 I.5 step 8).
import { describe, expect, it } from "vitest";
import type { OfferRules } from "@/domain/dispatch-rules";
import { offerExpiry, rankCandidates, selectWave, type DriverCandidate } from "@/domain/waves";

const now = new Date("2026-11-28T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const rules: OfferRules = { radiusKm: 10, freshnessMinutes: 30, maxActiveDeliveries: 3 };
const pickup = { lat: 27.021, lng: 49.629 }; // Mazaq Khatoon, Jubail

function driver(driverId: number, location: { lat: number; lng: number } | null, extra: Partial<DriverCandidate> = {}): DriverCandidate {
  return { driverId, approved: true, active: true, available: true, location, locationAt: location ? minutesAgo(1) : null, activeDeliveries: 0, ...extra };
}

const A = driver(1, { lat: 27.02, lng: 49.62 }); // ~0.9 km
const B = driver(2, { lat: 27.034, lng: 49.63 }); // ~1.4 km
const C = driver(3, { lat: 27.04, lng: 49.612 }); // ~2.7 km
const D = driver(4, { lat: 27.05, lng: 49.6 }); // ~4.3 km
const E = driver(5, null); // never located
const all = [D, E, C, A, B];
const base = { pickup, alreadyOffered: new Set<number>(), excluded: new Set<number>(), rules, now };

describe("selectWave", () => {
  it("picks the nearest eligible drivers first", () => {
    const w = selectWave({ ...base, candidates: all, waveSize: 3 });
    expect(w.driverIds).toEqual([1, 2, 3]);
    expect(w.exhausted).toBe(false);
  });

  it("skips drivers already offered in this cycle; a driver without a location never gets an offer", () => {
    const w = selectWave({ ...base, candidates: all, alreadyOffered: new Set([1, 2, 3]), waveSize: 3 });
    expect(w.driverIds).toEqual([4]);
  });

  it("excludes explicit rejecters", () => {
    const w = selectWave({ ...base, candidates: all, alreadyOffered: new Set([1, 2, 3]), excluded: new Set([4]), waveSize: 3 });
    expect(w.driverIds).toEqual([]);
    expect(w.exhausted).toBe(true);
  });

  it("reports exhaustion when nobody is left", () => {
    expect(selectWave({ ...base, candidates: all, alreadyOffered: new Set([1, 2, 3, 4]), waveSize: 3 }).exhausted).toBe(true);
    expect(selectWave({ ...base, candidates: [], waveSize: 3 }).exhausted).toBe(true);
  });

  it("offers at least one driver even with a wave size of zero", () => {
    expect(selectWave({ ...base, candidates: all, waveSize: 0 }).driverIds).toEqual([1]);
  });

  it("never offers a driver outside the offer radius (the far driver test)", () => {
    const far = driver(9, { lat: 26.43, lng: 50.1 }); // Dammam, ~80 km
    const w = selectWave({ ...base, candidates: [far], waveSize: 3 });
    expect(w.driverIds).toEqual([]);
    expect(w.exhausted).toBe(true);
    expect(selectWave({ ...base, candidates: [far], rules: { ...rules, radiusKm: 100 }, waveSize: 3 }).driverIds).toEqual([9]);
  });

  it("skips stale, unavailable, suspended, unapproved and busy drivers", () => {
    const stale = driver(11, { lat: 27.02, lng: 49.62 }, { locationAt: minutesAgo(31) });
    const off = driver(12, { lat: 27.02, lng: 49.62 }, { available: false });
    const suspended = driver(13, { lat: 27.02, lng: 49.62 }, { active: false });
    const pending = driver(14, { lat: 27.02, lng: 49.62 }, { approved: false });
    const busy = driver(15, { lat: 27.02, lng: 49.62 }, { activeDeliveries: 3 });
    const w = selectWave({ ...base, candidates: [stale, off, suspended, pending, busy, D], waveSize: 3 });
    expect(w.driverIds).toEqual([4]);
  });
});

describe("rankCandidates", () => {
  it("gives every driver a reason, eligible ones first and nearest first", () => {
    const stale = driver(11, { lat: 27.02, lng: 49.62 }, { locationAt: minutesAgo(45) });
    const ranked = rankCandidates({ ...base, candidates: [stale, E, B, A], alreadyOffered: new Set([2]) });
    expect(ranked.map((r) => [r.driverId, r.status])).toEqual([
      [1, "eligible"],
      [11, "stale_location"],
      [2, "already_offered"],
      [5, "no_location"],
    ]);
    expect(ranked[0].distanceKm).toBeGreaterThan(0.5);
    expect(ranked[3].distanceKm).toBeNull();
  });

  it("names a rejecter even when other rules would also block", () => {
    const ranked = rankCandidates({ ...base, candidates: [driver(7, { lat: 27.02, lng: 49.62 }, { available: false })], excluded: new Set([7]) });
    expect(ranked[0].status).toBe("rejected_earlier");
  });
});

describe("offerExpiry", () => {
  it("adds the timeout in seconds", () => {
    const t0 = new Date("2026-11-08T12:00:00Z");
    expect(offerExpiry(t0, 60).toISOString()).toBe("2026-11-08T12:01:00.000Z");
    expect(offerExpiry(t0, 0).getTime()).toBe(t0.getTime());
  });
});
