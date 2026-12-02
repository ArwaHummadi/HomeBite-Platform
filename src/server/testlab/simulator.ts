// Drive simulator of the Test Lab. Moves an order's driver from where
// they are to the kitchen, then to the customer, one step every `intervalSeconds` at `speedKmh`,
// along straight lines (src/lib/route-sim.ts). Every step is a real location point
// (reportDriverLocation through placeDriver), so the customer's tracking card moves exactly as with a
// phone. While driving, the driver is held at the simulated point so their own phone cannot pull
// them back. Optional automatic steps use the real services: «جاهز» as the cook (markReady),
// «تم الاستلام» as the driver (collectOrder) and the delivery with the order's own PIN
// (deliverOrder). The PIN is read on the server and never sent to the browser.
//
// The simulations run in the web process (timers on globalThis, one per order and per driver), so
// they keep going while the lab tab is in the background and stop with the server.
import { prisma } from "@/server/db";
import { NAME_SELECT, displayName } from "@/domain/names";
import { toNumber } from "@/lib/money";
import { haversineKm, roundKm, type LatLng } from "@/lib/geo";
import { advance, clampTo, pathLengthKm, pointAlong, SIM_INTERVAL_SECONDS, SIM_SPEED_KMH, stepKm } from "@/lib/route-sim";
import { collectOrder, deliverOrder, markReady } from "@/server/services/orders";
import { isServiceError, ServiceError } from "@/server/services/errors";
import { labHold, releaseLabHold, setLabHold } from "./hold";
import { placeDriver } from "./drivers";
import { labAudit } from "./audit";
import { LabError } from "./errors";

export type SimPhase = "to_cook" | "at_cook" | "to_customer" | "at_door" | "done";
export type SimStatus = "running" | "paused" | "stopped" | "done" | "error";

export interface SimAuto {
  /** mark the order ready as the cook when the driver reaches the kitchen */
  ready: boolean;
  /** press «تم الاستلام» as the driver once the order is ready */
  collected: boolean;
  /** deliver with the order's PIN at the door */
  delivered: boolean;
}

interface Sim {
  orderId: number;
  driverId: number;
  driverName: string;
  cookName: string;
  cook: LatLng;
  destination: LatLng;
  /** planned route at the start: start point, kitchen, customer (kitchen skipped when already on the way) */
  plan: LatLng[];
  speedKmh: number;
  intervalSeconds: number;
  auto: SimAuto;
  phase: SimPhase;
  /** the current leg */
  path: LatLng[];
  progressKm: number;
  position: LatLng;
  status: SimStatus;
  message: string;
  steps: number;
  startedAt: string;
  updatedAt: string;
  /** the driver was frozen by the map before the simulation: keep them frozen at the end */
  wasHeld: boolean;
  timer: ReturnType<typeof setInterval> | null;
  busy: boolean;
  log: { at: string; text: string }[];
}

export interface SimView {
  orderId: number;
  driverId: number;
  driverName: string;
  cookName: string;
  status: SimStatus;
  phase: SimPhase;
  speedKmh: number;
  intervalSeconds: number;
  auto: SimAuto;
  position: LatLng;
  plan: LatLng[];
  cook: LatLng;
  destination: LatLng;
  steps: number;
  /** straight-line kilometres left to the customer's door */
  leftKm: number;
  message: string;
  startedAt: string;
  updatedAt: string;
  log: { at: string; text: string }[];
}

const g = globalThis as unknown as { hbLabSims?: Map<number, Sim> };
const sims: Map<number, Sim> = (g.hbLabSims ??= new Map());

const LOG_KEEP = 30;

function note(s: Sim, text: string): void {
  s.message = text;
  s.updatedAt = new Date().toISOString();
  const last = s.log[s.log.length - 1];
  if (last?.text === text) return;
  s.log.push({ at: s.updatedAt, text });
  if (s.log.length > LOG_KEEP) s.log.splice(0, s.log.length - LOG_KEEP);
}

