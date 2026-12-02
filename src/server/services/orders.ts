// Orders (D2 I.5, I.12, rule 28): placing, the cook's and driver's
// transitions, cancellation and the role-specific views. Multi-table writes run in one transaction
// (D3 3.4); notifications and live events run after the commit.
import type { FulfillmentType, OrderStatus, OrderType, PaymentMethod, Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import { publish, room } from "@/server/events";
import { fileUrl } from "@/server/providers/storage";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { dayCapacity, type DayCapacity } from "@/domain/capacity";
import { displayName } from "@/domain/names";
import { displayType } from "@/domain/statuses";
import { dateVar, joinPairs, phrasePair, reasonVar } from "@/server/mail/templates";
import { generatePin } from "@/lib/pin";
import { fmtAmount, round2, toNumber } from "@/lib/money";
import { addDays, dateOnly, minutesBetween, riyadhDateString, riyadhTimeString, toDbDate, hhmmToMinutes } from "@/lib/time";
import { ServiceError } from "./errors";
import { notify } from "./notifications";
import { createPayment, startCardPayment, toPaymentView, type PaymentView } from "./payments";
import { capacityOfDay, capacityProblem, quoteOrder, warnIfDayFull, type QuoteInput } from "./quotes";
import { startDispatch, stopDispatch } from "./dispatch";
import { creditCookIfDue, dropUnpaidDayFee, settleDayFee } from "./packages";
import { announcePendingRefund, createPendingRefund, refundsOfPayment, type RefundRow } from "./refunds";
import { cookSalesOfDay } from "./reports";
import { recordDeliveryTransactions } from "./wallet";
import { clampLimit, cookVisibleOrderWhere, orderDayWhere, prisma, runAfter, ACTIVE_STATUSES, CAPACITY_STATUSES, FINAL_STATUSES, type AfterCommit, type Db } from "./shared";

export { cookVisibleOrderWhere };

// ---------------------------------------------------------------- record shape and views

const orderInclude = {
  items: { include: { meal: { select: { name: true, image: true } } }, orderBy: { id: "asc" } },
  payment: true,
  cook: { select: { id: true, kitchenName: true, slug: true, phone: true, district: true, latitude: true, longitude: true, mapsLink: true, logo: true, autoAccept: true, dailyCapacity: true, city: { select: { nameAr: true, nameEn: true } } } },
  customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
  address: { include: { city: { select: { nameAr: true, nameEn: true } } } },
  driver: { select: { id: true, firstName: true, lastName: true, phone: true, vehicleType: true, plateNumber: true } },
  purchase: { select: { id: true, totalMeals: true, remainingMeals: true, package: { select: { name: true } } } },
} satisfies Prisma.OrderInclude;

export type OrderRecord = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export type Viewer = "customer" | "cook" | "driver" | "admin";

export interface OrderItemView {
  id: number;
  mealId: number;
  name: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderView {
  id: number;
  customerId: number;
  cookId: number;
  driverId: number | null;
  purchaseId: number | null;
  orderType: OrderType;
  /** The screen shows instant / scheduled only */
  displayType: "instant" | "scheduled";
  fulfillmentType: FulfillmentType;
  status: OrderStatus;
  /** pending card payment: the cook does not see the order yet */
  paymentPending: boolean;
  /** A package day switched to delivery whose fee is not paid yet (not offered to drivers) */
  deliveryFeeDue: boolean;
  /** delivery order accepted/ready with no driver yet */
  awaitingDriver: boolean;
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  subtotal: number;
  deliveryFee: number;
  commissionRate: number;
  commissionAmount: number;
  totalAmount: number;
  distanceKm: number | null;
  cashCollected: number | null;
  /** only in the customer's own view (D3 3.2 masked data) */
  deliveryPin: string | null;
  customerNotes: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  readyAt: Date | null;
  pickedUpAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  dispatchState: string | null;
  items: OrderItemView[];
  payment: PaymentView | null;
  cook: { id: number; kitchenName: string; slug: string; district: string; cityName: { ar: string; en: string }; latitude: number; longitude: number; mapsLink: string; logoUrl: string | null; phone: string | null };
  customer: { id: number; firstName: string; fullName: string; phone: string | null };
  address: { id: number; label: string; district: string; streetDetails: string; cityName: { ar: string; en: string }; latitude: number; longitude: number; mapsLink: string } | null;
  driver: { id: number; fullName: string; phone: string | null; vehicleType: string; plateNumber: string | null } | null;
  purchase: { id: number; packageName: string; totalMeals: number; remainingMeals: number } | null;
  /** only in the cook's lists and detail: the customer's rating of the kitchen for this order, once given */
  cookRating?: { stars: number; comment: string | null } | null;
}

/** Role-specific serialisation (D3 3.2 need-to-know): PIN for the customer only; the driver's phone to the customer only while on the way. */
export async function toOrderView(o: OrderRecord, viewer: Viewer): Promise<OrderView> {
  const items: OrderItemView[] = [];
  for (const it of o.items) items.push({ id: it.id, mealId: it.mealId, name: it.meal.name, imageUrl: await fileUrl(it.meal.image), quantity: it.quantity, unitPrice: toNumber(it.unitPrice), lineTotal: toNumber(it.lineTotal) });
  // A package order's own payment is only the fee of a day switched to delivery (rule 20 exception):
  // the order itself is prepaid and visible, so its unpaid fee is "deliveryFeeDue", not "paymentPending".
  const cardPending = o.payment?.method === "card" && o.payment.status === "pending";
  const paymentPending = cardPending && o.orderType !== "package";
  const deliveryFeeDue = cardPending && o.orderType === "package" && o.fulfillmentType === "delivery";
  const showDriverPhone = viewer === "admin" || viewer === "cook" || (viewer === "customer" && o.status === "on_the_way");
  return {
    id: o.id,
    customerId: o.customerId,
    cookId: o.cookId,
    driverId: o.driverId,
    purchaseId: o.purchaseId,
    orderType: o.orderType,
    displayType: displayType(o.orderType),
    fulfillmentType: o.fulfillmentType,
    status: o.status,
    paymentPending,
    deliveryFeeDue,
    awaitingDriver: o.fulfillmentType === "delivery" && o.driverId === null && !deliveryFeeDue && (o.status === "preparing" || o.status === "ready"),
    scheduledDate: o.scheduledDate ? dateOnly(o.scheduledDate) : null,
    windowStart: o.windowStart,
    windowEnd: o.windowEnd,
    subtotal: toNumber(o.subtotal),
    deliveryFee: toNumber(o.deliveryFee),
    commissionRate: toNumber(o.commissionRate),
    commissionAmount: toNumber(o.commissionAmount),
    totalAmount: toNumber(o.totalAmount),
    distanceKm: o.distanceKm === null ? null : toNumber(o.distanceKm),
    cashCollected: o.cashCollected === null ? null : toNumber(o.cashCollected),
    deliveryPin: viewer === "customer" ? o.deliveryPin : null,
    customerNotes: o.customerNotes,
    placedAt: o.placedAt,
    acceptedAt: o.acceptedAt,
    readyAt: o.readyAt,
    pickedUpAt: o.pickedUpAt,
    deliveredAt: o.deliveredAt,
    cancelledAt: o.cancelledAt,
    cancelReason: o.cancelReason,
    dispatchState: o.dispatchState,
    items,
    payment: toPaymentView(o.payment),
    cook: { id: o.cook.id, kitchenName: o.cook.kitchenName, slug: o.cook.slug, district: o.cook.district, cityName: { ar: o.cook.city.nameAr, en: o.cook.city.nameEn }, latitude: toNumber(o.cook.latitude), longitude: toNumber(o.cook.longitude), mapsLink: o.cook.mapsLink, logoUrl: await fileUrl(o.cook.logo), phone: viewer === "customer" ? null : o.cook.phone },
    customer: { id: o.customer.id, firstName: o.customer.firstName, fullName: displayName(o.customer), phone: o.customer.phone },
    address: o.address ? { id: o.address.id, label: o.address.label, district: o.address.district, streetDetails: o.address.streetDetails, cityName: { ar: o.address.city.nameAr, en: o.address.city.nameEn }, latitude: toNumber(o.address.latitude), longitude: toNumber(o.address.longitude), mapsLink: o.address.mapsLink } : null,
    driver: o.driver ? { id: o.driver.id, fullName: displayName(o.driver), phone: showDriverPhone ? o.driver.phone : null, vehicleType: o.driver.vehicleType, plateNumber: viewer === "customer" && o.status !== "on_the_way" ? null : o.driver.plateNumber } : null,
    purchase: o.purchase ? { id: o.purchase.id, packageName: o.purchase.package.name, totalMeals: o.purchase.totalMeals, remainingMeals: o.purchase.remainingMeals } : null,
  };
}

async function loadOrder(db: Db, id: number): Promise<OrderRecord> {
  const o = await db.order.findUnique({ where: { id }, include: orderInclude });
  if (!o) throw new ServiceError("not_found");
  return o;
}

function orderRooms(o: { id: number; customerId: number; cookId: number; driverId: number | null }): string[] {
  return [room.order(o.id), room.customer(o.customerId), room.cook(o.cookId), room.admin(), ...(o.driverId ? [room.driver(o.driverId)] : [])];
}

async function publishOrder(o: { id: number; customerId: number; cookId: number; driverId: number | null; status: OrderStatus }, extra: Record<string, unknown> = {}): Promise<void> {
  await publish({ type: "order", rooms: orderRooms(o), data: { orderId: o.id, status: o.status, ...extra } });
}

const typeVar = (t: OrderType) => phrasePair(`mail.type.${t}`);
const windowText = (o: { windowStart: string | null; windowEnd: string | null }) => `${o.windowStart ?? ""}–${o.windowEnd ?? ""}`;
/** The sentence after "accepted" in a mail: preparing now, or the day and window of a scheduled or package order. */
function acceptedVar(o: { orderType: OrderType; scheduledDate: Date | null; windowStart: string | null; windowEnd: string | null }, nowKey: string, laterKey: string) {
  return o.orderType !== "instant" && o.scheduledDate ? phrasePair(laterKey, { date: dateVar(o.scheduledDate), window: windowText(o) }) : phrasePair(nowKey);
}

// ---------------------------------------------------------------- placing

export interface PlaceOrderOptions {
  paymentMethod: PaymentMethod;
  notes?: string;
}

export interface PlaceOrderResult {
  orderId: number;
  paymentId: number;
  /** card payments: where to send the customer */
  redirectUrl?: string;
}

/**
 * D2 I.5 steps 4-6: validates through the quote, freezes the amounts (rule 28), generates the PIN
 * and creates ORDER + ORDER_ITEMs + PAYMENT in one transaction. Cash orders are confirmed at once;
 * card orders wait for markPaymentPaid.
 */
export async function placeOrder(customerId: number, quoteInput: QuoteInput, opts: PlaceOrderOptions): Promise<PlaceOrderResult> {
  const settings = await getSettings();
  const input: QuoteInput = { ...quoteInput, customerId };
  if (input.fulfillmentType === "delivery" && !input.addressId) throw new ServiceError("validation", { field: "addressId", code: "required" });
  const notes = opts.notes?.trim() || null;
  const created = await prisma.$transaction(async (tx) => {
    // One order at a time per kitchen, so two customers cannot both take the last
    // portions of a meal (daily quantity) or the last capacity slot of the day. The row lock is
    // released when the transaction ends.
    await tx.$queryRaw`SELECT "cook_id" FROM "home_cook" WHERE "cook_id" = ${input.cookId} FOR UPDATE`;
    const q = await quoteOrder(input, tx, settings); // re-quoted inside the transaction (capacity re-check)
    if (q.problems.length) throw new ServiceError(q.problems[0]);
    const order = await tx.order.create({
      data: {
        customerId,
        cookId: q.cook.id,
        orderType: input.orderType,
        fulfillmentType: input.fulfillmentType,
        addressId: input.fulfillmentType === "delivery" ? (q.address?.id ?? null) : null,
        scheduledDate: input.orderType === "scheduled" ? toDbDate(input.scheduledDate!) : null,
        windowStart: input.orderType === "scheduled" ? input.windowStart : null,
        windowEnd: input.orderType === "scheduled" ? input.windowEnd : null,
        status: "pending",
        subtotal: q.subtotal,
        deliveryFee: q.deliveryFee,
        commissionRate: q.commissionRate,
        commissionAmount: q.commissionAmount,
        totalAmount: q.total,
        distanceKm: q.distanceKm,
        deliveryPin: generatePin(int(settings, "pin_length")),
        customerNotes: notes,
        items: { create: q.lines.map((l) => ({ mealId: l.mealId, quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal })) },
      },
    });
    const payment = await createPayment(tx, { orderId: order.id, amount: q.total, method: opts.paymentMethod });
    return { orderId: order.id, paymentId: payment.id };
  });
  if (opts.paymentMethod === "cash") {
    await confirmOrder(created.orderId);
    return created;
  }
  const redirectUrl = await startCardPayment(created.paymentId, `/orders/${created.orderId}`);
  return { ...created, redirectUrl };
}

/**
 * Confirmation = the moment the cook may see the order (cash: at placement; card: when paid).
 * Auto-accept (D2 I.4) moves it to preparing when the capacity still allows.
 */
export async function confirmOrder(orderId: number): Promise<void> {
  const o = await loadOrder(prisma, orderId);
  if (o.status !== "pending") return;
  if (o.payment?.method === "card" && o.payment.status === "pending") return;
  let accepted = false;
  if (o.cook.autoAccept) {
    const day = o.scheduledDate ? dateOnly(o.scheduledDate) : riyadhDateString(o.placedAt);
    const cap = await capacityOfDay(prisma, o.cook, day, o.id);
    if (!capacityProblem(cap)) {
      await acceptInternal(o, true);
      accepted = true;
    }
  }
  const after: AfterCommit = [];
  const amount = fmtAmount(o.totalAmount);
  after.push(() => notify("cook", o.cookId, "new_order", { id: o.id, customer: displayName(o.customer), count: o.items.reduce((s, i) => s + i.quantity, 0), amount, type: typeVar(o.orderType), status: phrasePair(accepted ? "mail.new_order.auto" : "mail.new_order.manual"), path: `/cook/orders/${o.id}` }));
  after.push(() => notify("customer", o.customerId, "order_placed", { id: o.id, cook: o.cook.kitchenName, amount, pin: o.deliveryPin, status: accepted ? acceptedVar(o, "mail.order_placed.accepted", "mail.order_placed.accepted_later") : phrasePair("mail.order_placed.awaiting"), path: `/orders/${o.id}` }));
  after.push(() => warnIfDayFull(o.cookId, o.scheduledDate ? dateOnly(o.scheduledDate) : riyadhDateString(o.placedAt)));
  if (!accepted) after.push(() => publishOrder({ ...o, status: "pending" }, { event: "confirmed" }));
  await runAfter(after);
}

/** pending → preparing (+ package credit, + dispatch for instant delivery orders). */
async function acceptInternal(o: OrderRecord, auto: boolean): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({ where: { id: o.id, status: "pending" }, data: { status: "preparing", acceptedAt: now } });
    if (upd.count === 0) throw new ServiceError("invalid_state");
    if (o.orderType === "package" && o.purchaseId) await creditCookIfDue(o.purchaseId, tx); // D2 I.6 "Expiry and cook credit"
  });
  // D2 I.5 step 8 /: instant delivery orders are dispatched at acceptance; scheduled and package ones when ready
  if (o.fulfillmentType === "delivery" && o.orderType === "instant") await startDispatch(o.id);
  await publishOrder({ ...o, status: "preparing" }, { event: auto ? "auto_accepted" : "accepted" });
}

