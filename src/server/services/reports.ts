// Reports (D2 I.10 dashboard): the cook's report over her own orders and the
// administrator's platform report, both over a date range with day / week / month grouping, plus
// CSV export. Orders are counted on the Riyadh day they were placed; sales are delivered orders.
import type { OrderStatus } from "@prisma/client";
import { displayName } from "@/domain/names";
import { resolveRange, type RangeNote, type RangeParams } from "@/domain/report-range";
import { int } from "@/domain/settings";
import { getSettings } from "@/server/settings";
import { csvSafe } from "@/lib/csv";
import { round2, toNumber } from "@/lib/money";
import { addDays, dateOnly, riyadhDateString, weekdayOf } from "@/lib/time";
import { ServiceError } from "./errors";
import { prisma } from "./shared";

export type GroupBy = "day" | "week" | "month";

export interface ReportRange {
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
  groupBy: GroupBy;
}

export interface ReportKpis {
  orders: number;
  byStatus: Record<OrderStatus, number>;
  delivered: number;
  /** meal value of delivered orders */
  sales: number;
  commission: number;
  deliveryFees: number;
  averageOrder: number;
  /** rejected + cancelled over all orders */
  cancellationRate: number;
}

export interface SeriesPoint {
  period: string;
  orders: number;
  delivered: number;
  sales: number;
  commission: number;
  deliveryFees: number;
}

export interface TopMeal {
  mealId: number;
  name: string;
  quantity: number;
  revenue: number;
}

export interface ReportBase {
  range: ReportRange;
  kpis: ReportKpis;
  series: SeriesPoint[];
  topMeals: TopMeal[];
  fulfillment: { delivery: number; pickup: number };
  paymentMethods: { card: number; cash: number };
  packages: { purchases: number; amount: number };
  ratings: { average: number; count: number };
}

export interface CookReport extends ReportBase {
  cookId: number;
}

/**
 * Orders that count as orders for every report and dashboard: unpaid card orders are not
 * counted, for the cook and for the administrator alike. They are shown apart as "awaiting payment".
 */
export const countedOrderWhere = { OR: [{ orderType: "package" as const }, { payment: { is: { method: "cash" as const } } }, { payment: { is: { status: { notIn: ["pending", "failed"] as ("pending" | "failed")[] } } } }] };

/** Card orders whose payment is still open (not counted in sales). */
const awaitingPaymentWhere = { orderType: { not: "package" as const }, payment: { is: { method: "card" as const, status: "pending" as const } } };

/** Reads the range of a report page or CSV route: the setting caps it, and every correction is listed. */
export async function resolveReportRange(params: RangeParams): Promise<ReportRange & { notes: RangeNote[] }> {
  const settings = await getSettings();
  return resolveRange(params, riyadhDateString(), int(settings, "report_max_range_days"));
}

export interface AdminReport extends ReportBase {
  /** card orders placed in the range whose payment is still open */
  awaitingPayment: number;
  perCook: { cookId: number; kitchenName: string; orders: number; delivered: number; sales: number; commission: number }[];
  perDriver: { driverId: number; fullName: string; deliveries: number; fees: number }[];
  perCity: { cityId: number; nameAr: string; nameEn: string; orders: number; sales: number }[];
  refundsTotal: number;
  featuredRevenue: number;
  newAccounts: { customers: number; cooks: number; drivers: number };
}

const STATUSES: OrderStatus[] = ["pending", "preparing", "ready", "on_the_way", "delivered", "rejected", "cancelled"];

function startOf(range: ReportRange): Date {
  return new Date(`${range.from}T00:00:00+03:00`);
}
function endOf(range: ReportRange): Date {
  return new Date(`${addDays(range.to, 1)}T00:00:00+03:00`);
}

function checkRange(range: ReportRange): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(range.from) || !/^\d{4}-\d{2}-\d{2}$/.test(range.to) || range.to < range.from) throw new ServiceError("validation", { field: "range" });
}

