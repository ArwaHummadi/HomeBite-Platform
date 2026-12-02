// Packages (D2 I.6, rules 10-13): the cook's package CRUD, buying a package
// (prepaid by card, one payment), the customer's calendar and bookings, the cook's one-time credit,
// and the worker jobs for expiry, warnings and completion.
//
// Spec I.6 "Switching one day between delivery and pickup", rule 20: a package is
// bought all-delivery or all-pickup; each booked day may use the other method until the package
// change cut-off. A pickup package booking a delivery day pays that day's fee by card (one PAYMENT
// linked to the package order) and the day reaches drivers only once paid; an unpaid fee sends the
// day back to pickup at the payment time limit. A delivery package booking a pickup day keeps the
// prepaid fee. Bookings take the same kitchen-row lock as placeOrder and respect the meal's daily
// quantity. The money rules themselves are pure functions in src/domain/package-day.ts.
import type { OrderStatus, PaymentStatus, Prisma, PurchaseStatus } from "@prisma/client";
import { audit } from "@/server/audit";
import { publish, room } from "@/server/events";
import { fileUrl } from "@/server/providers/storage";
import { getSettings } from "@/server/settings";
import { int, num, windows, type DeliveryWindow } from "@/domain/settings";
import { PACKAGE_LIMITS } from "@/domain/limits";
import { displayName, NAME_SELECT } from "@/domain/names";
import { canChangeBooking, checkPackageQuantities, dayState, expiryDate, mealAvailableOnWeekday, remainingQuantity, windowIsBookable, type DayState } from "@/domain/packages";
import { dayCapacity, type DayCapacity } from "@/domain/capacity";
import { portionsLeft } from "@/domain/daily-quantity";
import { deliveryFeeFromSettings } from "@/domain/fee";
import { canSwitchDay, dayFeeState, packageDayFee, switchEffect, METHOD_AFTER_UNPAID_FEE, type DayFee, type DayFeeState, type DayMethod, type SwitchEffect } from "@/domain/package-day";
import { packageCreditAmount } from "@/domain/wallet";
import { dateVar, phrasePair, reasonVar } from "@/server/mail/templates";
import { atDeliveryLimit } from "@/domain/dispatch-rules";
import { haversineKm } from "@/lib/geo";
import { fmtAmount, pct, round2, toNumber } from "@/lib/money";
import { generatePin } from "@/lib/pin";
import { addDays, dateOnly, diffDays, riyadhDateString, toDbDate, weekdayOf } from "@/lib/time";
import { ServiceError, type ServiceErrorCode } from "./errors";
import { notify, ping } from "./notifications";
import { createPayment, startCardPayment } from "./payments";
import { capacityOfDay, capacityProblem, mealAvailableOn, portionsLeftOn, warnIfDayFull, weekdayClosed } from "./quotes";
import { startDispatch, stopDispatch } from "./dispatch";
import { createPendingRefund } from "./refunds";
import { cookServing } from "./suspension";
import { clampLimit, orderDayWhere, prisma, runAfter, ACTIVE_STATUSES, CAPACITY_STATUSES, FINAL_STATUSES, type AfterCommit, type Db } from "./shared";

const BOOKED_STATUSES: OrderStatus[] = ["pending", "preparing", "ready", "on_the_way", "delivered"];

// ---------------------------------------------------------------- cook: package CRUD

export interface PackageInput {
  name: string;
  description: string;
  mealsCount: number;
  price: number;
  validityDays?: number;
  meals: { mealId: number; quantity?: number | null }[];
  isActive?: boolean;
}

export interface CookPackageRow {
  id: number;
  name: string;
  description: string;
  mealsCount: number;
  price: number;
  validityDays: number;
  isActive: boolean;
  meals: { mealId: number; name: string; quantity: number | null; isActive: boolean }[];
  purchases: number;
  activePurchases: number;
}

async function validatePackage(cookId: number, i: PackageInput): Promise<{ validityDays: number }> {
  const settings = await getSettings();
  if (!i.name.trim()) throw new ServiceError("validation", { field: "name", code: "required" });
  if (i.name.trim().length > PACKAGE_LIMITS.nameMax) throw new ServiceError("validation", { field: "name", code: `max_chars:${PACKAGE_LIMITS.nameMax}` });
  if (i.description.trim().length > PACKAGE_LIMITS.descriptionMax) throw new ServiceError("validation", { field: "description", code: `max_chars:${PACKAGE_LIMITS.descriptionMax}` });
  const maxMeals = int(settings, "max_meals_per_package"); // admin setting, no hidden limit
  if (!Number.isInteger(i.mealsCount) || i.mealsCount < PACKAGE_LIMITS.mealsMin) throw new ServiceError("validation", { field: "mealsCount", code: `min_value:${PACKAGE_LIMITS.mealsMin}` });
  if (i.mealsCount > maxMeals) throw new ServiceError("validation", { field: "mealsCount", code: `max_value:${maxMeals}` });
  if (!(i.price >= PACKAGE_LIMITS.priceMin)) throw new ServiceError("validation", { field: "price", code: `min_value:${PACKAGE_LIMITS.priceMin}` });
  if (i.price > PACKAGE_LIMITS.priceMax) throw new ServiceError("validation", { field: "price", code: `max_value:${PACKAGE_LIMITS.priceMax}` });
  if (!i.meals.length) throw new ServiceError("validation", { field: "meals", code: "none_selected" }); // rule 11
  const validityDays = i.validityDays ?? int(settings, "package_validity_default_days");
  const maxValidity = int(settings, "package_validity_max_days"); // admin setting
  if (!Number.isInteger(validityDays) || validityDays < PACKAGE_LIMITS.validityMin) throw new ServiceError("validation", { field: "validityDays", code: `min_value:${PACKAGE_LIMITS.validityMin}` });
  if (validityDays > maxValidity) throw new ServiceError("validation", { field: "validityDays", code: `max_value:${maxValidity}` });
  const ids = Array.from(new Set(i.meals.map((m) => m.mealId)));
  const owned = await prisma.meal.count({ where: { id: { in: ids }, cookId } });
  if (owned !== ids.length) throw new ServiceError("validation", { field: "meals", code: "invalid" }); // meals of the same cook (rule 11)
  for (const m of i.meals) if (m.quantity !== undefined && m.quantity !== null && (!Number.isInteger(m.quantity) || m.quantity < PACKAGE_LIMITS.fixedQuantityMin)) throw new ServiceError("validation", { field: "quantity", code: `min_value:${PACKAGE_LIMITS.fixedQuantityMin}` });
  // the fixed quantities against the total: more is refused, and so is less when no meal is "any quantity"
  const check = checkPackageQuantities({ total: i.mealsCount, meals: i.meals.map((m) => ({ fixedQty: m.quantity ?? null })) });
  if (check.status === "over") throw new ServiceError("validation", { field: "quantity", code: "qty_over" });
  if (check.status === "under") throw new ServiceError("validation", { field: "quantity", code: "qty_under" });
  return { validityDays };
}

function toCookPackage(p: Prisma.PackageGetPayload<{ include: { meals: { include: { meal: { select: { name: true; isActive: true } } } }; purchases: { select: { status: true } } } }>): CookPackageRow {
  return {
    id: p.id, name: p.name, description: p.description, mealsCount: p.mealsCount, price: toNumber(p.price), validityDays: p.validityDays, isActive: p.isActive,
    meals: p.meals.map((m) => ({ mealId: m.mealId, name: m.meal.name, quantity: m.quantity, isActive: m.meal.isActive })),
    purchases: p.purchases.filter((x) => x.status !== "pending" && x.status !== "cancelled").length,
    activePurchases: p.purchases.filter((x) => x.status === "active").length,
  };
}

const cookPackageInclude = { meals: { include: { meal: { select: { name: true, isActive: true } } } }, purchases: { select: { status: true } } } as const;

export async function createPackage(cookId: number, i: PackageInput): Promise<CookPackageRow> {
  // a suspended cook serves the existing package holders only: no new package (suspension.ts)
  const owner = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { accountStatus: true } });
  if (owner?.accountStatus !== "active") throw new ServiceError("account_suspended");
  const { validityDays } = await validatePackage(cookId, i);
  const p = await prisma.package.create({
    data: { cookId, name: i.name.trim(), description: i.description.trim(), mealsCount: i.mealsCount, price: round2(i.price), validityDays, isActive: i.isActive ?? true, meals: { create: i.meals.map((m) => ({ mealId: m.mealId, quantity: m.quantity ?? null })) } },
    include: cookPackageInclude,
  });
  return toCookPackage(p);
}

