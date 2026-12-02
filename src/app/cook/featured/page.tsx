// Featured placement ads (D2 I.4): current and past subscriptions, the weekly price
// from the settings and the purchase of 1-4 weeks through the payment page.
import type { Metadata } from "next";
import Link from "next/link";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import FeaturedBuy from "@/components/cook/FeaturedBuy";
import { Icon } from "@/components/icons";
import { Chip, Empty, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { diffDays, fmtDate, fmtDateTime } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as featured from "@/server/services/featured";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { cookFormTexts } from "../_shared/texts";
import { buyFeaturedAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.featured")} · ${t("cook.portal")}` };
}

const TONE: Record<string, "" | "gr" | "am" | "ye" | "rd" | "bl"> = { active: "gr", pending: "ye", expired: "", cancelled: "rd" };

export default async function CookFeaturedPage() {
  const cook = await requireApprovedCook("/cook/featured");
  const { t, locale } = await getT(cookMessages);
  const [rows, price, badges, startInfo] = await Promise.all([featured.cookFeatured(cook.id), featured.featuredPrice(1), cookBadges(cook.id), featured.featuredStartFor(cook.id)]);
  const live = rows.find((r) => r.live);
  const pending = rows.filter((r) => r.status === "pending" && r.paymentStatus === "pending");
  return (
    <CookShell cook={cook} title={t("cook.nav.featured")} intro={t("cook.featured.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1 1 360px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("cook.featured.buy")}</b>
            <span className="sp" />
            <Chip tone="gr">
              {t("cook.featured.pricePerWeek")}: <Money value={price.pricePerWeek} locale={locale} className="" />
            </Chip>
          </div>
          <p className="muted sm" style={{ margin: "0 0 12px", lineHeight: 1.7 }}>
            {t("cook.featured.explain")}
          </p>
          {live ? (
            <div className="alert gr mb">
              <Icon name="ads" />
              <span>{t("cook.featured.liveNow", { to: fmtDate(live.endDate, locale) })}</span>
            </div>
          ) : null}
          {cook.accountStatus === "suspended" ? (
            // no new ad while the account is suspended (the server refuses it as well)
            <div className="alert am">
              <span>{t("cook.suspended.noNew")}</span>
            </div>
          ) : (
            <>
              <ActionForm action={buyFeaturedAction} texts={cookFormTexts(t)}>
                <FeaturedBuy pricePerWeek={price.pricePerWeek} start={startInfo.start} runningUntil={startInfo.runningUntil} />
                <FieldErr name="weeks" />
              </ActionForm>
              <div className="xs muted mt">{startInfo.runningUntil ? t("cook.featured.startsAfter", { date: fmtDate(startInfo.start, locale) }) : t("cook.featured.startsToday")}</div>
            </>
          )}
        </div>

        <div className="glass" style={{ flex: "1.4 1 460px", padding: "12px 18px" }}>
          <div className="card-h">
            <b>{t("cook.featured.history")}</b>
            {pending.length ? <Chip tone="ye">{t("cook.featured.pendingCount", { n: pending.length })}</Chip> : null}
          </div>
          {rows.length === 0 ? (
            <Empty icon="ads">{t("cook.featured.empty")}</Empty>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("cook.featured.period")}</th>
                    <th>{t("cook.featured.weeks")}</th>
                    <th>{t("common.amount")}</th>
                    <th>{t("common.status")}</th>
                    <th>{t("cook.featured.createdAt")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const weeks = Math.max(1, Math.round((diffDays(r.startDate, r.endDate) + 1) / 7));
                    return (
                      <tr key={r.id}>
                        <td className="sm">
                          {fmtDate(r.startDate, locale)} – {fmtDate(r.endDate, locale)}
                        </td>
                        <td className="n">{weeks}</td>
                        <td>
                          <Money value={r.amount} locale={locale} />
                        </td>
                        <td>
                          <Chip tone={TONE[r.status] ?? ""}>{r.live ? t("cook.featured.status.live") : t(`cook.featured.status.${r.status}`)}</Chip>
                        </td>
                        <td className="sm">{fmtDateTime(r.createdAt, locale)}</td>
                        <td className="r">
                          {r.status === "pending" && r.paymentId && r.paymentStatus === "pending" ? (
                            <Link className="btn sm" href={`/pay/${r.paymentId}`}>
                              <Icon name="card" /> {t("cook.featured.completePayment")}
                            </Link>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </CookShell>
  );
}
