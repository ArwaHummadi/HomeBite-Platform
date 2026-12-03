// Small helpers for the demo seed: every timestamp is relative to "now" so the demo always
// looks current, and asset files are copied into the local upload folder (and uploaded to R2 when
// STORAGE_PROVIDER=r2, see uploadSeedAssets).
import fs from "node:fs";
import path from "node:path";
import { addDays, hhmmToMinutes, minutesToHhmm, riyadhDateString, riyadhDateTime, weekdayOf } from "@/lib/time";
import { storageProvider } from "@/server/providers/storage";
import { r2PutObject } from "@/server/providers/storage/r2";

export const NOW = new Date();
/** Today's business day (Riyadh) as YYYY-MM-DD. */
export const TODAY = riyadhDateString(NOW);

export function minutesAgo(n: number): Date {
  return new Date(NOW.getTime() - n * 60_000);
}

export function minutesFromNow(n: number): Date {
  return new Date(NOW.getTime() + n * 60_000);
}

export function secondsFromNow(n: number): Date {
  return new Date(NOW.getTime() + n * 1000);
}

export function hoursAgo(n: number): Date {
  return minutesAgo(n * 60);
}

export function daysAgo(n: number): Date {
  return minutesAgo(n * 24 * 60);
}

/** Business day `n` days before today. */
export function dayStr(n: number): string {
  return addDays(TODAY, -n);
}

/** Business day `n` days after today. */
export function dayFromNow(n: number): string {
  return addDays(TODAY, n);
}

/** Instant at Riyadh HH:MM on the day `daysBack` days before today. */
export function at(daysBack: number, hhmm: string): Date {
  return riyadhDateTime(dayStr(daysBack), hhmm);
}

/** Instant at Riyadh HH:MM on a YYYY-MM-DD day. */
export function atDate(dateStr: string, hhmm: string): Date {
  return riyadhDateTime(dateStr, hhmm);
}

export function plusMinutes(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60_000);
}

export function shiftHhmm(hhmm: string, minutes: number): string {
  return minutesToHhmm(hhmmToMinutes(hhmm) + minutes);
}

/** Most recent date with the given weekday (0 = Sunday) that is at least `minDaysBack` days ago. */
export function lastWeekday(weekday: number, minDaysBack: number): string {
  let d = minDaysBack;
  while (weekdayOf(dayStr(d)) !== weekday) d++;
  return dayStr(d);
}

/** Earliest date whose weekday is in `weekdays` and that is at least `minDaysAhead` days ahead. */
export function nextWeekday(weekdays: number[], minDaysAhead: number): string {
  let d = minDaysAhead;
  while (!weekdays.includes(weekdayOf(dayFromNow(d)))) d++;
  return dayFromNow(d);
}

const ROOT = process.cwd();
const copiedKeys = new Set<string>();

/** Copies `sample-images/<src>` to `data/uploads/<key>` and returns the storage key. */
export function copyAsset(src: string, key: string): string {
  const from = path.join(ROOT, "sample-images", src);
  const to = path.join(ROOT, "data", "uploads", key);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copiedKeys.add(key);
  return key;
}

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

/** When files are stored in R2, uploads every demo file under the same key. Returns the count. */
export async function uploadSeedAssets(): Promise<number> {
  if (storageProvider().name !== "r2") return 0;
  for (const key of copiedKeys) {
    const data = fs.readFileSync(path.join(ROOT, "data", "uploads", key));
    const ext = key.split(".").pop()?.toLowerCase() ?? "";
    await r2PutObject(key, data, CONTENT_TYPES[ext] ?? "application/octet-stream");
  }
  return copiedKeys.size;
}

/** Deterministic 4-digit PIN for demo order number `n` (the real app uses generatePin). */
export function demoPin(n: number): string {
  return String(1000 + ((n * 7919 + 383) % 9000));
}
