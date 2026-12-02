"use server";
// Follows a Google Maps short share link (maps.app.goo.gl/…, goo.gl/maps/…) to the long link that
// holds the position ("a Google Maps link can be pasted"). Phones share
// places as short links, which carry no coordinates of their own. Only Google hosts are followed,
// a few hops at most, with a short time limit; nothing else is fetched. Requests count against the
// per-minute location limit of the client address (setting rate_limit_location_posts_per_minute).
import { asUrl, isGoogleMapsHost, isShortMapsLink, parseMapsText, type LatLngPoint } from "@/lib/maps-link";
import { ipKey, takeRate } from "@/server/rate-limit";

/** Redirects followed at most (a share link usually needs one or two). */
const MAX_HOPS = 5;
/** Time limit of each request to Google, in milliseconds. */
const HOP_TIMEOUT_MS = 5000;
/** Longest text accepted (a share link is far shorter). */
const MAX_TEXT = 500;

/** Google answers a share link with a redirect only to a browser. */
const BROWSER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
/** Characters of a Google Maps page that are searched for the position. */
const MAX_PAGE = 600_000;

/**
 * The position named inside a Google Maps page: only an exact pin (!3d…!4d…). The centre of the
 * page's preview image is not used: it is the visitor's default view, not the shared place.
 */
function pointInPage(html: string): LatLngPoint | null {
  const pin = html.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  return pin ? parseMapsText(`${pin[1]}, ${pin[2]}`) : null;
}

export type ResolveMapsResult = { ok: true; point: LatLngPoint } | { ok: false; error: "not_a_link" | "no_position" | "rate_limited" | "network" };

export async function resolveMapsLinkAction(text: string): Promise<ResolveMapsResult> {
  if (typeof text !== "string" || text.length > MAX_TEXT) return { ok: false, error: "not_a_link" };
  const first = asUrl(text);
  if (!first || first.protocol !== "https:" || !(isShortMapsLink(first) || isGoogleMapsHost(first.hostname))) return { ok: false, error: "not_a_link" };
  let url: URL = first;
  const rate = await takeRate("location", `maps:${await ipKey()}`);
  if (!rate.ok) return { ok: false, error: "rate_limited" };
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const res: Response = await fetch(url, { method: "GET", redirect: "manual", cache: "no-store", headers: { "User-Agent": BROWSER_AGENT, "Accept-Language": "en" }, signal: AbortSignal.timeout(HOP_TIMEOUT_MS) });
      const location: string | null = res.headers.get("location");
      if (!location) {
        // no further redirect: the page itself names the place (a link to a named place has no
        // coordinates in its address)
        const point = pointInPage((await res.text()).slice(0, MAX_PAGE));
        return point ? { ok: true, point } : { ok: false, error: "no_position" };
      }
      const next: URL = new URL(location, url);
      const point = parseMapsText(next.toString());
      if (point) return { ok: true, point };
      if (next.protocol !== "https:" || !isGoogleMapsHost(next.hostname)) return { ok: false, error: "no_position" };
      url = next;
    }
    return { ok: false, error: "no_position" };
  } catch {
    return { ok: false, error: "network" };
  }
}