export async function updatePackage(cookId: number, packageId: number, i: PackageInput): Promise<CookPackageRow> {
  const existing = await prisma.package.findFirst({ where: { id: packageId, cookId } });
  if (!existing) throw new ServiceError("not_found");
  const { validityDays } = await validatePackage(cookId, i);
  const p = await prisma.$transaction(async (tx) => {
    await tx.packageMeal.deleteMany({ where: { packageId } });
    return tx.package.update({
      where: { id: packageId },
      data: { name: i.name.trim(), description: i.description.trim(), mealsCount: i.mealsCount, price: round2(i.price), validityDays, isActive: i.isActive ?? existing.isActive, meals: { create: i.meals.map((m) => ({ mealId: m.mealId, quantity: m.quantity ?? null })) } },
      include: cookPackageInclude,
    });
  });
  return toCookPackage(p);
}

/** Packages are deactivated, never deleted (D3 3.1: bought packages keep their data). */
export async function deactivatePackage(cookId: number, packageId: number, active = false): Promise<void> {
  const r = await prisma.package.updateMany({ where: { id: packageId, cookId }, data: { isActive: active } });
  if (r.count === 0) throw new ServiceError("not_found");
}

export async function listCookPackages(cookId: number): Promise<CookPackageRow[]> {
  const rows = await prisma.package.findMany({ where: { cookId }, include: cookPackageInclude, orderBy: [{ isActive: "desc" }, { id: "asc" }] });
  return rows.map(toCookPackage);
}

export async function getCookPackage(cookId: number, packageId: number): Promise<CookPackageRow> {
  const p = await prisma.package.findFirst({ where: { id: packageId, cookId }, include: cookPackageInclude });
  if (!p) throw new ServiceError("not_found");
  return toCookPackage(p);
}

// ---------------------------------------------------------------- customer: buying

export interface PackageQuote {
  package: { id: number; name: string; description: string; mealsCount: number; price: number; validityDays: number; meals: { mealId: number; name: string; quantity: number | null; weekdays: number[] }[] };
  cook: { id: number; kitchenName: string; slug: string; district: string };
  fulfillmentType: "delivery" | "pickup";
  address: { id: number; label: string; district: string } | null;
  distanceKm: number | null;
  deliveryFeePerDelivery: number;
  deliveryAmountPrepaid: number;
  mealsAmount: number;
  total: number;
  commissionRate: number;
  commissionAmount: number;
  expiresAt: string;
  problems: ServiceErrorCode[];
}

/** Totals of a purchase before paying (D2 I.6 "Buying a package" steps 1-2). */
export async function quotePackage(customerId: number, packageId: number, fulfillmentType: "delivery" | "pickup", addressId?: number | null): Promise<PackageQuote> {
  const settings = await getSettings();
  const p = await prisma.package.findUnique({ where: { id: packageId }, include: { cook: true, meals: { include: { meal: { include: { days: true } } } } } });
  if (!p || !p.isActive || p.cook.approvalStatus !== "approved" || p.cook.accountStatus !== "active") throw new ServiceError("not_found");
  const problems: ServiceErrorCode[] = [];
  let distanceKm: number | null = null;
  let fee = 0;
  let address: PackageQuote["address"] = null;
  if (fulfillmentType === "delivery") {
    if (!addressId) problems.push("validation");
    else {
      const a = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false } });
      if (!a) throw new ServiceError("not_found", { field: "address" });
      distanceKm = round2(haversineKm({ lat: toNumber(p.cook.latitude), lng: toNumber(p.cook.longitude) }, { lat: toNumber(a.latitude), lng: toNumber(a.longitude) }));
      if (distanceKm > num(settings, "customer_search_radius_km")) problems.push("out_of_radius");
      fee = deliveryFeeFromSettings(distanceKm, settings);
      address = { id: a.id, label: a.label, district: a.district };
    }
  }
  const mealsAmount = toNumber(p.price);
  const prepaid = round2(fee * p.mealsCount);
  const rate = num(settings, "platform_commission_rate");
  return {
    package: { id: p.id, name: p.name, description: p.description, mealsCount: p.mealsCount, price: mealsAmount, validityDays: p.validityDays, meals: p.meals.map((m) => ({ mealId: m.mealId, name: m.meal.name, quantity: m.quantity, weekdays: m.meal.days.map((d) => d.weekday) })) },
    cook: { id: p.cook.id, kitchenName: p.cook.kitchenName, slug: p.cook.slug, district: p.cook.district },
    fulfillmentType,
    address,
    distanceKm,
    deliveryFeePerDelivery: fee,
    deliveryAmountPrepaid: prepaid,
    mealsAmount,
    total: round2(mealsAmount + prepaid),
    commissionRate: rate,
    commissionAmount: pct(mealsAmount, rate),
    expiresAt: expiryDate(riyadhDateString(), p.validityDays),
    problems,
  };
}

export async function buyPackage(customerId: number, packageId: number, fulfillmentType: "delivery" | "pickup", addressId?: number | null): Promise<{ purchaseId: number; paymentId: number; redirectUrl: string }> {
  const q = await quotePackage(customerId, packageId, fulfillmentType, addressId);
  if (q.problems.length) throw new ServiceError(q.problems[0]);
  const { purchaseId, paymentId } = await prisma.$transaction(async (tx) => {
    const purchase = await tx.packagePurchase.create({
      data: {
        packageId,
        customerId,
        addressId: fulfillmentType === "delivery" ? (q.address?.id ?? null) : null,
        fulfillmentType,
        expiresAt: toDbDate(q.expiresAt),
        totalMeals: q.package.mealsCount,
        remainingMeals: q.package.mealsCount,
        mealsAmount: q.mealsAmount,
        deliveryFeePerDelivery: q.deliveryFeePerDelivery,
        deliveryAmountPrepaid: q.deliveryAmountPrepaid,
        totalPaid: q.total,
        commissionRate: q.commissionRate,
        commissionAmount: q.commissionAmount,
        distanceKm: q.distanceKm,
        status: "pending",
      },
    });
    const payment = await createPayment(tx, { purchaseId: purchase.id, amount: q.total, method: "card" });
    return { purchaseId: purchase.id, paymentId: payment.id };
  });
  const redirectUrl = await startCardPayment(paymentId, `/packages/${purchaseId}`);
  return { purchaseId, paymentId, redirectUrl };
}

export interface PackageBuyAddress {
  id: number;
  label: string;
  district: string;
  cityName: { ar: string; en: string };
  streetDetails: string;
  isDefault: boolean;
  distanceKm: number;
  feePerDelivery: number;
  deliveryAmountPrepaid: number;
  total: number;
  outOfRadius: boolean;
}

export interface PackageBuyOptions {
  /** the pickup quote: package, kitchen, price, commission and validity */
  quote: PackageQuote;
  kitchen: { cityName: { ar: string; en: string }; latitude: number; longitude: number };
  /** every saved address with its delivery fee, so the page switches totals without a reload */
  addresses: PackageBuyAddress[];
  /** the package change cut-off of this kitchen (hours before a day's window) */
  cutoffHours: number;
}

/**
 * Both choices of the purchase page at once, "all delivery" (one line per saved
 * address) and "all pickup". The amounts are the same as quotePackage gives; buyPackage re-quotes
 * the chosen one on the server, so the browser never decides a price.
 */
export async function packageBuyOptions(customerId: number, packageId: number): Promise<PackageBuyOptions> {
  const [settings, quote] = await Promise.all([getSettings(), quotePackage(customerId, packageId, "pickup")]);
  const [cook, rows] = await Promise.all([
    prisma.homeCook.findUnique({ where: { id: quote.cook.id }, select: { latitude: true, longitude: true, packageChangeHours: true, city: { select: { nameAr: true, nameEn: true } } } }),
    prisma.address.findMany({ where: { customerId, isDeleted: false }, include: { city: { select: { nameAr: true, nameEn: true } } }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] }),
  ]);
  if (!cook) throw new ServiceError("not_found");
  const cookPos = { lat: toNumber(cook.latitude), lng: toNumber(cook.longitude) };
  const radius = num(settings, "customer_search_radius_km");
  const addresses = rows.map((a): PackageBuyAddress => {
    const distanceKm = round2(haversineKm(cookPos, { lat: toNumber(a.latitude), lng: toNumber(a.longitude) }));
    const fee = deliveryFeeFromSettings(distanceKm, settings);
    const prepaid = round2(fee * quote.package.mealsCount);
    return { id: a.id, label: a.label, district: a.district, cityName: { ar: a.city.nameAr, en: a.city.nameEn }, streetDetails: a.streetDetails, isDefault: a.isDefault, distanceKm, feePerDelivery: fee, deliveryAmountPrepaid: prepaid, total: round2(quote.mealsAmount + prepaid), outOfRadius: distanceKm > radius };
  });
  return { quote, kitchen: { cityName: { ar: cook.city.nameAr, en: cook.city.nameEn }, latitude: cookPos.lat, longitude: cookPos.lng }, addresses, cutoffHours: cook.packageChangeHours ?? int(settings, "package_change_cutoff_default_hours") };
}