// ---------------------------------------------------------------- cook transitions

async function cookOrder(cookId: number, orderId: number): Promise<OrderRecord> {
  const o = await prisma.order.findFirst({ where: { id: orderId, cookId, ...cookVisibleOrderWhere() }, include: orderInclude });
  if (!o) throw new ServiceError("not_found");
  return o;
}

export async function acceptOrder(cookId: number, orderId: number): Promise<OrderView> {
  const o = await cookOrder(cookId, orderId);
  if (o.status !== "pending") throw new ServiceError("invalid_state");
  await acceptInternal(o, false);
  await notify("customer", o.customerId, "order_accepted", { id: o.id, cook: o.cook.kitchenName, status: acceptedVar(o, "mail.order_accepted.now", "mail.order_accepted.later"), path: `/orders/${o.id}` });
  return toOrderView(await loadOrder(prisma, o.id), "cook");
}

async function rejectInternal(o: OrderRecord, reason: string, bySystem: boolean, alsoAccepted = false): Promise<void> {
  const now = new Date();
  let refundAmount: number | null = null;
  // `alsoAccepted` (kitchen suspended with no grace): an order already accepted but not yet out
  // with a driver is closed the same way; it becomes "cancelled", a pending one "rejected"
  const from: OrderStatus[] = alsoAccepted ? ["pending", "preparing", "ready"] : ["pending"];
  const to: OrderStatus = o.status === "pending" ? "rejected" : "cancelled";
  await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({ where: { id: o.id, status: { in: from } }, data: { status: to, cancelledAt: now, cancelReason: reason } }); // cancelled_at/cancel_reason also date a rejection
    if (upd.count === 0) throw new ServiceError("invalid_state");
    if (o.orderType === "package") {
      refundAmount = await settleDayFee(tx, o.payment, "order_rejected"); // A separately paid day fee is refunded
    } else if (o.payment && o.payment.method === "card" && o.payment.status !== "pending" && o.payment.status !== "failed") {
      // only money actually received is refunded: a payment that ran out is "failed" and holds nothing
      refundAmount = toNumber(o.payment.amount);
      await createPendingRefund(tx, { paymentId: o.payment.id, amount: refundAmount, reason: "order_rejected" }); // D2 I.5 step 7,
    }
    if (o.orderType === "package" && o.purchaseId) await tx.packagePurchase.update({ where: { id: o.purchaseId }, data: { remainingMeals: { increment: 1 } } }); // credit returns (D2 I.6)
  });
  if (to === "cancelled" && o.fulfillmentType === "delivery") await stopDispatch(o.id, now); // pending offers are withdrawn
  const waiting = refundAmount as number | null;
  if (waiting && o.payment) await announcePendingRefund(o.payment.id, waiting).catch(() => undefined); // the administrators learn a refund waits for them
  const after: AfterCommit = [
    () => notify("customer", o.customerId, to === "rejected" ? "order_rejected" : "order_cancelled", { id: o.id, cook: o.cook.kitchenName, reason: reasonVar(reason), refund: joinPairs(o.orderType === "package" && o.purchaseId ? phrasePair("mail.credit_returned_line") : { ar: "", en: "" }, refundAmount !== null ? phrasePair("mail.refund_pending_line", { amount: fmtAmount(refundAmount) }) : { ar: "", en: "" }), path: `/orders/${o.id}` }),
    () => publishOrder({ ...o, status: to }, { event: to }),
  ];
  if (bySystem) {
    const settings = await getSettings();
    after.push(() => notify("cook", o.cookId, "order_timeout", { id: o.id, minutes: int(settings, "order_response_timeout_minutes"), path: `/cook/orders/${o.id}` }));
  }
  await runAfter(after);
}

