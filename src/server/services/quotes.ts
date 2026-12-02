// Quoting an order before it exists (D2 I.5 steps 1-4, /26). Everything the checkout
// shows (lines, fee, commission, total, warnings) and every rule placeOrder enforces is computed
// here from the settings, so the browser never supplies a price. The same helpers decide whether a
// kitchen is open now and how much capacity a day has left; other services reuse them.
import type { Prisma } from "@prisma/client";
import { getSettings } from "@/server/settings";
import { int, num, windows, type SettingsMap } from "@/domain/settings";
import { dayCapacity, type DayCapacity } from "@/domain/capacity";
import { MAX_QTY_PER_MEAL_IN_ORDER, maxOrderable, portionsLeft, quantityProblem } from "@/domain/daily-quantity";
import { bookableSlots, nextOpening, ORDER_DAYS_AHEAD, type HoursRow, type OrderSlot } from "@/domain/opening";
import { deliveryFeeFromSettings } from "@/domain/fee";
import { allergyMatches } from "@/domain/lists";
import { mealAvailableOnWeekday, windowIsBookable } from "@/domain/packages";
import { haversineKm, type LatLng } from "@/lib/geo";
import { pct, round2, toNumber } from "@/lib/money";
import { addDays, dateOnly, hhmmToMinutes, riyadhDateString, riyadhDateTime, riyadhTimeString, riyadhWeekday, toDbDate, weekdayOf } from "@/lib/time";
import { ServiceError, type ServiceErrorCode } from "./errors";
import { notify } from "./notifications";
import { dateVar } from "@/server/mail/templates";
import { orderDayWhere, prisma, CAPACITY_STATUSES, type Db } from "./shared";

// ---------------------------------------------------------------- open / closed now

export interface OpenNowInput {
  isOpenNow: boolean;
  openOverrideAt: Date | null;
}
export interface WorkingHoursRow {
  weekday: number;
  openTime: string;
  closeTime: string;
}

/**
 * D2 I.4: working hours derive the open state; the manual toggle overrides them for the rest of
 * the Riyadh day it was pressed on. A cook without working hours is driven by the toggle alone.
 */
export function cookOpenNow(cook: OpenNowInput, hours: WorkingHoursRow[], now: Date = new Date()): boolean {
  const today = riyadhDateString(now);
  if (cook.openOverrideAt && riyadhDateString(cook.openOverrideAt) === today) return cook.isOpenNow;
  if (hours.length === 0) return cook.isOpenNow;
  const weekday = riyadhWeekday(now);
  const t = hhmmToMinutes(riyadhTimeString(now));
  const row = hours.find((h) => h.weekday === weekday);
  if (row) {
    const open = hhmmToMinutes(row.openTime);
    const close = hhmmToMinutes(row.closeTime);
    if (open <= close ? t >= open && t < close : t >= open) return true;
  }
  // hours that wrap past midnight (e.g. 20:00-02:00) still apply in the early hours of the next day
  const yesterday = hours.find((h) => h.weekday === (weekday + 6) % 7);
  if (yesterday) {
    const open = hhmmToMinutes(yesterday.openTime);
    const close = hhmmToMinutes(yesterday.closeTime);
    if (close < open && t < close) return true;
  }
  return false;
}

// ---------------------------------------------------------------- capacity

/** Orders of one cook that consume the capacity of one Riyadh day. */
export async function usedCapacity(db: Db, cookId: number, date: string, excludeOrderId?: number): Promise<number> {
  const where: Prisma.OrderWhereInput = { cookId, status: { in: CAPACITY_STATUSES }, ...orderDayWhere(date) };
  if (excludeOrderId) where.id = { not: excludeOrderId };
  return db.order.count({ where });
}

/**
 * A weekday without working hours is a closed day when the cook has defined working hours at all
 * (D2 I.4: the system derives the open/closed state from the weekly hours; D3 2-10 shows such a day
 * as closed in the package calendar). A cook with no hours at all is open every day.
 */
export function weekdayClosed(hours: { weekday: number }[], date: string): boolean {
  return hours.length > 0 && !hours.some((h) => h.weekday === weekdayOf(date));
}

