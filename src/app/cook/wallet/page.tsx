// Cook wallet (D2 I.8 "View Wallet and Payouts"): the balance (sum of the wallet rows), the history
// with signed amounts and links, the payouts with their transfer references and the payout frequency.
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Chip, Empty, Kpi, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtAmount } from "@/lib/money";
import { fmtDateTime } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import * as wallet from "@/server/services/wallet";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.wallet")} · ${t("cook.portal")}` };
}

export default async function CookWalletPage() {
  const cook = await requireApprovedCook("/cook/wallet");
  const { t, locale } = await getT(cookMessages);
  const [balance, rows, badges, settings] = await Promise.all([wallet.balance("cook", cook.id), wallet.history("cook", cook.id, 200), cookBadges(cook.id), getSettings()]);
  const payouts = rows.filter((r) => r.type === "payout");
  const credits = rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const frequency = settings["payout_frequency"] ?? "weekly";
  return (
    <CookShell cook={cook} title={t("cook.nav.wallet")} intro={t("cook.wallet.intro")} badges={badges}>
      <div className="kpi-row mb">
        <Kpi tone="g" label={t("common.balance")} value={fmtAmount(balance)} unit={t("common.sar")} />
        <Kpi label={t("cook.wallet.totalCredits")} value={fmtAmount(credits)} unit={t("common.sar")} />
        <Kpi label={t("cook.wallet.payoutsCount")} value={payouts.length} />
        <div className="kpi">
          <small>{t("cook.wallet.frequency")}</small>
          <b style={{ fontSize: 22 }}>{t(`cook.wallet.freq.${frequency}`)}</b>
          <small className="muted" style={{ fontWeight: 500 }}>
            {t("cook.wallet.frequencyHint")}
          </small>
        </div>
      </div>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "2 1 520px", padding: "12px 18px" }}>
          <div className="card-h">
            <b>{t("cook.wallet.history")}</b>
          </div>
          {rows.length === 0 ? (
            <Empty icon="wallet">{t("cook.wallet.empty")}</Empty>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("common.date")}</th>
                    <th>{t("cook.wallet.type")}</th>
                    <th>{t("common.details")}</th>
                    <th className="r">{t("common.amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={r.amount < 0 ? "" : ""}>
                      <td className="sm">{fmtDateTime(r.createdAt, locale)}</td>
                      <td>
                        <Chip tone={r.type === "payout" ? "bl" : r.type === "compensation" ? "rd" : r.type === "adjustment" ? "am" : "gr"}>{t(`wallet.${r.type}`)}</Chip>
                      </td>
                      <td className="sm">
                        {r.orderId ? (
                          <Link className="link n" href={`/cook/orders/${r.orderId}`}>
                            {t("common.orderNo", { id: r.orderId })}
                          </Link>
                        ) : r.purchaseId ? (
                          <Link className="link" href="/cook/packages">
                            {t("cook.wallet.purchaseNo", { id: r.purchaseId })}
                          </Link>
                        ) : null}
                        {r.transferReference ? (
                          <span className="muted">
                            {" "}
                            · {t("cook.wallet.transferRef")}: <span className="n">{r.transferReference}</span>
                          </span>
                        ) : null}
                        {!r.orderId && !r.purchaseId && !r.transferReference ? <span className="muted">{r.description}</span> : null}
                        {r.createdByAdmin && r.type === "adjustment" ? <div className="xs muted">{r.description}</div> : null}
                      </td>
                      <td className={`r ${r.amount < 0 ? "neg" : ""}`.trim()}>
                        <span className="n">{r.amount < 0 ? `−${fmtAmount(-r.amount)}` : `+${fmtAmount(r.amount)}`}</span> <small>{t("common.sar")}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "14px 18px" }}>
          <div className="card-h">
            <b>{t("cook.wallet.payouts")}</b>
            <Chip>{payouts.length}</Chip>
          </div>
          {payouts.length === 0 ? (
            <div className="empty">{t("cook.wallet.noPayouts")}</div>
          ) : (
            <div className="list" style={{ padding: 0 }}>
              {payouts.map((p) => (
                <div className="li" key={p.id}>
                  <span className="nic">
                    <Icon name="card" />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>
                      <Money value={-p.amount} locale={locale} />
                    </b>
                    <div className="xs muted">
                      {fmtDateTime(p.createdAt, locale)} · <span className="n">{p.transferReference}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="alert gr mt">
            <Icon name="info" />
            <span>{t("cook.wallet.howItWorks")}</span>
          </div>
        </div>
      </div>
    </CookShell>
  );
}