export async function rejectOrder(cookId: number, orderId: number, reason: string): Promise<OrderView> {
  const o = await cookOrder(cookId, orderId);
  if (o.status !== "pending") throw new ServiceError("invalid_state");
  await rejectInternal(o, reason.trim() || "cook", false);
  return toOrderView(await loadOrder(prisma, o.id), "cook");
}

/** Reason code kept on the orders closed because the kitchen was suspended. */
export const COOK_SUSPENDED_REASON = "cook_suspended";

/**
 * Called when the administrator suspends a home cook. With a grace period (active package holders
 * are still served) only the pending instant and scheduled orders are closed; without one, every
 * order that is not yet out with a driver is closed, package days included. Each order goes
 * through the usual reject path: card money becomes a pending refund, a package day returns its
 * meal to the package. Returns how many orders were closed.
 */
export async function closeOrdersOfSuspendedCook(cookId: number, noGrace: boolean): Promise<number> {
  const open = await prisma.order.findMany({
    where: noGrace ? { cookId, status: { in: ["pending", "preparing", "ready"] } } : { cookId, status: "pending", orderType: { not: "package" } },
    include: orderInclude,
  });
  let n = 0;
  for (const o of open) {
    try {
      await rejectInternal(o, COOK_SUSPENDED_REASON, false, noGrace);
      n++;
    } catch (err) {
      console.error("[orders.closeOrdersOfSuspendedCook]", o.id, err);
    }
  }
  return n;
}

