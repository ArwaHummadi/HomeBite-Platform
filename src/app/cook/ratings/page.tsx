// Ratings received by the kitchen (D2 "View Ratings"): the average and the list with comments.
import type { Metadata } from "next";
import Link from "next/link";
import { Avatar, Empty, Kpi, Stars } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtDateTime } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as ratings from "@/server/services/ratings";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.ratings.title")} · ${t("cook.portal")}` };
}

export default async function CookRatingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const cook = await requireApprovedCook("/cook/ratings");
  const sp = await searchParams;
  const limit = readLimit(sp.limit, PAGE_SIZE.cookRatings);
  const { t, locale } = await getT(cookMessages);
  const [r, badges] = await Promise.all([ratings.cookRatings(cook.id, limit), cookBadges(cook.id)]);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, n: r.rows.filter((x) => x.stars === s).length }));
  return (
    <CookShell cook={cook} title={t("cook.ratings.title")} intro={t("cook.ratings.intro")} badges={badges}>
      <div className="kpi-row mb">
        <div className="kpi g">
          <small>{t("cook.ratings.average")}</small>
          <b>
            <span className="n">{r.count ? r.average.toFixed(1) : "—"}</span>
            <em>/ 5</em>
          </b>
          {r.count ? <Stars value={r.average} /> : null}
        </div>
        <Kpi label={t("cook.ratings.count")} value={r.count} />
        <div className="kpi" style={{ gridColumn: "span 2" }}>
          <small>{t("cook.ratings.distribution")}</small>
          {dist.map((d) => (
            <div key={d.s} className="row" style={{ gap: 8, marginTop: 4 }}>
              <span className="n" style={{ width: 16, fontWeight: 700 }}>
                {d.s}
              </span>
              <div className="sp">
                <div className="hbar" style={{ width: `${r.count ? Math.round((d.n / r.count) * 100) : 0}%`, minWidth: d.n ? 6 : 0 }} />
              </div>
              <span className="n xs muted" style={{ width: 28, textAlign: "end" }}>
                {d.n}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="glass" style={{ padding: "8px 18px" }}>
        {r.rows.length === 0 ? (
          <Empty icon="star">{t("common.noRatings")}</Empty>
        ) : (
          <div className="list" style={{ padding: 0 }}>
            {r.rows.map((x) => (
              <div className="li" key={x.id} style={{ alignItems: "flex-start" }}>
                <Avatar name={x.customerName} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <b>{x.customerName}</b>
                    <Stars value={x.stars} />
                    <span className="xs muted">{fmtDateTime(x.createdAt, locale)}</span>
                    <span className="sp" />
                    <Link className="link xs n" href={`/cook/orders/${x.orderId}`}>
                      {t("common.orderNo", { id: x.orderId })}
                    </Link>
                  </div>
                  {x.comment ? <div className="sm" style={{ marginTop: 4, lineHeight: 1.7 }}>{x.comment}</div> : <div className="xs muted">{t("cook.ratings.noComment")}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
        <ShowMore shown={r.rows.length} total={r.count} pageSize={PAGE_SIZE.cookRatings} limit={limit} />
      </div>
    </CookShell>
  );
}