export async function capacityOfDay(db: Db, cook: { id: number; dailyCapacity: number }, date: string, excludeOrderId?: number): Promise<DayCapacity> {
  const [exception, hours, used] = await Promise.all([
    db.cookDay.findUnique({ where: { cookId_day: { cookId: cook.id, day: toDbDate(date) } } }),
    db.cookWorkingHours.findMany({ where: { cookId: cook.id }, select: { weekday: true } }),
    usedCapacity(db, cook.id, date, excludeOrderId),
  ]);
  const isClosed = (exception?.isClosed ?? false) || weekdayClosed(hours, date);
  return dayCapacity({ dailyCapacity: cook.dailyCapacity, capacityOverride: exception?.capacityOverride, isClosed, used });
}

/** The problem code of a day, or null when an order may still be added to it. */
export function capacityProblem(cap: DayCapacity): ServiceErrorCode | null {
  if (cap.isClosed) return "day_closed";
  if (cap.isFull) return "capacity_full";
  return null;
}

/**
 * D2 I.4: when an order fills the day's capacity the cook is warned on site and by e-mail. Called
 * after an order was added to a day; warns only at the moment the count reaches the limit.
 */
export async function warnIfDayFull(cookId: number, date: string): Promise<void> {
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { id: true, dailyCapacity: true } });
  if (!cook) return;
  const cap = await capacityOfDay(prisma, cook, date);
  if (!cap.isClosed && cap.used === cap.limit) await notify("cook", cookId, "capacity_full", { date: dateVar(date), count: cap.limit, path: `/cook/calendar/${date}` });
}

// ---------------------------------------------------------------- daily quantity

/**
 * Portions of each meal held by the orders of one Riyadh day that are not cancelled or rejected
 * (the same definition as the cook's menu list in cook-views.ts). Only meals with a daily quantity
 * need it; pass their ids.
 */
export async function portionsOrderedOn(db: Db, mealIds: number[], date: string): Promise<Map<number, number>> {
  if (!mealIds.length) return new Map();
  const rows = await db.orderItem.groupBy({
    by: ["mealId"],
    where: { mealId: { in: mealIds }, order: { AND: [orderDayWhere(date), { status: { notIn: ["cancelled", "rejected"] } }] } },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.mealId, r._sum.quantity ?? 0]));
}

/** Portions left on one day per meal (null = the meal has no daily quantity). */
export async function portionsLeftOn(db: Db, meals: { id: number; dailyQuantity: number | null }[], date: string): Promise<Map<number, number | null>> {
  const limited = meals.filter((m) => m.dailyQuantity !== null);
  const ordered = await portionsOrderedOn(db, limited.map((m) => m.id), date);
  return new Map(meals.map((m) => [m.id, portionsLeft(m.dailyQuantity, ordered.get(m.id) ?? 0)]));
}

// ---------------------------------------------------------------- next opening and slots

/**
 * The bookable days of the coming week for a scheduled order, each with its earliest window: not a
 * closed weekday or closed day, capacity left, window far enough ahead (lead time setting). Two
 * queries: the day exceptions, and the orders of the week that use capacity.
 */
type SlotCook = { id: number; dailyCapacity: number; workingHours: { weekday: number; openTime?: string; closeTime?: string }[]; isOpenNow?: boolean; openOverrideAt?: Date | null };

/** The week's facts both the nearest slots and the day picker need: day exceptions, used capacity, sold-out meals. */
async function loadWeek(db: Db, cook: SlotCook, now: Date, meals: { id: number; dailyQuantity: number | null }[]) {
  const today = riyadhDateString(now);
  const last = addDays(today, ORDER_DAYS_AHEAD - 1);
  const limited = meals.filter((m) => m.dailyQuantity !== null);
  const [exceptions, orders, leftByDay] = await Promise.all([
    db.cookDay.findMany({ where: { cookId: cook.id, day: { gte: toDbDate(today), lte: toDbDate(last) } }, select: { day: true, isClosed: true, capacityOverride: true } }),
    db.order.findMany({
      where: {
        cookId: cook.id,
        status: { in: CAPACITY_STATUSES },
        OR: [{ scheduledDate: { gte: toDbDate(today), lte: toDbDate(last) } }, { scheduledDate: null, placedAt: { gte: riyadhDateTime(today, "00:00"), lt: riyadhDateTime(addDays(last, 1), "00:00") } }],
      },
      select: { scheduledDate: true, placedAt: true },
    }),
    limited.length ? Promise.all(Array.from({ length: ORDER_DAYS_AHEAD }, (_, i) => portionsLeftOn(db, limited, addDays(today, i)))) : Promise.resolve([]),
  ]);
  const soldOut = new Map<string, number[]>();
  leftByDay.forEach((left, i) => {
    const ids = limited.filter((m) => left.get(m.id) === 0).map((m) => m.id);
    if (ids.length) soldOut.set(addDays(today, i), ids);
  });
  const used = new Map<string, number>();
  for (const o of orders) {
    const day = o.scheduledDate ? dateOnly(o.scheduledDate) : riyadhDateString(o.placedAt);
    used.set(day, (used.get(day) ?? 0) + 1);
  }
  return { exceptions: new Map(exceptions.map((e) => [dateOnly(e.day), { isClosed: e.isClosed, capacityOverride: e.capacityOverride }])), used, soldOut };
}