/** Worker: pending orders not answered within `order_response_timeout_minutes`. */
export async function expirePendingOrders(now: Date = new Date()): Promise<number> {
  const settings = await getSettings();
  const cutoff = new Date(now.getTime() - int(settings, "order_response_timeout_minutes") * 60_000);
  const stale = await prisma.order.findMany({
    where: {
      status: "pending",
      OR: [
        { orderType: "package", placedAt: { lt: cutoff } },
        { payment: { is: { method: "cash" } }, placedAt: { lt: cutoff } },
        { payment: { is: { method: "card", status: { notIn: ["pending", "failed"] }, paidAt: { lt: cutoff } } } },
      ],
    },
    include: orderInclude,
  });
  for (const o of stale) {
    try {
      await rejectInternal(o, "timeout", true);
    } catch (err) {
      console.error("[orders.expirePending]", o.id, err);
    }
  }
  return stale.length;
}

export async function markReady(cookId: number, orderId: number): Promise<OrderView> {
  const o = await cookOrder(cookId, orderId);
  if (o.status !== "preparing") throw new ServiceError("invalid_state");
  const upd = await prisma.order.updateMany({ where: { id: o.id, status: "preparing" }, data: { status: "ready", readyAt: new Date() } });
  if (upd.count === 0) throw new ServiceError("invalid_state");
  if (o.fulfillmentType === "delivery" && o.driverId === null) await startDispatch(o.id); // idempotent; for scheduled/package
  await runAfter([
    () => notify("customer", o.customerId, "order_ready", { id: o.id, cook: o.cook.kitchenName, hint: phrasePair(o.fulfillmentType === "pickup" ? "mail.order_ready.pickup" : "mail.order_ready.delivery", { pin: o.deliveryPin }), path: `/orders/${o.id}` }),
    () => publishOrder({ ...o, status: "ready" }, { event: "ready" }),
  ]);
  return toOrderView(await loadOrder(prisma, o.id), "cook");
}

/** Shared end of the road: delivered + cash payment settled + wallet rows (D2 I.5 steps 11-12, I.8). */
async function finishDelivery(tx: Db, o: OrderRecord, now: Date): Promise<void> {
  const data: Prisma.OrderUncheckedUpdateInput = { status: "delivered", deliveredAt: now };
  if (o.payment && o.payment.method === "cash") {
    data.cashCollected = toNumber(o.totalAmount);
    await tx.payment.updateMany({ where: { id: o.payment.id, status: "pending" }, data: { status: "paid", paidAt: now } });
  }
  const upd = await tx.order.updateMany({ where: { id: o.id, status: o.status }, data });
  if (upd.count === 0) throw new ServiceError("invalid_state");
  await recordDeliveryTransactions(tx, o.id);
  // a package day handed over as a pickup: a delivery fee paid for it and kept for reuse was never used
  if (o.orderType === "package" && o.fulfillmentType === "pickup") await settleDayFee(tx, o.payment, "day_fee_unused");
}

