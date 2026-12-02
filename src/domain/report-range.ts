// The date range of the reports (administrator and cook pages and their CSV files).
// One rule for all four: a missing range means the last 30 days; a wrong or too long range is
// corrected AND the correction is reported, so the reader never gets numbers for dates they did
// not ask for without being told.
export type GroupBy = "day" | "week" | "month";

export interface RangeParams {
  from?: string | null;
  to?: string | null;
  groupBy?: string | null;
}

export type RangeNoteCode = "bad_date" | "swapped" | "capped";

export interface RangeNote {
  code: RangeNoteCode;
  /** placeholders of the note text: capped -> { days, from, to } */
  vars: Record<string, string | number>;
}

export interface ResolvedRange {
  from: string;
  to: string;
  groupBy: GroupBy;
  notes: RangeNote[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Days of the default range when nothing is given. */
export const DEFAULT_RANGE_DAYS = 30;

function validDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function shift(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

function span(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000) + 1;
}

/**
 * @param today   the Riyadh date (YYYY-MM-DD)
 * @param maxDays the longest range in days (setting `report_max_range_days`)
 */
export function resolveRange(params: RangeParams, today: string, maxDays: number): ResolvedRange {
  const notes: RangeNote[] = [];
  const groupBy: GroupBy = params.groupBy === "week" || params.groupBy === "month" ? params.groupBy : "day";
  const gotFrom = !!params.from;
  const gotTo = !!params.to;
  let to = gotTo && validDate(params.to!) ? params.to! : today;
  let from = gotFrom && validDate(params.from!) ? params.from! : "";
  if ((gotFrom && !from) || (gotTo && !validDate(params.to!))) notes.push({ code: "bad_date", vars: {} });
  if (!from) from = shift(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) {
    [from, to] = [to, from];
    notes.push({ code: "swapped", vars: {} });
  }
  if (span(from, to) > maxDays) {
    from = shift(to, -(maxDays - 1));
    notes.push({ code: "capped", vars: { days: maxDays, from, to } });
  }
  return { from, to, groupBy: fitGroupBy(groupBy, span(from, to)), notes };
}

/** Longest range drawn day by day, and week by week; a longer one moves to the next grouping. */
export const MAX_DAYS_BY_DAY = 62;
export const MAX_DAYS_BY_WEEK = 370;

/** The grouping follows the length of the range, so a chart never gets hundreds of bars. */
export function fitGroupBy(groupBy: GroupBy, days: number): GroupBy {
  if (groupBy === "day" && days > MAX_DAYS_BY_DAY) return days > MAX_DAYS_BY_WEEK ? "month" : "week";
  if (groupBy === "week" && days > MAX_DAYS_BY_WEEK) return "month";
  return groupBy;
}
