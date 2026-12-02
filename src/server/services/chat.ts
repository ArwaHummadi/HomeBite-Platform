// Chat (D2 I.9, rule 26): customer <-> cook any time, customer <-> driver only inside
// an order from the driver's assignment until the order is delivered or cancelled (then read-only).
// Messages travel over the WebSocket rooms; a recipient who did not get an e-mail about the thread
// in the last ten minutes is alerted by e-mail (email_sent).
import type { SenderRole } from "@prisma/client";
import { publish, room } from "@/server/events";
import { displayName } from "@/domain/names";
import { fileUrl } from "@/server/providers/storage";
import { chatAllowed } from "@/server/rate-limit";
import { ServiceError } from "./errors";
import { notify } from "./notifications";
import { cookServing } from "./suspension";
import { prisma, ACTIVE_STATUSES } from "./shared";

export type ChatThread = { kind: "cook"; customerId: number; cookId: number } | { kind: "order"; orderId: number };

export interface ChatMessage {
  id: number;
  senderRole: SenderRole;
  body: string;
  sentAt: Date;
  isRead: boolean;
}

export interface ThreadSummary {
  thread: ChatThread;
  /** counterpart shown in the list */
  title: string;
  subtitle: string | null;
  avatarUrl: string | null;
  lastMessage: { body: string; sentAt: Date; senderRole: SenderRole } | null;
  unread: number;
  /** false when the thread is read-only (order delivered/cancelled) */
  open: boolean;
  href: string;
}

const EMAIL_GAP_MS = 10 * 60_000;

function threadWhere(t: ChatThread) {
  return t.kind === "cook" ? { customerId: t.customerId, cookId: t.cookId, orderId: null } : { orderId: t.orderId };
}

function threadRoom(t: ChatThread): string {
  return t.kind === "cook" ? room.cookChat(t.customerId, t.cookId) : room.orderChat(t.orderId);
}

/** Order-thread state: who may write now. */
function orderThreadOpen(o: { status: string; driverId: number | null }): boolean {
  return o.driverId !== null && (ACTIVE_STATUSES as string[]).includes(o.status) && o.status !== "pending";
}

// ---------------------------------------------------------------- thread lists

export async function threadsForCustomer(customerId: number): Promise<ThreadSummary[]> {
  const [cookMsgs, orders] = await Promise.all([
    prisma.message.findMany({ where: { customerId, orderId: null, cookId: { not: null } }, include: { cook: { select: { id: true, kitchenName: true, logo: true, slug: true } } }, orderBy: { sentAt: "desc" } }),
    prisma.order.findMany({ where: { customerId, driverId: { not: null }, OR: [{ status: { in: ["preparing", "ready", "on_the_way"] } }, { messages: { some: {} } }] }, include: { driver: { select: { firstName: true, lastName: true } }, messages: { orderBy: { sentAt: "desc" }, take: 1 }, _count: { select: { messages: { where: { isRead: false, senderRole: "driver" } } } } }, orderBy: { placedAt: "desc" }, take: 50 }),
  ]);
  const byCook = new Map<number, ThreadSummary>();
  for (const m of cookMsgs) {
    if (!m.cook) continue;
    let s = byCook.get(m.cook.id);
    if (!s) {
      s = { thread: { kind: "cook", customerId, cookId: m.cook.id }, title: m.cook.kitchenName, subtitle: null, avatarUrl: await fileUrl(m.cook.logo), lastMessage: { body: m.body, sentAt: m.sentAt, senderRole: m.senderRole }, unread: 0, open: true, href: `/chats/${m.cook.id}` };
      byCook.set(m.cook.id, s);
    }
    if (!m.isRead && m.senderRole === "cook") s.unread += 1;
  }
  const orderThreads: ThreadSummary[] = orders.map((o) => ({
    thread: { kind: "order", orderId: o.id },
    title: (o.driver ? displayName(o.driver) : ""),
    subtitle: `#${o.id}`,
    avatarUrl: null,
    lastMessage: o.messages[0] ? { body: o.messages[0].body, sentAt: o.messages[0].sentAt, senderRole: o.messages[0].senderRole } : null,
    unread: o._count.messages,
    open: orderThreadOpen(o),
    href: `/orders/${o.id}/chat`,
  }));
  return [...byCook.values(), ...orderThreads].sort((a, b) => (b.lastMessage?.sentAt.getTime() ?? 0) - (a.lastMessage?.sentAt.getTime() ?? 0));
}

