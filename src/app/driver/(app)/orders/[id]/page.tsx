// The driver's current delivery (D3 14 "توصيلك الحالي", D2 I.5 steps 9-11): step 1 the cook
// (maps link, phone, "collected"), step 2 the customer (maps link, items, payment, chat, PIN boxes).
// Google Maps is reached by links only (D2 I.7). The PIN is never shown to the driver (D3 3.2).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LiveClient from "@/components/LiveClient";
import PhoneShell from "@/components/PhoneShell";
import ActionForm from "@/components/auth/ActionForm";
import { LocationStatusLine } from "@/components/driver/LocationStatus";
import PinEntry from "@/components/driver/PinEntry";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Chip, Hidden, Money } from "@/components/ui";
import { int } from "@/domain/settings";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { directionsLink } from "@/lib/geo";
import { fmtDate, fmtDateTime, fmtHhmm, fmtTime } from "@/lib/time";
import { getSettings } from "@/server/settings";
import { orders } from "@/server/services";
import { isServiceError } from "@/server/services/errors";
import type { OrderView } from "@/server/services/orders";
import { driverPage, driverTexts, paymentLabel } from "@/app/driver/_lib/shell";
import { collectAction, deliverAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getT(driverMessages);
  return { title: `${t("common.orderNo", { id })} · ${t("drv.portal")}` };
}

