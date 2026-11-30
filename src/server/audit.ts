// Append-only audit log on the server (D3 3.3 and 4.1): logins and failed logins, approvals,
// suspensions, refunds, wallet adjustments, payouts and setting changes, with the account, the
// time, the IP address and the old and new values. Since the records live in
// the tool table tool_audit_log (outside the ERD), so the web and worker processes share one log
// that survives deploys. Rows are only ever inserted. The error log works the same way
// (tool_error_log) and also prints one line on the console (stdout is kept by Railway).
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { appEnv } from "./env";
import { CLIENT_IP_HEADER } from "./http-guards";

export type AuditActor = { role: "customer" | "cook" | "driver" | "admin" | "system"; id?: number; email?: string };

export interface AuditEvent {
  event: string;
  actor: AuditActor;
  ip?: string | null;
  target?: { type: string; id: number | string };
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
}

export interface AuditRecord extends AuditEvent {
  at: string;
}

/** A value for a JSON column (undefined stays empty; anything else is stored as plain JSON). */
function json(v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (v === undefined || v === null) return Prisma.DbNull;
  try {
    return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
  } catch {
    return String(v);
  }
}

/**
 * Writes one audit record. Never throws. Callers may await it; most do not, so the user's request
 * is not slowed down (the insert finishes in the background of the running process).
 */
export async function audit(e: AuditEvent): Promise<void> {
  try {
    await prisma.toolAuditLog.create({
      data: {
        event: e.event,
        actorRole: e.actor.role,
        actorId: e.actor.id ?? null,
        actorEmail: e.actor.email ?? null,
        ip: e.ip ?? null,
        targetType: e.target?.type ?? null,
        targetId: e.target ? String(e.target.id) : null,
        before: json(e.before),
        after: json(e.after),
        meta: json(e.meta),
      },
    });
  } catch (err) {
    console.error("[audit] write failed", err instanceof Error ? err.message : err, JSON.stringify(e));
  }
}

/**
 * Client IP for audit entries and rate limits. server.ts resolves it from the socket and, behind
 * the trusted proxies only (TRUST_PROXY_HOPS), from X-Forwarded-For, and passes it in a header
 * that a visitor cannot set.
 */
export async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get(CLIENT_IP_HEADER) || null;
  } catch {
    return null;
  }
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Latest records, newest first (administrator page). `event` is a prefix; `q` searches every column. */
export async function readAudit(limit = 200, filter?: { event?: string; q?: string }): Promise<AuditRecord[]> {
  const take = Math.min(Math.max(1, limit), 1000);
  const ev = filter?.event ? `${escapeLike(filter.event)}%` : null;
  const q = filter?.q ? `%${escapeLike(filter.q)}%` : null;
  try {
    const rows = await prisma.$queryRaw<
      { at: Date; event: string; actor_role: string; actor_id: number | null; actor_email: string | null; ip: string | null; target_type: string | null; target_id: string | null; before: unknown; after: unknown; meta: unknown }[]
    >(Prisma.sql`
      SELECT at, event, actor_role, actor_id, actor_email, ip, target_type, target_id, before, after, meta
      FROM tool_audit_log
      WHERE (${ev}::text IS NULL OR event LIKE ${ev}::text)
        AND (${q}::text IS NULL OR concat_ws(' ', event, actor_role, actor_id::text, actor_email, ip, target_type, target_id, before::text, after::text, meta::text) ILIKE ${q}::text)
      ORDER BY at DESC, audit_id DESC
      LIMIT ${take}`);
    return rows.map((r) => ({
      at: r.at.toISOString(),
      event: r.event,
      actor: { role: r.actor_role as AuditActor["role"], id: r.actor_id ?? undefined, email: r.actor_email ?? undefined },
      ip: r.ip,
      target: r.target_type ? { type: r.target_type, id: r.target_id ?? "" } : undefined,
      before: r.before ?? undefined,
      after: r.after ?? undefined,
      meta: (r.meta as Record<string, unknown> | null) ?? undefined,
    }));
  } catch (err) {
    console.error("[audit] read failed", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Logs a server error: one line on the console (a JSON line outside development, the full error
 * in development) and one row in tool_error_log. Never throws, and never logs its own failure
 * through itself (no loop when the database is down).
 */
export function logError(scope: string, err: unknown, extra?: Record<string, unknown>): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? (err.stack ?? null) : null;
  if (appEnv() === "development") console.error(`[${scope}]`, err, extra ?? "");
  else console.error(JSON.stringify({ level: "error", at: new Date().toISOString(), scope, message, stack, ...extra }));
  void prisma.toolErrorLog
    .create({ data: { scope, message: message.slice(0, 4000), stack: stack?.slice(0, 8000) ?? null, extra: json(extra) } })
    .catch((e: unknown) => console.error("[error-log] write failed", e instanceof Error ? e.message : e));
}
