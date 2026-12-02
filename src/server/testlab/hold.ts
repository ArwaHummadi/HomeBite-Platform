// "Freeze location" of the Test Lab map. A held driver keeps
// the position the lab gave them: the driver's own phone keeps sending, but the server uses the
// held point instead of the phone's GPS (mode "pin"), or ignores the phone completely (mode
// "silent", used by "make stale" so the location really stays old). The lab's own moves are never
// blocked. Kept in the memory of the web process (no table, no ERD change): a restart releases
// every hold. Outside development and test the list is never read, so production is unaffected.
import type { LatLng } from "@/lib/geo";
import { testingToolsEnabled } from "@/server/env";

export type HoldMode = "pin" | "silent";

export interface LabHold extends LatLng {
  mode: HoldMode;
  /** what set it: the map, the drive simulator or "make stale" */
  by: "map" | "sim" | "stale";
  since: string;
}

const g = globalThis as unknown as { hbLabHolds?: Map<number, LabHold> };
const holds: Map<number, LabHold> = (g.hbLabHolds ??= new Map());

/** The hold of one driver, or null (always null when testing tools are off). */
export function labHold(driverId: number): LabHold | null {
  if (!testingToolsEnabled()) return null;
  return holds.get(driverId) ?? null;
}

export function setLabHold(driverId: number, hold: Omit<LabHold, "since">): LabHold {
  const h: LabHold = { ...hold, since: new Date().toISOString() };
  holds.set(driverId, h);
  return h;
}

/** Restores an earlier hold (or none) after the simulator ends. */
export function restoreLabHold(driverId: number, previous: LabHold | null): void {
  if (previous) holds.set(driverId, previous);
  else holds.delete(driverId);
}

export function releaseLabHold(driverId: number): boolean {
  return holds.delete(driverId);
}

export function releaseAllLabHolds(): number {
  const n = holds.size;
  holds.clear();
  return n;
}

export function listLabHolds(): Map<number, LabHold> {
  return new Map(holds);
}
