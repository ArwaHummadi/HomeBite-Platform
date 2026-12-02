// Read models of the cook portal that no other service offers (sidebar badges, open state, permit
// link) and the cook's meal management (D2 "Manage Menu", "Set Meal Availability Days", "Toggle Meal
// Availability Today"). No meals service existed when the cook pages were written, so the meal
// writes live here; they follow the same contract as the other services (plain inputs, ServiceError
// codes, ownership checked by cookId) and can move to a meals.ts without touching the pages.
import type { Prisma } from "@prisma/client";
import { fileUrl, saveUpload } from "@/server/providers/storage";
import { DAILY_QUANTITY_MAX, DAILY_QUANTITY_MIN } from "@/domain/daily-quantity";
import { MEAL_LIMITS } from "@/domain/limits";
import { ALLERGIES, CATEGORIES, joinKeys, parseKeys } from "@/domain/lists";
import { round2, toNumber } from "@/lib/money";
import { riyadhDateString, riyadhWeekday, toDbDate } from "@/lib/time";
import { ServiceError } from "./errors";
import { unreadMessages } from "./chat";
import { cookOpenNow, mealAvailableToday } from "./quotes";
import { cookVisibleOrderWhere, orderDayWhere, prisma } from "./shared";

// ---------------------------------------------------------------- shell and dashboard helpers

/** Sidebar badges: pending orders waiting for an answer and unread customer messages. */
export async function cookBadges(cookId: number): Promise<{ orders: number; chats: number }> {
  const [orders, chats] = await Promise.all([prisma.order.count({ where: { cookId, status: "pending", ...cookVisibleOrderWhere() } }), unreadMessages("cook", cookId)]);
  return { orders, chats };
}

export interface CookOpenState {
  /** open right now (working hours, or the manual toggle for the rest of today) */
  open: boolean;
  /** the manual toggle was pressed today and overrides the hours */
  overrideToday: boolean;
  hasHours: boolean;
  /** today's working hours row, if any */
  today: { openTime: string; closeTime: string } | null;
}

/** D2 I.4: the open/closed state the customers see right now. */
export async function cookOpenState(cookId: number, now: Date = new Date()): Promise<CookOpenState> {
  const c = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { isOpenNow: true, openOverrideAt: true, workingHours: { select: { weekday: true, openTime: true, closeTime: true } } } });
  if (!c) throw new ServiceError("not_found");
  const today = c.workingHours.find((h) => h.weekday === riyadhWeekday(now)) ?? null;
  return {
    open: cookOpenNow(c, c.workingHours, now),
    overrideToday: c.openOverrideAt !== null && riyadhDateString(c.openOverrideAt) === riyadhDateString(now),
    hasHours: c.workingHours.length > 0,
    today: today ? { openTime: today.openTime, closeTime: today.closeTime } : null,
  };
}

/** Signed link to the cook's own permit document (D3 3.2 private documents, short-lived). */
export async function cookPermitUrl(cookId: number): Promise<string | null> {
  const c = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { permitDocument: true } });
  return c ? fileUrl(c.permitDocument) : null;
}

// ---------------------------------------------------------------- meals (Manage Menu)

export interface CookMealRow {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  allergens: string[];
  /** empty = every day (D2 I.4) */
  weekdays: number[];
  isActive: boolean;
  /** false while "not available today" is on (resets by itself tomorrow) */
  availableToday: boolean;
  /** the meal's weekdays include today */
  scheduledToday: boolean;
  /** appears in an order or a package: deactivate instead of delete (D3 3.1) */
  referenced: boolean;
  /** optional limit per day, null = no limit */
  dailyQuantity: number | null;
  /** portions of this meal in today's orders that are not cancelled or rejected */
  orderedToday: number;
}

export interface MealInput {
  name: string;
  description: string;
  category: string;
  price: number;
  prepTimeMinutes: number | null;
  allergens: string[];
  weekdays: number[];
  isActive: boolean;
  dailyQuantity?: number | null;
  imageFile?: File | null;
}

