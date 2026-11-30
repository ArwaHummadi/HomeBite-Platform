// One-time notice carried across a redirect. A Server Action that redirects cannot
// return a message, so it sets the short-lived cookie hb_notice (src/server/notice.ts); the portal's
// <NoticeProvider> reads it once after the navigation, shows the toast and deletes the cookie.
// The cookie holds an i18n key (looked up in the portal's messages), never a ready text.

export const NOTICE_COOKIE = "hb_notice";
/** Seconds the cookie lives if no page reads it (e.g. the browser was closed during the redirect). */
export const NOTICE_COOKIE_SECONDS = 60;

export type NoticeTone = "ok" | "error";

export interface FlashNotice {
  /** i18n key of the message, e.g. "cust.addr.saved" */
  key: string;
  vars?: Record<string, string | number>;
  tone?: NoticeTone;
}

/** Cookie value (JSON). Next.js URI-encodes cookie values itself when it sets them. */
export function encodeNotice(n: FlashNotice): string {
  return JSON.stringify({ k: n.key, v: n.vars, t: n.tone });
}

/**
 * Reads the raw value of `document.cookie` back (URI-encoded JSON); anything malformed gives null.
 * Keys are limited to i18n key characters.
 */
export function decodeNotice(raw: string | null | undefined): FlashNotice | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(decodeURIComponent(raw)) as { k?: unknown; v?: unknown; t?: unknown };
    if (typeof o.k !== "string" || !/^[\w.-]{1,120}$/.test(o.k)) return null;
    const vars: Record<string, string | number> = {};
    if (o.v && typeof o.v === "object") {
      for (const [k, v] of Object.entries(o.v as Record<string, unknown>)) if (typeof v === "string" || typeof v === "number") vars[k] = v;
    }
    return { key: o.k, vars: Object.keys(vars).length ? vars : undefined, tone: o.t === "error" ? "error" : "ok" };
  } catch {
    return null;
  }
}

/** Value of one cookie in a `document.cookie` string. */
export function cookieValue(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
