// Checks on incoming requests made by the custom server. Pure functions,
// covered by unit tests.
//   resolveClientIp  the visitor's address: forwarded headers are trusted only from known proxies
//   originAllowed    the WebSocket handshake must come from a page of this site

/** Name of the request header in which server.ts passes the resolved client address to Next.js. */
export const CLIENT_IP_HEADER = "x-hb-client-ip";

/**
 * Number of trusted proxies in front of the app (TRUST_PROXY_HOPS). Not set: 1 on Railway, whose
 * edge proxy is always in front of the container (otherwise every visitor would share the proxy's
 * address and the per-address rate limits would apply to everyone at once); 0 anywhere else.
 */
export function trustedProxyHops(env: Record<string, string | undefined> = process.env): number {
  const raw = (env.TRUST_PROXY_HOPS ?? "").trim();
  if (!raw) return env.RAILWAY_ENVIRONMENT || env.RAILWAY_PUBLIC_DOMAIN ? 1 : 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 9 ? n : 0;
}

/** Keeps only characters of an IPv4 or IPv6 address and turns "::ffff:1.2.3.4" into "1.2.3.4". */
export function normalizeIp(v: string | null | undefined): string | null {
  if (!v) return null;
  let s = v.trim();
  if (s.startsWith("[") && s.includes("]")) s = s.slice(1, s.indexOf("]")); // [v6]:port
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(":")); // v4:port
  if (s.toLowerCase().startsWith("::ffff:") && s.includes(".")) s = s.slice(7);
  if (!s || s.length > 64 || !/^[0-9a-fA-F:.]+$/.test(s)) return null;
  return s;
}

/**
 * The client address of a request.
 * - With no trusted proxy (hops = 0), the socket address; X-Forwarded-For is ignored because any
 *   client can write it.
 * - With N trusted proxies, each proxy appends the address it saw to X-Forwarded-For, so the
 *   client is the N-th entry from the right. Entries further left were written by the client.
 */
export function resolveClientIp(forwardedFor: string | string[] | undefined, socketAddress: string | undefined, hops: number): string | null {
  const socket = normalizeIp(socketAddress);
  if (hops <= 0) return socket;
  const raw = Array.isArray(forwardedFor) ? forwardedFor.join(",") : (forwardedFor ?? "");
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.length) return socket;
  const pick = list.length >= hops ? list[list.length - hops] : list[0];
  return normalizeIp(pick) ?? socket;
}

/**
 * Cross-site WebSocket protection: the browser always sends Origin on the handshake. It must be
 * this site, either the public address (APP_URL) or the host the browser connected to (the Host
 * header, or X-Forwarded-Host behind a proxy). A missing Origin is refused.
 */
export function originAllowed(origin: string | undefined, hosts: (string | string[] | undefined)[], appBase: string): boolean {
  if (!origin) return false;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  if (o.protocol !== "http:" && o.protocol !== "https:") return false;
  try {
    if (o.origin === new URL(appBase).origin) return true;
  } catch {
    /* invalid APP_URL: only the host check below remains */
  }
  const host = o.host.toLowerCase();
  for (const h of hosts) {
    const values = Array.isArray(h) ? h : (h ?? "").split(",");
    for (const v of values) if (v.trim().toLowerCase() === host) return true;
  }
  return false;
}
