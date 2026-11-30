// Real-time events. Any process (web or worker) publishes through PostgreSQL NOTIFY; the web
// process listens and pushes the event to the browsers subscribed to the named rooms over the
// WebSocket at /ws (see src/server/ws.ts). Rooms:
//   customer:<id> | cook:<id> | driver:<id> | admin           personal feeds (notifications, order updates)
//   order:<id>                                                 everyone involved in an order
//   chat:cook:<customerId>:<cookId> | chat:order:<orderId>     chat threads
import { prisma } from "./db";
import { logError } from "./audit";

export const EVENTS_CHANNEL = "homebite_events";

export type LiveEventType = "notification" | "order" | "offer" | "chat" | "location" | "refresh";

export interface LiveEvent {
  type: LiveEventType;
  rooms: string[];
  data?: Record<string, unknown>;
  at?: string;
}

export async function publish(event: LiveEvent): Promise<void> {
  const payload = JSON.stringify({ ...event, at: new Date().toISOString() });
  try {
    await prisma.$executeRaw`SELECT pg_notify(${EVENTS_CHANNEL}, ${payload})`;
  } catch (err) {
    logError("events.publish", err, { type: event.type });
  }
}

export const room = {
  customer: (id: number) => `customer:${id}`,
  cook: (id: number) => `cook:${id}`,
  driver: (id: number) => `driver:${id}`,
  admin: () => `admin`,
  order: (id: number) => `order:${id}`,
  cookChat: (customerId: number, cookId: number) => `chat:cook:${customerId}:${cookId}`,
  orderChat: (orderId: number) => `chat:order:${orderId}`,
};
