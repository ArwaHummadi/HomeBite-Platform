// Server timings for the Test Lab: one small record per finished request, kept in a ring
// buffer in memory, outside production only. server.ts calls trackRequest() for each request; the
// buffer lives on globalThis because Next.js bundles the route handlers separately from server.ts.
// Nothing is stored in the database. The cost is one clock read and one array push per request.
import type { IncomingMessage, ServerResponse } from "node:http";
import { Ring } from "./ring";

export type TimingKind = "page" | "action" | "rsc" | "api" | "other";

export interface TimingEntry {
  at: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  kind: TimingKind;
}

interface TimingStore {
  ring: Ring<TimingEntry>;
  /** requests the browser's router made to refresh or load a page's data (router.refresh() and navigations) */
  rscFetches: number;
  total: number;
}

const KEEP = 300;
const g = globalThis as unknown as { hbTimings?: TimingStore };

function store(): TimingStore {
  return (g.hbTimings ??= { ring: new Ring<TimingEntry>(KEEP), rscFetches: 0, total: 0 });
}

type HeaderBag = Record<string, string | string[] | undefined>;

/** Paths that are not worth a line (assets, hot reload, the lab's own polling, the live socket). */
export function isNoise(path: string): boolean {
  return path.startsWith("/_next/") || path.startsWith("/api/testlab") || path === "/ws" || path === "/favicon.ico" || /\.(?:png|jpe?g|webp|svg|ico|css|js|map|woff2?)$/i.test(path);
}

/** What kind of request it is, from the method, path and headers (no body is read). */
export function classifyRequest(method: string, path: string, headers: HeaderBag): TimingKind {
  if (headers["next-action"]) return "action";
  if (headers["rsc"] !== undefined) return "rsc";
  if (path.startsWith("/api/")) return "api";
  if (method === "GET" && String(headers["accept"] ?? "").includes("text/html")) return "page";
  return "other";
}

/** Records one finished request. Prefetches do not count as refreshes. */
export function recordTiming(e: TimingEntry, prefetch = false): void {
  const s = store();
  s.total++;
  if (e.kind === "rsc" && !prefetch) s.rscFetches++;
  s.ring.push(e);
}

/** Called by server.ts for every request when testing tools are on. */
export function trackRequest(req: IncomingMessage, res: ServerResponse): void {
  const path = (req.url ?? "/").split("?")[0];
  if (isNoise(path)) return;
  const started = process.hrtime.bigint();
  res.once("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const method = req.method ?? "GET";
    recordTiming({ at: new Date().toISOString(), method, path, status: res.statusCode, ms: Math.round(ms * 10) / 10, kind: classifyRequest(method, path, req.headers) }, req.headers["next-router-prefetch"] !== undefined);
  });
}

export function readTimings(limit = 100): { entries: TimingEntry[]; rscFetches: number; total: number } {
  const s = store();
  return { entries: s.ring.list({ limit }).map((e) => e.item), rscFetches: s.rscFetches, total: s.total };
}

export function clearTimings(): void {
  const s = store();
  s.ring.clear();
  s.rscFetches = 0;
  s.total = 0;
}

/** Average, a rough 95th percentile and the slowest of a list of durations. */
export function summarise(ms: number[]): { count: number; avg: number; p95: number; max: number } {
  if (!ms.length) return { count: 0, avg: 0, p95: 0, max: 0 };
  const sorted = [...ms].sort((a, b) => a - b);
  const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  return { count: sorted.length, avg: Math.round(avg * 10) / 10, p95, max: sorted[sorted.length - 1] };
}