function checkPin(o: OrderRecord, pin: string): void {
  if (pin.trim() !== o.deliveryPin) throw new ServiceError("bad_pin"); // D3 3.1: exact match
}

/** Self-pickup: the cook enters the customer's PIN (D2 I.5 step 11). */
export async function confirmPickup(cookId: number, orderId: number, pin: string): Promise<OrderView> {
  const o = await cookOrder(cookId, orderId);
  if (o.fulfillmentType !== "pickup" || o.status !== "ready") throw new ServiceError("invalid_state");
  checkPin(o, pin);
  const now = new Date();
  await prisma.$transaction((tx) => finishDelivery(tx, o, now));
  await runAfter([() => notify("customer", o.customerId, "order_picked_up", { id: o.id, cook: o.cook.kitchenName, path: `/orders/${o.id}/rate` }), () => publishOrder({ ...o, status: "delivered" }, { event: "delivered" })]);
  return toOrderView(await loadOrder(prisma, o.id), "cook");
}

// ---------------------------------------------------------------- driver transitions

async function driverOrder(driverId: number, orderId: number): Promise<OrderRecord> {
  const o = await prisma.order.findFirst({ where: { id: orderId, driverId }, include: orderInclude });
  if (!o) throw new ServiceError("not_found");
  return o;
}

/** "Collected from cook" → on_the_way (D2 I.5 step 10). */
export async function collectOrder(driverId: number, orderId: number): Promise<OrderView> {
  const o = await driverOrder(driverId, orderId);
  if (o.status !== "ready") throw new ServiceError("invalid_state");
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({ where: { id: o.id, status: "ready", driverId }, data: { status: "on_the_way", pickedUpAt: now } });
    if (upd.count === 0) throw new ServiceError("invalid_state");
  });
  await runAfter([
    () => notify("customer", o.customerId, "order_on_the_way", { id: o.id, driver: o.driver ? displayName(o.driver) : "", pin: o.deliveryPin, path: `/orders/${o.id}` }),
    () => publishOrder({ ...o, status: "on_the_way" }, { event: "on_the_way" }),
  ]);
  return toOrderView(await loadOrder(prisma, o.id), "driver");
}

/** The driver enters the customer's PIN → delivered (D2 I.5 step 11). */
export async function deliverOrder(driverId: number, orderId: number, pin: string): Promise<OrderView> {
  const o = await driverOrder(driverId, orderId);
  if (o.status !== "on_the_way") throw new ServiceError("invalid_state");
  checkPin(o, pin);
  const now = new Date();
  await prisma.$transaction((tx) => finishDelivery(tx, o, now));
  await runAfter([() => notify("customer", o.customerId, "order_delivered", { id: o.id, cook: o.cook.kitchenName, path: `/orders/${o.id}/rate` }), () => publishOrder({ ...o, status: "delivered" }, { event: "delivered" })]);
  return toOrderView(await loadOrder(prisma, o.id), "driver");
}

/**
 * The administrator cancels an order that is still running (2026-12 review): not yet out with a
 * driver. The reason is kept on the order, offers to drivers are withdrawn, the money received
 * becomes a pending refund and a package day returns its credit. An order already on its way or
 * delivered is not cancelled; it is refunded from the refunds page.
 */
export async function adminCancelOrder(adminId: number, orderId: number, reason: string): Promise<void> {
  const r = reason.trim();
  if (!r) throw new ServiceError("validation", { field: "reason", code: "required" });
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!o) throw new ServiceError("not_found");
  if (!(o.status === "pending" || o.status === "preparing" || o.status === "ready")) throw new ServiceError("invalid_state");
  await rejectInternal(o, r, true, true);
  audit({ event: "order.admin_cancel", actor: { role: "admin", id: adminId }, target: { type: "order", id: orderId }, before: { status: o.status }, after: { status: o.status === "pending" ? "rejected" : "cancelled", reason: r } });
}

// ---------------------------------------------------------------- customer actions

async function customerOrder(customerId: number, orderId: number): Promise<OrderRecord> {
  const o = await prisma.order.findFirst({ where: { id: orderId, customerId }, include: orderInclude });
  if (!o) throw new ServiceError("not_found");
  return o;
}

/** Cancellation while pending only (D2 I.5). Card paid → pending refund; package → credit back. */
export async function cancelOrder(customerId: number, orderId: number): Promise<OrderView> {
  const o = await customerOrder(customerId, orderId);
  if (o.status !== "pending") throw new ServiceError("invalid_state");
  const now = new Date();
  const wasVisible = o.orderType === "package" || o.payment?.method === "cash" || (o.payment !== null && o.payment.status !== "pending");
  await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({ where: { id: o.id, status: "pending" }, data: { status: "cancelled", cancelledAt: now, cancelReason: "customer" } });
    if (upd.count === 0) throw new ServiceError("invalid_state");
    if (o.orderType === "package") await settleDayFee(tx, o.payment, "customer");
    else if (o.payment && o.payment.method === "card" && o.payment.status !== "pending" && o.payment.status !== "failed") await createPendingRefund(tx, { paymentId: o.payment.id, amount: toNumber(o.payment.amount), reason: "customer" });
    if (o.orderType === "package" && o.purchaseId) await tx.packagePurchase.update({ where: { id: o.purchaseId }, data: { remainingMeals: { increment: 1 } } });
  });
  const after: AfterCommit = [() => publishOrder({ ...o, status: "cancelled" }, { event: "cancelled" })];
  if (wasVisible) after.push(() => notify("cook", o.cookId, "order_cancelled", { id: o.id, reason: reasonVar("customer"), path: `/cook/orders/${o.id}` }));
  await runAfter(after);
  return toOrderView(await loadOrder(prisma, o.id), "customer");
}