export async function bookableSlotsFor(
  db: Db,
  cook: SlotCook,
  settings: SettingsMap,
  now: Date = new Date(),
  /** meals of the kitchen: the ones with a daily quantity are checked day by day */
  meals: { id: number; dailyQuantity: number | null }[] = [],
): Promise<OrderSlot[]> {
  const week = await loadWeek(db, cook, now, meals);
  return bookableSlots({
    now,
    windows: windows(settings),
    leadHours: int(settings, "package_booking_lead_time_hours"),
    hours: cook.workingHours,
    closedToday: closedByHandToday(cook, now),
    soldOut: week.soldOut,
    dailyCapacity: cook.dailyCapacity,
    exceptions: week.exceptions,
    used: week.used,
  });
}

export type DayBlock = "closed" | "full" | "sold_out" | "meal_unavailable";

/**
 * For each of the seven days of the cart's day picker, why the day cannot be chosen (null = it
 * can): the kitchen is closed (weekday, closed day, or closed by hand today), the capacity is full,
 * a cart meal's daily quantity is used up, or a cart meal is not offered that day. Same rules as the quote.
 */
export async function dayBlocksFor(
  db: Db,
  cook: SlotCook,
  cartMeals: { id: number; dailyQuantity: number | null; isActive: boolean; isAvailableToday: boolean; unavailableOn: Date | null; weekdays: number[] }[],
  now: Date = new Date(),
): Promise<{ date: string; block: DayBlock | null }[]> {
  const today = riyadhDateString(now);
  const week = await loadWeek(db, cook, now, cartMeals);
  const handClosed = closedByHandToday(cook, now);
  return Array.from({ length: ORDER_DAYS_AHEAD }, (_, i) => {
    const date = addDays(today, i);
    const ex = week.exceptions.get(date);
    const cap = dayCapacity({ dailyCapacity: cook.dailyCapacity, capacityOverride: ex?.capacityOverride, isClosed: (ex?.isClosed ?? false) || weekdayClosed(cook.workingHours, date) || (i === 0 && handClosed), used: week.used.get(date) ?? 0 });
    let block: DayBlock | null = null;
    if (cap.isClosed) block = "closed";
    else if (cap.isFull) block = "full";
    else if (cartMeals.some((m) => week.soldOut.get(date)?.includes(m.id))) block = "sold_out";
    else if (cartMeals.some((m) => !mealAvailableOn(m, date, today))) block = "meal_unavailable";
    return { date, block };
  });
}

/**
 * True when the cook switched the kitchen off by hand today: it stays closed for the rest of the
 * Riyadh day (D2 I.4), so no order is booked for today either (live check 1 issue 1).
 */
export function closedByHandToday(cook: { isOpenNow?: boolean; openOverrideAt?: Date | null }, now: Date = new Date()): boolean {
  return !!cook.openOverrideAt && riyadhDateString(cook.openOverrideAt) === riyadhDateString(now) && cook.isOpenNow === false;
}

/** When a closed kitchen opens again by its working hours (null without hours). */
export async function nextOpeningFor(db: Db, cook: { id: number; isOpenNow: boolean; openOverrideAt: Date | null; workingHours: HoursRow[] }, now: Date = new Date()): Promise<{ date: string; time: string } | null> {
  if (!cook.workingHours.length) return null;
  const today = riyadhDateString(now);
  const closed = await db.cookDay.findMany({ where: { cookId: cook.id, isClosed: true, day: { gte: toDbDate(today), lte: toDbDate(addDays(today, 7)) } }, select: { day: true } });
  // the manual switch, pressed today, keeps the kitchen closed for the rest of the day (D2 I.4)
  const closedToday = closedByHandToday(cook, now);
  return nextOpening(cook.workingHours, { now, closedDates: new Set(closed.map((c) => dateOnly(c.day))), closedToday });
}

