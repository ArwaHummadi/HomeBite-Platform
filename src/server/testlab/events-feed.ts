// Live events for the Test Lab. A separate PostgreSQL LISTEN connection, opened the first
// time the Events tab asks, keeps the last events in a ring buffer. It does not touch the app's own
// WebSocket hub. Events that happened before the tab was first opened are not there.
import { Client } from "pg";
import { EVENTS_CHANNEL, type LiveEvent } from "@/server/events";
import { logError } from "@/server/audit";
import { Ring } from "./ring";

export interface FeedEvent {
  type: string;
  rooms: string[];
  /** the ids found in the event data (orderId, offerId, ...) and the status */
  ids: Record<string, number | string>;
  event: string | null;
  at: string;
}

const g = globalThis as unknown as { hbLabFeed?: { ring: Ring<FeedEvent>; started: boolean } };
const feed = (g.hbLabFeed ??= { ring: new Ring<FeedEvent>(400), started: false });

/** Picks the identifiers and the event name out of an event's data. Pure. */
export function describeEvent(e: LiveEvent): FeedEvent {
  const ids: Record<string, number | string> = {};
  let event: string | null = null;
  for (const [k, v] of Object.entries(e.data ?? {})) {
    if (k === "event" && typeof v === "string") event = v;
    else if (/id$/i.test(k) && (typeof v === "number" || typeof v === "string")) ids[k] = v;
    else if (k === "status" && typeof v === "string") ids.status = v;
  }
  return { type: e.type, rooms: e.rooms ?? [], ids, event, at: e.at ?? new Date().toISOString() };
}

async function connect(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const client = new Client({ connectionString: url });
  const retry = () => setTimeout(() => void connect(), 5000);
  client.on("error", (err) => {
    logError("testlab.events", err);
    retry();
  });
  try {
    await client.connect();
    await client.query(`LISTEN ${EVENTS_CHANNEL}`);
    client.on("notification", (msg) => {
      if (!msg.payload) return;
      try {
        feed.ring.push(describeEvent(JSON.parse(msg.payload) as LiveEvent));
      } catch {
        /* a payload that is not an event */
      }
    });
  } catch (err) {
    logError("testlab.events.connect", err);
    retry();
  }
}

/** Starts listening (once per server process). */
export function ensureFeed(): void {
  if (feed.started) return;
  feed.started = true;
  void connect();
}

export function readFeed(since = 0, limit = 200): { events: { seq: number; e: FeedEvent }[]; last: number } {
  return { events: feed.ring.list({ since, limit }).map((x) => ({ seq: x.seq, e: x.item })), last: feed.ring.last };
}

export function clearFeed(): void {
  feed.ring.clear();
}
