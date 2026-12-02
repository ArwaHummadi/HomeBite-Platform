// Plain English texts of the Test Lab (the lab is English only).
import type { OfferRules } from "@/domain/dispatch-rules";
import type { CandidateStatus } from "@/domain/waves";

/** Why a driver is in or out of the next wave (dispatch.previewWave statuses). */
export function reasonText(status: CandidateStatus, rules: OfferRules | null): string {
  switch (status) {
    case "eligible":
      return "eligible";
    case "not_approved":
      return "not approved";
    case "suspended":
      return "account suspended";
    case "unavailable":
      return "unavailable";
    case "no_location":
      return "no location yet";
    case "stale_location":
      return rules ? `stale: no point for ${rules.freshnessMinutes} min` : "stale location";
    case "outside_radius":
      return rules ? `too far: outside the ${rules.radiusKm} km offer radius` : "too far";
    case "busy":
      return rules ? `busy: at the max of ${rules.maxActiveDeliveries} active deliveries` : "busy";
    case "rejected_earlier":
      return "rejected this order earlier (excluded)";
    case "already_offered":
      return "already offered in this cycle";
  }
}

export function reasonChip(status: CandidateStatus): string {
  switch (status) {
    case "eligible":
      return "green";
    case "outside_radius":
    case "stale_location":
    case "no_location":
      return "red";
    case "busy":
      return "purple";
    case "already_offered":
    case "rejected_earlier":
      return "amber";
    default:
      return "grey";
  }
}

export const STATE_TEXT: Record<string, string> = {
  available: "available, fresh location",
  unavailable: "unavailable",
  stale: "stale or no location",
  busy: "at the max active deliveries",
  inactive: "not approved or suspended",
};

export const RESPONSE_CHIP: Record<string, string> = { pending: "blue", accepted: "green", rejected: "red", expired: "grey" };

/** Minutes since an ISO time, as text. */
export function ageText(iso: string | null, now: number): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min ago`;
}