// ---------------------------------------------------------------- meal availability

export interface MealAvailabilityInput {
  isActive: boolean;
  isAvailableToday: boolean;
  unavailableOn: Date | null;
  weekdays: number[];
}

/** "Not available today" is a flag dated by `unavailableOn`, so it resets by itself the next day (D2 I.4). */
export function mealAvailableToday(meal: { isAvailableToday: boolean; unavailableOn: Date | null }, today: string = riyadhDateString()): boolean {
  return meal.isAvailableToday || dateOnly(meal.unavailableOn) !== today;
}

/** Availability of a meal on a given date: active, weekday allowed, and (for today) not switched off. */
export function mealAvailableOn(meal: MealAvailabilityInput, date: string, today: string = riyadhDateString()): boolean {
  if (!meal.isActive) return false;
  if (!mealAvailableOnWeekday(meal.weekdays, date)) return false;
  if (date === today && !mealAvailableToday(meal, today)) return false;
  return true;
}

// ---------------------------------------------------------------- quote

export interface QuoteInput {
  customerId?: number;
  cookId: number;
  items: { mealId: number; quantity: number }[];
  fulfillmentType: "delivery" | "pickup";
  addressId?: number;
  /** guest preview position when no address is chosen yet */
  latLng?: LatLng;
  orderType: "instant" | "scheduled";
  scheduledDate?: string;
  windowStart?: string;
  windowEnd?: string;
}

export interface QuoteLine {
  mealId: number;
  name: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepTimeMinutes: number | null;
  allergyMatches: string[];
  /** false when the meal cannot be ordered for the requested day */
  available: boolean;
  /** portions left on the order's day (MEAL.daily_quantity), null when the meal has no daily limit */
  portionsLeft: number | null;
  /** highest quantity this order may hold of the meal: portions left, within the technical cap */
  maxQuantity: number;
}

export interface Quote {
  cook: { id: number; kitchenName: string; slug: string; district: string; latitude: number; longitude: number; openNow: boolean; autoAccept: boolean };
  lines: QuoteLine[];
  subtotal: number;
  distanceKm: number | null;
  deliveryFee: number;
  commissionRate: number;
  commissionAmount: number;
  total: number;
  prepMinutes: number | null;
  /** the Riyadh day the order consumes capacity on */
  day: string;
  capacity: DayCapacity;
  problems: ServiceErrorCode[];
  address: { id: number; label: string; district: string; latitude: number; longitude: number } | null;
}

/**
 * Computes the quote. Business problems are returned in `problems` (so the cart can show them);
 * tampering (unknown cook, meal of another cook, address of another customer) throws.
 */