/** Called by payments.markPaymentPaid: pending → active, expiry counted from the purchase day. */
export async function activatePurchase(purchaseId: number): Promise<void> {
  const p = await prisma.packagePurchase.findUnique({ where: { id: purchaseId }, include: { package: { include: { cook: { select: { id: true, kitchenName: true } } } }, customer: { select: { firstName: true, lastName: true } } } });
  if (!p) return;
  const today = riyadhDateString();
  const upd = await prisma.packagePurchase.updateMany({ where: { id: purchaseId, status: "pending" }, data: { status: "active", purchasedAt: new Date(), expiresAt: toDbDate(expiryDate(today, p.package.validityDays)) } });
  if (upd.count === 0) return;
  await runAfter([
    () => notify("customer", p.customerId, "purchase_activated", { package: p.package.name, cook: p.package.cook.kitchenName, count: p.totalMeals, date: dateVar(expiryDate(today, p.package.validityDays)), path: `/packages/${p.id}` }),
    () => notify("cook", p.package.cook.id, "package_bought", { package: p.package.name, customer: displayName(p.customer), amount: fmtAmount(p.totalPaid), path: "/cook/packages" }),
    () => publish({ type: "refresh", rooms: [room.customer(p.customerId), room.cook(p.package.cook.id)], data: { purchaseId } }),
  ]);
}

// ---------------------------------------------------------------- customer: purchases and calendar

export interface PurchaseRow {
  id: number;
  status: PurchaseStatus;
  packageId: number;
  packageName: string;
  cook: { id: number; kitchenName: string; slug: string; logoUrl: string | null };
  fulfillmentType: "delivery" | "pickup";
  address: { id: number; label: string; district: string } | null;
  purchasedAt: Date;
  expiresAt: string;
  daysLeft: number;
  totalMeals: number;
  remainingMeals: number;
  bookedMeals: number;
  totalPaid: number;
  nextBooking: { orderId: number; date: string; windowStart: string; windowEnd: string; mealName: string; status: OrderStatus } | null;
  paymentPending: boolean;
}

async function toPurchaseRow(p: Prisma.PackagePurchaseGetPayload<{ include: { package: { include: { cook: { select: { id: true; kitchenName: true; slug: true; logo: true } } } }; address: { select: { id: true; label: true; district: true } }; payment: { select: { status: true } }; orders: { include: { items: { include: { meal: { select: { name: true } } } } } } } }>): Promise<PurchaseRow> {
  const today = riyadhDateString();
  const booked = p.orders.filter((o) => BOOKED_STATUSES.includes(o.status));
  const upcoming = booked
    .filter((o) => o.scheduledDate && dateOnly(o.scheduledDate) >= today && !FINAL_STATUSES.includes(o.status))
    .sort((a, b) => dateOnly(a.scheduledDate).localeCompare(dateOnly(b.scheduledDate)) || (a.windowStart ?? "").localeCompare(b.windowStart ?? ""))[0];
  return {
    id: p.id,
    status: p.status,
    packageId: p.packageId,
    packageName: p.package.name,
    cook: { id: p.package.cook.id, kitchenName: p.package.cook.kitchenName, slug: p.package.cook.slug, logoUrl: await fileUrl(p.package.cook.logo) },
    fulfillmentType: p.fulfillmentType,
    address: p.address,
    purchasedAt: p.purchasedAt,
    expiresAt: dateOnly(p.expiresAt),
    daysLeft: diffDays(today, dateOnly(p.expiresAt)),
    totalMeals: p.totalMeals,
    remainingMeals: p.remainingMeals,
    bookedMeals: booked.length,
    totalPaid: toNumber(p.totalPaid),
    nextBooking: upcoming ? { orderId: upcoming.id, date: dateOnly(upcoming.scheduledDate), windowStart: upcoming.windowStart ?? "", windowEnd: upcoming.windowEnd ?? "", mealName: upcoming.items[0]?.meal.name ?? "", status: upcoming.status } : null,
    paymentPending: p.status === "pending" && p.payment?.status === "pending",
  };
}

const purchaseInclude = { package: { include: { cook: { select: { id: true, kitchenName: true, slug: true, logo: true } } } }, address: { select: { id: true, label: true, district: true } }, payment: { select: { status: true } }, orders: { include: { items: { include: { meal: { select: { name: true } } } } } } } as const;

export async function listCustomerPurchases(customerId: number): Promise<{ active: PurchaseRow[]; previous: PurchaseRow[] }> {
  const rows = await prisma.packagePurchase.findMany({ where: { customerId, status: { not: "cancelled" } }, include: purchaseInclude, orderBy: { purchasedAt: "desc" } });
  const all: PurchaseRow[] = [];
  for (const r of rows) all.push(await toPurchaseRow(r));
  return { active: all.filter((p) => p.status === "active" || p.status === "pending"), previous: all.filter((p) => p.status === "completed" || p.status === "expired") };
}

export async function getPurchase(customerId: number, purchaseId: number): Promise<PurchaseRow> {
  const p = await prisma.packagePurchase.findFirst({ where: { id: purchaseId, customerId }, include: purchaseInclude });
  if (!p) throw new ServiceError("not_found");
  return toPurchaseRow(p);
}

export interface CalendarBooking {
  orderId: number;
  date: string;
  windowStart: string;
  windowEnd: string;
  mealId: number;
  mealName: string;
  status: OrderStatus;
  canChange: boolean;
  /** How this day is received, its delivery fee and the state of its own payment */
  method: DayMethod;
  fee: number;
  feeState: DayFeeState;
  /** amount of the day's own payment (0 when there is none) */
  feeAmount: number;
  /** the pending payment to resume on the payment page */
  feePaymentId: number | null;
  addressLabel: string | null;
}

export interface CalendarDay {
  date: string;
  weekday: number;
  state: DayState;
  capacity: DayCapacity;
  booking: CalendarBooking | null;
  /** windows still bookable on this day (lead time) */
  bookableWindows: string[];
  /** Package meals with no portions left on this day (MEAL.daily_quantity) */
  soldOut: number[];
}

/** One saved address a pickup package may deliver a single day to, with that day's fee now. */
export interface DayDeliveryOption {
  addressId: number;
  label: string;
  district: string;
  distanceKm: number;
  fee: number;
  outOfRadius: boolean;
}

export interface CalendarMeal {
  mealId: number;
  name: string;
  price: number;
  imageUrl: string | null;
  weekdays: number[];
  fixedQuantity: number | null;
  remainingQuantity: number | null;
  isActive: boolean;
}

export interface CalendarView {
  purchase: PurchaseRow;
  year: number;
  /** 1-12 */
  month: number;
  monthOffset: 0 | 1;
  days: CalendarDay[];
  windows: DeliveryWindow[];
  meals: CalendarMeal[];
  leadHours: number;
  cutoffHours: number;
  bookings: CalendarBooking[];
  /** The method chosen at purchase and what a switch costs */
  prepaidFeePerDelivery: number;
  /** pickup packages: the saved addresses one day may be delivered to (empty for delivery packages) */
  deliveryOptions: DayDeliveryOption[];
  kitchen: { district: string; cityName: { ar: string; en: string }; mapsHref: string };
  /** the payment time limit of a day's fee (setting unpaid_order_timeout_minutes) */
  payMinutes: number;
}

function monthRange(offset: 0 | 1, today: string): { year: number; month: number; first: string; last: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1 + offset;
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(y, m + 1, 0));
  return { year: first.getUTCFullYear(), month: first.getUTCMonth() + 1, first: first.toISOString().slice(0, 10), last: last.toISOString().slice(0, 10) };
}

