// Reports (D2 I.10 dashboard): the cook's report over her own orders and the
// administrator's platform report, both over a date range with day / week / month grouping, plus
// CSV export. Orders are counted on the Riyadh day they were placed. Sales follow one rule, salesOf.
import type { OrderStatus } from "@prisma/client";
import { displayName } from "@/domain/names";
import { resolveRange, type RangeNote, type RangeParams } from "@/domain/report-range";
import { int } from "@/domain/settings";
import { getSettings } from "@/server/settings";
import { csvSafe } from "@/lib/csv";
import { round2, toNumber } from "@/lib/money";
import { addDays, dateOnly, riyadhDateString, weekdayOf } from "@/lib/time";
import { ServiceError } from "./errors";
import { OPEN_REFUND_WHERE, prisma } from "./shared";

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
  /** sales = orderSales + packageSales (the rule of salesOf) */
  sales: number;
  /** meal value of delivered instant and scheduled orders */
  orderSales: number;
  /** meals value of the packages whose cook credit fell in the range (once per package) */
  packageSales: number;
  commission: number;
  /** delivery fees of delivered orders */
  deliveryFees: number;
  /** what the platform kept of those fees: the fees minus what the drivers were credited */
  deliveryShare: number;
  /** commission + deliveryShare */
  profit: number;
  /** average meal value of a delivered instant or scheduled order */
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
  deliveryShare: number;
  profit: number;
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
  /** packages counted in the sales of the range */
  packages: { purchases: number; amount: number };
  ratings: { average: number; count: number };
}

export interface CookReport extends ReportBase {
  cookId: number;
}

/**
 * Orders that count as orders for every report and dashboard: unpaid card orders are not
 * counted, for the cook and for the administrator alike.
 */
export const countedOrderWhere = { OR: [{ orderType: "package" as const }, { payment: { is: { method: "cash" as const } } }, { payment: { is: { status: { notIn: ["pending", "failed"] as ("pending" | "failed")[] } } } }] };

/** Reads the range of a report page or CSV route: the setting caps it, and every correction is listed. */
export async function resolveReportRange(params: RangeParams): Promise<ReportRange & { notes: RangeNote[] }> {
  const settings = await getSettings();
  return resolveRange(params, riyadhDateString(), int(settings, "report_max_range_days"));
}

export interface RefundsByKind {
  orders: number;
  packages: number;
  /** delivery fee of one package day, paid on its own */
  dayFees: number;
  ads: number;
  total: number;
  /** part of the total charged to home cooks and drivers in the range */
  chargedToParties: number;
  /** total - chargedToParties */
  borneByPlatform: number;
}