export async function quoteOrder(input: QuoteInput, db: Db = prisma, settingsIn?: SettingsMap): Promise<Quote> {
  const settings = settingsIn ?? (await getSettings());
  if (!input.items.length) throw new ServiceError("validation", { field: "items", code: "required" });
  for (const it of input.items) {
    if (!Number.isInteger(it.quantity) || it.quantity < 1) throw new ServiceError("validation", { field: "quantity", code: "min" });
    if (it.quantity > MAX_QTY_PER_MEAL_IN_ORDER) throw new ServiceError("validation", { field: "quantity", code: `max_value:${MAX_QTY_PER_MEAL_IN_ORDER}` });
  }

  const cook = await db.homeCook.findUnique({ where: { id: input.cookId }, include: { workingHours: true } });
  if (!cook || cook.approvalStatus !== "approved" || cook.accountStatus !== "active") throw new ServiceError("not_found");

  const mealIds = Array.from(new Set(input.items.map((i) => i.mealId)));
  const meals = await db.meal.findMany({ where: { id: { in: mealIds }, cookId: cook.id }, include: { days: true } });
  if (meals.length !== mealIds.length) throw new ServiceError("not_found", { field: "meal" });

  const customer = input.customerId ? await db.customer.findUnique({ where: { id: input.customerId }, select: { allergies: true } }) : null;

  const problems: ServiceErrorCode[] = [];
  const now = new Date();
  const today = riyadhDateString(now);

  // the day the order belongs to (D2 I.5 step 3: scheduled orders pick a future day and a fixed window)
  let day = today;
  if (input.orderType === "scheduled") {
    if (!input.scheduledDate || !input.windowStart || !input.windowEnd) throw new ServiceError("validation", { field: "window", code: "required" });
    const w = windows(settings).find((x) => x.start === input.windowStart && x.end === input.windowEnd);
    if (!w) throw new ServiceError("validation", { field: "window", code: "invalid" });
    day = input.scheduledDate;
    if (day < today) problems.push("lead_time");
    else if (!windowIsBookable(day, input.windowStart, int(settings, "package_booking_lead_time_hours"), now)) problems.push("lead_time");
    // a kitchen closed by hand stays closed for the rest of today: the same rule that sets the nearest slot
    if (day === today && closedByHandToday(cook, now)) problems.push("day_closed");
  }

  const openNow = cookOpenNow(cook, cook.workingHours, now);
  if (input.orderType === "instant" && !openNow) problems.push("cook_closed");

  // lines (the daily quantity is checked on the order's day)
  const left = await portionsLeftOn(db, meals, day);
  const lines: QuoteLine[] = [];
  let subtotal = 0;
  let prepMinutes: number | null = null;
  for (const it of input.items) {
    const m = meals.find((x) => x.id === it.mealId)!;
    const unitPrice = toNumber(m.price);
    const lineTotal = round2(unitPrice * it.quantity);
    const available = mealAvailableOn({ isActive: m.isActive, isAvailableToday: m.isAvailableToday, unavailableOn: m.unavailableOn, weekdays: m.days.map((d) => d.weekday) }, day, today);
    if (!available && !problems.includes("meal_unavailable")) problems.push("meal_unavailable");
    const portions = left.get(m.id) ?? null;
    if (available && quantityProblem(it.quantity, portions) === "daily_quantity" && !problems.includes("daily_quantity")) problems.push("daily_quantity");
    if (m.prepTimeMinutes !== null) prepMinutes = Math.max(prepMinutes ?? 0, m.prepTimeMinutes);
    subtotal = round2(subtotal + lineTotal);
    lines.push({ mealId: m.id, name: m.name, image: m.image, unitPrice, quantity: it.quantity, lineTotal, prepTimeMinutes: m.prepTimeMinutes, allergyMatches: allergyMatches(customer?.allergies, m.allergens), available, portionsLeft: portions, maxQuantity: maxOrderable(portions) });
  }

  // distance and fee (D2 I.5 step 4; zero for pickup)
  let distanceKm: number | null = null;
  let deliveryFee = 0;
  let address: Quote["address"] = null;
  const cookPos: LatLng = { lat: toNumber(cook.latitude), lng: toNumber(cook.longitude) };
  if (input.fulfillmentType === "delivery") {
    let pos: LatLng | null = null;
    if (input.addressId) {
      if (!input.customerId) throw new ServiceError("forbidden");
      const a = await db.address.findFirst({ where: { id: input.addressId, customerId: input.customerId, isDeleted: false } });
      if (!a) throw new ServiceError("not_found", { field: "address" });
      pos = { lat: toNumber(a.latitude), lng: toNumber(a.longitude) };
      address = { id: a.id, label: a.label, district: a.district, latitude: pos.lat, longitude: pos.lng };
    } else if (input.latLng) {
      pos = input.latLng;
    }
    if (pos) {
      distanceKm = round2(haversineKm(cookPos, pos));
      if (distanceKm > num(settings, "customer_search_radius_km")) problems.push("out_of_radius");
      deliveryFee = deliveryFeeFromSettings(distanceKm, settings);
    } else {
      problems.push("validation"); // a delivery order needs an address (D3 3.1 completeness)
    }
  }

  const capacity = await capacityOfDay(db, cook, day);
  const capProblem = capacityProblem(capacity);
  if (capProblem && !problems.includes(capProblem)) problems.push(capProblem);

  const commissionRate = num(settings, "platform_commission_rate");
  const commissionAmount = pct(subtotal, commissionRate);
  const total = round2(subtotal + deliveryFee);

  return {
    cook: { id: cook.id, kitchenName: cook.kitchenName, slug: cook.slug, district: cook.district, latitude: cookPos.lat, longitude: cookPos.lng, openNow, autoAccept: cook.autoAccept },
    lines,
    subtotal,
    distanceKm,
    deliveryFee,
    commissionRate,
    commissionAmount,
    total,
    prepMinutes,
    day,
    capacity,
    problems,
    address,
  };
}

/** Weekday helper re-exported for pages that show "available on Sunday and Thursday only". */
export { weekdayOf };