/** D2 I.6 "Booking days": current or next month with the state of each day. */
export async function calendar(purchaseId: number, customerId: number, monthOffset: 0 | 1 = 0): Promise<CalendarView> {
  const settings = await getSettings();
  const p = await prisma.packagePurchase.findFirst({
    where: { id: purchaseId, customerId },
    include: {
      ...purchaseInclude,
      package: { include: { cook: { select: { id: true, kitchenName: true, slug: true, logo: true, dailyCapacity: true, packageChangeHours: true, district: true, latitude: true, longitude: true, city: { select: { nameAr: true, nameEn: true } } } }, meals: { include: { meal: { include: { days: true } } } } } },
      orders: { include: { items: { include: { meal: { select: { name: true } } } }, payment: { include: { refunds: { select: { status: true } } } }, address: { select: { label: true } } } },
    },
  });
  if (!p) throw new ServiceError("not_found");
  const purchase = await toPurchaseRow(p);
  const now = new Date();
  const today = riyadhDateString(now);
  const { year, month, first, last } = monthRange(monthOffset, today);
  const cook = p.package.cook;
  const wins = windows(settings);
  const leadHours = int(settings, "package_booking_lead_time_hours");
  const cutoffHours = cook.packageChangeHours ?? int(settings, "package_change_cutoff_default_hours");
  const [exceptions, dayOrders] = await Promise.all([
    prisma.cookDay.findMany({ where: { cookId: cook.id, day: { gte: toDbDate(first), lte: toDbDate(last) } } }),
    prisma.order.findMany({
      where: { cookId: cook.id, status: { in: CAPACITY_STATUSES }, OR: [{ scheduledDate: { gte: toDbDate(first), lte: toDbDate(last) } }, { scheduledDate: null, placedAt: { gte: new Date(`${first}T00:00:00+03:00`), lt: new Date(`${addDays(last, 1)}T00:00:00+03:00`) } }] },
      select: { scheduledDate: true, placedAt: true },
    }),
  ]);
  const used = new Map<string, number>();
  for (const o of dayOrders) {
    const d = o.scheduledDate ? dateOnly(o.scheduledDate) : riyadhDateString(o.placedAt);
    used.set(d, (used.get(d) ?? 0) + 1);
  }
  const booked = p.orders.filter((o) => BOOKED_STATUSES.includes(o.status) && o.scheduledDate);
  const bookings: CalendarBooking[] = booked.map((o) => ({
    orderId: o.id,
    date: dateOnly(o.scheduledDate),
    windowStart: o.windowStart ?? "",
    windowEnd: o.windowEnd ?? "",
    mealId: o.items[0]?.mealId ?? 0,
    mealName: o.items[0]?.meal.name ?? "",
    status: o.status,
    canChange: (o.status === "pending" || o.status === "preparing") && canChangeBooking(dateOnly(o.scheduledDate), o.windowStart ?? "00:00", cutoffHours, now),
    method: o.fulfillmentType,
    fee: toNumber(o.deliveryFee),
    feeState: feeStateOf(o.payment),
    feeAmount: o.payment ? toNumber(o.payment.amount) : 0,
    feePaymentId: o.payment && o.payment.status === "pending" ? o.payment.id : null,
    addressLabel: o.address?.label ?? null,
  }));
  // Portions of the package meals that have a daily quantity, per day of the month (one query)
  const limited = p.package.meals.filter((pm) => pm.meal.dailyQuantity !== null);
  const portionRows = limited.length
    ? await prisma.orderItem.findMany({
        where: {
          mealId: { in: limited.map((pm) => pm.mealId) },
          order: { cookId: cook.id, status: { notIn: ["cancelled", "rejected"] }, OR: [{ scheduledDate: { gte: toDbDate(first), lte: toDbDate(last) } }, { scheduledDate: null, placedAt: { gte: new Date(`${first}T00:00:00+03:00`), lt: new Date(`${addDays(last, 1)}T00:00:00+03:00`) } }] },
        },
        select: { mealId: true, quantity: true, order: { select: { scheduledDate: true, placedAt: true } } },
      })
    : [];
  const portionsByDay = new Map<string, number>();
  for (const r of portionRows) {
    const key = `${r.order.scheduledDate ? dateOnly(r.order.scheduledDate) : riyadhDateString(r.order.placedAt)}|${r.mealId}`;
    portionsByDay.set(key, (portionsByDay.get(key) ?? 0) + r.quantity);
  }
  const hoursRows = await prisma.cookWorkingHours.findMany({ where: { cookId: cook.id }, select: { weekday: true } });
  const days: CalendarDay[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const ex = exceptions.find((e) => dateOnly(e.day) === d);
    const cap = dayCapacity({ dailyCapacity: cook.dailyCapacity, capacityOverride: ex?.capacityOverride, isClosed: (ex?.isClosed ?? false) || weekdayClosed(hoursRows, d), used: used.get(d) ?? 0 });
    const bookableWindows = wins.filter((w) => windowIsBookable(d, w.start, leadHours, now)).map((w) => w.start);
    const booking = bookings.find((b) => b.date === d) ?? null;
    const state = dayState({ date: d, today, expiresAt: purchase.expiresAt, remainingMeals: p.remainingMeals, isClosed: cap.isClosed, isFull: cap.isFull, hasBooking: booking !== null, allWindowsInsideLeadTime: bookableWindows.length === 0 });
    const soldOut = limited.filter((pm) => portionsLeft(pm.meal.dailyQuantity, portionsByDay.get(`${d}|${pm.mealId}`) ?? 0) === 0).map((pm) => pm.mealId);
    days.push({ date: d, weekday: weekdayOf(d), state: p.status === "active" ? state : booking ? "booked" : "expired", capacity: cap, booking, bookableWindows, soldOut });
  }
  const meals: CalendarMeal[] = [];
  for (const pm of p.package.meals) {
    const already = booked.filter((o) => o.items.some((it) => it.mealId === pm.mealId)).length;
    meals.push({ mealId: pm.mealId, name: pm.meal.name, price: toNumber(pm.meal.price), imageUrl: await fileUrl(pm.meal.image), weekdays: pm.meal.days.map((x) => x.weekday), fixedQuantity: pm.quantity, remainingQuantity: remainingQuantity(pm.quantity, already), isActive: pm.meal.isActive });
  }
  // A pickup package may deliver one day to a saved address; the fee of each is computed now
  const cookPos = { lat: toNumber(cook.latitude), lng: toNumber(cook.longitude) };
  const deliveryOptions: DayDeliveryOption[] = [];
  if (p.fulfillmentType === "pickup") {
    const radius = num(settings, "customer_search_radius_km");
    const addrs = await prisma.address.findMany({ where: { customerId, isDeleted: false }, select: { id: true, label: true, district: true, latitude: true, longitude: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
    for (const a of addrs) {
      const distanceKm = round2(haversineKm(cookPos, { lat: toNumber(a.latitude), lng: toNumber(a.longitude) }));
      deliveryOptions.push({ addressId: a.id, label: a.label, district: a.district, distanceKm, fee: deliveryFeeFromSettings(distanceKm, settings), outOfRadius: distanceKm > radius });
    }
  }
  return {
    purchase,
    year,
    month,
    monthOffset,
    days,
    windows: wins,
    meals,
    leadHours,
    cutoffHours,
    bookings,
    prepaidFeePerDelivery: toNumber(p.deliveryFeePerDelivery),
    deliveryOptions,
    kitchen: { district: cook.district, cityName: { ar: cook.city.nameAr, en: cook.city.nameEn }, mapsHref: `https://www.google.com/maps?q=${cookPos.lat},${cookPos.lng}` },
    payMinutes: int(settings, "unpaid_order_timeout_minutes"),
  };
}

/** State of a day's own payment; a refund that failed does not count as a refund. */
function feeStateOf(payment: { status: PaymentStatus; refunds: { status: string }[] } | null): DayFeeState {
  return dayFeeState(payment ? { status: payment.status, hasRefund: payment.refunds.some((r) => r.status !== "failed") } : null);
}

// ---------------------------------------------------------------- customer: booking

interface BookingTarget {
  purchase: Prisma.PackagePurchaseGetPayload<{ include: { package: { include: { cook: true; meals: { include: { meal: { include: { days: true } } } } } }; orders: { include: { items: true } } } }>;
  window: DeliveryWindow;
  meal: { id: number; name: string; price: number; dailyQuantity: number | null };
}

/** Shared validation of a day/window/meal for a purchase (bookDay and rescheduleBooking). */
async function validateBooking(customerId: number, purchaseId: number, date: string, windowStart: string, mealId: number, now: Date, excludeOrderId?: number): Promise<BookingTarget> {
  const settings = await getSettings();
  const p = await prisma.packagePurchase.findFirst({ where: { id: purchaseId, customerId }, include: { package: { include: { cook: true, meals: { include: { meal: { include: { days: true } } } } } }, orders: { include: { items: true } } } });
  if (!p) throw new ServiceError("not_found");
  if (p.status !== "active") throw new ServiceError("invalid_state");
  // the kitchen must still serve: active, or suspended inside its grace (never suspended with no grace)
  if ((await cookServing(p.package.cook, now)) === "closed") throw new ServiceError("account_suspended");
  const today = riyadhDateString(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) throw new ServiceError("lead_time");
  if (date > dateOnly(p.expiresAt)) throw new ServiceError("no_credit", { reason: "expired" });
  const window = windows(settings).find((w) => w.start === windowStart);
  if (!window) throw new ServiceError("validation", { field: "window", code: "invalid" }); // D3 3.1: fixed windows only
  if (!windowIsBookable(date, window.start, int(settings, "package_booking_lead_time_hours"), now)) throw new ServiceError("lead_time");
  const pm = p.package.meals.find((m) => m.mealId === mealId);
  if (!pm) throw new ServiceError("validation", { field: "meal", code: "invalid" }); // only meals of the package (D3 3.1)
  if (!mealAvailableOn({ isActive: pm.meal.isActive, isAvailableToday: pm.meal.isAvailableToday, unavailableOn: pm.meal.unavailableOn, weekdays: pm.meal.days.map((d) => d.weekday) }, date, today) || !mealAvailableOnWeekday(pm.meal.days.map((d) => d.weekday), date)) throw new ServiceError("meal_unavailable");
  const counted = p.orders.filter((o) => BOOKED_STATUSES.includes(o.status) && o.id !== excludeOrderId);
  if (pm.quantity !== null && counted.filter((o) => o.items.some((it) => it.mealId === mealId)).length >= pm.quantity) throw new ServiceError("quantity_used");
  if (counted.some((o) => o.scheduledDate && dateOnly(o.scheduledDate) === date)) throw new ServiceError("day_booked"); // one booking per day per purchase (its own sentence)
  const cap = await capacityOfDay(prisma, p.package.cook, date, excludeOrderId);
  const problem = capacityProblem(cap);
  if (problem) throw new ServiceError(problem);
  return { purchase: p, window, meal: { id: pm.meal.id, name: pm.meal.name, price: toNumber(pm.meal.price), dailyQuantity: pm.meal.dailyQuantity } };
}

/**
 * Note: the same kitchen-row lock as placeOrder, taken first in every booking
 * transaction, so a booking and an order (or two bookings) cannot both take the last capacity slot
 * or the last portions of a meal. The lock is released when the transaction ends.
 */
async function lockKitchen(tx: Db, cookId: number): Promise<void> {
  await tx.$queryRaw`SELECT "cook_id" FROM "home_cook" WHERE "cook_id" = ${cookId} FOR UPDATE`;
}

/** The meal's daily quantity (rule, portionsLeftOn): one more portion must be left that day. */
async function assertPortionLeft(tx: Db, meal: { id: number; dailyQuantity: number | null }, date: string, excludeOrderId?: number): Promise<void> {
  if (meal.dailyQuantity === null) return;
  const left = (await portionsLeftOn(tx, [meal], date)).get(meal.id) ?? null;
  if (left === null) return;
  // a booking moved inside the same day already holds its own portion
  let own = 0;
  if (excludeOrderId) {
    const rows = await tx.orderItem.findMany({ where: { orderId: excludeOrderId, mealId: meal.id, order: { AND: [orderDayWhere(date), { status: { notIn: ["cancelled", "rejected"] } }] } }, select: { quantity: true } });
    own = rows.reduce((s, r) => s + r.quantity, 0);
  }
  if (left + own < 1) throw new ServiceError("daily_quantity");
}

interface DayTarget {
  method: DayMethod;
  addressId: number | null;
  distanceKm: number | null;
  fee: DayFee;
}

/**
 * Where one package day goes and what its fee is (spec I.6). A delivery package always uses its own
 * address and prepaid fee (no other address per day). A pickup package delivering one day uses a
 * saved address of the customer; the fee is computed now from the distance with the delivery fee
 * settings, inside the customer search radius like any delivery.
 */
async function dayTarget(
  customerId: number,
  purchase: { fulfillmentType: DayMethod; addressId: number | null; distanceKm: Prisma.Decimal | null; deliveryFeePerDelivery: Prisma.Decimal },
  cook: { latitude: Prisma.Decimal; longitude: Prisma.Decimal },
  method: DayMethod,
  addressId: number | null | undefined,
  settings: Awaited<ReturnType<typeof getSettings>>,
): Promise<DayTarget> {
  const prepaid = toNumber(purchase.deliveryFeePerDelivery);
  const base = { purchaseMethod: purchase.fulfillmentType, prepaidFeePerDelivery: prepaid };
  if (method === "pickup") return { method, addressId: null, distanceKm: null, fee: packageDayFee({ ...base, dayMethod: "pickup", feeNow: null }) };
  if (purchase.fulfillmentType === "delivery") {
    if (!purchase.addressId) throw new ServiceError("validation", { field: "addressId", code: "required" });
    return { method, addressId: purchase.addressId, distanceKm: purchase.distanceKm === null ? null : toNumber(purchase.distanceKm), fee: packageDayFee({ ...base, dayMethod: "delivery", feeNow: null }) };
  }
  if (!addressId) throw new ServiceError("validation", { field: "addressId", code: "required" });
  const a = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false } });
  if (!a) throw new ServiceError("not_found", { field: "address" });
  const distanceKm = round2(haversineKm({ lat: toNumber(cook.latitude), lng: toNumber(cook.longitude) }, { lat: toNumber(a.latitude), lng: toNumber(a.longitude) }));
  if (distanceKm > num(settings, "customer_search_radius_km")) throw new ServiceError("out_of_radius");
  return { method, addressId: a.id, distanceKm, fee: packageDayFee({ ...base, dayMethod: "delivery", feeNow: deliveryFeeFromSettings(distanceKm, settings) }) };
}