export async function threadsForCook(cookId: number): Promise<ThreadSummary[]> {
  const msgs = await prisma.message.findMany({ where: { cookId, orderId: null }, include: { customer: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { sentAt: "desc" } });
  const by = new Map<number, ThreadSummary>();
  for (const m of msgs) {
    let s = by.get(m.customerId);
    if (!s) {
      s = { thread: { kind: "cook", customerId: m.customerId, cookId }, title: displayName(m.customer), subtitle: null, avatarUrl: null, lastMessage: { body: m.body, sentAt: m.sentAt, senderRole: m.senderRole }, unread: 0, open: true, href: `/cook/chats/${m.customerId}` };
      by.set(m.customerId, s);
    }
    if (!m.isRead && m.senderRole === "customer") s.unread += 1;
  }
  return [...by.values()];
}

export async function threadsForDriver(driverId: number): Promise<ThreadSummary[]> {
  const orders = await prisma.order.findMany({
    where: { driverId, OR: [{ status: { in: ["preparing", "ready", "on_the_way"] } }, { messages: { some: {} } }] },
    include: { customer: { select: { firstName: true, lastName: true } }, messages: { orderBy: { sentAt: "desc" }, take: 1 }, _count: { select: { messages: { where: { isRead: false, senderRole: "customer" } } } } },
    orderBy: { placedAt: "desc" },
    take: 50,
  });
  return orders
    .map((o) => ({
      thread: { kind: "order" as const, orderId: o.id },
      title: displayName(o.customer),
      subtitle: `#${o.id}`,
      avatarUrl: null,
      lastMessage: o.messages[0] ? { body: o.messages[0].body, sentAt: o.messages[0].sentAt, senderRole: o.messages[0].senderRole } : null,
      unread: o._count.messages,
      open: orderThreadOpen(o),
      href: `/driver/orders/${o.id}/chat`,
    }))
    .sort((a, b) => (b.lastMessage?.sentAt.getTime() ?? 0) - (a.lastMessage?.sentAt.getTime() ?? 0));
}

// ---------------------------------------------------------------- one thread

export interface ThreadView {
  thread: ChatThread;
  room: string;
  title: string;
  open: boolean;
  /** counterpart ids for the page header */
  customer: { id: number; fullName: string };
  cook: { id: number; kitchenName: string; slug: string } | null;
  driver: { id: number; fullName: string } | null;
  order: { id: number; status: string } | null;
  messages: ChatMessage[];
}

/** Checks that `reader` takes part in the thread and returns it with its messages (oldest first). */
export async function messages(thread: ChatThread, reader: { role: SenderRole; id: number }, since?: Date): Promise<ThreadView> {
  if (thread.kind === "cook") {
    if ((reader.role === "customer" && reader.id !== thread.customerId) || (reader.role === "cook" && reader.id !== thread.cookId) || reader.role === "driver") throw new ServiceError("forbidden");
    const [customer, cook, rows] = await Promise.all([
      prisma.customer.findUnique({ where: { id: thread.customerId }, select: { id: true, firstName: true, lastName: true } }),
      prisma.homeCook.findUnique({ where: { id: thread.cookId }, select: { id: true, kitchenName: true, slug: true, approvalStatus: true } }),
      prisma.message.findMany({ where: { ...threadWhere(thread), ...(since ? { sentAt: { gt: since } } : {}) }, orderBy: { sentAt: "asc" }, take: 500 }),
    ]);
    if (!customer || !cook) throw new ServiceError("not_found");
    return { thread, room: threadRoom(thread), title: reader.role === "customer" ? cook.kitchenName : displayName(customer), open: cook.approvalStatus === "approved", customer: { id: customer.id, fullName: displayName(customer) }, cook: { id: cook.id, kitchenName: cook.kitchenName, slug: cook.slug }, driver: null, order: null, messages: rows.map(toMsg) };
  }
  const o = await prisma.order.findUnique({ where: { id: thread.orderId }, include: { customer: { select: { id: true, firstName: true, lastName: true } }, driver: { select: { id: true, firstName: true, lastName: true } } } });
  if (!o) throw new ServiceError("not_found");
  if ((reader.role === "customer" && reader.id !== o.customerId) || (reader.role === "driver" && reader.id !== o.driverId) || reader.role === "cook") throw new ServiceError("forbidden");
  const rows = await prisma.message.findMany({ where: { orderId: o.id, ...(since ? { sentAt: { gt: since } } : {}) }, orderBy: { sentAt: "asc" }, take: 500 });
  return { thread, room: threadRoom(thread), title: reader.role === "customer" ? (o.driver ? displayName(o.driver) : "") : displayName(o.customer), open: orderThreadOpen(o), customer: { id: o.customer.id, fullName: displayName(o.customer) }, cook: null, driver: o.driver ? { id: o.driver.id, fullName: displayName(o.driver) } : null, order: { id: o.id, status: o.status }, messages: rows.map(toMsg) };
}

function toMsg(m: { id: number; senderRole: SenderRole; body: string; sentAt: Date; isRead: boolean }): ChatMessage {
  return { id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt, isRead: m.isRead };
}

export interface SendInput {
  senderRole: SenderRole;
  /** the customer of the thread (for a customer sender, their own id) */
  customerId: number;
  cookId?: number;
  driverId?: number;
  orderId?: number;
  body: string;
  /** id of the sender (customer id, cook id or driver id) for the participant check */
  senderId: number;
}

export async function sendMessage(input: SendInput): Promise<ChatMessage> {
  const body = input.body.trim();
  if (!body) throw new ServiceError("validation", { field: "body", code: "required" });
  if (body.length > 2000) throw new ServiceError("validation", { field: "body", code: "too_big" });
  if (!(await chatAllowed(input.senderRole, input.senderId))) throw new ServiceError("rate_limited");

  let thread: ChatThread;
  let recipient: { role: "customer" | "cook" | "driver"; id: number; path: string };
  let senderName: string;
  if (input.orderId) {
    // driver thread (rule 26: a message with a driver belongs to its order)
    const o = await prisma.order.findUnique({ where: { id: input.orderId }, include: { customer: { select: { firstName: true, lastName: true } }, driver: { select: { firstName: true, lastName: true } } } });
    if (!o || o.customerId !== input.customerId) throw new ServiceError("not_found");
    if (input.senderRole === "cook") throw new ServiceError("forbidden");
    if (input.senderRole === "customer" && input.senderId !== o.customerId) throw new ServiceError("forbidden");
    if (input.senderRole === "driver" && input.senderId !== o.driverId) throw new ServiceError("forbidden");
    if (!orderThreadOpen(o)) throw new ServiceError("invalid_state"); // delivered/cancelled → read-only
    thread = { kind: "order", orderId: o.id };
    recipient = input.senderRole === "customer" ? { role: "driver", id: o.driverId!, path: `/driver/orders/${o.id}/chat` } : { role: "customer", id: o.customerId, path: `/orders/${o.id}/chat` };
    senderName = input.senderRole === "customer" ? displayName(o.customer) : (o.driver ? displayName(o.driver) : "");
  } else {
    if (!input.cookId || input.senderRole === "driver") throw new ServiceError("validation", { field: "thread" });
    if (input.senderRole === "customer" && input.senderId !== input.customerId) throw new ServiceError("forbidden");
    if (input.senderRole === "cook" && input.senderId !== input.cookId) throw new ServiceError("forbidden");
    const [customer, cook] = await Promise.all([prisma.customer.findUnique({ where: { id: input.customerId }, select: { firstName: true, lastName: true, accountStatus: true } }), prisma.homeCook.findUnique({ where: { id: input.cookId }, select: { kitchenName: true, approvalStatus: true, accountStatus: true } })]);
    if (!customer || !cook) throw new ServiceError("not_found");
    // a suspended kitchen keeps its chats open while it still serves package holders (grace)
    if (customer.accountStatus !== "active" || (await cookServing({ id: input.cookId, ...cook })) === "closed") throw new ServiceError("invalid_state");
    thread = { kind: "cook", customerId: input.customerId, cookId: input.cookId };
    recipient = input.senderRole === "customer" ? { role: "cook", id: input.cookId, path: `/cook/chats/${input.customerId}` } : { role: "customer", id: input.customerId, path: `/chats/${input.cookId}` };
    senderName = input.senderRole === "customer" ? displayName(customer) : cook.kitchenName;
  }

  const recentMail = await prisma.message.findFirst({ where: { ...threadWhere(thread), senderRole: input.senderRole, emailSent: true, sentAt: { gt: new Date(Date.now() - EMAIL_GAP_MS) } }, select: { id: true } });
  const sendEmail = !recentMail;
  const m = await prisma.message.create({
    data: { customerId: input.customerId, cookId: thread.kind === "cook" ? thread.cookId : null, driverId: thread.kind === "order" ? (input.senderRole === "driver" ? input.senderId : recipient.id) : null, orderId: thread.kind === "order" ? thread.orderId : null, senderRole: input.senderRole, body, emailSent: sendEmail },
  });
  const msg = toMsg(m);
  await publish({ type: "chat", rooms: [threadRoom(thread), room[recipient.role](recipient.id)], data: { thread, message: { ...msg, sentAt: msg.sentAt.toISOString() } } });
  if (sendEmail) await notify(recipient.role, recipient.id, "chat_message", { sender: senderName, preview: body.length > 120 ? body.slice(0, 117) + "…" : body, path: recipient.path });
  return msg;
}

/** Marks the other side's messages of a thread as read. */
export async function markRead(thread: ChatThread, readerRole: SenderRole): Promise<number> {
  const r = await prisma.message.updateMany({ where: { ...threadWhere(thread), isRead: false, senderRole: { not: readerRole } }, data: { isRead: true } });
  return r.count;
}

export async function unreadMessages(role: SenderRole, id: number): Promise<number> {
  if (role === "customer") return prisma.message.count({ where: { customerId: id, isRead: false, senderRole: { not: "customer" } } });
  if (role === "cook") return prisma.message.count({ where: { cookId: id, orderId: null, isRead: false, senderRole: "customer" } });
  return prisma.message.count({ where: { driverId: id, isRead: false, senderRole: "customer" } });
}
