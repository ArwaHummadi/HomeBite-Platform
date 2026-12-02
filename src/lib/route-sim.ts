// Step math of the Test Lab drive simulator (Test Lab). Pure: the route is
// made of straight lines (driver -> kitchen -> customer), like the straight-line distances the
// platform uses everywhere (D2 I.3, no routing service). Each step covers speed x interval along
// the path; the simulator posts the point of each step through the real driver location path.
import { haversineKm, type LatLng } from "./geo";

/** Limits of the simulator's own controls (tool parameters, not platform settings). */
export const SIM_SPEED_KMH = { min: 1, max: 200, default: 30 } as const;
export const SIM_INTERVAL_SECONDS = { min: 1, max: 60, default: 3 } as const;

/** A number inside [min, max]; anything that is not a finite number gives the default. */
export function clampTo(v: unknown, limits: { min: number; max: number; default: number }): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return limits.default;
  return Math.min(limits.max, Math.max(limits.min, n));
}

/** Kilometres covered in one step at `speedKmh` when a point is sent every `intervalSeconds`. */
export function stepKm(speedKmh: number, intervalSeconds: number): number {
  return (Math.max(0, speedKmh) * Math.max(0, intervalSeconds)) / 3600;
}

/** Straight-line point between a and b; t = 0 gives a, t = 1 gives b. */
export function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  const k = Math.min(1, Math.max(0, t));
  return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k };
}

/** Length of a path of straight segments, km. */
export function pathLengthKm(path: LatLng[]): number {
  let km = 0;
  for (let i = 1; i < path.length; i++) km += haversineKm(path[i - 1], path[i]);
  return km;
}

/** The point `km` along the path; before the start gives the start, past the end gives the end. */
export function pointAlong(path: LatLng[], km: number): LatLng {
  if (!path.length) throw new Error("empty path");
  if (km <= 0 || path.length === 1) return path[0];
  let left = km;
  for (let i = 1; i < path.length; i++) {
    const seg = haversineKm(path[i - 1], path[i]);
    if (left <= seg) return seg === 0 ? path[i] : lerp(path[i - 1], path[i], left / seg);
    left -= seg;
  }
  return path[path.length - 1];
}

/** Number of steps needed to cover `lengthKm` (0 for an empty path, at least 1 otherwise). */
export function stepsFor(lengthKm: number, step: number): number {
  if (lengthKm <= 0) return 0;
  if (step <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.ceil(lengthKm / step - 1e-9));
}

/** Progress after one more step, capped at the path length, and whether the end is reached. */
export function advance(progressKm: number, step: number, lengthKm: number): { progressKm: number; arrived: boolean } {
  const next = Math.min(lengthKm, Math.max(0, progressKm) + Math.max(0, step));
  return { progressKm: next, arrived: next >= lengthKm - 1e-9 };
}

/** Every point the simulator sends for a path: one per step, the last one exactly at the end. */
export function stepPoints(path: LatLng[], step: number): LatLng[] {
  const length = pathLengthKm(path);
  const n = stepsFor(length, step);
  if (!Number.isFinite(n)) return [];
  const out: LatLng[] = [];
  for (let i = 1; i <= n; i++) out.push(pointAlong(path, i === n ? length : i * step));
  return out;
}