/** After paying a day's fee the payer lands on the calendar again (the pay page uses the same URL). */
function dayReturnUrl(purchaseId: number, orderId: number): string {
  return `/packages/${purchaseId}?day=${orderId}`;
}

/**
 * What happens to a package day's own payment (the fee of a day switched to delivery)
 * when that delivery will not happen: the day is cancelled, rejected or switched back to pickup. An
 * unpaid fee is dropped ("failed", so it can no longer be paid); a paid one is refunded through the
 * refund flow (pending until the administrator approves it). Returns the refunded amount, or null.
 */
export async function settleDayFee(tx: Db, payment: { id: number; status: PaymentStatus } | null, reason: string): Promise<number | null> {
  if (!payment) return null;
  if (payment.status === "pending") {
    await tx.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: "failed" } });
    return null;
  }
  if (payment.status !== "paid" && payment.status !== "partially_refunded") return null;
  const row = await tx.payment.findUnique({ where: { id: payment.id }, include: { refunds: { select: { amount: true, status: true } } } });
  if (!row) return null;
  const committed = row.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + toNumber(r.amount), 0);
  const left = round2(toNumber(row.amount) - committed);
  if (left <= 0) return null;
  await createPendingRefund(tx, { paymentId: row.id, amount: left, reason });
  return left;
}

/**
 * 04 section 5 #4: a day switched back to pickup. An unpaid fee is dropped ("failed"); a
 * paid fee is NOT refunded: it stays paid and linked to the order, and switching the day to delivery
 * again reuses it. (Cancel and reject still refund through settleDayFee.)
 */
export async function dropUnpaidDayFee(tx: Db, payment: { id: number; status: PaymentStatus } | null): Promise<void> {
  if (payment?.status === "pending") await tx.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: "failed" } });
}

export interface BookDayOptions {
  /** how this day is received; the default is the method chosen at purchase */
  method?: DayMethod;
  /** pickup package delivering this day: the saved address (a delivery package uses its own) */
  addressId?: number | null;
}

/**
 * Books a day: creates the package ORDER, takes one credit, auto-accepts when allowed.
 * The day may use the other method than the purchase. A pickup package booking a delivery
 * day creates the day's card PAYMENT in the same transaction and returns the payment page (payUrl).
 */
