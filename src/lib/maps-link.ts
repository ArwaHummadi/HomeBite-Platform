// Reading a position out of what a customer pastes: a Google Maps link
// in its usual shapes, or typed coordinates. Short share links (maps.app.goo.gl) carry no position;
// the server follows them to the long link first (src/components/location-actions.ts).

export interface LatLngPoint {
  lat: number;
  lng: number;
}

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";

function valid(lat: number, lng: number): LatLngPoint | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/**
 * Coordinates in a pasted text. The exact place of a shared pin (!3d…!4d…) wins over the map centre
 * (@lat,lng); then the query parameters (q, ll, query, destination, daddr, center), the /search/ or
 * /place/ path, and finally plain "lat, lng". Null when nothing usable is found.
 */
export function parseMapsText(text: string): LatLngPoint | null {
  const raw = text.trim();
  if (!raw) return null;
  let s = raw;
  try {
    s = decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    /* keep the raw text */
  }
  const pin = s.match(new RegExp(`!3d${NUM}!4d${NUM}`));
  if (pin) return valid(Number(pin[1]), Number(pin[2]));
  const at = s.match(new RegExp(`@${NUM},\\s*${NUM}`));
  if (at) return valid(Number(at[1]), Number(at[2]));
  const param = s.match(new RegExp(`[?&](?:q|ll|sll|query|destination|daddr|center)=(?:loc:)?\\s*${NUM}\\s*,\\s*${NUM}`));
  if (param) return valid(Number(param[1]), Number(param[2]));
  const path = s.match(new RegExp(`/(?:search|place|dir)/${NUM}\\s*,\\s*${NUM}`));
  if (path) return valid(Number(path[1]), Number(path[2]));
  const plain = s.match(new RegExp(`^${NUM}\\s*[,\\s]\\s*${NUM}$`));
  if (plain) return valid(Number(plain[1]), Number(plain[2]));
  return null;
}

/** The pasted text as an http(s) URL, or null. */
export function asUrl(text: string): URL | null {
  const s = text.trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/** A Google short share link that must be followed to find the position (maps.app.goo.gl, goo.gl/maps). */
export function isShortMapsLink(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host === "maps.app.goo.gl" || (host === "goo.gl" && url.pathname.startsWith("/maps"));
}

/** Hosts a short link may lead to: Google itself (any country domain) or its short-link hosts. */
export function isGoogleMapsHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "maps.app.goo.gl" || h === "goo.gl" || /^(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(h);
}

/** Link that opens a point in Google Maps (the same form is stored in ADDRESS.maps_link). */
export function mapsLinkOf(p: LatLngPoint): string {
  return `https://www.google.com/maps?q=${p.lat},${p.lng}`;
}
