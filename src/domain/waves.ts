// Dispatch in waves (D2 I.5 step 8). Pure
// selection logic; the dispatch service persists DELIVERY_OFFER rows and the worker starts the next
// wave when one is exhausted. Who may get an offer at all is decided by offerEligibility
// (dispatch-rules.ts): approved, active, available, fresh location, inside the offer radius around
// the cook, below the maximum of active deliveries.
import type { LatLng } from "@/lib/geo";
import { offerEligibility, type DriverFacts, type OfferBlock, type OfferRules } from "./dispatch-rules";

export type DriverCandidate = DriverFacts;

/** Why a driver is (or is not) in the next wave: eligible, an offer rule, or a rule of this order. */
export type CandidateStatus = "eligible" | OfferBlock | "rejected_earlier" | "already_offered";

export interface RankedCandidate {
  driverId: number;
  status: CandidateStatus;
  /** straight-line distance to the cook, null without a known position */
  distanceKm: number | null;
}

export interface WaveSelection {
  driverIds: number[];
  /** true when no driver is left to offer in this cycle */
  exhausted: boolean;
}

export interface WaveInput {
  pickup: LatLng;
  candidates: DriverCandidate[];
  /** drivers already offered this order in the current cycle */
  alreadyOffered: Set<number>;
  /** drivers who rejected this order (excluded from every later cycle) */
  excluded: Set<number>;
  rules: OfferRules;
  now: Date;
}

/**
 * Every candidate with its status, eligible ones first (nearest first), then the others by distance
 * (unknown positions last). The Test Lab shows this list as "who gets the next wave and why not".
 */
export function rankCandidates(p: WaveInput): RankedCandidate[] {
  const ranked = p.candidates.map((c): RankedCandidate => {
    const e = offerEligibility(c, p.pickup, p.rules, p.now);
    let status: CandidateStatus = e.eligible ? "eligible" : (e.reason ?? "unavailable");
    if (p.excluded.has(c.driverId)) status = "rejected_earlier";
    else if (p.alreadyOffered.has(c.driverId)) status = "already_offered";
    return { driverId: c.driverId, status, distanceKm: e.distanceKm };
  });
  const far = (km: number | null) => (km === null ? Number.POSITIVE_INFINITY : km);
  return ranked.sort((a, b) => {
    const ea = a.status === "eligible" ? 0 : 1;
    const eb = b.status === "eligible" ? 0 : 1;
    if (ea !== eb) return ea - eb;
    const d = far(a.distanceKm) - far(b.distanceKm);
    return d !== 0 ? d : a.driverId - b.driverId;
  });
}

/** The next wave: the `waveSize` nearest eligible drivers not offered this order in this cycle. */
export function selectWave(p: WaveInput & { waveSize: number }): WaveSelection {
  const chosen = rankCandidates(p)
    .filter((c) => c.status === "eligible")
    .slice(0, Math.max(1, p.waveSize))
    .map((c) => c.driverId);
  return { driverIds: chosen, exhausted: chosen.length === 0 };
}

export function offerExpiry(now: Date, timeoutSeconds: number): Date {
  return new Date(now.getTime() + timeoutSeconds * 1000);
}
