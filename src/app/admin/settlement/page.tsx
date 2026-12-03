// Settlement and payouts (D3 18; D2 I.10 "View Settlement Page", "Record Payout"): per cook and
// per driver for a period, the all-time balance, the payout form and the payout history.
import type { Metadata } from "next";
import Link from "next/link";
import { pageParam } from "@/components/admin/PageNotice";
import { adminTexts } from "@/components/admin/texts";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import MoneyConfirm from "@/components/admin/MoneyConfirm";
import { Icon } from "@/components/icons";
import { Alert, Chip, Empty, Field, Input, Kpi, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtAmount, round2 } from "@/lib/money";
import { addDays, fmtDate, fmtDateTime, riyadhDateString } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { wallet } from "@/server/services";
import type { SettlementRow } from "@/server/services/wallet";
import { getSettings } from "@/server/settings";
import { adminBadges } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import { recordPayoutAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.settlement")} · ${t("adm.portal")}` };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function SettlementPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/settlement");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const today = riyadhDateString();
  const toP = pageParam(sp.to);
  const fromP = pageParam(sp.from);
  const to = toP && DATE.test(toP) ? toP : today;
  const from = fromP && DATE.test(fromP) && fromP <= to ? fromP : addDays(to, -29);
  const party: "cook" | "driver" = pageParam(sp.party) === "driver" ? "driver" : "cook";
  const pay = pageParam(sp.pay); // "cook:12" | "driver:3"
  const [data, history, settings, badges, platform] = await Promise.all([wallet.settlementRows({ from, to }), wallet.payoutHistory(50), getSettings(), adminBadges(), wallet.platformBalance()]);
  const byBalance = (a: SettlementRow, b: SettlementRow) => b.balance - a.balance;
  const cooks = [...data.cooks].sort(byBalance);
  const drivers = [...data.drivers].sort(byBalance);
  const rows = party === "cook" ? cooks : drivers;
  const dueCooks = round2(cooks.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0));
  const dueDrivers = round2(drivers.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0));
  const paidInPeriod = round2(-[...cooks, ...drivers].reduce((s, r) => s + r.payouts, 0));
  const negatives = [...cooks, ...drivers].filter((r) => r.balance < 0).length;
  const selected = pay && /^(cook|driver):\d+$/.test(pay) ? (() => {
    const [p, id] = pay.split(":");
    return (p === "cook" ? cooks : drivers).find((r) => r.id === Number(id)) ?? null;
  })() : null;
  const texts = adminTexts(t, { payout_done: t("adm.set.payoutDone") });
  const qs = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams({ from, to, party, ...(pay ? { pay } : {}) });
    for (const [k, v] of Object.entries(extra)) if (v === undefined) q.delete(k); else q.set(k, v);
    return `/admin/settlement?${q.toString()}`;
  };
  const freq = settings["payout_frequency"] ?? "weekly";

  return (
    <AdminShell
      admin={admin}
      title={t("adm.nav.settlement")}
      intro={t("adm.set.intro")}
      badges={badges}
      actions={
        <form method="get" className="row glass" style={{ padding: "8px 14px", gap: 8 }}>
          <input type="hidden" name="party" value={party} />
          <Icon name="cal" />
          <label className="sm">{t("adm.from")}</label>
          <input className="in n" type="date" name="from" defaultValue={from} style={{ minHeight: 40, width: "auto" }} />
          <label className="sm">{t("adm.to")}</label>
          <input className="in n" type="date" name="to" defaultValue={to} style={{ minHeight: 40, width: "auto" }} />
          <button type="submit" className="btn sm">
            {t("adm.apply")}
          </button>
        </form>
      }
    >
      <div className="kpi-row">
        <Kpi label={t("adm.set.dueCooks")} value={fmtAmount(dueCooks)} unit={t("common.sar")} />
        <Kpi label={t("adm.set.dueDrivers")} value={fmtAmount(dueDrivers)} unit={t("common.sar")} />
        <Kpi tone="g" label={t("adm.set.paidInPeriod")} value={fmtAmount(paidInPeriod)} unit={t("common.sar")} />
        <div className="kpi" style={{ background: negatives ? "#FBEAEA" : undefined }}>
          <small>{t("adm.set.negatives")}</small>
          <b style={{ color: negatives ? "var(--red)" : undefined }}>
            <span className="n">{negatives}</span>
          </b>
        </div>
      </div>
      <div className="glass" style={{ padding: "14px 18px", marginTop: 16 }} data-report="platform-balance">
        <div className="card-h">
          <b>{t("adm.set.platform")}</b>
          <span className="sp" />
          <span className="xs muted">{t("adm.set.platformNote")}</span>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("adm.set.pCollected")}</th>
                <th>{t("adm.set.pRefunded")}</th>
                <th>{t("adm.set.pPaidOut")}</th>
                <th>{t("adm.set.pHeld")}</th>
                <th>{t("adm.set.pOwedTo")}</th>
                <th>{t("adm.set.pOwedBy")}</th>
                <th>{t("adm.set.pOwn")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="n">{fmtAmount(platform.collected)}</td>
                <td className="n">{fmtAmount(platform.refunded)}</td>
                <td className="n">{fmtAmount(platform.paidOut)}</td>
                <td className="n">
                  <b>{fmtAmount(platform.held)}</b>
                </td>
                <td className="n">{fmtAmount(platform.owedToParties)}</td>
                <td className="n">{fmtAmount(platform.owedByParties)}</td>
                <td>
                  <Money value={platform.own} locale={locale} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p className="sm muted" style={{ margin: "10px 2px 0" }}>
        {t("adm.set.frequency", { value: t(`adm.freq.${freq}`) })} · {t("adm.period")}: {fmtDate(from, locale, { day: "numeric", month: "long" })} – {fmtDate(to, locale, { day: "numeric", month: "long", year: "numeric" })}
      </p>

      <div className="glass" style={{ padding: "14px 18px", marginTop: 16 }}>
        <div className="row" style={{ marginBottom: 6, flexWrap: "wrap" }}>
          <div className="seg" style={{ width: 300 }}>
            <Link className={party === "cook" ? "on" : ""} href={qs({ party: "cook", pay: undefined })}>
              {t("adm.set.cooks")}
            </Link>
            <Link className={party === "driver" ? "on" : ""} href={qs({ party: "driver", pay: undefined })}>
              {t("adm.set.drivers")}
            </Link>
          </div>
          <span className="sp" />
          <span className="xs muted sm">{t("adm.set.balanceNote")}</span>
        </div>
        {rows.length === 0 ? (
          <Empty icon="coins">{t("adm.set.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{party === "cook" ? t("common.cook") : t("common.driver")}</th>
                  <th>{t("adm.set.ordersDone")}</th>
                  <th>{t("adm.set.gross")}</th>
                  <th>{t("adm.set.deductions")}</th>
                  <th>{t("adm.set.cash")}</th>
                  <th>{t("adm.set.comp")}</th>
                  <th>{t("adm.set.payouts")}</th>
                  <th>{t("adm.set.periodNet")}</th>
                  <th>{t("adm.set.balance")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const neg = r.balance < 0;
                  const sel = selected?.party === r.party && selected.id === r.id;
                  return (
                    <tr key={`${r.party}-${r.id}`} className={neg ? "negrow" : sel ? "selrow" : ""} data-party={r.party} data-id={r.id}>
                      <td>
                        <b>{r.name}</b>
                      </td>
                      <td className="n">{r.orders}</td>
                      <td className="n">{fmtAmount(r.gross)}</td>
                      <td className="n">{r.deductions ? `-${fmtAmount(r.deductions)}` : fmtAmount(0)}</td>
                      <td className="n">{fmtAmount(r.cash)}</td>
                      <td className="n">{fmtAmount(round2(r.compensation + r.adjustments))}</td>
                      <td className="n">{fmtAmount(r.payouts)}</td>
                      <td className="n">{fmtAmount(r.periodNet)}</td>
                      <td className={neg ? "neg" : ""}>
                        <Money value={r.balance} locale={locale} />
                      </td>
                      <td className="r">
                        {neg ? (
                          <span className="negbadge">
                            <Icon name="alert" /> {t("adm.set.negative")}
                          </span>
                        ) : (
                          <Link className={`btn sm ${sel ? "g" : ""}`} href={qs({ pay: `${r.party}:${r.id}` })} data-pay={`${r.party}:${r.id}`}>
                            {t("adm.set.recordPayout")}
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1 1 360px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{selected ? t("adm.set.payoutTitle", { name: selected.name }) : t("adm.set.recordPayout")}</b>
          </div>
          {selected ? (
            selected.balance <= 0 ? (
              <Alert tone="am" icon="alert">
                {t("adm.set.noBalance")}
              </Alert>
            ) : (
              <ActionForm action={recordPayoutAction} texts={texts} resetOnSuccess>
                <input type="hidden" name="party" value={selected.party} />
                <input type="hidden" name="id" value={selected.id} />
                <div className="grid2">
                  <Field label={`${t("common.amount")} (${t("common.sar")})`}>
                    <Input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={fmtAmount(selected.balance)} ltr required defaultValue={fmtAmount(selected.balance)} />
                    <FieldErr name="amount" />
                  </Field>
                  <Field label={t("adm.set.reference")}>
                    <Input name="transferReference" ltr required maxLength={100} autoComplete="off" />
                    <FieldErr name="transferReference" />
                  </Field>
                </div>
                <div className="row">
                  <span className="xs muted sm sp">{t("adm.set.payoutNote")}</span>
                  <MoneyConfirm
                    label={t("adm.set.confirmPayout")}
                    confirmLabel={t("adm.set.payoutConfirmBtn")}
                    cancelLabel={t("common.cancel")}
                    title={t("adm.set.payoutSheetTitle")}
                    message={t("adm.set.payoutSheetMsg")}
                    parties={{ "": { name: selected.name, balance: selected.balance } }}
                    mode="payout"
                  />
                </div>
              </ActionForm>
            )
          ) : (
            <p className="sm muted" style={{ margin: 0 }}>
              {t("adm.set.payoutNote")}
            </p>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 360px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.set.history")}</b>
          </div>
          {history.length === 0 ? (
            <Empty icon="coins">{t("adm.set.noHistory")}</Empty>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl" data-testid="payout-history">
                <thead>
                  <tr>
                    <th>{t("common.date")}</th>
                    <th>{t("adm.set.party")}</th>
                    <th>{t("common.amount")}</th>
                    <th>{t("adm.set.reference")}</th>
                    <th>{t("adm.set.admin")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="sm">{fmtDateTime(h.createdAt, locale)}</td>
                      <td>
                        {h.name} {h.party === "driver" ? <Chip tone="bl">{t("adm.kind.driver")}</Chip> : null}
                      </td>
                      <td>
                        <Money value={-h.amount} locale={locale} />
                      </td>
                      <td className="n">{h.transferReference}</td>
                      <td className="sm muted">{h.createdByAdmin ? t("common.admin") : t("adm.kind.system")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