export async function bookDay(customerId: number, purchaseId: number, date: string, windowStart: string, mealId: number, opts: BookDayOptions = {}): Promise<{ orderId: number; status: OrderStatus; payUrl?: string }> {
  const now = new Date();
  const t = await validateBooking(customerId, purchaseId, date, windowStart, mealId, now);
  if (t.purchase.remainingMeals <= 0) throw new ServiceError("no_credit");
  const settings = await getSettings();
  const cook = t.purchase.package.cook;
  const target = await dayTarget(customerId, t.purchase, cook, opts.method ?? t.purchase.fulfillmentType, opts.addressId, settings);
  const autoAccept = cook.autoAccept;
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: NAME_SELECT });
  const created = await prisma.$transaction(async (tx) => {
    await lockKitchen(tx, cook.id);
    const credit = await tx.packagePurchase.updateMany({ where: { id: purchaseId, remainingMeals: { gt: 0 }, status: "active" }, data: { remainingMeals: { decrement: 1 } } });
    if (credit.count === 0) throw new ServiceError("no_credit");
    const cap = await capacityOfDay(tx, cook, date);
    const problem = capacityProblem(cap);
    if (problem) throw new ServiceError(problem);
    await assertPortionLeft(tx, t.meal, date);
    const deliveryFee = target.fee.orderFee;
    const order = await tx.order.create({
      data: {
        customerId,
        cookId: cook.id,
        orderType: "package",
        purchaseId,
        fulfillmentType: target.method,
        addressId: target.addressId,
        scheduledDate: toDbDate(date),
        windowStart: t.window.start,
        windowEnd: t.window.end,
        status: autoAccept ? "preparing" : "pending",
        acceptedAt: autoAccept ? now : null,
        subtotal: t.meal.price,
        deliveryFee,
        // The platform share of a package was taken once on the purchase (PACKAGE_PURCHASE.commission_*),
        // so a package order carries no commission of its own (D2 I.6 "Expiry and cook credit").
        commissionRate: 0,
        commissionAmount: 0,
        totalAmount: round2(t.meal.price + deliveryFee),
        distanceKm: target.distanceKm,
        deliveryPin: generatePin(int(settings, "pin_length")),
        items: { create: [{ mealId: t.meal.id, quantity: 1, unitPrice: t.meal.price, lineTotal: t.meal.price }] },
      },
    });
    // rule 20 exception: the fee of a delivery day of a pickup package is paid by card on its own
    const payment = target.fee.payNow > 0 ? await createPayment(tx, { orderId: order.id, amount: target.fee.payNow, method: "card" }) : null;
    if (autoAccept) await creditCookIfDue(purchaseId, tx); // first accepted order credits the cook
    return { order, paymentId: payment?.id ?? null };
  });
  const o = created.order;
  const after: AfterCommit = [
    () => notify("cook", cook.id, "new_package_order", { id: o.id, customer: customer ? displayName(customer) : "", package: t.purchase.package.name, date: dateVar(date), status: phrasePair(autoAccept ? "mail.new_order.auto" : "mail.new_order.manual"), path: `/cook/orders/${o.id}` }),
    () => warnIfDayFull(cook.id, date),
    () => publish({ type: "order", rooms: [room.order(o.id), room.customer(customerId), room.cook(cook.id), room.admin()], data: { orderId: o.id, status: o.status, event: "booked" } }),
  ];
  await runAfter(after);
  const payUrl = created.paymentId ? await startCardPayment(created.paymentId, dayReturnUrl(purchaseId, o.id)) : undefined;
  return { orderId: o.id, status: o.status, payUrl };
}

async function bookingOrder(customerId: number, orderId: number) {
  const o = await prisma.order.findFirst({ where: { id: orderId, customerId, orderType: "package" }, include: { items: true, payment: { include: { refunds: { select: { status: true } } } }, purchase: { include: { package: { include: { cook: true } } } } } });
  if (!o || !o.purchase || !o.scheduledDate) throw new ServiceError("not_found");
  return o;
}

/** Reschedule before the cut-off (D2 I.6): new day/window and optionally another eligible meal. */
export async function rescheduleBooking(customerId: number, orderId: number, newDate: string, newWindowStart: string, newMealId?: number): Promise<void> {
  const now = new Date();
  const o = await bookingOrder(customerId, orderId);
  if (!(o.status === "pending" || o.status === "preparing")) throw new ServiceError("invalid_state");
  const settings = await getSettings();
  const cutoff = o.purchase!.package.cook.packageChangeHours ?? int(settings, "package_change_cutoff_default_hours");
  if (!canChangeBooking(dateOnly(o.scheduledDate), o.windowStart ?? "00:00", cutoff, now)) throw new ServiceError("cutoff_passed");
  const mealId = newMealId ?? o.items[0]?.mealId;
  if (!mealId) throw new ServiceError("validation", { field: "meal" });
  const t = await validateBooking(customerId, o.purchaseId!, newDate, newWindowStart, mealId, now, o.id);
  const oldDate = dateOnly(o.scheduledDate);
  const oldWindow = `${o.windowStart ?? ""}–${o.windowEnd ?? ""}`;
  const driverId = o.fulfillmentType === "delivery" ? o.driverId : null;
  // a driver who accepted this day keeps it on the new day, unless that day is already full for that driver
  let driverReleased = false;
  await prisma.$transaction(async (tx) => {
    // The same kitchen lock and re-checks as a new booking (capacity, the meal's daily quantity)
    await lockKitchen(tx, o.cookId);
    const problem = capacityProblem(await capacityOfDay(tx, o.purchase!.package.cook, newDate, o.id));
    if (problem) throw new ServiceError(problem);
    await assertPortionLeft(tx, t.meal, newDate, o.id);
    await tx.orderItem.deleteMany({ where: { orderId: o.id } });
    await tx.order.update({
      where: { id: o.id },
      data: { scheduledDate: toDbDate(newDate), windowStart: t.window.start, windowEnd: t.window.end, subtotal: t.meal.price, totalAmount: round2(t.meal.price + toNumber(o.deliveryFee)), items: { create: [{ mealId: t.meal.id, quantity: 1, unitPrice: t.meal.price, lineTotal: t.meal.price }] } },
    });
    if (driverId && newDate !== oldDate) {
      // the driver's other deliveries on the new day (this order is not counted with them)
      const others = (await tx.order.findMany({ where: { driverId, id: { not: o.id }, status: { in: ACTIVE_STATUSES }, scheduledDate: toDbDate(newDate) }, select: { id: true } })).length;
      if (atDeliveryLimit(others, int(settings, "max_active_deliveries_per_driver"))) {
        await tx.order.update({ where: { id: o.id }, data: { driverId: null, dispatchState: null } });
        driverReleased = true;
      }
    }
  });
  const newWindow = `${t.window.start}–${t.window.end}`;
  const kitchen = o.purchase!.package.cook.kitchenName;
  await runAfter([
    () => notify("cook", o.cookId, "booking_changed", { id: o.id, date: dateVar(newDate), window: newWindow, path: `/cook/orders/${o.id}` }),
    ...(driverId && driverReleased
      ? [() => notify("driver", driverId, "delivery_cancelled", { id: o.id, cook: kitchen, date: dateVar(oldDate), window: oldWindow, reason: phrasePair("mail.delivery_reason.rescheduled_full", { newDate: dateVar(newDate) }), path: "/driver" })]
      : driverId && (newDate !== oldDate || newWindow !== oldWindow)
        ? [() => notify("driver", driverId, "delivery_rescheduled", { id: o.id, cook: kitchen, oldDate: dateVar(oldDate), oldWindow, date: dateVar(newDate), window: newWindow, path: `/driver/orders/${o.id}` })]
        : []),
    () => warnIfDayFull(o.cookId, newDate),
    () => publish({ type: "order", rooms: [room.order(o.id), room.customer(customerId), room.cook(o.cookId), room.admin(), ...(driverId ? [room.driver(driverId)] : [])], data: { orderId: o.id, status: o.status, event: "rescheduled" } }),
  ]);
}

/**
 * Cancel a booked day before the cut-off: order cancelled, credit returned.: a fee paid
 * separately for this day is refunded (pending refund), an unpaid one is dropped. Returns the
 * refunded amount (null when there was nothing to refund).
 */
