// Server-rendered pieces of an order for the administrator: the row head (.ord cells), the
// expanded detail (.odet content) and the status chip. Shared by /admin/orders, /admin/orders/[id]
// and the dashboard. Everything here is already role-filtered by orders.toOrderView("admin").
import Link from "next/link";
import { refundFailureText } from "@/components/admin/refundText";
import { Chip, Money } from "@/components/ui";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import type { TFunction } from "@/i18n/config";
import type { Locale } from "@/i18n/config";
import { fmtAmount } from "@/lib/money";
import { fmtDate, fmtDateTime, fmtHhmm, fmtTime } from "@/lib/time";
import type { OrderView } from "@/server/services/orders";
import type { RefundRow } from "@/server/services/refunds";

export function StatusChip({ status, t }: { status: string; t: TFunction }) {
  const tone = (STATUS_CHIP[status as OrderStatusKey] ?? "") as "" | "gr" | "am" | "ye" | "rd" | "bl";
  return <Chip tone={tone}>{t(`status.${status}`)}</Chip>;
}

export function TypeChip({ o, t }: { o: OrderView; t: TFunction }) {
  if (o.orderType === "package") return <Chip tone="bl">{t("adm.ord.typePackage")}</Chip>;
  return <Chip tone={o.orderType === "instant" ? "" : "am"}>{t(o.orderType === "instant" ? "common.instant" : "common.scheduled")}</Chip>;
}

export function RefundChip({ status, t }: { status: RefundRow["status"]; t: TFunction }) {
  const tone = status === "succeeded" ? "gr" : status === "failed" ? "rd" : "ye";
  return <Chip tone={tone}>{t(`adm.ref.status.${status}`)}</Chip>;
}

/** Column header of an order list (same cell classes as OrderHead). */
export function OrderHeader({ t }: { t: TFunction }) {
  return (
    <>
      <span className="c1">{t("common.order")}</span>
      <span className="c2">{t("common.time")}</span>
      <span className="c4">
        {t("common.customer")} · {t("common.cook")}
      </span>
      <span className="c3">{t("adm.type")}</span>
      <span className="c5">{t("common.status")}</span>
      <span className="c6">{t("common.total")}</span>
    </>
  );
}

export function OrderHead({ o, t, locale }: { o: OrderView; t: TFunction; locale: Locale }) {
  return (
    <>
      <b className="c1 n">#{o.id}</b>
      <span className="c2 sm muted">
        {fmtTime(o.placedAt, locale)} · {fmtDate(o.placedAt, locale, { day: "numeric", month: "short" })}
      </span>
      <span className="c4" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        <b>{o.customer.fullName}</b> <span className="muted">· {o.cook.kitchenName}</span>
        {o.driver ? <span className="muted sm"> · {o.driver.fullName}</span> : null}
      </span>
      <span className="c3">
        <TypeChip o={o} t={t} />
      </span>
      <span className="c5">
        {o.paymentPending ? <Chip tone="ye">{t("status.awaitingPayment")}</Chip> : <StatusChip status={o.status} t={t} />}
        {o.awaitingDriver ? (
          <>
            {" "}
            <Chip tone="am">{t("status.awaitingDriver")}</Chip>
          </>
        ) : null}
      </span>
      <span className="c6">{o.orderType === "package" ? <span className="muted sm">{o.purchase ? t("adm.ord.fromPackageNo", { id: o.purchase.id }) : t("adm.ord.fromPackage")}</span> : <Money value={o.totalAmount} locale={locale} />}</span>
    </>
  );
}

function Cell({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div>
      <small>{label}</small>
      <b>{children}</b>
      {sub ? <span>{sub}</span> : null}
    </div>
  );
}

function Step({ label, at, locale }: { label: string; at: Date | null; locale: Locale }) {
  return (
    <div>
      <small>{label}</small>
      <b style={{ color: at ? undefined : "#B3BAB4" }}>{at ? fmtDateTime(at, locale) : "—"}</b>
    </div>
  );
}

