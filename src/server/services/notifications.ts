// Notifications (D2 I.9): one call sends the e-mail (templates, recipient's language) and the live
// event to the account's personal room. There is no notification table: the notification pages
// derive their list from the business timestamps of the ERD (ARCHITECTURE "notifications.ts").
import { after } from "next/server";
import { logError } from "@/server/audit";
import { publish, room } from "@/server/events";
import { sendMail } from "@/server/providers/mail";
import { buildMail, type MailKind, type MailVars } from "@/server/mail/templates";
import { ServiceError } from "./errors";
import { cookGrace } from "./suspension";
import { displayName } from "@/domain/names";
import { clampLimit, cookVisibleOrderWhere, orderDayWhere, prisma, CAPACITY_STATUSES, type Db } from "./shared";
import { dayCapacity } from "@/domain/capacity";
import { dateOnly, riyadhDateString, toDbDate } from "@/lib/time";
import { toNumber } from "@/lib/money";

export type NotifyRole = "customer" | "cook" | "driver";

export interface Recipient {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  preferredLanguage: "ar" | "en";
  notificationsSeenAt: Date | null;
}

async function recipient(db: Db, role: NotifyRole, id: number): Promise<Recipient | null> {
  const select = { id: true, firstName: true, lastName: true, email: true, preferredLanguage: true, notificationsSeenAt: true };
  if (role === "customer") return db.customer.findUnique({ where: { id }, select });
  if (role === "cook") return db.homeCook.findUnique({ where: { id }, select });
  return db.driver.findUnique({ where: { id }, select });
}

/** Notices a locked account still receives: the suspension itself, reactivation, and money notices. */
function reachesLocked(kind: MailKind): boolean {
  return kind === "account_suspended" || kind === "cook_suspended_grace" || kind === "account_reactivated" || kind === "payout_recorded" || kind === "wallet_adjustment" || kind.startsWith("refund_");
}

/** True when the account cannot log in: suspended, and for a home cook with no grace left (suspension.ts). */
async function lockedOut(db: Db, role: NotifyRole, id: number): Promise<boolean> {
  const select = { accountStatus: true } as const;
  const acc = role === "customer" ? await db.customer.findUnique({ where: { id }, select }) : role === "cook" ? await db.homeCook.findUnique({ where: { id }, select }) : await db.driver.findUnique({ where: { id }, select });
  if (!acc || acc.accountStatus !== "suspended") return false;
  return role === "cook" ? !(await cookGrace(id)).inGrace : true;
}

/**
 * Sends one notification: e-mail built from the templates in the recipient's language plus a
 * live "notification" event. `vars.path` is the page the e-mail button opens. Never throws.
 */
export async function notify(role: NotifyRole, id: number, kind: MailKind, vars: MailVars & { path?: string } = {}, db: Db = prisma): Promise<void> {
  // The e-mail never delays the user's request: inside a request it is sent after the
  // response with Next's after(); in the worker or a script (no request) it is sent right away. A
  // failed e-mail is logged to tool_error_log and never breaks the action.
  const work = async () => {
    try {
      const r = await recipient(db, role, id);
      if (!r) return;
      if (!reachesLocked(kind) && (await lockedOut(db, role, id))) return; // the account cannot open the links
      const mail = buildMail(kind, r.preferredLanguage, { ...vars, name: r.firstName });
      await sendMail({ to: r.email, subject: mail.subject, html: mail.html, text: mail.text, tag: `notify.${kind}` });
      await publish({ type: "notification", rooms: [room[role](id)], data: { kind, ...vars } });
    } catch (err) {
      logError(`notify.${kind}`, err);
    }
  };
  let deferred = false;
  if (db === prisma) {
    // a transaction client would be closed by then, so only the shared client is deferred
    try {
      after(work);
      deferred = true;
    } catch {
      // not inside a request: after() is not available
    }
  }
  if (!deferred) await work();
}

