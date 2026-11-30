// Rules of the back arrow in the phone shell.
//
// The arrow returns to the previous screen with the browser history when that screen is a page of
// the same portal that makes sense to see again (a list, a kitchen, an order). Otherwise it opens a
// fixed parent page (the "fallback"), as the old fixed links did. Pages that are steps of a finished
// flow (login, payment, checkout, a submitted form) are never returned to.
//
// The browser does not tell a page what is behind it in the history, so the shell keeps a short
// trail of the addresses visited in this tab (sessionStorage); these functions update and read it.
import { portalOfPath } from "@/components/nav/portals";

/** How many addresses the trail keeps. */
export const TRAIL_MAX = 30;

/** "/orders/5?tab=x#y" -> "/orders/5" */
export function pathOnly(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** Steps of a flow that the back arrow never opens again. */
const TRANSIENT: RegExp[] = [
  /\/(login|register|forgot-password|logout|pending)$/,
  /\/reset-password(\/|$)/,
  /^\/pay\//,
  /^\/checkout$/,
  /\/rate$/,
  /\/new$/,
  /^\/account\/addresses\/\d+$/,
  /^\/packages\/buy\//,
];

export function isTransientPath(url: string): boolean {
  const p = pathOnly(url);
  return TRANSIENT.some((r) => r.test(p));
}

/** How the address changed: a new page, a history step (Back / Forward) or a replacement. */
export type NavKind = "push" | "pop" | "replace";

/** The trail after the page moved to `url`. */
export function nextTrail(trail: string[], url: string, how: NavKind): string[] {
  if (trail[trail.length - 1] === url) return trail;
  if (how === "replace" && trail.length) return [...trail.slice(0, -1), url];
  if (how === "pop") {
    const i = trail.lastIndexOf(url);
    if (i >= 0) return trail.slice(0, i + 1);
  }
  return [...trail, url].slice(-TRAIL_MAX);
}

/**
 * Where the back arrow goes from `current`: "history" (one step back in the browser history) or the
 * fallback address.
 */
export function backTarget(trail: string[], current: string, fallback: string): "history" | string {
  if (trail.length < 2 || trail[trail.length - 1] !== current) return fallback;
  const prev = trail[trail.length - 2];
  if (prev === current || isTransientPath(prev)) return fallback;
  if (portalOfPath(pathOnly(prev)) !== portalOfPath(pathOnly(current))) return fallback;
  return "history";
}