/** No driver yet: the customer switches to self-pickup (D2 I.5 "No driver accepts"). */
export async function switchToPickup(customerId: number, orderId: number): Promise<OrderView> {
  const o = await customerOrder(customerId, orderId);
  if (o.fulfillmentType !== "delivery" || o.driverId !== null || !(o.status === "preparing" || o.status === "ready")) throw new ServiceError("invalid_state");
  const oldFee = toNumber(o.deliveryFee);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({
      where: { id: o.id, driverId: null, status: { in: ["preparing", "ready"] } },
      data: { fulfillmentType: "pickup", addressId: null, deliveryFee: 0, totalAmount: toNumber(o.subtotal), dispatchState: "stopped" },
    });
    if (upd.count === 0) throw new ServiceError("invalid_state");
    if (o.orderType === "package") await dropUnpaidDayFee(tx, o.payment); // A paid day fee stays paid, an unpaid one is dropped
    else if (oldFee > 0 && o.payment && o.payment.method === "card" && o.payment.status !== "pending" && o.payment.status !== "failed") await createPendingRefund(tx, { paymentId: o.payment.id, amount: oldFee, reason: "switched_to_pickup" });
    // a cash order has nothing to refund: what will be collected at the door is lowered instead
    else if (oldFee > 0 && o.payment && o.payment.method === "cash" && o.payment.status === "pending") await tx.payment.update({ where: { id: o.payment.id }, data: { amount: toNumber(o.subtotal) } });
  });
  await stopDispatch(o.id, now); // expires the pending offers and tells those drivers
  await runAfter([() => notify("cook", o.cookId, "order_switched_pickup", { id: o.id, path: `/cook/orders/${o.id}` }), () => publishOrder(o, { event: "switched_to_pickup" })]);
  return toOrderView(await loadOrder(prisma, o.id), "customer");
}

// ---------------------------------------------------------------- customer views

export interface CustomerOrderView extends OrderView {
  /** Still pending after `order_pending_prompt_minutes` → offer "wait or cancel" */
  pendingPrompt: boolean;
  canCancel: boolean;
  canSwitchToPickup: boolean;
  /** delivered and at least one side (kitchen, or driver when there is one) is not rated yet */
  canRate: boolean;
  cookRated: boolean;
  driverRated: boolean;
  /** driver chat open */
  canChatDriver: boolean;
}

async function decorateForCustomer(o: OrderRecord, promptMinutes: number, now: Date, rated: { cook: boolean; driver: boolean }): Promise<CustomerOrderView> {
  const v = await toOrderView(o, "customer");
  const confirmedAt = o.payment?.method === "card" ? o.payment.paidAt : o.placedAt;
  return {
    ...v,
    pendingPrompt: o.status === "pending" && !v.paymentPending && confirmedAt !== null && minutesBetween(confirmedAt, now) >= promptMinutes,
    canCancel: o.status === "pending",
    canSwitchToPickup: o.fulfillmentType === "delivery" && o.driverId === null && !v.deliveryFeeDue && (o.status === "preparing" || o.status === "ready"),
    canRate: o.status === "delivered" && (!rated.cook || (o.driverId !== null && !rated.driver)),
    cookRated: rated.cook,
    driverRated: rated.driver,
    canChatDriver: o.driverId !== null && (o.status === "preparing" || o.status === "ready" || o.status === "on_the_way"),
  };
}

export async function listCustomerOrders(customerId: number, scope: "active" | "previous" = "active", limit = 50): Promise<CustomerOrderView[]> {
  const settings = await getSettings();
  const rows = await prisma.order.findMany({
    where: { customerId, status: { in: scope === "active" ? ACTIVE_STATUSES : FINAL_STATUSES } },
    include: orderInclude,
    orderBy: { placedAt: "desc" },
    take: clampLimit(limit, 50, 500),
  });
  const now = new Date();
  const minutes = int(settings, "order_pending_prompt_minutes");
  // which sides are already rated (one query for the whole list): the Rate button disappears once rated
  const ratings = await prisma.rating.findMany({ where: { orderId: { in: rows.map((o) => o.id) } }, select: { orderId: true, ratedSide: true } });
  const ratedOf = (id: number) => ({ cook: ratings.some((r) => r.orderId === id && r.ratedSide === "cook"), driver: ratings.some((r) => r.orderId === id && r.ratedSide === "driver") });
  const out: CustomerOrderView[] = [];
  for (const o of rows) out.push(await decorateForCustomer(o, minutes, now, ratedOf(o.id)));
  return out;
}

/** How many orders the list has in all (for «يُعرض {shown} من {total}»). */
export async function countCustomerOrders(customerId: number, scope: "active" | "previous" = "active"): Promise<number> {
  return prisma.order.count({ where: { customerId, status: { in: scope === "active" ? ACTIVE_STATUSES : FINAL_STATUSES } } });
}

export interface CustomerOrderDetail extends CustomerOrderView {
  refunds: RefundRow[];
  /** package orders: this is meal n of the purchase (common.fromPackage) */
  mealNumber: number | null;
}

export async function getOrderForCustomer(customerId: number, orderId: number): Promise<CustomerOrderDetail> {
  const o = await customerOrder(customerId, orderId);
  const settings = await getSettings();
  const ratings = await prisma.rating.findMany({ where: { orderId }, select: { ratedSide: true } });
  const rated = { cook: ratings.some((r) => r.ratedSide === "cook"), driver: ratings.some((r) => r.ratedSide === "driver") };
  const base = await decorateForCustomer(o, int(settings, "order_pending_prompt_minutes"), new Date(), rated);
  const [refunds, mealNumber] = await Promise.all([
    o.payment ? refundsOfPayment(o.payment.id) : Promise.resolve([] as RefundRow[]),
    o.purchaseId ? prisma.order.count({ where: { purchaseId: o.purchaseId, status: { notIn: ["cancelled", "rejected"] }, placedAt: { lte: o.placedAt } } }) : Promise.resolve(null),
  ]);
  return { ...base, refunds, mealNumber };
}