/** Runs the work after the response when inside a request, right away otherwise (worker, scripts). */
async function runDeferred(work: () => Promise<void>): Promise<void> {
  try {
    after(work);
  } catch {
    // not inside a request: after() is not available
    await work();
  }
}

/**
 * One e-mail to a known address (no account lookup), in that person's language. Used for accounts
 * outside notify()'s three roles and for security notices. Never throws.
 */
export async function mailAccount(to: { email: string; firstName: string; preferredLanguage: "ar" | "en" }, kind: MailKind, vars: MailVars & { path?: string } = {}): Promise<void> {
  await runDeferred(async () => {
    try {
      const mail = buildMail(kind, to.preferredLanguage, { ...vars, name: to.firstName });
      await sendMail({ to: to.email, subject: mail.subject, html: mail.html, text: mail.text, tag: `notify.${kind}` });
    } catch (err) {
      logError(`notify.${kind}`, err);
    }
  });
}

/**
 * Sends one e-mail to every active administrator, each in their own language, and refreshes the
 * open administrator pages. `vars.path` is the admin page the button opens. Never throws.
 */
export async function notifyAdmins(kind: MailKind, vars: MailVars & { path?: string } = {}): Promise<void> {
  await runDeferred(async () => {
    try {
      const admins = await prisma.admin.findMany({ where: { accountStatus: "active" }, select: { email: true, firstName: true, preferredLanguage: true } });
      for (const a of admins) {
        try {
          const mail = buildMail(kind, a.preferredLanguage, { ...vars, name: a.firstName });
          await sendMail({ to: a.email, subject: mail.subject, html: mail.html, text: mail.text, tag: `notify.${kind}` });
        } catch (err) {
          logError(`notify.${kind}`, err);
        }
      }
      await publish({ type: "refresh", rooms: [room.admin()], data: { event: kind } });
    } catch (err) {
      logError(`notify.${kind}`, err);
    }
  });
}

/** Live event only (no e-mail), for repeated or minor updates. */
export async function ping(role: NotifyRole, id: number, kind: string, data: Record<string, unknown> = {}): Promise<void> {
  await publish({ type: "notification", rooms: [room[role](id)], data: { kind, ...data } });
}

// ---------------------------------------------------------------- derived lists

export interface NotificationItem {
  /** stable key for React lists */
  id: string;
  kind: string;
  at: Date;
  isUnread: boolean;
  /** page to open */
  href: string;
  /** values for the text of the item (order id, names, amounts, counts) */
  data: Record<string, string | number | null>;
}