/** Period key: the day, the Sunday that starts the week, or YYYY-MM. */
export function periodKey(date: string, groupBy: GroupBy): string {
  if (groupBy === "day") return date;
  if (groupBy === "month") return date.slice(0, 7);
  return addDays(date, -weekdayOf(date));
}

/** Every period of the range, so charts have no gaps. */
export function periodsOf(range: ReportRange): string[] {
  const out: string[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const k = periodKey(d, range.groupBy);
    if (out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

type Row = { id: number; cookId: number; driverId: number | null; status: OrderStatus; orderType: string; fulfillmentType: "delivery" | "pickup"; placedAt: Date; subtotal: unknown; commissionAmount: unknown; deliveryFee: unknown; payment: { method: "card" | "cash" } | null; items: { mealId: number; quantity: number; lineTotal: unknown; meal: { name: string } }[] };

function summarise(rows: Row[], range: ReportRange, purchases: { totalPaid: unknown }[], ratings: { _avg: { stars: number | null }; _count: number }): ReportBase {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  const delivered = rows.filter((r) => r.status === "delivered");
  let sales = 0;
  let commission = 0;
  let fees = 0;
  for (const r of rows) byStatus[r.status] += 1;
  for (const r of delivered) {
    sales += toNumber(r.subtotal);
    commission += toNumber(r.commissionAmount);
    fees += toNumber(r.deliveryFee);
  }
  const seriesMap = new Map<string, SeriesPoint>();
  for (const p of periodsOf(range)) seriesMap.set(p, { period: p, orders: 0, delivered: 0, sales: 0, commission: 0, deliveryFees: 0 });
  for (const r of rows) {
    const k = periodKey(riyadhDateString(r.placedAt), range.groupBy);
    const s = seriesMap.get(k);
    if (!s) continue;
    s.orders += 1;
    if (r.status === "delivered") {
      s.delivered += 1;
      s.sales = round2(s.sales + toNumber(r.subtotal));
      s.commission = round2(s.commission + toNumber(r.commissionAmount));
      s.deliveryFees = round2(s.deliveryFees + toNumber(r.deliveryFee));
    }
  }
  const meals = new Map<number, TopMeal>();
  for (const r of delivered) {
    for (const it of r.items) {
      const m = meals.get(it.mealId) ?? { mealId: it.mealId, name: it.meal.name, quantity: 0, revenue: 0 };
      m.quantity += it.quantity;
      m.revenue = round2(m.revenue + toNumber(it.lineTotal));
      meals.set(it.mealId, m);
    }
  }
  const finished = rows.filter((r) => r.status === "delivered" || r.status === "rejected" || r.status === "cancelled").length;
  const failed = byStatus.rejected + byStatus.cancelled;
  return {
    range,
    kpis: { orders: rows.length, byStatus, delivered: delivered.length, sales: round2(sales), commission: round2(commission), deliveryFees: round2(fees), averageOrder: delivered.length ? round2(sales / delivered.length) : 0, cancellationRate: finished ? round2((failed / finished) * 100) : 0 },
    series: [...seriesMap.values()],
    topMeals: [...meals.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 10),
    fulfillment: { delivery: rows.filter((r) => r.fulfillmentType === "delivery").length, pickup: rows.filter((r) => r.fulfillmentType === "pickup").length },
    paymentMethods: { card: rows.filter((r) => r.payment?.method === "card" || r.orderType === "package").length, cash: rows.filter((r) => r.payment?.method === "cash").length },
    packages: { purchases: purchases.length, amount: round2(purchases.reduce((s, p) => s + toNumber(p.totalPaid), 0)) },
    ratings: { average: round2(ratings._avg.stars ?? 0), count: ratings._count },
  };
}

const rowSelect = { id: true, cookId: true, driverId: true, status: true, orderType: true, fulfillmentType: true, placedAt: true, subtotal: true, commissionAmount: true, deliveryFee: true, payment: { select: { method: true } }, items: { select: { mealId: true, quantity: true, lineTotal: true, meal: { select: { name: true } } } } } as const;

/** Orders the cook can see (unpaid card orders excluded) in the range. */
export async function cookReport(cookId: number, range: ReportRange): Promise<CookReport> {
  checkRange(range);
  const start = startOf(range);
  const end = endOf(range);
  const [rows, purchases, ratings] = await Promise.all([
    prisma.order.findMany({ where: { cookId, placedAt: { gte: start, lt: end }, ...countedOrderWhere }, select: rowSelect }),
    prisma.packagePurchase.findMany({ where: { package: { cookId }, status: { in: ["active", "completed", "expired"] }, purchasedAt: { gte: start, lt: end } }, select: { totalPaid: true } }),
    prisma.rating.aggregate({ where: { ratedSide: "cook", order: { cookId }, createdAt: { gte: start, lt: end } }, _avg: { stars: true }, _count: true }),
  ]);
  return { cookId, ...summarise(rows, range, purchases, ratings) };
}

export async function adminReport(range: ReportRange): Promise<AdminReport> {
  checkRange(range);
  const start = startOf(range);
  const end = endOf(range);
  const [rows, awaitingPayment, purchases, ratings, cooks, drivers, cities, refunds, featured, newCustomers, newCooks, newDrivers] = await Promise.all([
    prisma.order.findMany({ where: { placedAt: { gte: start, lt: end }, ...countedOrderWhere }, select: rowSelect }),
    prisma.order.count({ where: { placedAt: { gte: start, lt: end }, ...awaitingPaymentWhere } }),
    prisma.packagePurchase.findMany({ where: { status: { in: ["active", "completed", "expired"] }, purchasedAt: { gte: start, lt: end } }, select: { totalPaid: true } }),
    prisma.rating.aggregate({ where: { createdAt: { gte: start, lt: end } }, _avg: { stars: true }, _count: true }),
    prisma.homeCook.findMany({ select: { id: true, kitchenName: true, cityId: true } }),
    prisma.driver.findMany({ select: { id: true, firstName: true, lastName: true } }),
    prisma.city.findMany({ select: { id: true, nameAr: true, nameEn: true } }),
    prisma.refund.aggregate({ where: { status: "succeeded", processedAt: { gte: start, lt: end } }, _sum: { amount: true } }),
    prisma.featuredSubscription.findMany({ where: { status: { in: ["active", "expired", "cancelled"] }, payment: { is: { paidAt: { gte: start, lt: end } } } }, select: { amount: true } }),
    prisma.customer.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.homeCook.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.driver.count({ where: { createdAt: { gte: start, lt: end } } }),
  ]);
  const base = summarise(rows, range, purchases, ratings);
  const perCook = cooks
    .map((c) => {
      const mine = rows.filter((r) => r.cookId === c.id);
      const del = mine.filter((r) => r.status === "delivered");
      return { cookId: c.id, kitchenName: c.kitchenName, orders: mine.length, delivered: del.length, sales: round2(del.reduce((s, r) => s + toNumber(r.subtotal), 0)), commission: round2(del.reduce((s, r) => s + toNumber(r.commissionAmount), 0)) };
    })
    .filter((c) => c.orders > 0)
    .sort((a, b) => b.sales - a.sales);
  const perDriver = drivers
    .map((d) => {
      const del = rows.filter((r) => r.driverId === d.id && r.status === "delivered");
      return { driverId: d.id, fullName: displayName(d), deliveries: del.length, fees: round2(del.reduce((s, r) => s + toNumber(r.deliveryFee), 0)) };
    })
    .filter((d) => d.deliveries > 0)
    .sort((a, b) => b.deliveries - a.deliveries);
  const cityOfCook = new Map(cooks.map((c) => [c.id, c.cityId]));
  const perCity = cities
    .map((city) => {
      const mine = rows.filter((r) => cityOfCook.get(r.cookId) === city.id);
      return { cityId: city.id, nameAr: city.nameAr, nameEn: city.nameEn, orders: mine.length, sales: round2(mine.filter((r) => r.status === "delivered").reduce((s, r) => s + toNumber(r.subtotal), 0)) };
    })
    .filter((c) => c.orders > 0)
    .sort((a, b) => b.orders - a.orders);
  return { ...base, awaitingPayment, perCook, perDriver, perCity, refundsTotal: round2(toNumber(refunds._sum.amount)), featuredRevenue: round2(featured.reduce((s, f) => s + toNumber(f.amount), 0)), newAccounts: { customers: newCustomers, cooks: newCooks, drivers: newDrivers } };
}

export interface AdminDashboard {
  today: string;
  ordersToday: number;
  ordersMonth: number;
  /** card orders whose payment is still open (not counted in the numbers above) */
  awaitingPayment: number;
  salesMonth: number;
  commissionMonth: number;
  activeCooks: number;
  activeDrivers: number;
  availableDrivers: number;
  activePackages: number;
  pendingApprovals: number;
  pendingRefunds: number;
  awaitingDriver: number;
}

/** Numbers of the administrator dashboard (D2 I.10). */
export async function adminDashboard(): Promise<AdminDashboard> {
  const today = riyadhDateString();
  const monthStart = `${today.slice(0, 7)}-01`;
  const dayStart = new Date(`${today}T00:00:00+03:00`);
  const mStart = new Date(`${monthStart}T00:00:00+03:00`);
  const [ordersToday, awaitingPayment, monthRows, activeCooks, activeDrivers, availableDrivers, activePackages, pc, pd, pendingRefunds, awaitingDriver] = await Promise.all([
    prisma.order.count({ where: { placedAt: { gte: dayStart }, ...countedOrderWhere } }),
    prisma.order.count({ where: { placedAt: { gte: mStart }, ...awaitingPaymentWhere } }),
    prisma.order.findMany({ where: { placedAt: { gte: mStart }, ...countedOrderWhere }, select: { status: true, subtotal: true, commissionAmount: true } }),
    prisma.homeCook.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.driver.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.driver.count({ where: { approvalStatus: "approved", accountStatus: "active", isAvailable: true } }),
    prisma.packagePurchase.count({ where: { status: "active" } }),
    prisma.homeCook.count({ where: { approvalStatus: "pending" } }),
    prisma.driver.count({ where: { approvalStatus: "pending" } }),
    prisma.refund.count({ where: { status: "pending" } }),
    prisma.order.count({ where: { fulfillmentType: "delivery", driverId: null, status: { in: ["preparing", "ready"] } } }),
  ]);
  const delivered = monthRows.filter((r) => r.status === "delivered");
  return {
    today,
    ordersToday,
    ordersMonth: monthRows.length,
    awaitingPayment,
    salesMonth: round2(delivered.reduce((s, r) => s + toNumber(r.subtotal), 0)),
    commissionMonth: round2(delivered.reduce((s, r) => s + toNumber(r.commissionAmount), 0)),
    activeCooks,
    activeDrivers,
    availableDrivers,
    activePackages,
    pendingApprovals: pc + pd,
    pendingRefunds,
    awaitingDriver,
  };
}

/** CSV with a UTF-8 BOM so Excel opens Arabic text correctly; values are quoted. */
export function toCsv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]): string {
  const cell = (v: unknown): string => `"${csvSafe(v).replace(/"/g, '""')}"`;
  const lines = [columns.map((c) => cell(c.label)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => cell(r[c.key])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Default range helper for the report pages: the last 30 days. */
export function defaultRange(groupBy: GroupBy = "day"): ReportRange {
  const to = riyadhDateString();
  return { from: addDays(to, -29), to, groupBy };
}

export { dateOnly };