export interface AdminReport extends ReportBase {
  perCook: { cookId: number; kitchenName: string; orders: number; delivered: number; sales: number; commission: number }[];
  perDriver: { driverId: number; fullName: string; deliveries: number; fees: number; earned: number; platformShare: number }[];
  perCity: { cityId: number; nameAr: string; nameEn: string; kitchens: number; orders: number; sales: number }[];
  refunds: RefundsByKind;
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

export type ReportOrderRow = {
  id: number;
  cookId: number;
  driverId: number | null;
  status: OrderStatus;
  orderType: string;
  fulfillmentType: "delivery" | "pickup";
  placedAt: Date;
  subtotal: unknown;
  commissionAmount: unknown;
  deliveryFee: unknown;
  payment: { method: "card" | "cash" } | null;
  items: { mealId: number; quantity: number; lineTotal: unknown; meal: { name: string } }[];
  /** the driver's delivery credit of this order */
  walletTransactions: { amount: unknown }[];
};

/** A package counted in sales: its meals value and commission, on the day the cook was credited. */
export type ReportPackageRow = { cookId: number; mealsAmount: unknown; commissionAmount: unknown; cookCreditedAt: Date };

/**
 * The sales rule of every report, dashboard and settlement (review):
 * - a delivered instant or scheduled order counts its meal value and its commission;
 * - a package counts its meals value and its commission once, when the cook is credited;
 * - an order booked from a package never counts as a sale: its stored meal value is only the value
 *   consumed from the package, and its commission is zero.
 */
export function salesOf(rows: Pick<ReportOrderRow, "status" | "orderType" | "subtotal" | "commissionAmount">[], packages: Pick<ReportPackageRow, "mealsAmount" | "commissionAmount">[]): { orderSales: number; packageSales: number; sales: number; commission: number; soldOrders: number } {
  let orderSales = 0;
  let commission = 0;
  let soldOrders = 0;
  for (const r of rows) {
    if (r.status !== "delivered" || r.orderType === "package") continue;
    orderSales += toNumber(r.subtotal);
    commission += toNumber(r.commissionAmount);
    soldOrders += 1;
  }
  let packageSales = 0;
  for (const p of packages) {
    packageSales += toNumber(p.mealsAmount);
    commission += toNumber(p.commissionAmount);
  }
  return { orderSales: round2(orderSales), packageSales: round2(packageSales), sales: round2(orderSales + packageSales), commission: round2(commission), soldOrders };
}

/** Delivery money of delivered orders: the fees, what the drivers were credited, and the platform's part. */
export function deliveryOf(rows: Pick<ReportOrderRow, "status" | "deliveryFee" | "walletTransactions">[]): { fees: number; earned: number; share: number } {
  let fees = 0;
  let earned = 0;
  for (const r of rows) {
    if (r.status !== "delivered") continue;
    fees += toNumber(r.deliveryFee);
    for (const w of r.walletTransactions) earned += toNumber(w.amount);
  }
  return { fees: round2(fees), earned: round2(earned), share: round2(fees - earned) };
}

export function summarise(rows: ReportOrderRow[], range: ReportRange, packages: ReportPackageRow[], ratings: { _avg: { stars: number | null }; _count: number }): ReportBase {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  const delivered = rows.filter((r) => r.status === "delivered");
  for (const r of rows) byStatus[r.status] += 1;
  const total = salesOf(rows, packages);
  const delivery = deliveryOf(rows);
  const seriesMap = new Map<string, SeriesPoint>();
  for (const p of periodsOf(range)) seriesMap.set(p, { period: p, orders: 0, delivered: 0, sales: 0, commission: 0, deliveryFees: 0, deliveryShare: 0, profit: 0 });
  for (const r of rows) {
    const s = seriesMap.get(periodKey(riyadhDateString(r.placedAt), range.groupBy));
    if (!s) continue;
    s.orders += 1;
    if (r.status !== "delivered") continue;
    s.delivered += 1;
    const one = salesOf([r], []);
    const d = deliveryOf([r]);
    s.sales = round2(s.sales + one.sales);
    s.commission = round2(s.commission + one.commission);
    s.deliveryFees = round2(s.deliveryFees + d.fees);
    s.deliveryShare = round2(s.deliveryShare + d.share);
  }
  for (const p of packages) {
    const s = seriesMap.get(periodKey(riyadhDateString(p.cookCreditedAt), range.groupBy));
    if (!s) continue;
    s.sales = round2(s.sales + toNumber(p.mealsAmount));
    s.commission = round2(s.commission + toNumber(p.commissionAmount));
  }
  for (const s of seriesMap.values()) s.profit = round2(s.commission + s.deliveryShare);
  const meals = new Map<number, TopMeal>();
  for (const r of delivered) {
    for (const it of r.items) {
      const m = meals.get(it.mealId) ?? { mealId: it.mealId, name: it.meal.name, quantity: 0, revenue: 0 };
      m.quantity += it.quantity;
      // a meal taken from a package adds to the quantity, not to the revenue (its money is the package's)
      if (r.orderType !== "package") m.revenue = round2(m.revenue + toNumber(it.lineTotal));
      meals.set(it.mealId, m);
    }
  }
  const finished = rows.filter((r) => r.status === "delivered" || r.status === "rejected" || r.status === "cancelled").length;
  const failed = byStatus.rejected + byStatus.cancelled;
  return {
    range,
    kpis: {
      orders: rows.length,
      byStatus,
      delivered: delivered.length,
      sales: total.sales,
      orderSales: total.orderSales,
      packageSales: total.packageSales,
      commission: total.commission,
      deliveryFees: delivery.fees,
      deliveryShare: delivery.share,
      profit: round2(total.commission + delivery.share),
      averageOrder: total.soldOrders ? round2(total.orderSales / total.soldOrders) : 0,
      cancellationRate: finished ? round2((failed / finished) * 100) : 0,
    },
    series: [...seriesMap.values()],
    topMeals: [...meals.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 10),
    fulfillment: { delivery: rows.filter((r) => r.fulfillmentType === "delivery").length, pickup: rows.filter((r) => r.fulfillmentType === "pickup").length },
    paymentMethods: { card: rows.filter((r) => r.payment?.method === "card" || r.orderType === "package").length, cash: rows.filter((r) => r.payment?.method === "cash").length },
    packages: { purchases: packages.length, amount: total.packageSales },
    ratings: { average: round2(ratings._avg.stars ?? 0), count: ratings._count },
  };
}

const rowSelect = {
  id: true,
  cookId: true,
  driverId: true,
  status: true,
  orderType: true,
  fulfillmentType: true,
  placedAt: true,
  subtotal: true,
  commissionAmount: true,
  deliveryFee: true,
  payment: { select: { method: true } },
  items: { select: { mealId: true, quantity: true, lineTotal: true, meal: { select: { name: true } } } },
  walletTransactions: { where: { type: "delivery_credit" as const }, select: { amount: true } },
} as const;

/** Packages whose cook credit fell in the range (their meals value joins the sales of that day). */
async function creditedPackages(start: Date, end: Date, cookId?: number): Promise<ReportPackageRow[]> {
  const rows = await prisma.packagePurchase.findMany({ where: { cookCreditedAt: { gte: start, lt: end }, ...(cookId ? { package: { cookId } } : {}) }, select: { mealsAmount: true, commissionAmount: true, cookCreditedAt: true, package: { select: { cookId: true } } } });
  return rows.map((p) => ({ cookId: p.package.cookId, mealsAmount: p.mealsAmount, commissionAmount: p.commissionAmount, cookCreditedAt: p.cookCreditedAt as Date }));
}

/** Orders the cook can see (unpaid card orders excluded) in the range. */
export async function cookReport(cookId: number, range: ReportRange): Promise<CookReport> {
  checkRange(range);
  const start = startOf(range);
  const end = endOf(range);
  const [rows, packages, ratings] = await Promise.all([
    prisma.order.findMany({ where: { cookId, placedAt: { gte: start, lt: end }, ...countedOrderWhere }, select: rowSelect }),
    creditedPackages(start, end, cookId),
    prisma.rating.aggregate({ where: { ratedSide: "cook", order: { cookId }, createdAt: { gte: start, lt: end } }, _avg: { stars: true }, _count: true }),
  ]);
  return { cookId, ...summarise(rows, range, packages, ratings) };
}

/** Succeeded refunds of the range by what was refunded, and how much of them the parties were charged. */
async function refundsByKind(start: Date, end: Date): Promise<RefundsByKind> {
  const [refunds, charged] = await Promise.all([
    prisma.refund.findMany({ where: { status: "succeeded", processedAt: { gte: start, lt: end } }, select: { amount: true, payment: { select: { purchaseId: true, order: { select: { orderType: true } }, featured: { select: { id: true } } } } } }),
    prisma.walletTransaction.aggregate({ where: { type: "compensation", refundId: { not: null }, amount: { lt: 0 }, createdAt: { gte: start, lt: end } }, _sum: { amount: true } }),
  ]);
  const out = { orders: 0, packages: 0, dayFees: 0, ads: 0 };
  for (const r of refunds) {
    const a = toNumber(r.amount);
    if (r.payment.featured) out.ads += a;
    else if (r.payment.purchaseId) out.packages += a;
    else if (r.payment.order?.orderType === "package") out.dayFees += a;
    else out.orders += a;
  }
  const total = round2(out.orders + out.packages + out.dayFees + out.ads);
  const chargedToParties = round2(-toNumber(charged._sum.amount));
  return { orders: round2(out.orders), packages: round2(out.packages), dayFees: round2(out.dayFees), ads: round2(out.ads), total, chargedToParties, borneByPlatform: round2(total - chargedToParties) };
}

export async function adminReport(range: ReportRange): Promise<AdminReport> {
  checkRange(range);
  const start = startOf(range);
  const end = endOf(range);
  const [rows, packages, ratings, cooks, drivers, cities, refunds, featured, newCustomers, newCooks, newDrivers] = await Promise.all([
    prisma.order.findMany({ where: { placedAt: { gte: start, lt: end }, ...countedOrderWhere }, select: rowSelect }),
    creditedPackages(start, end),
    prisma.rating.aggregate({ where: { createdAt: { gte: start, lt: end } }, _avg: { stars: true }, _count: true }),
    prisma.homeCook.findMany({ select: { id: true, kitchenName: true, cityId: true } }),
    prisma.driver.findMany({ select: { id: true, firstName: true, lastName: true } }),
    prisma.city.findMany({ select: { id: true, nameAr: true, nameEn: true } }),
    refundsByKind(start, end),
    // ad revenue: what was paid in the range minus what was given back (an ad refunded in full earns nothing)
    prisma.featuredSubscription.findMany({ where: { payment: { is: { paidAt: { gte: start, lt: end } } } }, select: { amount: true, payment: { select: { refunds: { where: { status: "succeeded" }, select: { amount: true } } } } } }),
    prisma.customer.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.homeCook.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.driver.count({ where: { createdAt: { gte: start, lt: end } } }),
  ]);
  const base = summarise(rows, range, packages, ratings);
  const perCook = cooks
    .map((c) => {
      const mine = rows.filter((r) => r.cookId === c.id);
      const s = salesOf(mine, packages.filter((p) => p.cookId === c.id));
      return { cookId: c.id, kitchenName: c.kitchenName, orders: mine.length, delivered: mine.filter((r) => r.status === "delivered").length, sales: s.sales, commission: s.commission };
    })
    .filter((c) => c.orders > 0 || c.sales > 0)
    .sort((a, b) => b.sales - a.sales);
  const perDriver = drivers
    .map((d) => {
      const del = rows.filter((r) => r.driverId === d.id && r.status === "delivered");
      const m = deliveryOf(del);
      return { driverId: d.id, fullName: displayName(d), deliveries: del.length, fees: m.fees, earned: m.earned, platformShare: m.share };
    })
    .filter((d) => d.deliveries > 0)
    .sort((a, b) => b.deliveries - a.deliveries);
  const cityOfCook = new Map(cooks.map((c) => [c.id, c.cityId]));
  const perCity = cities
    .map((city) => {
      const mine = rows.filter((r) => cityOfCook.get(r.cookId) === city.id);
      const s = salesOf(mine, packages.filter((p) => cityOfCook.get(p.cookId) === city.id));
      return { cityId: city.id, nameAr: city.nameAr, nameEn: city.nameEn, kitchens: new Set(mine.map((r) => r.cookId)).size, orders: mine.length, sales: s.sales };
    })
    .filter((c) => c.orders > 0 || c.sales > 0)
    .sort((a, b) => b.orders - a.orders);
  const featuredRevenue = round2(featured.reduce((s, f) => s + Math.max(0, toNumber(f.amount) - f.payment.refunds.reduce((x, r) => x + toNumber(r.amount), 0)), 0));
  return { ...base, perCook, perDriver, perCity, refunds, featuredRevenue, newAccounts: { customers: newCustomers, cooks: newCooks, drivers: newDrivers } };
}

export interface AdminDashboard {
  today: string;
  ordersToday: number;
  ordersMonth: number;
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

/** Numbers of the administrator dashboard (D2 I.10). Sales and commission follow salesOf. */
export async function adminDashboard(): Promise<AdminDashboard> {
  const today = riyadhDateString();
  const monthStart = `${today.slice(0, 7)}-01`;
  const dayStart = new Date(`${today}T00:00:00+03:00`);
  const mStart = new Date(`${monthStart}T00:00:00+03:00`);
  const [ordersToday, monthRows, monthPackages, activeCooks, activeDrivers, availableDrivers, activePackages, pc, pd, pendingRefunds, awaitingDriver] = await Promise.all([
    prisma.order.count({ where: { placedAt: { gte: dayStart }, ...countedOrderWhere } }),
    prisma.order.findMany({ where: { placedAt: { gte: mStart }, ...countedOrderWhere }, select: { status: true, orderType: true, subtotal: true, commissionAmount: true } }),
    prisma.packagePurchase.findMany({ where: { cookCreditedAt: { gte: mStart } }, select: { mealsAmount: true, commissionAmount: true } }),
    prisma.homeCook.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.driver.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.driver.count({ where: { approvalStatus: "approved", accountStatus: "active", isAvailable: true } }),
    prisma.packagePurchase.count({ where: { status: "active", package: { cook: { accountStatus: "active" } } } }),
    prisma.homeCook.count({ where: { approvalStatus: "pending" } }),
    prisma.driver.count({ where: { approvalStatus: "pending" } }),
    prisma.refund.count({ where: OPEN_REFUND_WHERE }),
    prisma.order.count({ where: { fulfillmentType: "delivery", driverId: null, status: { in: ["preparing", "ready"] } } }),
  ]);
  const month = salesOf(monthRows, monthPackages);
  return {
    today,
    ordersToday,
    ordersMonth: monthRows.length,
    salesMonth: month.sales,
    commissionMonth: month.commission,
    activeCooks,
    activeDrivers,
    availableDrivers,
    activePackages,
    pendingApprovals: pc + pd,
    pendingRefunds,
    awaitingDriver,
  };
}

/** Sales of one cook on one Riyadh day (the cook dashboard), by the same rule. */
export async function cookSalesOfDay(cookId: number, day: string): Promise<number> {
  const start = new Date(`${day}T00:00:00+03:00`);
  const end = new Date(`${addDays(day, 1)}T00:00:00+03:00`);
  const [rows, packages] = await Promise.all([
    prisma.order.findMany({ where: { cookId, status: "delivered", deliveredAt: { gte: start, lt: end } }, select: { status: true, orderType: true, subtotal: true, commissionAmount: true } }),
    creditedPackages(start, end, cookId),
  ]);
  return salesOf(rows, packages).sales;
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
