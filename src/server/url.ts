// One place for the site's addresses.
//   appUrl(path)        absolute address from APP_URL, for e-mails and payment gateway callbacks only
//   localRedirect(path) a redirect with a relative Location, for every redirect inside the site
//   safeLocalPath(v)    the single check for "return to" values (src/lib/url.ts)
// Never build an address from req.url: behind the custom server it carries the bind address
// (for example http://0.0.0.0:3100), not the address in the visitor's browser.
import { NextResponse } from "next/server";
import { appBaseUrl } from "./env";
import { safeLocalPath } from "@/lib/url";

export { safeLocalPath };

/** Absolute URL of a path of this site, e.g. appUrl("/driver/reset-password/abc"). */
export function appUrl(path = "/"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return p === "/" ? appBaseUrl() : `${appBaseUrl()}${p}`;
}

/**
 * Redirect response with a relative Location header (status 303 by default, so a POST becomes a
 * GET). The path is checked with safeLocalPath; anything else falls back to "/".
 */
export function localRedirect(path: string, status: 301 | 302 | 303 | 307 | 308 = 303): NextResponse {
  return new NextResponse(null, { status, headers: { Location: safeLocalPath(path, "/") } });
}
