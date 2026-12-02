// Ratings (D2 I.9, rule 24, ERD v2): after delivery the customer rates the cook and the driver once each.
// Each rating belongs to the order and records the side it rates (rated_side); the cook, the driver and
// the customer are known from the order. The averages shown on the kitchen and driver pages are
// recomputed from all their ratings.
import { round2, toNumber } from "@/lib/money";
import { ServiceError } from "./errors";
import { prisma, type Db } from "./shared";

export interface RateInput {
  cookStars?: number;
  cookComment?: string;
  driverStars?: number;
  driverComment?: string;
}

export interface RatingRow {
  id: number;
  orderId: number;
  stars: number;
  comment: string | null;
  createdAt: Date;
  customerName: string;
}

function checkStars(v: number | undefined, field: string): void {
  if (v !== undefined && (!Number.isInteger(v) || v < 1 || v > 5)) throw new ServiceError("validation", { field, code: "range" }); // D3 3.1 value limits
}

async function recomputeCook(db: Db, cookId: number): Promise<void> {
  const agg = await db.rating.aggregate({ where: { ratedSide: "cook", order: { cookId } }, _avg: { stars: true } });
  await db.homeCook.update({ where: { id: cookId }, data: { avgRating: round2(agg._avg.stars ?? 0) } });
}

async function recomputeDriver(db: Db, driverId: number): Promise<void> {
  const agg = await db.rating.aggregate({ where: { ratedSide: "driver", order: { driverId } }, _avg: { stars: true } });
  await db.driver.update({ where: { id: driverId }, data: { avgRating: round2(agg._avg.stars ?? 0) } });
}

/** Rates the cook and/or the driver of a delivered order. Each party once (`already_rated`). */
export async function rateOrder(customerId: number, orderId: number, input: RateInput): Promise<{ cookRated: boolean; driverRated: boolean }> {
  checkStars(input.cookStars, "cookStars");
  checkStars(input.driverStars, "driverStars");
  if (input.cookStars === undefined && input.driverStars === undefined) throw new ServiceError("validation", { field: "stars", code: "required" });
  const order = await prisma.order.findFirst({ where: { id: orderId, customerId }, include: { ratings: true } });
  if (!order) throw new ServiceError("not_found");
  if (order.status !== "delivered") throw new ServiceError("invalid_state");
  const cookDone = order.ratings.some((r) => r.ratedSide === "cook");
  const driverDone = order.ratings.some((r) => r.ratedSide === "driver");
  if (input.cookStars !== undefined && cookDone) throw new ServiceError("already_rated", { party: "cook" });
  if (input.driverStars !== undefined && (driverDone || order.driverId === null)) throw new ServiceError(driverDone ? "already_rated" : "invalid_state", { party: "driver" });
  await prisma.$transaction(async (tx) => {
    if (input.cookStars !== undefined) {
      await tx.rating.create({ data: { orderId, ratedSide: "cook", stars: input.cookStars, comment: input.cookComment?.trim() || null } });
      await recomputeCook(tx, order.cookId);
    }
    if (input.driverStars !== undefined && order.driverId !== null) {
      await tx.rating.create({ data: { orderId, ratedSide: "driver", stars: input.driverStars, comment: input.driverComment?.trim() || null } });
      await recomputeDriver(tx, order.driverId);
    }
  });
  return { cookRated: cookDone || input.cookStars !== undefined, driverRated: driverDone || input.driverStars !== undefined };
}

/** What the customer already rated on an order (rate page). */
export async function ratingsForOrder(customerId: number, orderId: number): Promise<{ cookRated: boolean; driverRated: boolean; hasDriver: boolean; delivered: boolean }> {
  const order = await prisma.order.findFirst({ where: { id: orderId, customerId }, include: { ratings: true } });
  if (!order) throw new ServiceError("not_found");
  return { cookRated: order.ratings.some((r) => r.ratedSide === "cook"), driverRated: order.ratings.some((r) => r.ratedSide === "driver"), hasDriver: order.driverId !== null, delivered: order.status === "delivered" };
}

export async function cookRatings(cookId: number, limit = 50): Promise<{ average: number; count: number; rows: RatingRow[] }> {
  const [rows, agg] = await Promise.all([
    prisma.rating.findMany({ where: { ratedSide: "cook", order: { cookId } }, include: { order: { select: { customer: { select: { firstName: true } } } } }, orderBy: { createdAt: "desc" }, take: limit }),
    prisma.rating.aggregate({ where: { ratedSide: "cook", order: { cookId } }, _avg: { stars: true }, _count: true }),
  ]);
  return { average: round2(toNumber(agg._avg.stars)), count: agg._count, rows: rows.map((r) => ({ id: r.id, orderId: r.orderId, stars: r.stars, comment: r.comment, createdAt: r.createdAt, customerName: r.order.customer.firstName })) };
}

export async function driverRatings(driverId: number, limit = 50): Promise<{ average: number; count: number; rows: RatingRow[] }> {
  const [rows, agg] = await Promise.all([
    prisma.rating.findMany({ where: { ratedSide: "driver", order: { driverId } }, include: { order: { select: { customer: { select: { firstName: true } } } } }, orderBy: { createdAt: "desc" }, take: limit }),
    prisma.rating.aggregate({ where: { ratedSide: "driver", order: { driverId } }, _avg: { stars: true }, _count: true }),
  ]);
  return { average: round2(toNumber(agg._avg.stars)), count: agg._count, rows: rows.map((r) => ({ id: r.id, orderId: r.orderId, stars: r.stars, comment: r.comment, createdAt: r.createdAt, customerName: r.order.customer.firstName })) };
}