export function OrderDetail({ o, refunds, t, locale, full = false }: { o: OrderView; refunds: RefundRow[]; t: TFunction; locale: Locale; full?: boolean }) {
  const city = (c: { ar: string; en: string }) => c[locale];
  const pay = o.payment;
  // the meal value stored on a package order is a consumption value: nobody paid it, and the
  // commission of a package is taken on the purchase, not on its orders
  const isPackage = o.orderType === "package";
  return (
    <div>
      <div className="og">
        <Cell label={t("common.customer")} sub={o.customer.phone ? <span className="n">{o.customer.phone}</span> : null}>
          {o.customer.fullName}
        </Cell>
        <Cell label={t("common.cook")} sub={`${o.cook.district} · ${city(o.cook.cityName)}`}>
          {o.cook.kitchenName}
        </Cell>
        <Cell label={t("common.driver")} sub={o.driver ? <span className="n">{[o.driver.phone, o.driver.plateNumber].filter(Boolean).join(" · ")}</span> : o.fulfillmentType === "pickup" ? t("adm.ord.customerPickup") : o.awaitingDriver ? t("status.awaitingDriver") : null}>
          {o.driver ? o.driver.fullName : <span className="muted">{t("adm.ord.noDriver")}</span>}
        </Cell>
        <Cell
          label={t("common.address")}
          sub={
            o.address ? (
              <>
                {o.address.streetDetails}{" "}
                <a className="link" href={o.address.mapsLink} target="_blank" rel="noopener noreferrer">
                  {t("common.openInMaps")}
                </a>
              </>
            ) : null
          }
        >
          {o.address ? `${o.address.label} · ${o.address.district} · ${city(o.address.cityName)}` : <span className="muted">{t("common.pickup")}</span>}
        </Cell>
      </div>
      <div className="row" style={{ alignItems: "flex-start", gap: 18, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 320px" }}>
          <div className="sec">{t("adm.ord.items")}</div>
          <div className="tbl-wrap">
          <table className="tbl">
            <tbody>
              {isPackage ? (
                <tr>
                  <td colSpan={3} className="muted sm" style={{ textAlign: "end" }}>
                    {t("adm.ord.consumptionValue")}
                  </td>
                </tr>
              ) : null}
              {o.items.map((it) => (
                <tr key={it.id}>
                  <td>
                    <span className="muted n">#{it.id}</span> {it.name}
                  </td>
                  <td className="n">× {it.quantity}</td>
                  <td className="r">
                    <Money value={it.lineTotal} locale={locale} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {o.customerNotes ? (
            <p className="sm" style={{ margin: "8px 0 0" }}>
              <b>{t("adm.ord.notes")}:</b> {o.customerNotes}
            </p>
          ) : null}
        </div>
        <div style={{ flex: "1 1 280px" }}>
          <div className="sec">{t("adm.ord.amounts")}</div>
          <div className="tbl-wrap">
          <table className="tbl">
            <tbody>
              <tr>
                <td>{isPackage ? t("adm.ord.consumptionValue") : t("common.subtotal")}</td>
                <td className="r">
                  <Money value={o.subtotal} locale={locale} />
                </td>
              </tr>
              <tr>
                <td>
                  {t("common.deliveryFee")}
                  {o.distanceKm !== null ? (
                    <span className="muted sm">
                      {" "}
                      · {fmtAmount(o.distanceKm)} {t("common.km")}
                    </span>
                  ) : null}
                </td>
                <td className="r">
                  <Money value={o.deliveryFee} locale={locale} />
                </td>
              </tr>
              {isPackage ? (
                <tr>
                  <td>{t("adm.ord.purchaseNo")}</td>
                  <td className="r">
                    {o.purchase ? (
                      <Link className="link n" href={`/admin/refunds?find=purchase&no=${o.purchase.id}`}>
                        #{o.purchase.id}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ) : (
                <>
                  <tr>
                    <td>{t("adm.ord.commission", { rate: fmtAmount(o.commissionRate) })}</td>
                    <td className="r">
                      <Money value={o.commissionAmount} locale={locale} />
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <b>{t("common.total")}</b>
                    </td>
                    <td className="r">
                      <Money value={o.totalAmount} locale={locale} />
                    </td>
                  </tr>
                </>
              )}
              {o.cashCollected !== null ? (
                <tr>
                  <td>{t("adm.ord.cashCollected")}</td>
                  <td className="r">
                    <Money value={o.cashCollected} locale={locale} />
                  </td>
                </tr>
              ) : null}
              <tr>
                <td>{t("adm.ord.payment")}</td>
                <td className="r">
                  {pay ? (
                    <>
                      <Chip tone={pay.method === "card" ? "bl" : ""} icon={pay.method === "card" ? "card" : "cash"}>
                        {t(pay.method === "card" ? "common.card" : "common.cash")}
                        {pay.cardLast4 ? <span className="n"> •••• {pay.cardLast4}</span> : null}
                      </Chip>{" "}
                      <Chip tone={pay.status === "paid" ? "gr" : pay.status === "pending" ? "ye" : "am"}>{pay.status === "pending" ? t("common.unpaid") : pay.status === "paid" ? t("common.paid") : t(`adm.pay.${pay.status}`)}</Chip>
                      <span className="muted sm n"> #{pay.id}</span>
                    </>
                  ) : o.purchase ? (
                    <span className="sm">{t("adm.ord.package", { name: o.purchase.packageName, remaining: o.purchase.remainingMeals, total: o.purchase.totalMeals })}</span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </div>
      </div>
      <div className="sec">{t("adm.ord.timeline")}</div>
      <div className="og" style={{ gridTemplateColumns: "repeat(6, 1fr)" }}>
        <Step label={t("adm.ord.placed")} at={o.placedAt} locale={locale} />
        <Step label={t("adm.ord.accepted")} at={o.acceptedAt} locale={locale} />
        <Step label={t("adm.ord.ready")} at={o.readyAt} locale={locale} />
        <Step label={t("adm.ord.pickedUp")} at={o.pickedUpAt} locale={locale} />
        <Step label={t("adm.ord.delivered")} at={o.deliveredAt} locale={locale} />
        <Step label={t("adm.ord.cancelled")} at={o.cancelledAt} locale={locale} />
      </div>
      <div className="row sm muted" style={{ flexWrap: "wrap", gap: "4px 16px" }}>
        {o.scheduledDate ? (
          <span>
            {t("adm.ord.scheduledFor")}: {fmtDate(o.scheduledDate, locale)}
            {o.windowStart && o.windowEnd ? ` · ${fmtHhmm(o.windowStart, locale)} – ${fmtHhmm(o.windowEnd, locale)}` : ""}
          </span>
        ) : null}
        {o.cancelReason ? (
          <span>
            {t("adm.ord.cancelReason")}: {o.cancelReason}
          </span>
        ) : null}
        {o.dispatchState ? (
          <span>
            {t("adm.ord.dispatch")}: {["waving", "cooldown", "assigned", "stopped"].includes(o.dispatchState) ? t(`adm.ord.dispatchState.${o.dispatchState}`) : o.dispatchState}
          </span>
        ) : null}
      </div>
      <div className="sec">{t("adm.ord.refunds")}</div>
      {refunds.length ? (
        <div className="tbl-wrap">
        <table className="tbl">
          <tbody>
            {refunds.map((r) => (
              <tr key={r.id}>
                <td className="n">#{r.id}</td>
                <td>
                  <Money value={r.amount} locale={locale} />
                </td>
                <td>{r.reason}</td>
                <td>
                  <RefundChip status={r.status} t={t} />
                  {r.failureReason ? <span className="muted sm"> · {refundFailureText(r.failureReason, t)}</span> : null}
                </td>
                <td className="muted sm">{fmtDateTime(r.requestedAt, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      ) : (
        <p className="muted sm" style={{ margin: 0 }}>
          {t("adm.ord.noRefunds")}
        </p>
      )}
      {!full ? (
        <div className="row" style={{ marginTop: 12 }}>
          <Link className="btn l sm" href={`/admin/orders/${o.id}`}>
            {t("adm.ord.openFull")}
          </Link>
          <Link className="btn soft sm" href={`/admin/refunds?tab=all&orderId=${o.id}`}>
            {t("adm.nav.refunds")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