// ---------------------------------------------------------------- cook views

export interface CookOrderFilter {
  status?: OrderStatus[];
  /** Riyadh day (scheduled date, or placing day for instant orders) */
  date?: string;
  limit?: number;
}

export async function listCookOrders(cookId: number, filter: CookOrderFilter = {}): Promise<OrderView[]> {
  const where: Prisma.OrderWhereInput = { cookId, ...cookVisibleOrderWhere() };
  if (filter.status?.length) where.status = { in: filter.status };
  if (filter.date) Object.assign(where, { AND: [orderDayWhere(filter.date)] });
  const rows = await prisma.order.findMany({ where, include: orderInclude, orderBy: [{ status: "asc" }, { placedAt: "desc" }], take: clampLimit(filter.limit, 100, 500) });
  const delivered = rows.filter((o) => o.status === "delivered").map((o) => o.id);
  const ratings = delivered.length ? await prisma.rating.findMany({ where: { orderId: { in: delivered }, ratedSide: "cook" }, select: { orderId: true, stars: true, comment: true } }) : [];
  const out: OrderView[] = [];
  for (const o of rows) {
    const r = ratings.find((x) => x.orderId === o.id);
    out.push({ ...(await toOrderView(o, "cook")), cookRating: r ? { stars: r.stars, comment: r.comment } : null });
  }
  return out;
}

export async function getOrderForCook(cookId: number, orderId: number): Promise<OrderView> {
  const o = await cookOrder(cookId, orderId);
  const r = o.status === "delivered" ? await prisma.rating.findUnique({ where: { orderId_ratedSide: { orderId: o.id, ratedSide: "cook" } }, select: { stars: true, comment: true } }) : null;
  return { ...(await toOrderView(o, "cook")), cookRating: r };
}

export interface CookDayView {
  date: string;
  capacity: DayCapacity;
  /** orders grouped by delivery window; instant orders of the day under window "" */
  windows: { windowStart: string; windowEnd: string; orders: OrderView[]; preparation: { mealId: number; name: string; quantity: number; customers: number }[] }[];
  totalOrders: number;
}

/** Production calendar day (D2 I.6 "Production calendar"): preparation list per window with links to each order. */
export async function cookDay(cookId: number, date: string): Promise<CookDayView> {
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { id: true, dailyCapacity: true } });
  if (!cook) throw new ServiceError("not_found");
  const [capacity, rows] = await Promise.all([
    capacityOfDay(prisma, cook, date),
    prisma.order.findMany({ where: { cookId, status: { in: CAPACITY_STATUSES }, ...cookVisibleOrderWhere(), AND: [orderDayWhere(date)] }, include: orderInclude, orderBy: { placedAt: "asc" } }),
  ]);
  const groups = new Map<string, CookDayView["windows"][number]>();
  for (const o of rows) {
    const key = o.windowStart ? `${o.windowStart}|${o.windowEnd}` : "|";
    let g = groups.get(key);
    if (!g) {
      g = { windowStart: o.windowStart ?? "", windowEnd: o.windowEnd ?? "", orders: [], preparation: [] };
      groups.set(key, g);
    }
    g.orders.push(await toOrderView(o, "cook"));
    for (const it of o.items) {
      let p = g.preparation.find((x) => x.mealId === it.mealId);
      if (!p) {
        p = { mealId: it.mealId, name: it.meal.name, quantity: 0, customers: 0 };
        g.preparation.push(p);
      }
      p.quantity += it.quantity;
      p.customers += 1;
    }
  }
  const windows = [...groups.values()].sort((a, b) => (a.windowStart ? hhmmToMinutes(a.windowStart) : -1) - (b.windowStart ? hhmmToMinutes(b.windowStart) : -1));
  return { date, capacity, windows, totalOrders: rows.length };
}

export interface CookCalendarDay {
  date: string;
  orders: number;
  capacity: DayCapacity;
}

/** Coming days with counts and capacity (D2 I.6 "Production calendar"). */
export async function cookCalendar(cookId: number, from: string, days = 14): Promise<CookCalendarDay[]> {
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { id: true, dailyCapacity: true } });
  if (!cook) throw new ServiceError("not_found");
  const to = addDays(from, days - 1);
  const [exceptions, orders] = await Promise.all([
    prisma.cookDay.findMany({ where: { cookId, day: { gte: toDbDate(from), lte: toDbDate(to) } } }),
    prisma.order.findMany({
      where: { cookId, status: { in: CAPACITY_STATUSES }, OR: [{ scheduledDate: { gte: toDbDate(from), lte: toDbDate(to) } }, { scheduledDate: null, placedAt: { gte: new Date(`${from}T00:00:00+03:00`), lt: new Date(`${addDays(to, 1)}T00:00:00+03:00`) } }] },
      select: { scheduledDate: true, placedAt: true },
    }),
  ]);
  const counts = new Map<string, number>();
  for (const o of orders) {
    const d = o.scheduledDate ? dateOnly(o.scheduledDate) : riyadhDateString(o.placedAt);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const out: CookCalendarDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const ex = exceptions.find((e) => dateOnly(e.day) === date);
    const used = counts.get(date) ?? 0;
    out.push({ date, orders: used, capacity: dayCapacity({ dailyCapacity: cook.dailyCapacity, capacityOverride: ex?.capacityOverride, isClosed: ex?.isClosed ?? false, used }) });
  }
  return out;
}

