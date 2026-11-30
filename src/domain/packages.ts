// Package calendar rules (D2 I.6). Pure functions used by the customer calendar, the booking
// validation and the worker.
import { addDays, diffDays, hhmmToMinutes, riyadhDateString, riyadhDateTime, weekdayOf } from "@/lib/time";

export type DayState = "past" | "booked" | "bookable" | "closed" | "full" | "lead_time" | "expired" | "no_credit";

export interface CalendarDayInput {
  date: string;
  today: string;
  expiresAt: string;
  remainingMeals: number;
  isClosed: boolean;
  isFull: boolean;
  hasBooking: boolean;
  /** true when every window of that day is inside the lead time */
  allWindowsInsideLeadTime: boolean;
}

export function dayState(i: CalendarDayInput): DayState {
  if (i.hasBooking) return "booked";
  if (i.date < i.today) return "past";
  if (i.date > i.expiresAt) return "expired";
  if (i.isClosed) return "closed";
  if (i.isFull) return "full";
  if (i.allWindowsInsideLeadTime) return "lead_time";
  if (i.remainingMeals <= 0) return "no_credit";
  return "bookable";
}

/** A window is bookable when its start is at least `leadHours` ahead of now. */
export function windowIsBookable(date: string, windowStart: string, leadHours: number, now: Date = new Date()): boolean {
  const start = riyadhDateTime(date, windowStart);
  return start.getTime() - now.getTime() >= leadHours * 3_600_000;
}

/** Reschedule or cancel is allowed until `cutoffHours` before the booked window start. */
export function canChangeBooking(date: string, windowStart: string, cutoffHours: number, now: Date = new Date()): boolean {
  const start = riyadhDateTime(date, windowStart);
  return start.getTime() - now.getTime() >= cutoffHours * 3_600_000;
}

export function mealAvailableOnWeekday(mealWeekdays: number[], date: string): boolean {
  return mealWeekdays.length === 0 || mealWeekdays.includes(weekdayOf(date));
}

/** Remaining fixed quantity of a meal inside a purchase, null when the meal has no limit. */
export function remainingQuantity(fixedQuantity: number | null, alreadyBooked: number): number | null {
  return fixedQuantity === null ? null : Math.max(0, fixedQuantity - alreadyBooked);
}

export function expiryDate(purchaseDate: string, validityDays: number): string {
  return addDays(purchaseDate, validityDays);
}

export function daysLeft(expiresAt: string, today: string = riyadhDateString()): number {
  return diffDays(today, expiresAt);
}

export function windowLabel(start: string, end: string): string {
  return `${start}–${end}`;
}

export function windowSort(a: { start: string }, b: { start: string }): number {
  return hhmmToMinutes(a.start) - hhmmToMinutes(b.start);
}

// ---------------------------------------------------------------- package quantities

export type PackageQuantityStatus = "none_selected" | "over" | "under" | "ok";

export interface PackageQuantityCheck {
  status: PackageQuantityStatus;
  /** sum of the fixed quantities */
  set: number;
  /** the package's total meals */
  total: number;
  /** total - set, never below zero; the meals no fixed quantity covers yet */
  left: number;
}

/**
 * Checks the fixed quantities of the chosen meals against the package total (the same rule runs in
 * the cook's form and on the server).
 * - none_selected: no meal chosen (error).
 * - over: the fixed quantities add up to more than the total (error).
 * - under: every chosen meal has a fixed quantity and they add up to less than the total (the
 *   package could never be filled: error).
 * - ok: equal, or less with at least one meal on "any quantity" that fills the rest.
 */
export function checkPackageQuantities(input: { total: number; meals: { fixedQty: number | null }[] }): PackageQuantityCheck {
  const { total, meals } = input;
  const set = meals.reduce((s, m) => s + (m.fixedQty ?? 0), 0);
  const left = Math.max(0, total - set);
  if (meals.length === 0) return { status: "none_selected", set, total, left };
  if (set > total) return { status: "over", set, total, left };
  const hasOpen = meals.some((m) => m.fixedQty === null);
  if (set < total && !hasOpen) return { status: "under", set, total, left };
  return { status: "ok", set, total, left };
}
