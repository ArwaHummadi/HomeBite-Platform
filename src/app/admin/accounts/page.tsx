// Accounts (D2 I.10 "Suspend or Reactivate Account"): search across customers, cooks and drivers.
import type { Metadata } from "next";
import Link from "next/link";
import ConfirmAction from "@/components/admin/ConfirmAction";
import { pageParam } from "@/components/admin/PageNotice";
import { adminTexts } from "@/components/admin/texts";
import { Icon } from "@/components/icons";
import { Chip, Empty } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { accounts } from "@/server/services";
import type { AccountKind } from "@/server/services/accounts";
import { adminBadges } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import { setStatusAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.accounts")} · ${t("adm.portal")}` };
}

const KINDS: AccountKind[] = ["customer", "cook", "driver"];
const DAY = { day: "numeric", month: "long", year: "numeric" } as const;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/accounts");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const q = (pageParam(sp.q) ?? "").slice(0, 100);
  const kindP = pageParam(sp.kind);
  const kind = KINDS.includes(kindP as AccountKind) ? (kindP as AccountKind) : undefined;
  const limit = readLimit(sp.limit, PAGE_SIZE.adminList);
  const [found, badges] = await Promise.all([accounts.searchAccounts(q, kind, limit + 1), adminBadges()]);
  // one more than shown per account type tells whether «عرض المزيد» is needed
  const seen: Record<string, number> = {};
  let hasMore = false;
  const rows = found.filter((r) => {
    seen[r.kind] = (seen[r.kind] ?? 0) + 1;
    if (seen[r.kind] > limit) hasMore = true;
    return seen[r.kind] <= limit;
  });
  const texts = adminTexts(t, { done: t("adm.acc.statusChanged") });
  const ordersHref = (r: (typeof rows)[number]) => `/admin/orders?${r.kind === "customer" ? "customerId" : r.kind === "cook" ? "cookId" : "driverId"}=${r.id}`;

  return (
    <AdminShell admin={admin} title={t("adm.nav.accounts")} intro={t("adm.acc.intro")} badges={badges}>
      <form method="get" className="filters glass" style={{ padding: "12px 16px" }}>
        <div className="row" style={{ flex: "1 1 320px", gap: 8 }}>
          <Icon name="search" />
          <input className="in" type="search" name="q" defaultValue={q} placeholder={t("adm.acc.search")} style={{ flex: 1 }} />
        </div>
        <div className="pill-row">
          <Link className={`pill ${!kind ? "on" : ""}`} href={`/admin/accounts?q=${encodeURIComponent(q)}`}>
            {t("common.all")}
          </Link>
          {KINDS.map((k) => (
            <Link key={k} className={`pill ${kind === k ? "on" : ""}`} href={`/admin/accounts?q=${encodeURIComponent(q)}&kind=${k}`}>
              {t(`adm.kind.${k}`)}
            </Link>
          ))}
        </div>
        {kind ? <input type="hidden" name="kind" value={kind} /> : null}
        <button type="submit" className="btn sm">
          {t("common.search")}
        </button>
        <Chip>{t("adm.acc.count", { n: rows.length })}</Chip>
      </form>
      <div className="glass" style={{ padding: "14px 18px" }}>
        {rows.length === 0 ? (
          <Empty icon="users">{t("adm.acc.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("adm.type")}</th>
                  <th>{t("common.name")}</th>
                  <th>{t("common.email")}</th>
                  <th>{t("common.phone")}</th>
                  <th>{t("adm.acc.extra")}</th>
                  <th>{t("common.status")}</th>
                  <th>{t("adm.acc.approval")}</th>
                  <th>{t("adm.createdAt")}</th>
                  <th className="r">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.kind}-${r.id}`} data-kind={r.kind} data-id={r.id}>
                    <td>
                      <Chip tone={r.kind === "cook" ? "ye" : r.kind === "driver" ? "bl" : ""}>{t(`adm.kind.${r.kind}`)}</Chip>
                    </td>
                    <td>
                      <b>{r.fullName}</b> <span className="muted sm n">#{r.id}</span>
                    </td>
                    <td className="n">{r.email}</td>
                    <td className="n">{r.phone}</td>
                    <td>{r.extra ?? "—"}</td>
                    <td>
                      <Chip tone={r.accountStatus === "active" ? "gr" : "rd"}>{t(`account.${r.accountStatus}`)}</Chip>
                      {r.kind === "cook" && r.accountStatus === "suspended" && r.servesUntil ? <div className="xs muted">{t("adm.acc.servesUntil", { date: fmtDate(r.servesUntil, locale, DAY) })}</div> : null}
                    </td>
                    <td>{r.approvalStatus ? <Chip tone={r.approvalStatus === "approved" ? "gr" : r.approvalStatus === "pending" ? "ye" : "rd"}>{t(`approval.${r.approvalStatus}`)}</Chip> : "—"}</td>
                    <td className="sm muted">{fmtDateTime(r.createdAt, locale)}</td>
                    <td className="r">
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        <Link className="btn l sm" href={ordersHref(r)}>
                          <Icon name="receipt" /> {t("adm.acc.orders")}
                        </Link>
                        {/* The vehicle is locked for the driver after approval; the admin edits it */}
                        {r.kind === "driver" ? (
                          <Link className="btn l sm" href={`/admin/drivers/${r.id}/vehicle`}>
                            <Icon name="car" /> {t("adm.veh.edit")}
                          </Link>
                        ) : null}
                        {r.accountStatus === "active" ? (
                          <ConfirmAction action={setStatusAction} texts={texts} hidden={{ kind: r.kind, id: r.id, status: "suspended" }} label={t("adm.acc.suspend")} confirmLabel={t("adm.acc.suspendConfirm")} title={t("adm.acc.suspendTitle")} message={`${r.fullName} · ${t("adm.acc.suspendMsg")}${r.kind === "cook" ? ` ${r.servesUntil ? t("adm.acc.suspendGrace", { date: fmtDate(r.servesUntil, locale, DAY) }) : t("adm.acc.suspendNow")}` : ""}`} reason={{ name: "reason", label: t("adm.acc.reasonLabel") }} icon="pause" />
                        ) : (
                          <ConfirmAction action={setStatusAction} texts={texts} hidden={{ kind: r.kind, id: r.id, status: "active" }} label={t("adm.acc.reactivate")} confirmLabel={t("adm.acc.reactivateConfirm")} title={t("adm.acc.reactivateTitle")} message={`${r.fullName} · ${t("adm.acc.reactivateMsg")}`} className="btn g sm" confirmClassName="btn g w" icon="checkc" />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ShowMore shown={rows.length} hasMore={hasMore} pageSize={PAGE_SIZE.adminList} limit={limit} params={{ q: q || undefined, kind }} />
      </div>
    </AdminShell>
  );
}
