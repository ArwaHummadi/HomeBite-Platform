// Driver wallet (D2 I.8, use case "View Wallet and Payouts"): the balance is the sum of the wallet
// rows; the history lists credits, cash shares, payouts (with transfer reference) and adjustments.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import { Icon } from "@/components/icons";
import { Empty } from "@/components/ui";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtAmount } from "@/lib/money";
import { fmtDateTime } from "@/lib/time";
import { getSettings } from "@/server/settings";
import { wallet } from "@/server/services";
import { driverPage } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.tab.wallet")} · ${t("drv.portal")}` };
}

const ICONS: Record<string, string> = { delivery_credit: "car", cash_share: "cash", payout: "coins", adjustment: "edit", compensation: "refund", order_credit: "receipt", package_credit: "box" };

export default async function DriverWalletPage() {
  const { driver, t, locale, tabs } = await driverPage("/driver/wallet");
  const [balance, history, settings] = await Promise.all([wallet.balance("driver", driver.id), wallet.history("driver", driver.id, 100), getSettings()]);
  const freq = settings.payout_frequency;
  const freqLabel = ["weekly", "biweekly", "monthly"].includes(freq) ? t(`drv.wallet.freq.${freq}`) : freq;
  const payouts = history.filter((r) => r.type === "payout");

  return (
    <PhoneShell title={t("drv.tab.wallet")} tabs={tabs}>
      {/* wide screen: the balance and counters beside the history */}
      <div className="dk2 side-first">
      <div className="dk-side sticky">
      <div className="kpi g" data-test="wallet-balance">
        <small>{t("common.balance")}</small>
        <b>
          <span className="n">{fmtAmount(balance)}</span>
          <em>{t("common.sar")}</em>
        </b>
        <div className="xs" style={{ marginTop: 4 }}>
          {t("drv.wallet.payoutEvery", { freq: freqLabel })}
        </div>
      </div>
      <div className="grid2" style={{ gap: 10, marginTop: 10 }}>
        <div className="kpi">
          <small>{t("drv.wallet.payouts")}</small>
          <b>
            <span className="n">{payouts.length}</span>
          </b>
          <div className="xs muted">{payouts[0] ? fmtDateTime(payouts[0].createdAt, locale) : t("common.none")}</div>
        </div>
        <Link href="/driver/history" className="kpi" style={{ textDecoration: "none" }}>
          <small>{t("drv.history.title")}</small>
          <b style={{ fontSize: 18, marginTop: 6 }}>
            <Icon name="list" /> {t("common.view")}
          </b>
        </Link>
      </div>

      </div>

      <div className="dk-main">
      <div className="sec">{t("drv.wallet.history")}</div>
      {history.length === 0 ? <Empty icon="wallet">{t("drv.wallet.empty")}</Empty> : null}
      {history.length ? (
        <div className="glass list" data-test="wallet-history">
          {history.map((r) => (
            <div key={r.id} className="li">
              <span className="nic">
                <Icon name={ICONS[r.type] ?? "wallet"} />
              </span>
              <div className="sp" style={{ minWidth: 0 }}>
                <b className="sm">{t(`wallet.${r.type}`)}</b>
                <div className="xs muted">
                  {r.orderId ? (
                    <Link className="link" href={`/driver/orders/${r.orderId}`}>
                      {t("common.orderNo", { id: r.orderId })}
                    </Link>
                  ) : (
                    r.description
                  )}
                  {r.transferReference ? (
                    <>
                      {" · "}
                      {t("drv.wallet.ref")}: <span className="n">{r.transferReference}</span>
                    </>
                  ) : null}
                  {" · "}
                  {fmtDateTime(r.createdAt, locale)}
                </div>
              </div>
              <b className={`n ${r.amount < 0 ? "neg" : ""}`.trim()}>
                {r.amount > 0 ? "+" : ""}
                {fmtAmount(r.amount)}
              </b>
            </div>
          ))}
        </div>
      ) : null}
      <div className="xs muted" style={{ margin: "10px 2px 0" }}>
        {t("drv.wallet.note")}
      </div>
      </div>
      </div>
    </PhoneShell>
  );
}
