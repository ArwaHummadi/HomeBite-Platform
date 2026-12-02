// When a closed kitchen opens again and the nearest slot an order can be booked for.
// Pure rules over the cook's weekly working hours, the closed days, the day capacity and the
// fixed delivery windows (settings); the services load the rows and call these functions.
import { addDays, hhmmToMinutes, riyadhDateString, riyadhTimeString, weekdayOf } from "@/lib/time";
import { dayCapacity } from "./capacity";
import { windowIsBookable } from "./packages";

export interface HoursRow {
  weekday: number;
  openTime: string;
  closeTime: string;
}

/** Days the cart offers for a scheduled order, today included (the cart shows today + 6 days). */
export const ORDER_DAYS_AHEAD = 7;

/** Days searched for the next opening: one full week plus today, so a weekly schedule always repeats. */
const OPENING_SEARCH_DAYS = 8;

/**
 * A weekday without working hours is a closed day when the cook has defined working hours at all
 * (same rule as the quote: D2 I.4). A cook with no hours at all is open every day.
 */
export function weekdayClosedIn(hours: { weekday: number }[], date: string): boolean {
  return hours.length > 0 && !hours.some((h) => h.weekday === weekdayOf(date));
}

/**
 * The next moment a closed kitchen opens by its working hours, for the «يفتح … الساعة …» line.
 * `closedToday` is true when the cook switched the kitchen off by hand for the rest of today, so a
 * later opening hour today does not count. Null when the cook has no working hours (the kitchen then
 * follows the manual switch only) or no open day is found.
 */
export function nextOpening(hours: HoursRow[], opts: { now?: Date; closedDates?: ReadonlySet<string>; closedToday?: boolean } = {}): { date: string; time: string } | null {
  if (!hours.length) return null;
  const now = opts.now ?? new Date();
  const today = riyadhDateString(now);
  const nowMin = hhmmToMinutes(riyadhTimeString(now));
  for (let i = 0; i < OPENING_SEARCH_DAYS; i++) {
    const date = addDays(today, i);
    if (opts.closedDates?.has(date)) continue;
    if (i === 0 && opts.closedToday) continue;
    const row = hours.find((h) => h.weekday === weekdayOf(date));
    if (!row) continue;
    if (i === 0 && hhmmToMinutes(row.openTime) <= nowMin) continue;
    return { date, time: row.openTime };
  }
  return null;
}

export interface OrderSlot {
  date: string;
  windowStart: string;
  windowEnd: string;
  /** meals with a daily quantity that is used up on this day; the slot is not offered for them */
  soldOutMealIds?: number[];
}

export interface SlotsInput {
  now?: Date;
  /** fixed delivery windows (setting delivery_windows) */
  windows: { start: string; end: string }[];
  /** setting package_booking_lead_time_hours: a scheduled order is booked at least this long ahead */
  leadHours: number;
  /** the weekly working hours; the times are optional (a slot must start inside them when given) */
  hours: { weekday: number; openTime?: string; closeTime?: string }[];
  dailyCapacity: number;
  /** the cook closed the kitchen by hand for the rest of today: no slot today */
  closedToday?: boolean;
  /** meals whose daily quantity is used up, by day (YYYY-MM-DD) */
  soldOut?: ReadonlyMap<string, number[]>;
  /** closed days and capacity overrides of the coming days (COOK_DAY rows), by YYYY-MM-DD */
  exceptions: ReadonlyMap<string, { isClosed: boolean; capacityOverride: number | null }>;
  /** orders that already use each day's capacity, by YYYY-MM-DD */
  used: ReadonlyMap<string, number>;
}

/** A window may start only while the kitchen works that weekday (no hours given for the day = no check). */
export function windowStartsInHours(hours: { weekday: number; openTime?: string; closeTime?: string }[], date: string, windowStart: string): boolean {
  const row = hours.find((h) => h.weekday === weekdayOf(date));
  if (!row?.openTime || !row.closeTime) return true;
  const start = hhmmToMinutes(windowStart);
  const open = hhmmToMinutes(row.openTime);
  const close = hhmmToMinutes(row.closeTime);
  return open <= close ? start >= open && start < close : start >= open; // a wrapping shift reaches past midnight
}

/**
 * The bookable days of the coming week, each with its earliest window that still respects the lead
 * time, skipping closed weekdays, closed days and full days. The first item is the nearest slot.
 */
export function bookableSlots(input: SlotsInput): OrderSlot[] {
  const now = input.now ?? new Date();
  const today = riyadhDateString(now);
  const windows = [...input.windows].sort((a, b) => a.start.localeCompare(b.start));
  const out: OrderSlot[] = [];
  for (let i = 0; i < ORDER_DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    if (i === 0 && input.closedToday) continue; // closed by hand for the rest of today
    const ex = input.exceptions.get(date);
    const cap = dayCapacity({ dailyCapacity: input.dailyCapacity, capacityOverride: ex?.capacityOverride, isClosed: (ex?.isClosed ?? false) || weekdayClosedIn(input.hours, date), used: input.used.get(date) ?? 0 });
    if (cap.isFull) continue;
    const w = windows.find((x) => windowIsBookable(date, x.start, input.leadHours, now) && windowStartsInHours(input.hours, date, x.start));
    if (!w) continue;
    const soldOutMealIds = input.soldOut?.get(date);
    out.push({ date, windowStart: w.start, windowEnd: w.end, ...(soldOutMealIds?.length ? { soldOutMealIds } : {}) });
  }
  return out;
}

/**
 * The nearest slot on a day the meal is offered (meal weekdays; an empty list means every day) and
 * still has portions of it left (pass `mealId` to apply the daily quantity).
 */
export function slotForMeal(slots: OrderSlot[], mealWeekdays: number[], mealId?: number): OrderSlot | null {
  return slots.find((s) => (mealWeekdays.length === 0 || mealWeekdays.includes(weekdayOf(s.date))) && !(mealId !== undefined && s.soldOutMealIds?.includes(mealId))) ?? null;
}
