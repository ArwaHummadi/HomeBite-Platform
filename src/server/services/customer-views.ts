// Read-only queries of the customer pages that no service offers yet (ARCHITECTURE "Services":
// the pages may add extra read-only views here; writes stay in the other services).
import { fileUrl } from "@/server/providers/storage";
import { riyadhDateString } from "@/lib/time";
import { mealAvailableToday } from "./quotes";
import { prisma } from "./shared";

/** Pending card payment of a package purchase (packages.PurchaseRow carries no payment id). */
export async function pendingPurchasePaymentId(customerId: number, purchaseId: number): Promise<number | null> {
  const p = await prisma.payment.findFirst({ where: { purchaseId, purchase: { customerId }, method: "card", status: "pending" }, select: { id: true } });
  return p?.id ?? null;
}

/** The pending card payments of many purchases in one query (no query per row); purchase id to payment id. */
export async function pendingPurchasePaymentIds(customerId: number, purchaseIds: number[]): Promise<Map<number, number>> {
  if (!purchaseIds.length) return new Map();
  const rows = await prisma.payment.findMany({ where: { purchaseId: { in: purchaseIds }, purchase: { customerId }, method: "card", status: "pending" }, select: { id: true, purchaseId: true }, orderBy: { id: "desc" } });
  const out = new Map<number, number>();
  for (const r of rows) if (r.purchaseId !== null && !out.has(r.purchaseId)) out.set(r.purchaseId, r.id);
  return out;
}

/** Package offer shown on the kitchen page: does the customer already hold an active purchase of it? */
export async function activePurchaseOfPackage(customerId: number, packageIds: number[]): Promise<Map<number, { purchaseId: number; remainingMeals: number }>> {
  if (!packageIds.length) return new Map();
  const rows = await prisma.packagePurchase.findMany({ where: { customerId, packageId: { in: packageIds }, status: "active" }, select: { id: true, packageId: true, remainingMeals: true }, orderBy: { purchasedAt: "desc" } });
  const out = new Map<number, { purchaseId: number; remainingMeals: number }>();
  for (const r of rows) if (!out.has(r.packageId)) out.set(r.packageId, { purchaseId: r.id, remainingMeals: r.remainingMeals });
  return out;
}

/** The stars and comments the customer gave on one of their orders (rating success view, D3 4-9). */
export async function orderRatings(customerId: number, orderId: number): Promise<{ cook: { stars: number; comment: string | null } | null; driver: { stars: number; comment: string | null } | null }> {
  const rows = await prisma.rating.findMany({ where: { orderId, order: { customerId } }, select: { ratedSide: true, stars: true, comment: true } });
  const cook = rows.find((r) => r.ratedSide === "cook");
  const driver = rows.find((r) => r.ratedSide === "driver");
  return { cook: cook ? { stars: cook.stars, comment: cook.comment } : null, driver: driver ? { stars: driver.stars, comment: driver.comment } : null };
}

/** Delivery PINs of the bookings of one purchase (booked-day sheet, D3 2-7). */
export async function bookingPins(customerId: number, purchaseId: number): Promise<Map<number, string | null>> {
  const rows = await prisma.order.findMany({ where: { purchaseId, customerId }, select: { id: true, deliveryPin: true } });
  return new Map(rows.map((r) => [r.id, r.deliveryPin]));
}

/**
 * Meals switched off for today by the cook ("not available today", D2 I.4): the package calendar
 * disables them when today is chosen (packages.CalendarMeal carries no such flag).
 */
export async function mealsOffToday(mealIds: number[]): Promise<Set<number>> {
  if (!mealIds.length) return new Set();
  const rows = await prisma.meal.findMany({ where: { id: { in: mealIds } }, select: { id: true, isAvailableToday: true, unavailableOn: true } });
  const today = riyadhDateString();
  return new Set(rows.filter((m) => !mealAvailableToday(m, today)).map((m) => m.id));
}

/** Header of the cook chat (D3 1-16): kitchen name, logo and page slug. */
export async function cookChatHeader(cookId: number): Promise<{ id: number; kitchenName: string; slug: string; logoUrl: string | null } | null> {
  const c = await prisma.homeCook.findFirst({ where: { id: cookId, approvalStatus: "approved" }, select: { id: true, kitchenName: true, slug: true, logo: true } });
  return c ? { id: c.id, kitchenName: c.kitchenName, slug: c.slug, logoUrl: await fileUrl(c.logo) } : null;
}
