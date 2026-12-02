// One wrapper for every /api/testlab/* route handler. In this order:
//   1. production (testing tools off): 404, before anything else is read
//   2. requests that change something must be a same-origin JSON POST/DELETE (no cross-site forms)
//   3. the lab must be unlocked (labAccess), unless the route is the unlock route itself
//   4. the handler runs; service errors come back as { ok:false, error:<code> } with a 4xx status
// Answers are never cached. A route file only exports handlers made by labRoute, which a unit
// test checks for every route under src/app/api/testlab.
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { appBaseUrl, testingToolsEnabled } from "@/server/env";
import { originAllowed } from "@/server/http-guards";
import { logError } from "@/server/audit";
import { isServiceError } from "@/server/services/errors";
import { accessStatus } from "./access";
import { labAccess } from "./guard";
import { LabError } from "./errors";

export { LabError };

const NO_STORE = { "Cache-Control": "no-store" };

export function labJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function notFound(): NextResponse {
  return new NextResponse("Not Found", { status: 404, headers: { ...NO_STORE, "Content-Type": "text/plain" } });
}

/** A request that changes something must come from a page of this site. */
function sameOrigin(req: NextRequest): boolean {
  return originAllowed(req.headers.get("origin") ?? undefined, [req.headers.get("x-forwarded-host") ?? undefined, req.headers.get("host") ?? undefined], appBaseUrl());
}

export interface LabRequest<P> {
  req: NextRequest;
  params: P;
  /** the parsed JSON body of a POST or DELETE (undefined for GET) */
  body: unknown;
}

type Handler<P> = (r: LabRequest<P>) => Promise<Record<string, unknown>>;

/**
 * Builds a guarded route handler. `allowLocked` is only for the unlock route (it must work while
 * the lab is locked; it still answers 404 in production).
 */
export function labRoute<P extends Record<string, string> = Record<string, never>>(handler: Handler<P>, opts: { allowLocked?: boolean } = {}) {
  return async function labHandler(req: NextRequest, ctx: { params: Promise<P> }): Promise<NextResponse> {
    if (!testingToolsEnabled()) return notFound();
    const mutating = req.method !== "GET" && req.method !== "HEAD";
    if (mutating) {
      if (!sameOrigin(req)) return labJson({ ok: false, error: "cross_origin" }, 403);
      if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return labJson({ ok: false, error: "json_required" }, 415);
    }
    if (!opts.allowLocked) {
      const access = await labAccess();
      if (access === "not_found") return notFound();
      if (access !== "open") return labJson({ ok: false, error: access }, accessStatus(access));
    }
    let body: unknown = undefined;
    if (mutating) body = await req.json().catch(() => undefined);
    try {
      const params = ((await ctx?.params) ?? {}) as P;
      const out = await handler({ req, params, body });
      return labJson({ ok: true, ...out });
    } catch (err) {
      if (err instanceof LabError) return labJson({ ok: false, error: err.code, detail: err.detail }, err.status);
      if (isServiceError(err)) return labJson({ ok: false, error: err.code, detail: err.detail }, err.code === "not_found" ? 404 : 409);
      if (err instanceof ZodError) return labJson({ ok: false, error: "validation", detail: { issues: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) } }, 400);
      logError("testlab.route", err, { path: req.nextUrl.pathname });
      // a developer tool in development/test only: the message helps, the stack stays in the log
      return labJson({ ok: false, error: "server_error", detail: { message: err instanceof Error ? err.message : String(err) } }, 500);
    }
  };
}

/** Parses a JSON body with a zod schema (a failure answers 400 with the issues). */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  return schema.parse(body ?? {});
}

/** A positive whole number from a path segment, else 404. */
export function idParam(v: string | undefined): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new LabError("not_found", 404);
  return n;
}
