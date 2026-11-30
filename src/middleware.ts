// Runs before every page (not for static files or /api):
// - passes the current path to server components (the language switch returns to the same page,
//   and a login redirect keeps the page as its return path);
// - marks the page as not storable: after logout, Back must ask the server again instead of
//   showing a private page from the browser's memory. Pages read the session and the language
//   cookie, so none of them can be shared or cached anyway.
// Authentication is enforced by the pages and actions themselves, not here.
import { NextResponse, type NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set("x-pathname", req.nextUrl.pathname + req.nextUrl.search);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/|img/|files/|api/|ws).*)"],
};