function leftKm(s: Sim): number {
  const legLeft = Math.max(0, pathLengthKm(s.path) - s.progressKm);
  switch (s.phase) {
    case "to_cook":
      return legLeft + haversineKm(s.cook, s.destination);
    case "at_cook":
      return haversineKm(s.cook, s.destination);
    case "to_customer":
      return legLeft;
    default:
      return 0;
  }
}

function view(s: Sim): SimView {
  return {
    orderId: s.orderId,
    driverId: s.driverId,
    driverName: s.driverName,
    cookName: s.cookName,
    status: s.status,
    phase: s.phase,
    speedKmh: s.speedKmh,
    intervalSeconds: s.intervalSeconds,
    auto: s.auto,
    position: s.position,
    plan: s.plan,
    cook: s.cook,
    destination: s.destination,
    steps: s.steps,
    leftKm: roundKm(leftKm(s)),
    message: s.message,
    startedAt: s.startedAt,
    updatedAt: s.updatedAt,
    log: s.log,
  };
}

function clearTimer(s: Sim): void {
  if (s.timer) clearInterval(s.timer);
  s.timer = null;
}

function schedule(s: Sim): void {
  clearTimer(s);
  s.timer = setInterval(() => void tick(s), s.intervalSeconds * 1000);
  s.timer.unref?.();
}

/** Ends a simulation: the hold it used is released (or kept at the last point if the map had frozen the driver). */
function end(s: Sim, status: Exclude<SimStatus, "running" | "paused">, text: string): void {
  clearTimer(s);
  s.status = status;
  if (status === "done") s.phase = "done";
  if (labHold(s.driverId)?.by === "sim") {
    if (s.wasHeld) setLabHold(s.driverId, { lat: s.position.lat, lng: s.position.lng, mode: "pin", by: "map" });
    else releaseLabHold(s.driverId);
  }
  note(s, text);
  void labAudit("sim.end", { type: "order", id: s.orderId }, { status, text, steps: s.steps });
}

async function move(s: Sim, p: LatLng): Promise<void> {
  s.position = p;
  s.steps++;
  await placeDriver(s.driverId, p.lat, p.lng, { hold: true, by: "sim" });
}

function nextLeg(s: Sim, phase: SimPhase, path: LatLng[], text: string): void {
  s.phase = phase;
  s.path = path;
  s.progressKm = 0;
  note(s, text);
}

