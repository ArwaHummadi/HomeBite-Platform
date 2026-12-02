// The worker's jobs as one list (ARCHITECTURE "Worker"). src/worker/index.ts schedules them; the Test
// Lab clock runs one of them once with the same function, so a test
// proves the real rule instead of faking state. This file starts nothing by itself and does not load
// the startup check, so the web process can import it.
//   fast    every 5 s   dispatch waves, unpaid card payments, cook response timeout
//   minute  every 60 s  day-before reminders, featured expiry, purchase completion, drivers
//                       unavailable after the logout grace time
//   daily   00:10 Riyadh  package expiry, expiry warnings, credit of unbooked packages
import * as dispatch from "@/server/services/dispatch";
import * as availability from "@/server/services/availability";
import * as payments from "@/server/services/payments";
import * as orders from "@/server/services/orders";
import * as featured from "@/server/services/featured";
import * as packages from "@/server/services/packages";

export type JobLoop = "fast" | "minute" | "daily";

export interface WorkerJob {
  name: string;
  loop: JobLoop;
  /** runs the job once at `now` and returns a short line of what it did (null when nothing) */
  run: (now: Date) => Promise<string | null>;
}

/** Wraps a service function and its one-line description of the result. */
function job<T>(name: string, loop: JobLoop, fn: (now: Date) => Promise<T>, describe: (r: T) => string | null): WorkerJob {
  return { name, loop, run: async (now) => describe(await fn(now)) };
}

const count = (what: string) => (n: number) => (n ? `${n} ${what}` : null);

/** In the order the loops run them. */
export const WORKER_JOBS: WorkerJob[] = [
  job("dispatch.tick", "fast", (now) => dispatch.tick(now), (r) => (r.waves || r.restarted ? `${r.waves} wave(s), ${r.restarted} cycle restart(s)` : null)),
  job("payments.expireUnpaid", "fast", (now) => payments.expireUnpaid(now), count("unpaid payment(s) expired")),
  job("orders.expirePending", "fast", (now) => orders.expirePendingOrders(now), count("pending order(s) rejected on timeout")),
  job("orders.reminders", "minute", (now) => orders.sendDayBeforeReminders(now), count("reminder(s) sent")),
  job("featured.expire", "minute", () => featured.expireFeatured(), count("featured subscription(s) expired")),
  job("packages.complete", "minute", () => packages.completePurchases(), count("purchase(s) completed")),
  job("drivers.logoutGrace", "minute", (now) => availability.applyLogoutGrace(now), count("driver(s) set unavailable after logout")),
  job("packages.expire", "daily", (now) => packages.expirePackages(now), count("purchase(s) expired")),
  job("packages.warnExpiring", "daily", (now) => packages.warnExpiring(now), count("expiry warning(s) sent")),
  job("packages.creditUnbooked", "daily", (now) => packages.creditUnbookedPurchases(now), count("cook(s) credited for unbooked packages")),
];

export function jobsOf(loop: JobLoop): WorkerJob[] {
  return WORKER_JOBS.filter((j) => j.loop === loop);
}

export function findJob(name: string): WorkerJob | undefined {
  return WORKER_JOBS.find((j) => j.name === name);
}