export async function cancelBooking(customerId: number, orderId: number): Promise<{ refund: number | null }> {
  const now = new Date();
  const o = await bookingOrder(customerId, orderId);
  if (!(o.status === "pending" || o.status === "preparing")) throw new ServiceError("invalid_state");
  const settings = await getSettings();
  const cutoff = o.purchase!.package.cook.packageChangeHours ?? int(settings, "package_change_cutoff_default_hours");
  if (!canChangeBooking(dateOnly(o.scheduledDate), o.windowStart ?? "00:00", cutoff, now)) throw new ServiceError("cutoff_passed");
  const refund = await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({ where: { id: o.id, status: { in: ["pending", "preparing"] } }, data: { status: "cancelled", cancelledAt: now, cancelReason: "customer" } });
    if (upd.count === 0) throw new ServiceError("invalid_state");
    await tx.packagePurchase.update({ where: { id: o.purchaseId! }, data: { remainingMeals: { increment: 1 } } });
    return settleDayFee(tx, o.payment, "customer");
  });
  const cancelledDriver = o.fulfillmentType === "delivery" ? o.driverId : null;
  await runAfter([
    () => notify("cook", o.cookId, "order_cancelled", { id: o.id, reason: reasonVar("customer"), path: `/cook/orders/${o.id}` }),
    ...(cancelledDriver ? [() => notify("driver", cancelledDriver, "delivery_cancelled", { id: o.id, cook: o.purchase!.package.cook.kitchenName, date: dateVar(dateOnly(o.scheduledDate)), window: `${o.windowStart ?? ""}–${o.windowEnd ?? ""}`, reason: phrasePair("mail.delivery_reason.cancelled"), path: "/driver" })] : []),
    () => publish({ type: "order", rooms: [room.order(o.id), room.customer(customerId), room.cook(o.cookId), room.admin(), ...(o.driverId ? [room.driver(o.driverId)] : [])], data: { orderId: o.id, status: "cancelled", event: "cancelled" } }),
  ]);
  return { refund };
}

// ---------------------------------------------------------------- One day's method

/**
 * Switches one booked day between delivery and pickup (spec I.6), until the package change cut-off.
 * - To pickup: no fee on the order and no driver. A delivery package keeps its prepaid fee (not
 *   refunded); a fee paid separately for this day also stays paid (not refunded); an unpaid one is
 *   dropped. A driver who already claimed the day is released.
 * - To delivery: a delivery package uses its own address and prepaid fee. A pickup package uses a
 *   saved address. If the day's fee was already paid, that fee is reused (no new charge) and the day
 *   is released to drivers at once; otherwise the fee computed now is paid by card (payUrl), the day
 *   reaches drivers only once that payment succeeds, and goes back to pickup at the time limit.
 */
export async function switchPackageDay(customerId: number, orderId: number, to: DayMethod, addressId?: number | null): Promise<{ effect: SwitchEffect; payUrl?: string }> {
  const now = new Date();
  const o = await bookingOrder(customerId, orderId);
  const purchase = o.purchase!;
  if ((await cookServing(purchase.package.cook, now)) === "closed") throw new ServiceError("account_suspended");
  const settings = await getSettings();
  const cutoff = purchase.package.cook.packageChangeHours ?? int(settings, "package_change_cutoff_default_hours");
  const from: DayMethod = o.fulfillmentType;
  const feeState = feeStateOf(o.payment);
  const problem = canSwitchDay({ status: o.status, date: dateOnly(o.scheduledDate), windowStart: o.windowStart ?? "00:00", cutoffHours: cutoff, now, from, to, feeState });
  if (problem === "same_method") throw new ServiceError("invalid_state");
  if (problem) throw new ServiceError(problem);
  const target = await dayTarget(customerId, purchase, purchase.package.cook, to, addressId, settings);
  const reusePaid = to === "delivery" && purchase.fulfillmentType === "pickup" && feeState === "paid" && o.payment !== null;
  // a reused fee keeps the amount that was paid, whatever the new address would cost
  const orderFee = reusePaid ? toNumber(o.payment!.amount) : target.fee.orderFee;
  const effect = switchEffect({ purchaseMethod: purchase.fulfillmentType, to, feeState, paidAmount: o.payment ? toNumber(o.payment.amount) : 0, prepaidFeePerDelivery: toNumber(purchase.deliveryFeePerDelivery), feeNow: target.fee.orderFee });
  const releasedDriver = to === "pickup" ? o.driverId : null;
  const paymentId = await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({
      where: { id: o.id, status: { in: ["pending", "preparing"] }, fulfillmentType: from },
      data: {
        fulfillmentType: to,
        addressId: target.addressId,
        deliveryFee: orderFee,
        distanceKm: target.distanceKm,
        totalAmount: round2(toNumber(o.subtotal) + orderFee),
        ...(to === "pickup" ? { driverId: null, dispatchState: "stopped" } : {}),
      },
    });
    if (upd.count === 0) throw new ServiceError("invalid_state");
    if (to === "pickup") {
      await dropUnpaidDayFee(tx, o.payment);
      return null;
    }
    if (reusePaid || target.fee.payNow <= 0) return null;
    if (o.payment) {
      // An order holds one payment at most: an earlier attempt that ran out ("failed") is reopened
      // for the fee computed now, with a fresh payment time limit.
      const reopened = await tx.payment.updateMany({ where: { id: o.payment.id, status: "failed" }, data: { amount: target.fee.payNow, status: "pending", createdAt: now, paidAt: null, cardType: null, cardLast4: null, gatewayReference: null } });
      if (reopened.count === 0) throw new ServiceError("invalid_state");
      return o.payment.id;
    }
    return (await createPayment(tx, { orderId: o.id, amount: target.fee.payNow, method: "card" })).id;
  });
  if (to === "pickup") await stopDispatch(o.id, now);
  // a paid fee is reused: release the day to drivers the same way a fresh payment does
  if (reusePaid) await dayFeePaid(o.id, o.payment!.id);
  const date = dateVar(dateOnly(o.scheduledDate));
  await runAfter([
    () => notify("cook", o.cookId, "booking_method_changed", { id: o.id, date, method: phrasePair(`mail.method.${to}`), path: `/cook/orders/${o.id}` }),
    ...(releasedDriver ? [() => ping("driver", releasedDriver, "order_released", { orderId: o.id })] : []),
    ...(releasedDriver ? [() => notify("driver", releasedDriver, "delivery_cancelled", { id: o.id, cook: purchase.package.cook.kitchenName, date, window: `${o.windowStart ?? ""}–${o.windowEnd ?? ""}`, reason: phrasePair("mail.delivery_reason.pickup"), path: "/driver" })] : []),
    () => publish({ type: "order", rooms: [room.order(o.id), room.customer(customerId), room.cook(o.cookId), room.admin(), ...(releasedDriver ? [room.driver(releasedDriver)] : [])], data: { orderId: o.id, status: o.status, event: "method_changed", method: to } }),
  ]);
  const payUrl = paymentId ? await startCardPayment(paymentId, dayReturnUrl(purchase.id, o.id)) : undefined;
  return { effect, payUrl };
}

/**
 * Called by payments.markPaymentPaid for a package order's own payment (a day's delivery fee). The
 * day is released to drivers: claimable on the scheduled page at once, and dispatched right away
 * when the cook already marked it ready. A payment that arrives for a day that is no longer a
 * delivery (switched back, cancelled, rejected, or sent back to pickup at the time limit) is refunded.
 */
export async function dayFeePaid(orderId: number, paymentId: number): Promise<void> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, status: true, fulfillmentType: true, driverId: true, customerId: true, cookId: true } });
  if (!o) return;
  const usable = o.fulfillmentType === "delivery" && (o.status === "pending" || o.status === "preparing" || o.status === "ready");
  if (!usable) {
    const pay = await prisma.payment.findUnique({ where: { id: paymentId }, select: { id: true, status: true } });
    await settleDayFee(prisma, pay, "payment_timeout");
    return;
  }
  if (o.status === "ready" && o.driverId === null) await startDispatch(o.id);
  await runAfter([() => publish({ type: "order", rooms: [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.admin()], data: { orderId: o.id, status: o.status, event: "fee_paid" } })]);
}

/**
 * Called by payments.expireUnpaid when a day's fee was not paid within the payment time limit (the
 * payment is already "failed"): the booking stays and the day goes back to pickup, so the meal is
 * not lost; customer and cook are told. Returns true when the day changed.
 */
export async function revertUnpaidDayFee(orderId: number, now: Date = new Date()): Promise<boolean> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { cook: { select: { kitchenName: true } } } });
  if (!o || o.orderType !== "package" || o.fulfillmentType !== "delivery") return false;
  const upd = await prisma.order.updateMany({
    where: { id: o.id, fulfillmentType: "delivery", driverId: null, status: { in: ["pending", "preparing", "ready"] } },
    data: { fulfillmentType: METHOD_AFTER_UNPAID_FEE, addressId: null, deliveryFee: 0, distanceKm: null, totalAmount: o.subtotal, dispatchState: "stopped" },
  });
  if (upd.count === 0) return false;
  await stopDispatch(o.id, now);
  const date = dateVar(dateOnly(o.scheduledDate));
  await runAfter([
    () => notify("customer", o.customerId, "day_fee_unpaid", { id: o.id, date, cook: o.cook.kitchenName, path: o.purchaseId ? `/packages/${o.purchaseId}` : `/orders/${o.id}` }),
    () => notify("cook", o.cookId, "booking_method_changed", { id: o.id, date, method: phrasePair(`mail.method.${METHOD_AFTER_UNPAID_FEE}`), path: `/cook/orders/${o.id}` }),
    () => publish({ type: "order", rooms: [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.admin()], data: { orderId: o.id, status: o.status, event: "fee_expired" } }),
  ]);
  return true;
}