/** One step of the simulation (also the "Step" button while paused). */
async function stepOnce(s: Sim): Promise<void> {
  const o = await prisma.order.findUnique({ where: { id: s.orderId }, select: { status: true, driverId: true, cookId: true, deliveryPin: true } });
  if (!o) return end(s, "error", "the order no longer exists");
  if (o.driverId !== s.driverId) return end(s, "stopped", "the order no longer has this driver");
  if (o.status === "delivered") return end(s, "done", "the order is delivered");
  if (o.status === "cancelled" || o.status === "rejected") return end(s, "stopped", `the order is ${o.status}`);
  const step = stepKm(s.speedKmh, s.intervalSeconds);

  switch (s.phase) {
    case "to_cook": {
      if (o.status === "on_the_way") return nextLeg(s, "to_customer", [s.position, s.destination], "collected from the driver's page: heading to the customer");
      const a = advance(s.progressKm, step, pathLengthKm(s.path));
      s.progressKm = a.progressKm;
      await move(s, pointAlong(s.path, a.progressKm));
      if (a.arrived) {
        s.phase = "at_cook";
        note(s, "arrived at the kitchen");
      } else note(s, "driving to the kitchen");
      return;
    }
    case "at_cook": {
      await move(s, s.cook); // the location stays fresh while waiting
      if (o.status === "preparing") {
        if (!s.auto.ready) return note(s, "waiting for the cook to press «جاهز»");
        await markReady(o.cookId, s.orderId);
        void labAudit("sim.mark_ready", { type: "order", id: s.orderId });
        return note(s, "marked ready as the cook");
      }
      if (o.status === "ready") {
        if (!s.auto.collected) return note(s, "waiting for «تم الاستلام» on the driver's page");
        await collectOrder(s.driverId, s.orderId);
        void labAudit("sim.collect", { type: "order", id: s.orderId }, { driverId: s.driverId });
        return note(s, "«تم الاستلام» pressed as the driver");
      }
      if (o.status === "on_the_way") return nextLeg(s, "to_customer", [s.cook, s.destination], "on the way to the customer");
      return note(s, `waiting: the order is ${o.status}`);
    }
    case "to_customer": {
      if (o.status !== "on_the_way") return note(s, `waiting: the order is ${o.status}`);
      const a = advance(s.progressKm, step, pathLengthKm(s.path));
      s.progressKm = a.progressKm;
      await move(s, pointAlong(s.path, a.progressKm));
      if (a.arrived) {
        s.phase = "at_door";
        note(s, "at the customer's door");
      } else note(s, "driving to the customer");
      return;
    }
    case "at_door": {
      await move(s, s.destination);
      if (!s.auto.delivered) return note(s, "waiting for the PIN on the driver's page");
      await deliverOrder(s.driverId, s.orderId, o.deliveryPin);
      void labAudit("sim.deliver", { type: "order", id: s.orderId }, { driverId: s.driverId });
      return end(s, "done", "delivered with the order's PIN");
    }
    case "done":
      return end(s, "done", "finished");
  }
}