const mealInclude = { days: true, _count: { select: { orderItems: true, packageMeals: true } } } satisfies Prisma.MealInclude;

async function toRow(m: Prisma.MealGetPayload<{ include: typeof mealInclude }>, today: string, weekday: number, orderedToday: number): Promise<CookMealRow> {
  const weekdays = m.days.map((d) => d.weekday).sort((a, b) => a - b);
  return {
    id: m.id,
    name: m.name,
    description: m.description,
    category: m.category,
    price: toNumber(m.price),
    imageUrl: await fileUrl(m.image),
    prepTimeMinutes: m.prepTimeMinutes,
    allergens: parseKeys(m.allergens),
    weekdays,
    isActive: m.isActive,
    availableToday: mealAvailableToday(m, today),
    scheduledToday: weekdays.length === 0 || weekdays.includes(weekday),
    referenced: m._count.orderItems > 0 || m._count.packageMeals > 0,
    dailyQuantity: m.dailyQuantity,
    orderedToday,
  };
}

/** Portions per meal in today's orders that are not cancelled or rejected (for the daily quantity). */
async function orderedTodayByMeal(mealIds: number[], today: string): Promise<Map<number, number>> {
  if (!mealIds.length) return new Map();
  const rows = await prisma.orderItem.groupBy({
    by: ["mealId"],
    where: { mealId: { in: mealIds }, order: { AND: [orderDayWhere(today), { status: { notIn: ["cancelled", "rejected"] } }] } },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.mealId, r._sum.quantity ?? 0]));
}

export async function listCookMeals(cookId: number): Promise<CookMealRow[]> {
  const rows = await prisma.meal.findMany({ where: { cookId }, include: mealInclude, orderBy: [{ isActive: "desc" }, { id: "asc" }] });
  const today = riyadhDateString();
  const weekday = riyadhWeekday();
  const ordered = await orderedTodayByMeal(rows.filter((m) => m.dailyQuantity !== null).map((m) => m.id), today);
  const out: CookMealRow[] = [];
  for (const m of rows) out.push(await toRow(m, today, weekday, ordered.get(m.id) ?? 0));
  return out;
}

export async function getCookMeal(cookId: number, mealId: number): Promise<CookMealRow> {
  const m = await prisma.meal.findFirst({ where: { id: mealId, cookId }, include: mealInclude });
  if (!m) throw new ServiceError("not_found");
  const today = riyadhDateString();
  const ordered = m.dailyQuantity !== null ? await orderedTodayByMeal([m.id], today) : new Map<number, number>();
  return toRow(m, today, riyadhWeekday(), ordered.get(m.id) ?? 0);
}

function validateMeal(i: MealInput): void {
  if (!i.name.trim()) throw new ServiceError("validation", { field: "name", code: "required" });
  if (!CATEGORIES.some((c) => c.key === i.category)) throw new ServiceError("validation", { field: "category", code: "invalid" });
  if (!(i.price > 0) || i.price < MEAL_LIMITS.priceMin) throw new ServiceError("validation", { field: "price", code: `min_value:${MEAL_LIMITS.priceMin}` });
  if (i.price > MEAL_LIMITS.priceMax) throw new ServiceError("validation", { field: "price", code: `max_value:${MEAL_LIMITS.priceMax}` });
  if (i.name.trim().length > MEAL_LIMITS.nameMax) throw new ServiceError("validation", { field: "name", code: `max_chars:${MEAL_LIMITS.nameMax}` });
  if (i.description.trim().length > MEAL_LIMITS.descriptionMax) throw new ServiceError("validation", { field: "description", code: `max_chars:${MEAL_LIMITS.descriptionMax}` });
  if (i.prepTimeMinutes !== null && (!Number.isInteger(i.prepTimeMinutes) || i.prepTimeMinutes < MEAL_LIMITS.prepMin)) throw new ServiceError("validation", { field: "prepTimeMinutes", code: `min_value:${MEAL_LIMITS.prepMin}` });
  if (i.prepTimeMinutes !== null && i.prepTimeMinutes > MEAL_LIMITS.prepMax) throw new ServiceError("validation", { field: "prepTimeMinutes", code: `max_value:${MEAL_LIMITS.prepMax}` });
  if (i.allergens.some((k) => !ALLERGIES.some((a) => a.key === k))) throw new ServiceError("validation", { field: "allergens", code: "invalid" });
  if (i.weekdays.some((w) => !Number.isInteger(w) || w < 0 || w > 6)) throw new ServiceError("validation", { field: "weekdays", code: "invalid" });
  if (i.dailyQuantity !== undefined && i.dailyQuantity !== null) {
    if (!Number.isInteger(i.dailyQuantity) || i.dailyQuantity < DAILY_QUANTITY_MIN) throw new ServiceError("validation", { field: "dailyQuantity", code: `min_value:${DAILY_QUANTITY_MIN}` });
    if (i.dailyQuantity > DAILY_QUANTITY_MAX) throw new ServiceError("validation", { field: "dailyQuantity", code: `max_value:${DAILY_QUANTITY_MAX}` });
  }
}