export interface CookDashboard {
  today: string;
  capacity: DayCapacity;
  pending: number;
  preparing: number;
  ready: number;
  onTheWay: number;
  deliveredToday: number;
  salesToday: number;
  newOrders: OrderView[];
}

export async function cookDashboard(cookId: number): Promise<CookDashboard> {
  const today = riyadhDateString();
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { id: true, dailyCapacity: true } });
  if (!cook) throw new ServiceError("not_found");
  const [capacity, active, todays, pendingRows] = await Promise.all([
    capacityOfDay(prisma, cook, today),
    prisma.order.groupBy({ by: ["status"], where: { cookId, status: { in: ACTIVE_STATUSES }, ...cookVisibleOrderWhere() }, _count: true }),
    prisma.order.findMany({ where: { cookId, status: "delivered", deliveredAt: { gte: new Date(`${today}T00:00:00+03:00`) } }, select: { id: true } }),
    prisma.order.findMany({ where: { cookId, status: "pending", ...cookVisibleOrderWhere() }, include: orderInclude, orderBy: { placedAt: "asc" }, take: 20 }),
  ]);
  const count = (s: OrderStatus) => active.find((a) => a.status === s)?._count ?? 0;
  const newOrders: OrderView[] = [];
  for (const o of pendingRows) newOrders.push(await toOrderView(o, "cook"));
  return { today, capacity, pending: count("pending"), preparing: count("preparing"), ready: count("ready"), onTheWay: count("on_the_way"), deliveredToday: todays.length, salesToday: await cookSalesOfDay(cookId, today), newOrders };
}

// ---------------------------------------------------------------- driver views

export async function getOrderForDriver(driverId: number, orderId: number): Promise<OrderView> {
  return toOrderView(await driverOrder(driverId, orderId), "driver");
}

/** Orders assigned to the driver: current ones (not final) or history. */
export async function listDriverOrders(driverId: number, scope: "active" | "history" = "active", limit = 50): Promise<OrderView[]> {
  const rows = await prisma.order.findMany({
    where: { driverId, status: { in: scope === "active" ? ACTIVE_STATUSES : FINAL_STATUSES } },
    include: orderInclude,
    orderBy: scope === "active" ? [{ scheduledDate: "asc" }, { windowStart: "asc" }, { acceptedAt: "asc" }] : { deliveredAt: "desc" },
    take: clampLimit(limit, 50, 200),
  });
  const out: OrderView[] = [];
  for (const o of rows) out.push(await toOrderView(o, "driver"));
  return out;
}

/** All completed deliveries of a driver: how many, and what the driver earned for them (wallet credits). */
export async function driverDeliveryTotals(driverId: number): Promise<{ deliveries: number; earned: number }> {
  const [deliveries, credit] = await Promise.all([
    prisma.order.count({ where: { driverId, status: "delivered" } }),
    prisma.walletTransaction.aggregate({ where: { driverId, type: "delivery_credit", order: { status: "delivered" } }, _sum: { amount: true } }),
  ]);
  return { deliveries, earned: Number(credit._sum.amount ?? 0) };
}

// ---------------------------------------------------------------- administrator views

export interface AdminOrderFilter {
  date?: string;
  cookId?: number;
  driverId?: number;
  customerId?: number;
  status?: OrderStatus;
  type?: OrderType;
  limit?: number;
}

export async function adminListOrders(filter: AdminOrderFilter = {}): Promise<OrderView[]> {
  const where: Prisma.OrderWhereInput = { cookId: filter.cookId, driverId: filter.driverId, customerId: filter.customerId, status: filter.status, orderType: filter.type };
  if (filter.date) Object.assign(where, { AND: [orderDayWhere(filter.date)] });
  const rows = await prisma.order.findMany({ where, include: orderInclude, orderBy: { placedAt: "desc" }, take: clampLimit(filter.limit, 100, 500) });
  const out: OrderView[] = [];
  for (const o of rows) out.push(await toOrderView(o, "admin"));
  return out;
}

export async function getOrderForAdmin(orderId: number): Promise<OrderView & { refunds: RefundRow[] }> {
  const o = await loadOrder(prisma, orderId);
  const refunds = o.payment ? await refundsOfPayment(o.payment.id) : [];
  return { ...(await toOrderView(o, "admin")), refunds };
}

// ---------------------------------------------------------------- worker: reminders

/**
 * D2 I.6 "Package delivery": reminders to customer and cook the day before a scheduled/package order.
 * decision: sent from 09:00 Riyadh on the day before, not at midnight.
 */
export async function sendDayBeforeReminders(now: Date = new Date()): Promise<number> {
  if (riyadhTimeString(now) < "09:00") return 0;
  const tomorrow = addDays(riyadhDateString(now), 1);
  const rows = await prisma.order.findMany({
    where: { orderType: { in: ["scheduled", "package"] }, status: { in: ["pending", "preparing"] }, scheduledDate: toDbDate(tomorrow), reminderSentAt: null, ...cookVisibleOrderWhere() },
    include: orderInclude,
  });
  for (const o of rows) {
    const claimed = await prisma.order.updateMany({ where: { id: o.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count === 0) continue;
    const window = windowText(o);
    const date = dateVar(tomorrow);
    await notify("customer", o.customerId, "order_reminder", { id: o.id, party: phrasePair("mail.party.cook", { cook: o.cook.kitchenName }), date, window, path: `/orders/${o.id}` });
    await notify("cook", o.cookId, "order_reminder", { id: o.id, party: phrasePair("mail.party.customer", { customer: displayName(o.customer) }), date, window, path: `/cook/orders/${o.id}` });
    // the driver who already accepted this delivery is reminded too
    if (o.driverId && o.fulfillmentType === "delivery") await notify("driver", o.driverId, "order_reminder", { id: o.id, party: phrasePair("mail.party.driver", { cook: o.cook.kitchenName }), date, window, path: `/driver/orders/${o.id}` });
  }
  return rows.length;
}