async function tick(s: Sim): Promise<void> {
  if (s.busy || s.status !== "running") return;
  s.busy = true;
  try {
    await stepOnce(s);
  } catch (err) {
    end(s, "error", isServiceError(err) ? `service error: ${err.code}` : `error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    s.busy = false;
  }
}

function getSim(orderId: number): Sim {
  const s = sims.get(orderId);
  if (!s) throw new LabError("no_simulation", 404, { orderId });
  return s;
}

function live(s: Sim): boolean {
  return s.status === "running" || s.status === "paused";
}

export interface SimStartInput {
  orderId: number;
  speedKmh?: number;
  intervalSeconds?: number;
  auto?: Partial<SimAuto>;
}

/** Starts (or restarts) the simulation of one order. One simulation per order and per driver. */
export async function startSim(i: SimStartInput): Promise<SimView> {
  const o = await prisma.order.findUnique({
    where: { id: i.orderId },
    select: {
      id: true,
      status: true,
      fulfillmentType: true,
      driverId: true,
      cook: { select: { kitchenName: true, latitude: true, longitude: true } },
      address: { select: { latitude: true, longitude: true } },
      driver: { select: { ...NAME_SELECT, lastLatitude: true, lastLongitude: true } },
    },
  });
  if (!o) throw new ServiceError("not_found");
  if (o.fulfillmentType !== "delivery" || !o.address) throw new LabError("not_a_delivery", 409);
  if (!o.driverId || !o.driver) throw new LabError("no_driver", 409, { hint: "a driver must accept or claim the order first (DISPATCH tab)" });
  if (!["preparing", "ready", "on_the_way"].includes(o.status)) throw new LabError("not_in_progress", 409, { status: o.status });
  const driverId = o.driverId;

  for (const s of sims.values()) if (live(s) && (s.orderId === o.id || s.driverId === driverId)) end(s, "stopped", "replaced by a new simulation");

  const cook = { lat: toNumber(o.cook.latitude), lng: toNumber(o.cook.longitude) };
  const destination = { lat: toNumber(o.address.latitude), lng: toNumber(o.address.longitude) };
  const start = o.driver.lastLatitude !== null && o.driver.lastLongitude !== null ? { lat: toNumber(o.driver.lastLatitude), lng: toNumber(o.driver.lastLongitude) } : cook;
  const onTheWay = o.status === "on_the_way";
  const now = new Date().toISOString();
  const prev = labHold(driverId);
  const s: Sim = {
    orderId: o.id,
    driverId,
    driverName: displayName(o.driver),
    cookName: o.cook.kitchenName,
    cook,
    destination,
    plan: onTheWay ? [start, destination] : [start, cook, destination],
    speedKmh: clampTo(i.speedKmh, SIM_SPEED_KMH),
    intervalSeconds: clampTo(i.intervalSeconds, SIM_INTERVAL_SECONDS),
    auto: { ready: !!i.auto?.ready, collected: !!i.auto?.collected, delivered: !!i.auto?.delivered },
    phase: onTheWay ? "to_customer" : "to_cook",
    path: onTheWay ? [start, destination] : [start, cook],
    progressKm: 0,
    position: start,
    status: "running",
    message: "starting",
    steps: 0,
    startedAt: now,
    updatedAt: now,
    wasHeld: !!prev && prev.by !== "sim",
    timer: null,
    busy: false,
    log: [],
  };
  sims.set(o.id, s);
  note(s, onTheWay ? "on the way: driving to the customer" : "driving to the kitchen");
  await move(s, start); // the driver is held at the start point at once
  schedule(s);
  void labAudit("sim.start", { type: "order", id: o.id }, { driverId, speedKmh: s.speedKmh, intervalSeconds: s.intervalSeconds, auto: s.auto });
  return view(s);
}

export type SimControl = "pause" | "resume" | "step" | "stop";

export async function controlSim(orderId: number, action: SimControl, patch?: { speedKmh?: number; intervalSeconds?: number; auto?: Partial<SimAuto> }): Promise<SimView> {
  const s = getSim(orderId);
  if (patch) {
    if (patch.speedKmh !== undefined) s.speedKmh = clampTo(patch.speedKmh, SIM_SPEED_KMH);
    if (patch.intervalSeconds !== undefined) s.intervalSeconds = clampTo(patch.intervalSeconds, SIM_INTERVAL_SECONDS);
    if (patch.auto) s.auto = { ...s.auto, ...Object.fromEntries(Object.entries(patch.auto).map(([k, v]) => [k, !!v])) };
  }
  switch (action) {
    case "pause":
      if (s.status === "running") {
        clearTimer(s);
        s.status = "paused";
        note(s, "paused");
      }
      break;
    case "resume":
      if (s.status === "paused" || s.status === "running") {
        s.status = "running";
        schedule(s);
        note(s, "resumed");
      }
      break;
    case "step":
      if (!live(s)) throw new LabError("simulation_ended", 409);
      if (s.status === "running") {
        clearTimer(s);
        s.status = "paused";
      }
      if (!s.busy) {
        s.busy = true;
        try {
          await stepOnce(s);
        } catch (err) {
          end(s, "error", isServiceError(err) ? `service error: ${err.code}` : `error: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          s.busy = false;
        }
      }
      break;
    case "stop":
      if (live(s)) end(s, "stopped", "stopped from the lab");
      break;
  }
  // "stop" is written by end() as sim.end
  if (action !== "stop") void labAudit(`sim.${action}`, { type: "order", id: orderId }, patch ? { patch } : undefined);
  return view(s);
}

/** Every simulation still known (running, paused or finished), newest first. */
export function listSims(): SimView[] {
  return [...sims.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(view);
}

/** Drivers being moved by a running or paused simulation (the map marks them). */
export function simulatedDriverIds(): Set<number> {
  return new Set([...sims.values()].filter(live).map((s) => s.driverId));
}

/** Forgets the finished simulations. */
export function clearFinishedSims(): number {
  let n = 0;
  for (const [id, s] of sims) {
    if (!live(s)) {
      sims.delete(id);
      n++;
    }
  }
  return n;
}
