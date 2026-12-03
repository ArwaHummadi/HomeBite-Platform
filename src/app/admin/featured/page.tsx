// Featured placement ads (D2 I.10): list, create by hand, end early.
import type { Metadata } from "next";
import ConfirmAction from "@/components/admin/ConfirmAction";
import { adminTexts } from "@/components/admin/texts";
import FreeAdForm from "@/components/admin/FreeAdForm";
import { Chip, Empty, Money } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDate, fmtDateTime, riyadhDateString } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { featured } from "@/server/services";
import { adminBadges, cookOptions } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import { createFeaturedAction, endFeaturedAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.featured")} · ${t("adm.portal")}` };
}

export default async function FeaturedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/featured");
  const sp = await searchParams;
  const limit = readLimit(sp.limit, PAGE_SIZE.adminList);
  const { t, locale } = await getT(adminMessages);
  const [loaded, cooks, nextStart, badges] = await Promise.all([featured.adminList(limit + 1), cookOptions(), featured.nextFeaturedStartByCook(), adminBadges()]);
  const hasMore = loaded.length > limit;
  const rows = loaded.slice(0, limit);
  const texts = adminTexts(t, { created: t("adm.feat.created"), done: t("adm.feat.ended") });
  const today = riyadhDateString();
  const tone = (s: string) => (s === "active" ? "gr" : s === "pending" ? "ye" : s === "expired" ? "" : "rd") as "gr" | "ye" | "" | "rd";

  return (
    <AdminShell admin={admin} title={t("adm.nav.featured")} intro={t("adm.feat.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "2 1 520px", padding: "14px 18px" }}>
          {rows.length === 0 ? (
            <Empty icon="ads">{t("adm.feat.empty")}</Empty>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("adm.number")}</th>
                    <th>{t("common.cook")}</th>
                    <th>{t("adm.period")}</th>
                    <th>{t("common.amount")}</th>
                    <th>{t("common.status")}</th>
                    <th>{t("adm.ord.payment")}</th>
                    <th>{t("adm.createdAt")}</th>
                    <th className="r">{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f.id}>
                      <td className="n">#{f.id}</td>
                      <td>
                        <b>{f.kitchenName}</b>
                      </td>
                      <td className="sm">
                        {fmtDate(f.startDate, locale, { day: "numeric", month: "short" })} – {fmtDate(f.endDate, locale, { day: "numeric", month: "short", year: "numeric" })}
                      </td>
                      <td>
                        <Money value={f.amount} locale={locale} />
                      </td>
                      <td>
                        <Chip tone={tone(f.status)}>{t(`adm.feat.status.${f.status}`)}</Chip> {f.live ? <Chip tone="dk">{t("adm.feat.live")}</Chip> : null}
                      </td>
                      <td className="sm">
                        <span className="n">#{f.paymentId}</span> · {f.paymentStatus === "paid" ? t("common.paid") : f.paymentStatus === "pending" ? t("common.unpaid") : t(`adm.pay.${f.paymentStatus}`)}
                        {f.freeByAdmin ? (
                          <div>
                            <Chip tone="dk">{t("adm.feat.freeChip")}</Chip>
                          </div>
                        ) : null}
                      </td>
                      <td className="sm muted">{fmtDateTime(f.createdAt, locale)}</td>
                      <td className="r">{f.status === "active" || f.status === "pending" ? <ConfirmAction action={endFeaturedAction} texts={texts} hidden={{ id: f.id }} label={t("adm.feat.end")} confirmLabel={t("adm.feat.endConfirm")} title={t("adm.feat.endTitle")} message={t("adm.feat.endMsg")} reason={{ name: "reason", label: t("common.reason") }} icon="ads" /> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ShowMore shown={rows.length} hasMore={hasMore} pageSize={PAGE_SIZE.adminList} limit={limit} />
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.feat.createTitle")}</b>
          </div>
          <p className="sm muted" style={{ margin: "0 0 10px" }}>
            {t("adm.feat.createIntro")}
          </p>
          <FreeAdForm
            action={createFeaturedAction}
            texts={texts}
            cooks={cooks}
            nextStart={nextStart}
            today={today}
            labels={{
              cook: t("common.cook"),
              choose: t("adm.choose"),
              start: t("adm.feat.start"),
              end: t("adm.feat.endDate"),
              startHint: t("adm.feat.startHint"),
              create: t("adm.feat.create"),
              confirmTitle: t("adm.feat.freeTitle"),
              confirmText: t("adm.feat.freeText"),
              confirm: t("adm.feat.freeConfirm"),
              cancel: t("common.cancel"),
              pending: t("common.loading"),
            }}
          />
        </div>
      </div>
    </AdminShell>
  );
}