function mealData(i: MealInput, image: string | undefined): Prisma.MealUncheckedUpdateInput {
  return { name: i.name.trim(), description: i.description.trim(), category: i.category, price: round2(i.price), prepTimeMinutes: i.prepTimeMinutes, allergens: joinKeys(i.allergens), isActive: i.isActive, dailyQuantity: i.dailyQuantity ?? null, image };
}

export async function createMeal(cookId: number, i: MealInput): Promise<{ id: number }> {
  validateMeal(i);
  const image = i.imageFile ? await saveUpload(i.imageFile, "public", "meals") : undefined;
  const weekdays = Array.from(new Set(i.weekdays));
  const m = await prisma.meal.create({ data: { ...(mealData(i, image) as Prisma.MealUncheckedCreateInput), cookId, days: { create: weekdays.map((weekday) => ({ weekday })) } } });
  return { id: m.id };
}

export async function updateMeal(cookId: number, mealId: number, i: MealInput): Promise<void> {
  const existing = await prisma.meal.findFirst({ where: { id: mealId, cookId }, select: { id: true } });
  if (!existing) throw new ServiceError("not_found");
  validateMeal(i);
  const image = i.imageFile ? await saveUpload(i.imageFile, "public", "meals") : undefined;
  const weekdays = Array.from(new Set(i.weekdays));
  await prisma.$transaction([
    prisma.mealDay.deleteMany({ where: { mealId } }),
    prisma.meal.update({ where: { id: mealId }, data: { ...mealData(i, image), days: { create: weekdays.map((weekday) => ({ weekday })) } } }),
  ]);
}

/** "Not available today" (D2 I.4): dated by unavailable_on so it resets automatically tomorrow. */
export async function setMealAvailableToday(cookId: number, mealId: number, available: boolean): Promise<void> {
  const r = await prisma.meal.updateMany({ where: { id: mealId, cookId }, data: available ? { isAvailableToday: true, unavailableOn: null } : { isAvailableToday: false, unavailableOn: toDbDate(riyadhDateString()) } });
  if (r.count === 0) throw new ServiceError("not_found");
}

export async function setMealActive(cookId: number, mealId: number, active: boolean): Promise<void> {
  const r = await prisma.meal.updateMany({ where: { id: mealId, cookId }, data: { isActive: active } });
  if (r.count === 0) throw new ServiceError("not_found");
}

/** Deletes a meal nobody ordered; a meal that appears in orders or packages is deactivated instead (D3 3.1). */
export async function deleteMeal(cookId: number, mealId: number): Promise<{ deleted: boolean }> {
  const m = await prisma.meal.findFirst({ where: { id: mealId, cookId }, include: { _count: { select: { orderItems: true, packageMeals: true } } } });
  if (!m) throw new ServiceError("not_found");
  if (m._count.orderItems > 0 || m._count.packageMeals > 0) {
    await prisma.meal.update({ where: { id: mealId }, data: { isActive: false } });
    return { deleted: false };
  }
  await prisma.meal.delete({ where: { id: mealId } });
  return { deleted: true };
}
