// Audit log (D3 3.3 / 4.1): the append-only log (tool table tool_audit_log) read newest first, with
// an event filter and a free-text search.
import type { Metadata } from "next";
import Link from "next/link";
import { pageParam } from "@/components/admin/PageNotice";
import { Icon } from "@/components/icons";
import { Chip, Empty } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDateTime } from "@/lib/time";
import { readAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { adminBadges } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.audit")} · ${t("adm.portal")}` };
}

const EVENT_GROUPS = ["auth", "account", "refund", "wallet", "settings", "featured", "city"] as const;

function show(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 140 ? `${s.slice(0, 140)}…` : s;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/audit");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const eventP = pageParam(sp.event) ?? "";
  const event = EVENT_GROUPS.includes(eventP as (typeof EVENT_GROUPS)[number]) ? `${eventP}.` : eventP.replace(/[^a-z._]/g, "").slice(0, 40);
  const q = (pageParam(sp.q) ?? "").slice(0, 100);
  const limit = readLimit(sp.limit, PAGE_SIZE.adminList);
  const loaded = await readAudit(limit + 1, { event: event || undefined, q: q || undefined });
  const hasMore = loaded.length > limit;
  const records = loaded.slice(0, limit);
  const badges = await adminBadges();

  return (
    <AdminShell admin={admin} title={t("adm.nav.audit")} intro={t("adm.audit.intro")} badges={badges}>
      <form method="get" className="filters glass" style={{ padding: "12px 16px" }}>
        <Chip tone="dk" icon="lock">
          {t("adm.audit.appendOnly")}
        </Chip>
        <div className="pill-row">
          <Link className={`pill ${!eventP ? "on" : ""}`} href={`/admin/audit?q=${encodeURIComponent(q)}`}>
            {t("common.all")}
          </Link>
          {EVENT_GROUPS.map((g) => (
            <Link key={g} className={`pill ${eventP === g ? "on" : ""}`} href={`/admin/audit?event=${g}&q=${encodeURIComponent(q)}`}>
              {t(`adm.audit.group.${g}`)}
            </Link>
          ))}
        </div>
        {eventP ? <input type="hidden" name="event" value={eventP} /> : null}
        <div className="row" style={{ gap: 8, flex: "1 1 240px" }}>
          <Icon name="search" />
          <input className="in" type="search" name="q" defaultValue={q} placeholder={t("adm.audit.q")} style={{ flex: 1 }} />
        </div>
        <button type="submit" className="btn sm">
          {t("common.search")}
        </button>
        <span className="sm muted">{t("adm.audit.limit", { n: records.length })}</span>
      </form>
      <div className="glass" style={{ padding: "14px 18px" }}>
        {records.length === 0 ? (
          <Empty icon="file">{t("adm.audit.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl" style={{ fontSize: 13.5 }}>
              <thead>
                <tr>
                  <th>{t("adm.audit.when")}</th>
                  <th>{t("adm.audit.event")}</th>
                  <th>{t("adm.audit.actor")}</th>
                  <th>{t("adm.audit.target")}</th>
                  <th>{t("adm.audit.change")}</th>
                  <th>{t("adm.audit.ip")}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={`${r.at}-${i}`}>
                    <td className="sm" style={{ whiteSpace: "nowrap" }}>
                      {fmtDateTime(r.at, locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" })}
                    </td>
                    <td>
                      <code className="n">{r.event}</code>
                    </td>
                    <td>
                      {t(`adm.kind.${r.actor.role}`)}
                      {r.actor.id ? <span className="n"> #{r.actor.id}</span> : null}
                      {r.actor.email ? <div className="sm muted n">{r.actor.email}</div> : null}
                    </td>
                    <td className="n">{r.target ? `${r.target.type} #${r.target.id}` : "—"}</td>
                    <td style={{ maxWidth: 420 }}>
                      {r.before !== undefined || r.after !== undefined ? (
                        <span className="n" style={{ wordBreak: "break-word" }} title={`${show(r.before)} → ${show(r.after)}`}>
                          {r.before !== undefined ? <span className="muted">{show(r.before)}</span> : null}
                          {r.before !== undefined && r.after !== undefined ? " → " : ""}
                          {r.after !== undefined ? show(r.after) : null}
                        </span>
                      ) : r.meta ? (
                        <span className="muted n">{show(r.meta)}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="n sm muted">{r.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ShowMore shown={records.length} hasMore={hasMore} pageSize={PAGE_SIZE.adminList} limit={limit} params={{ event: eventP || undefined, q: q || undefined }} />
      </div>
    </AdminShell>
  );
}