// ---------------------------------------------------------------- cook credit and worker jobs

/**
 * Credits the cook once per purchase (D2 I.6 "Expiry and cook credit"): at the first
 * accepted order, or by the worker after `package_unbooked_credit_days` without any booking.
 */
export async function creditCookIfDue(purchaseId: number, tx?: Db): Promise<boolean> {
  const db = tx ?? prisma;
  const claimed = await db.packagePurchase.updateMany({ where: { id: purchaseId, cookCreditedAt: null, status: { in: ["active", "completed"] } }, data: { cookCreditedAt: new Date() } });
  if (claimed.count === 0) return false;
  const p = await db.packagePurchase.findUnique({ where: { id: purchaseId }, include: { package: { select: { cookId: true } } } });
  if (!p) return false;
  await db.walletTransaction.create({ data: { cookId: p.package.cookId, type: "package_credit", amount: packageCreditAmount(toNumber(p.mealsAmount), toNumber(p.commissionAmount)), purchaseId, description: `package purchase #${purchaseId}` } });
  return true;
}

/**
 * The administrator stops a package together with its refund (2026-12 review): the purchase becomes
 * cancelled, so no day can be booked from it and it is never credited; days booked but not yet
 * ready are cancelled, and a delivery fee paid for such a day is refunded. Returns false when the
 * purchase was not active.
 */
export async function adminCancelPurchase(adminId: number, purchaseId: number): Promise<boolean> {
  const now = new Date();
  const p = await prisma.packagePurchase.findUnique({ where: { id: purchaseId }, include: { package: { select: { name: true, cookId: true, cook: { select: { kitchenName: true } } } }, orders: { where: { status: { in: ["pending", "preparing"] } }, include: { payment: { select: { id: true, status: true } } } } } });
  if (!p) return false;
  const done = await prisma.$transaction(async (tx) => {
    const upd = await tx.packagePurchase.updateMany({ where: { id: purchaseId, status: "active" }, data: { status: "cancelled" } });
    if (upd.count === 0) return false;
    for (const o of p.orders) {
      const c = await tx.order.updateMany({ where: { id: o.id, status: { in: ["pending", "preparing"] } }, data: { status: "cancelled", cancelledAt: now, cancelReason: "package_cancelled" } });
      if (c.count) await settleDayFee(tx, o.payment, "package_cancelled");
    }
    return true;
  });
  if (!done) return false;
  for (const o of p.orders) if (o.fulfillmentType === "delivery") await stopDispatch(o.id, now);
  audit({ event: "package.cancel", actor: { role: "admin", id: adminId }, target: { type: "purchase", id: purchaseId }, before: { status: "active" }, after: { status: "cancelled", cancelledDays: p.orders.map((o) => o.id) } });
  await runAfter([
    () => notify("customer", p.customerId, "package_cancelled", { package: p.package.name, cook: p.package.cook.kitchenName, path: `/packages/${purchaseId}` }),
    ...p.orders.map((o) => () => notify("cook", o.cookId, "order_cancelled", { id: o.id, reason: reasonVar("package_cancelled"), path: `/cook/orders/${o.id}` })),
    ...p.orders.filter((o) => o.driverId && o.fulfillmentType === "delivery").map((o) => () => notify("driver", o.driverId!, "delivery_cancelled", { id: o.id, cook: p.package.cook.kitchenName, date: dateVar(o.scheduledDate ?? now), window: o.windowStart ?? "", reason: phrasePair("mail.delivery_reason.cancelled"), path: "/driver" })),
    ...p.orders.map((o) => () => publish({ type: "order", rooms: [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.admin(), ...(o.driverId ? [room.driver(o.driverId)] : [])], data: { orderId: o.id, status: "cancelled", event: "cancelled" } })),
  ]);
  return true;
}

/** Worker, daily: credits cooks for purchases active for the configured days with no order at all. */
export async function creditUnbookedPurchases(now: Date = new Date()): Promise<number> {
  const settings = await getSettings();
  const cutoff = new Date(now.getTime() - int(settings, "package_unbooked_credit_days") * 86_400_000);
  // a cancelled or rejected booking is not a booking: such a purchase still counts as unbooked
  const rows = await prisma.packagePurchase.findMany({ where: { status: "active", cookCreditedAt: null, purchasedAt: { lte: cutoff }, orders: { none: { status: { notIn: ["cancelled", "rejected"] } } } }, select: { id: true } });
  let n = 0;
  for (const r of rows) if (await creditCookIfDue(r.id)) n++;
  return n;
}

/** Worker, daily: validity ended → expired, unused credit lost (D2 I.6). */
export async function expirePackages(now: Date = new Date()): Promise<number> {
  const today = riyadhDateString(now);
  const rows = await prisma.packagePurchase.findMany({ where: { status: "active", expiresAt: { lt: toDbDate(today) } }, include: { package: { include: { cook: { select: { kitchenName: true } } } } } });
  for (const p of rows) {
    await creditCookIfDue(p.id); // a package that ends without ever being credited is credited now: its money was paid
    const upd = await prisma.packagePurchase.updateMany({ where: { id: p.id, status: "active" }, data: { status: "expired" } });
    if (upd.count) await notify("customer", p.customerId, "package_expired", { package: p.package.name, cook: p.package.cook.kitchenName, date: dateVar(p.expiresAt), path: `/packages/${p.id}` });
  }
  return rows.length;
}

/** Worker, daily: one warning per purchase `package_expiry_warning_days` before expiry. */
export async function warnExpiring(now: Date = new Date()): Promise<number> {
  const settings = await getSettings();
  const today = riyadhDateString(now);
  const limit = addDays(today, int(settings, "package_expiry_warning_days"));
  const rows = await prisma.packagePurchase.findMany({ where: { status: "active", expiryWarnedAt: null, remainingMeals: { gt: 0 }, expiresAt: { gte: toDbDate(today), lte: toDbDate(limit) } }, include: { package: { include: { cook: { select: { kitchenName: true } } } } } });
  for (const p of rows) {
    const upd = await prisma.packagePurchase.updateMany({ where: { id: p.id, expiryWarnedAt: null }, data: { expiryWarnedAt: now } });
    if (upd.count) await notify("customer", p.customerId, "package_expiring", { package: p.package.name, cook: p.package.cook.kitchenName, date: dateVar(p.expiresAt), count: p.remainingMeals, path: `/packages/${p.id}` });
  }
  return rows.length;
}

/** Worker: every credit used and every order final → completed. */
export async function completePurchases(): Promise<number> {
  const rows = await prisma.packagePurchase.findMany({ where: { status: "active", remainingMeals: 0, orders: { none: { status: { in: ACTIVE_STATUSES } } } }, select: { id: true } });
  if (!rows.length) return 0;
  const r = await prisma.packagePurchase.updateMany({ where: { id: { in: rows.map((x) => x.id) }, status: "active", remainingMeals: 0 }, data: { status: "completed" } });
  return r.count;
}

/** Purchases of a cook's packages (cook packages page). */
export async function listCookPurchases(cookId: number, limit = 100): Promise<Array<{ id: number; packageName: string; customerName: string; status: PurchaseStatus; purchasedAt: Date; expiresAt: string; totalMeals: number; remainingMeals: number; totalPaid: number; cookCreditedAt: Date | null }>> {
  const rows = await prisma.packagePurchase.findMany({ where: { package: { cookId }, status: { not: "pending" } }, include: { package: { select: { name: true } }, customer: { select: { firstName: true, lastName: true } } }, orderBy: { purchasedAt: "desc" }, take: clampLimit(limit, 100, 500) });
  return rows.map((p) => ({ id: p.id, packageName: p.package.name, customerName: displayName(p.customer), status: p.status, purchasedAt: p.purchasedAt, expiresAt: dateOnly(p.expiresAt), totalMeals: p.totalMeals, remainingMeals: p.remainingMeals, totalPaid: toNumber(p.totalPaid), cookCreditedAt: p.cookCreditedAt }));
}

export { orderDayWhere };