function sortDesc(items: NotificationItem[], seenAt: Date | null, limit: number): NotificationItem[] {
  const seen = seenAt?.getTime() ?? 0;
  return items
    .map((i) => ({ ...i, isUnread: i.at.getTime() > seen }))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

/** Notifications of one account, newest first, with `isUnread` relative to notificationsSeenAt. */
export async function listNotifications(role: NotifyRole, id: number, limit = 50): Promise<NotificationItem[]> {
  const r = await recipient(prisma, role, id);
  if (!r) throw new ServiceError("not_found");
  const n = clampLimit(limit, 50, 500);
  if (role === "customer") return sortDesc(await customerItems(id), r.notificationsSeenAt, n);
  if (role === "cook") return sortDesc(await cookItems(id), r.notificationsSeenAt, n);
  return sortDesc(await driverItems(id), r.notificationsSeenAt, n);
}

async function customerItems(customerId: number): Promise<NotificationItem[]> {
  const since = new Date(Date.now() - 60 * 86_400_000);
  const [orders, purchases, refunds, messages] = await Promise.all([
    prisma.order.findMany({
      where: { customerId, placedAt: { gte: since } },
      select: {
        id: true, status: true, acceptedAt: true, readyAt: true, pickedUpAt: true, deliveredAt: true, cancelledAt: true, cancelReason: true, noDriverNotifiedAt: true,
        fulfillmentType: true, cook: { select: { kitchenName: true } }, driver: { select: { firstName: true, lastName: true } },
        offers: { where: { response: "accepted" }, select: { respondedAt: true }, take: 1 },
      },
    }),
    prisma.packagePurchase.findMany({
      where: { customerId, status: { not: "pending" } },
      select: { id: true, status: true, purchasedAt: true, expiresAt: true, expiryWarnedAt: true, remainingMeals: true, package: { select: { name: true } }, payment: { select: { paidAt: true } } },
    }),
    prisma.refund.findMany({
      where: { status: "succeeded", OR: [{ payment: { order: { customerId } } }, { payment: { purchase: { customerId } } }] },
      select: { id: true, amount: true, processedAt: true, payment: { select: { orderId: true, purchaseId: true } }, orderItem: { select: { orderId: true } } },
    }),
    prisma.message.findMany({
      where: { customerId, isRead: false, senderRole: { not: "customer" } },
      select: { cookId: true, driverId: true, orderId: true, sentAt: true, cook: { select: { kitchenName: true } }, driver: { select: { firstName: true, lastName: true } } },
      orderBy: { sentAt: "desc" },
    }),
  ]);
  const out: NotificationItem[] = [];
  for (const o of orders) {
    const href = `/orders/${o.id}`;
    const base = { orderId: o.id, cook: o.cook.kitchenName };
    if (o.acceptedAt) out.push({ id: `o${o.id}-accepted`, kind: "order_accepted", at: o.acceptedAt, isUnread: false, href, data: base });
    if (o.readyAt) out.push({ id: `o${o.id}-ready`, kind: "order_ready", at: o.readyAt, isUnread: false, href, data: { ...base, fulfillmentType: o.fulfillmentType } });
    if (o.pickedUpAt) out.push({ id: `o${o.id}-otw`, kind: "order_on_the_way", at: o.pickedUpAt, isUnread: false, href, data: { ...base, driver: (o.driver ? displayName(o.driver) : null) } });
    if (o.deliveredAt) out.push({ id: `o${o.id}-delivered`, kind: "order_delivered", at: o.deliveredAt, isUnread: false, href, data: base });
    if (o.status === "rejected" && o.cancelledAt) out.push({ id: `o${o.id}-rejected`, kind: "order_rejected", at: o.cancelledAt, isUnread: false, href, data: { ...base, reason: o.cancelReason } });
    if (o.status === "cancelled" && o.cancelledAt && o.cancelReason !== "customer") out.push({ id: `o${o.id}-cancelled`, kind: "order_cancelled", at: o.cancelledAt, isUnread: false, href, data: { ...base, reason: o.cancelReason } });
    const assigned = o.offers[0]?.respondedAt;
    if (assigned && o.driver) out.push({ id: `o${o.id}-driver`, kind: "driver_assigned", at: assigned, isUnread: false, href, data: { ...base, driver: displayName(o.driver) } });
    if (o.noDriverNotifiedAt && !o.driver && o.status !== "delivered" && o.status !== "cancelled") out.push({ id: `o${o.id}-nodriver`, kind: "no_driver", at: o.noDriverNotifiedAt, isUnread: false, href, data: base });
  }
  for (const p of purchases) {
    const href = `/packages/${p.id}`;
    const data = { purchaseId: p.id, package: p.package.name, remaining: p.remainingMeals, expiresAt: dateOnly(p.expiresAt) };
    out.push({ id: `p${p.id}-active`, kind: "purchase_activated", at: p.payment?.paidAt ?? p.purchasedAt, isUnread: false, href, data });
    if (p.expiryWarnedAt) out.push({ id: `p${p.id}-expiring`, kind: "package_expiring", at: p.expiryWarnedAt, isUnread: false, href, data });
    if (p.status === "expired") out.push({ id: `p${p.id}-expired`, kind: "package_expired", at: new Date(p.expiresAt.getTime() + 86_400_000 - 3 * 3_600_000), isUnread: false, href, data });
  }
  for (const r of refunds) {
    if (!r.processedAt) continue;
    // the order or package of a refund comes from its item and its payment (ERD v2)
    const orderId = r.orderItem?.orderId ?? r.payment.orderId;
    const purchaseId = r.payment.purchaseId;
    out.push({ id: `r${r.id}`, kind: "refund_succeeded", at: r.processedAt, isUnread: false, href: orderId ? `/orders/${orderId}` : purchaseId ? `/packages/${purchaseId}` : "/orders", data: { amount: toNumber(r.amount), orderId, purchaseId } });
  }
  const threads = new Map<string, { at: Date; count: number; name: string; href: string }>();
  for (const m of messages) {
    const key = m.orderId ? `order:${m.orderId}` : `cook:${m.cookId}`;
    const cur = threads.get(key);
    if (cur) cur.count += 1;
    else threads.set(key, { at: m.sentAt, count: 1, name: m.orderId ? (m.driver ? displayName(m.driver) : "") : (m.cook?.kitchenName ?? ""), href: m.orderId ? `/orders/${m.orderId}/chat` : `/chats/${m.cookId}` });
  }
  for (const [key, t] of threads) out.push({ id: `m-${key}`, kind: "chat_message", at: t.at, isUnread: false, href: t.href, data: { name: t.name, count: t.count } });
  return out;
}

async function cookItems(cookId: number): Promise<NotificationItem[]> {
  const since = new Date(Date.now() - 60 * 86_400_000);
  const today = riyadhDateString();
  const [cook, orders, purchases, wallet, messages, todayCount, todayException] = await Promise.all([
    prisma.homeCook.findUnique({ where: { id: cookId }, select: { approvedAt: true, dailyCapacity: true } }),
    prisma.order.findMany({
      where: { cookId, placedAt: { gte: since }, ...cookVisibleOrderWhere() },
      select: { id: true, status: true, orderType: true, placedAt: true, acceptedAt: true, cancelledAt: true, cancelReason: true, noDriverNotifiedAt: true, driverId: true, totalAmount: true, customer: { select: { firstName: true, lastName: true } }, payment: { select: { paidAt: true, method: true } } },
    }),
    prisma.packagePurchase.findMany({ where: { package: { cookId }, status: { not: "pending" } }, select: { id: true, purchasedAt: true, totalPaid: true, package: { select: { name: true } }, customer: { select: { firstName: true, lastName: true } }, payment: { select: { paidAt: true } } } }),
    prisma.walletTransaction.findMany({ where: { cookId, type: { in: ["payout", "adjustment", "compensation"] } }, select: { id: true, type: true, amount: true, createdAt: true, description: true } }),
    prisma.message.findMany({ where: { cookId, isRead: false, senderRole: "customer" }, select: { customerId: true, sentAt: true, customer: { select: { firstName: true, lastName: true } } }, orderBy: { sentAt: "desc" } }),
    prisma.order.findMany({ where: { cookId, status: { in: CAPACITY_STATUSES }, ...orderDayWhere(today) }, select: { placedAt: true }, orderBy: { placedAt: "asc" } }),
    prisma.cookDay.findUnique({ where: { cookId_day: { cookId, day: toDbDate(today) } } }),
  ]);
  const out: NotificationItem[] = [];
  if (cook?.approvedAt) out.push({ id: "approved", kind: "account_approved", at: cook.approvedAt, isUnread: false, href: "/cook", data: {} });
  for (const o of orders) {
    const href = `/cook/orders/${o.id}`;
    const data = { orderId: o.id, customer: o.customer.firstName, amount: toNumber(o.totalAmount), orderType: o.orderType };
    // a package order is visible at once; its own payment (a day's delivery fee) does not date it
    const visibleAt = o.orderType !== "package" && o.payment && o.payment.method === "card" && o.payment.paidAt ? o.payment.paidAt : o.placedAt;
    out.push({ id: `o${o.id}-new`, kind: "new_order", at: visibleAt, isUnread: false, href, data });
    if (o.status === "cancelled" && o.cancelledAt && o.cancelReason !== "payment_timeout") out.push({ id: `o${o.id}-cancelled`, kind: "order_cancelled", at: o.cancelledAt, isUnread: false, href, data: { ...data, reason: o.cancelReason } });
    if (o.status === "rejected" && o.cancelledAt && o.cancelReason === "timeout") out.push({ id: `o${o.id}-timeout`, kind: "order_timeout", at: o.cancelledAt, isUnread: false, href, data });
    if (o.noDriverNotifiedAt && !o.driverId && (o.status === "preparing" || o.status === "ready")) out.push({ id: `o${o.id}-nodriver`, kind: "no_driver", at: o.noDriverNotifiedAt, isUnread: false, href, data });
  }
  if (cook) {
    // D2 I.4: warning when the day's capacity fills; dated by the order that filled it
    const cap = dayCapacity({ dailyCapacity: cook.dailyCapacity, capacityOverride: todayException?.capacityOverride, isClosed: todayException?.isClosed ?? false, used: todayCount.length });
    if (!cap.isClosed && cap.isFull && todayCount.length > 0) {
      const filler = todayCount[Math.min(todayCount.length, cap.limit) - 1] ?? todayCount[todayCount.length - 1];
      out.push({ id: `cap-${today}`, kind: "capacity_full", at: filler.placedAt, isUnread: false, href: `/cook/calendar/${today}`, data: { date: today, count: cap.limit } });
    }
  }
  for (const p of purchases) out.push({ id: `p${p.id}`, kind: "package_bought", at: p.payment?.paidAt ?? p.purchasedAt, isUnread: false, href: "/cook/packages", data: { purchaseId: p.id, package: p.package.name, customer: p.customer.firstName, amount: toNumber(p.totalPaid) } });
  for (const w of wallet) out.push({ id: `w${w.id}`, kind: w.type === "payout" ? "payout_recorded" : "wallet_adjustment", at: w.createdAt, isUnread: false, href: "/cook/wallet", data: { amount: toNumber(w.amount), description: w.description, type: w.type } });
  const threads = new Map<number, { at: Date; count: number; name: string }>();
  for (const m of messages) {
    const cur = threads.get(m.customerId);
    if (cur) cur.count += 1;
    else threads.set(m.customerId, { at: m.sentAt, count: 1, name: displayName(m.customer) });
  }
  for (const [customerId, t] of threads) out.push({ id: `m-${customerId}`, kind: "chat_message", at: t.at, isUnread: false, href: `/cook/chats/${customerId}`, data: { name: t.name, count: t.count } });
  return out;
}

async function driverItems(driverId: number): Promise<NotificationItem[]> {
  const [driver, offers, wallet, messages] = await Promise.all([
    prisma.driver.findUnique({ where: { id: driverId }, select: { approvedAt: true } }),
    prisma.deliveryOffer.findMany({ where: { driverId, response: "accepted" }, select: { id: true, orderId: true, respondedAt: true, order: { select: { scheduledDate: true, windowStart: true, cook: { select: { kitchenName: true } } } } }, orderBy: { respondedAt: "desc" }, take: 100 }),
    prisma.walletTransaction.findMany({ where: { driverId, type: { in: ["payout", "adjustment", "compensation"] } }, select: { id: true, type: true, amount: true, createdAt: true, description: true } }),
    prisma.message.findMany({ where: { driverId, isRead: false, senderRole: "customer" }, select: { orderId: true, sentAt: true, customer: { select: { firstName: true, lastName: true } } }, orderBy: { sentAt: "desc" } }),
  ]);
  const out: NotificationItem[] = [];
  if (driver?.approvedAt) out.push({ id: "approved", kind: "account_approved", at: driver.approvedAt, isUnread: false, href: "/driver", data: {} });
  for (const o of offers) {
    if (!o.respondedAt) continue;
    out.push({ id: `of${o.id}`, kind: "order_claimed", at: o.respondedAt, isUnread: false, href: `/driver/orders/${o.orderId}`, data: { orderId: o.orderId, cook: o.order.cook.kitchenName, date: o.order.scheduledDate ? dateOnly(o.order.scheduledDate) : null, window: o.order.windowStart } });
  }
  for (const w of wallet) out.push({ id: `w${w.id}`, kind: w.type === "payout" ? "payout_recorded" : "wallet_adjustment", at: w.createdAt, isUnread: false, href: "/driver/wallet", data: { amount: toNumber(w.amount), description: w.description, type: w.type } });
  const threads = new Map<number, { at: Date; count: number; name: string }>();
  for (const m of messages) {
    if (!m.orderId) continue;
    const cur = threads.get(m.orderId);
    if (cur) cur.count += 1;
    else threads.set(m.orderId, { at: m.sentAt, count: 1, name: displayName(m.customer) });
  }
  for (const [orderId, t] of threads) out.push({ id: `m-${orderId}`, kind: "chat_message", at: t.at, isUnread: false, href: `/driver/orders/${orderId}/chat`, data: { name: t.name, count: t.count, orderId } });
  return out;
}

/** Opening the notifications page marks everything as seen. */
export async function markSeen(role: NotifyRole, id: number): Promise<void> {
  const data = { notificationsSeenAt: new Date() };
  if (role === "customer") await prisma.customer.update({ where: { id }, data });
  else if (role === "cook") await prisma.homeCook.update({ where: { id }, data });
  else await prisma.driver.update({ where: { id }, data });
}

/**
 * The red dot: is there at least one notification newer than the last time the page was
 * opened? One cheap existence query per source instead of building the whole list. The customer and
 * the driver have their own queries; the cook falls back to the list.
 */
export async function hasUnread(role: NotifyRole, id: number): Promise<boolean> {
  const r = await recipient(prisma, role, id);
  if (!r) throw new ServiceError("not_found");
  const after = { gt: r.notificationsSeenAt ?? new Date(0) };
  if (role === "customer") {
    const since = new Date(Date.now() - 60 * 86_400_000);
    const hits = await Promise.all([
      prisma.order.findFirst({
        where: {
          customerId: id,
          placedAt: { gte: since },
          OR: [
            { acceptedAt: after }, { readyAt: after }, { pickedUpAt: after }, { deliveredAt: after }, { noDriverNotifiedAt: after },
            { status: "rejected", cancelledAt: after },
            { status: "cancelled", cancelledAt: after, NOT: { cancelReason: "customer" } },
            { offers: { some: { response: "accepted", respondedAt: after } } },
          ],
        },
        select: { id: true },
      }),
      prisma.packagePurchase.findFirst({ where: { customerId: id, status: { not: "pending" }, OR: [{ purchasedAt: after }, { payment: { paidAt: after } }, { expiryWarnedAt: after }, { status: "expired", expiresAt: after }] }, select: { id: true } }),
      prisma.refund.findFirst({ where: { status: "succeeded", processedAt: after, OR: [{ payment: { order: { customerId: id } } }, { payment: { purchase: { customerId: id } } }] }, select: { id: true } }),
      prisma.message.findFirst({ where: { customerId: id, isRead: false, senderRole: { not: "customer" }, sentAt: after }, select: { id: true } }),
    ]);
    return hits.some(Boolean);
  }
  if (role === "driver") {
    const hits = await Promise.all([
      prisma.driver.findFirst({ where: { id, approvedAt: after }, select: { id: true } }),
      prisma.deliveryOffer.findFirst({ where: { driverId: id, response: "accepted", respondedAt: after }, select: { id: true } }),
      prisma.walletTransaction.findFirst({ where: { driverId: id, type: { in: ["payout", "adjustment", "compensation"] }, createdAt: after }, select: { id: true } }),
      prisma.message.findFirst({ where: { driverId: id, isRead: false, senderRole: "customer", sentAt: after }, select: { id: true } }),
    ]);
    return hits.some(Boolean);
  }
  return (await listNotifications(role, id, 200)).some((i) => i.isUnread);
}

/** 1 when there is something unread, else 0 (the pages only need the dot, see hasUnread). */
export async function unreadCount(role: NotifyRole, id: number): Promise<number> {
  return (await hasUnread(role, id)) ? 1 : 0;
}