async function load(driverId: number, orderId: number): Promise<OrderView> {
  try {
    return await orders.getOrderForDriver(driverId, orderId);
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
}

export default async function DriverOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const { driver, t, locale, tabs } = await driverPage(`/driver/orders/${orderId}`);
  const [o, settings] = await Promise.all([load(driver.id, orderId), getSettings()]);
  const texts = driverTexts(t, { pin: t("drv.order.pinIncomplete"), collected: t("drv.order.collectedOk"), delivered: t("drv.order.deliveredOk") });
  const status = o.status as OrderStatusKey;
  const cash = o.payment?.method === "cash";
  // the meal of a package order is prepaid: its stored value is never an amount to collect
  const cashDue = o.orderType === "package" ? o.deliveryFee : o.totalAmount;
  const collected = o.pickedUpAt !== null;
  const typeLine = o.scheduledDate && o.windowStart && o.windowEnd ? `${t("common.scheduled")} · ${fmtDate(o.scheduledDate, locale)} · ${fmtHhmm(o.windowStart, locale)}–${fmtHhmm(o.windowEnd, locale)}` : t("common.instant");

  const header = (
    <div className="row" style={{ marginBottom: 10 }}>
      <span className="xs muted sp">
        {typeLine}
      </span>
      {/* the DriverRuntime of the layout sends the position, also when "unavailable" during a delivery */}
      {o.status === "ready" || o.status === "on_the_way" ? <LocationStatusLine /> : null}
    </div>
  );

  if (o.status === "delivered") {
    return (
      <PhoneShell back="/driver" title={t("common.orderNo", { id: o.id })} right={<Chip tone="gr">{t("status.delivered")}</Chip>} tabs={tabs} desk="mid">
        <div className="card center" data-test="delivered-view">
          <div className="okicon">
            <Icon name="check" />
          </div>
          <b className="errt" style={{ marginTop: 14 }}>
            {t("drv.order.deliveredTitle")}
          </b>
          <p className="errm">{t("drv.order.deliveredText", { customer: o.customer.firstName, time: fmtDateTime(o.deliveredAt, locale) })}</p>
          <div className="kpi g" style={{ textAlign: "start" }}>
            <small>{t("drv.order.earned")}</small>
            <b>
              <span className="n">{o.deliveryFee.toFixed(2)}</span>
              <em>{t("common.sar")}</em>
            </b>
          </div>
          {cash ? (
            <div className="alert am" style={{ marginTop: 10, textAlign: "start" }}>
              <Icon name="cash" />
              <span>{t("drv.order.cashCollectedNote", { amount: (o.cashCollected ?? cashDue).toFixed(2) })}</span>
            </div>
          ) : null}
          <div className="stack" style={{ marginTop: 14 }}>
            <Link className="btn g w" href="/driver">
              {t("drv.order.backToOffers")}
            </Link>
            <Link className="btn l w" href="/driver/wallet">
              <Icon name="wallet" /> {t("drv.tab.wallet")}
            </Link>
            <Link className="btn soft w" href={`/driver/orders/${o.id}/chat`}>
              <Icon name="chat" /> {t("drv.order.chatReadOnly")}
            </Link>
          </div>
        </div>
      </PhoneShell>
    );
  }

  if (o.status === "cancelled" || o.status === "rejected") {
    return (
      <PhoneShell back="/driver" title={t("common.orderNo", { id: o.id })} right={<Chip tone="rd">{t(`status.${o.status}`)}</Chip>} tabs={tabs} desk="mid">
        <div className="alert rdw">
          <Icon name="alert" />
          <div>
            <b>{t("drv.order.cancelledTitle")}</b>
            <div>{t("drv.order.cancelledText")}</div>
          </div>
        </div>
      </PhoneShell>
    );
  }

  return (
    <PhoneShell back="/driver" title={t("common.orderNo", { id: o.id })} right={<Chip tone={STATUS_CHIP[status] as "gr"}>{t(`status.${o.status}`)}</Chip>} tabs={tabs} desk="mid">
      <LiveClient rooms={[`order:${o.id}`]} types={["order", "chat"]} pollSeconds={10} />
      {header}

      {/* step 1: the cook */}
      <div className="glass" style={{ padding: "14px 16px" }} data-test="step-cook">
        <div className="row" style={{ alignItems: "flex-start" }}>
          <span className="nic">
            <Icon name="cooks" />
          </span>
          <div className="sp" style={{ minWidth: 0 }}>
            <div className="xs muted">{t("drv.order.step1")}</div>
            <b style={{ fontSize: 17 }}>{o.cook.kitchenName}</b>
            <div className="xs muted">
              {o.cook.district} · {o.cook.cityName[locale]}
            </div>
          </div>
          {collected ? (
            <Chip tone="gr" icon="check">
              {t("drv.order.collectedAt", { time: fmtTime(o.pickedUpAt, locale) })}
            </Chip>
          ) : o.status === "ready" ? (
            <Chip tone="bl">{t("status.ready")}</Chip>
          ) : (
            <Chip tone="am">{t("status.preparing")}</Chip>
          )}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <a className="btn l sm" style={{ flex: 1 }} href={directionsLink({ lat: o.cook.latitude, lng: o.cook.longitude })} target="_blank" rel="noopener noreferrer">
            <Icon name="map" /> {t("common.openInMaps")}
          </a>
          {o.cook.phone ? (
            <a className="btn soft sm" href={`tel:${o.cook.phone}`}>
              <Icon name="phone" /> {t("drv.order.call")}
            </a>
          ) : null}
        </div>
        {o.status === "ready" && !collected ? (
          <ActionForm action={collectAction} texts={texts} style={{ marginTop: 10 }}>
            <Hidden name="orderId" value={o.id} />
            <SubmitBtn className="btn g w" pendingText={t("common.loading")}>
              <Icon name="check" /> {t("drv.order.collected")}
            </SubmitBtn>
          </ActionForm>
        ) : null}
        {o.status === "preparing" ? (
          <div className="alert ye" style={{ marginTop: 10 }}>
            <Icon name="clock" />
            <span>{t("drv.order.waitingReady")}</span>
          </div>
        ) : null}
      </div>

      {/* step 2: the customer */}
      <div className="glass" style={{ padding: "14px 16px", marginTop: 10 }} data-test="step-customer">
        <div className="row" style={{ alignItems: "flex-start" }}>
          <span className="nic">
            <Icon name="user" />
          </span>
          <div className="sp" style={{ minWidth: 0 }}>
            <div className="xs muted">{t("drv.order.step2")}</div>
            <b style={{ fontSize: 17 }}>{o.customer.firstName}</b>
            <div className="xs muted">{o.address ? `${o.address.district} · ${o.address.streetDetails}` : t("common.pickup")}</div>
          </div>
          <Link className="iconbtn" href={`/driver/orders/${o.id}/chat`} aria-label={t("drv.order.chat")} data-test="chat-link">
            <Icon name="chat" />
          </Link>
          {o.status === "on_the_way" && o.customer.phone ? (
            <a className="iconbtn" href={`tel:${o.customer.phone}`} aria-label={t("drv.order.call")}>
              <Icon name="phone" />
            </a>
          ) : null}
        </div>
        {o.address ? (
          <>
            <a className="btn l sm w" style={{ marginTop: 10 }} href={directionsLink({ lat: o.address.latitude, lng: o.address.longitude })} target="_blank" rel="noopener noreferrer">
              <Icon name="map" /> {t("drv.order.customerLocation")}
            </a>
            <div className="xs muted" style={{ marginTop: 4 }}>
              {t("drv.order.mapsHint")}
            </div>
          </>
        ) : null}

        <div className="sec" style={{ margin: "12px 0 2px" }}>
          {t("drv.order.items", { n: o.items.reduce((s, i) => s + i.quantity, 0) })}
        </div>
        <div className="list" style={{ padding: 0 }}>
          {o.items.map((it) => (
            <div key={it.id} className="li" style={{ padding: "6px 0" }}>
              <span className="sp sm">{it.name}</span>
              <b className="n sm">×{it.quantity}</b>
            </div>
          ))}
        </div>
        {o.customerNotes ? (
          <div className="alert am" style={{ marginTop: 8 }}>
            <Icon name="info" />
            <span>{o.customerNotes}</span>
          </div>
        ) : null}
        <div className="row" style={{ marginTop: 10 }}>
          <span className="sp sm">{cash ? t("drv.order.cashToCollect") : paymentLabel(o, t)}</span>
          {cash ? (
            <Money value={cashDue} locale={locale} />
          ) : (
            <Chip tone="gr" icon="check">
              {t("common.paid")}
            </Chip>
          )}
        </div>

        {o.status === "on_the_way" ? (
          <ActionForm action={deliverAction} texts={texts} style={{ marginTop: 12 }}>
            <Hidden name="orderId" value={o.id} />
            <div className="xs muted" style={{ marginBottom: 6 }}>
              {t("drv.order.pinFromCustomer")}
            </div>
            <PinEntry length={int(settings, "pin_length")} label={t("drv.order.confirmDelivery")} pendingLabel={t("common.loading")} />
          </ActionForm>
        ) : (
          <div className="alert ye" style={{ marginTop: 10 }}>
            <Icon name="lock" />
            <span>{t("drv.order.pinAfterCollect")}</span>
          </div>
        )}
      </div>

      <div className="row" style={{ margin: "12px 4px 0" }}>
        <span className="sp sm muted">{t("drv.order.yourFee")}</span>
        <Money value={o.deliveryFee} locale={locale} />
      </div>
    </PhoneShell>
  );
}
