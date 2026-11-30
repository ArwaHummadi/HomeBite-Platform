// WebSocket hub of the web process. Browsers connect to /ws with their portal cookies; the server
// joins each connection to the personal rooms of the logged-in accounts and lets it subscribe to
// order/chat rooms it is allowed to see. Events arrive through PostgreSQL LISTEN (src/server/events.ts).
// The handshake must come from a page of this site (Origin check), and a portal identity
// counts only while its session is still valid (same rules as the pages, session-rules.ts).
import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { Client as PgClient } from "pg";
import { prisma } from "./db";
import { EVENTS_CHANNEL, type LiveEvent } from "./events";
import { PORTALS, readSessionFromCookieHeader, sessionAccountRow, type Portal } from "./session";
import { sessionStillValid } from "./session-rules";
import { appBaseUrl } from "./env";
import { originAllowed } from "./http-guards";
import { logError } from "./audit";

interface Conn {
  ws: WebSocket;
  identities: Partial<Record<Portal, number>>;
  rooms: Set<string>;
  alive: boolean;
}

const conns = new Set<Conn>();

export function attachWebSocketServer(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") return; // Next.js handles its own upgrades (see server.ts)
    if (!originAllowed(req.headers.origin, [req.headers.host, req.headers["x-forwarded-host"]], appBaseUrl())) {
      socket.write(["HTTP/1.1 403 Forbidden", "Connection: close", "Content-Length: 0", "", ""].join("\r\n"));
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => void onConnection(ws, req));
  });

  const interval = setInterval(() => {
    for (const c of conns) {
      if (!c.alive) {
        c.ws.terminate();
        conns.delete(c);
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 30_000);
  wss.on("close", () => clearInterval(interval));

  void startListener();
}

async function onConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const identities: Partial<Record<Portal, number>> = {};
  for (const p of PORTALS) {
    try {
      const s = await readSessionFromCookieHeader(p, req.headers.cookie);
      if (!s?.id) continue;
      const acc = await sessionAccountRow(p, s.id);
      if (acc && sessionStillValid(s, acc)) identities[p] = s.id;
    } catch (err) {
      logError("ws.identity", err, { portal: p });
    }
  }
  const conn: Conn = { ws, identities, rooms: new Set(), alive: true };
  for (const p of PORTALS) if (identities[p]) conn.rooms.add(p === "admin" ? "admin" : `${p}:${identities[p]}`);
  conns.add(conn);
  ws.on("pong", () => (conn.alive = true));
  ws.on("close", () => conns.delete(conn));
  ws.on("message", (raw) => {
    void (async () => {
      try {
        const msg = JSON.parse(raw.toString()) as { sub?: string[]; unsub?: string[] };
        for (const r of msg.sub ?? []) if (await mayJoin(conn, r)) conn.rooms.add(r);
        for (const r of msg.unsub ?? []) conn.rooms.delete(r);
        ws.send(JSON.stringify({ type: "subscribed", rooms: [...conn.rooms] }));
      } catch {
        /* ignore malformed */
      }
    })();
  });
  ws.send(JSON.stringify({ type: "hello", rooms: [...conn.rooms] }));
}

/** Authorisation of room subscriptions: only participants of an order or chat may join its room. */
async function mayJoin(conn: Conn, roomName: string): Promise<boolean> {
  const [kind, a, b, c] = roomName.split(":");
  const me = conn.identities;
  if (kind === "order") {
    const id = Number(a);
    if (!id) return false;
    const o = await prisma.order.findUnique({ where: { id }, select: { customerId: true, cookId: true, driverId: true } });
    if (!o) return false;
    return me.admin !== undefined || me.customer === o.customerId || me.cook === o.cookId || (o.driverId !== null && me.driver === o.driverId);
  }
  if (kind === "chat" && a === "cook") {
    const customerId = Number(b);
    const cookId = Number(c);
    return me.customer === customerId || me.cook === cookId;
  }
  if (kind === "chat" && a === "order") {
    const id = Number(b);
    const o = await prisma.order.findUnique({ where: { id }, select: { customerId: true, driverId: true } });
    if (!o) return false;
    return me.customer === o.customerId || (o.driverId !== null && me.driver === o.driverId);
  }
  return false;
}

export function broadcast(event: LiveEvent): void {
  const payload = JSON.stringify(event);
  for (const c of conns) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (event.rooms.some((r) => c.rooms.has(r))) c.ws.send(payload);
  }
}

async function startListener(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const client = new PgClient({ connectionString: url });
  client.on("error", (err) => {
    logError("ws.listener", err);
    setTimeout(() => void startListener(), 5000);
  });
  try {
    await client.connect();
    await client.query(`LISTEN ${EVENTS_CHANNEL}`);
    client.on("notification", (msg) => {
      if (!msg.payload) return;
      try {
        broadcast(JSON.parse(msg.payload) as LiveEvent);
      } catch {
        /* ignore */
      }
    });
    console.log("[ws] listening for live events");
  } catch (err) {
    logError("ws.listener.connect", err);
    setTimeout(() => void startListener(), 5000);
  }
}

export function connectionCount(): number {
  return conns.size;
}
