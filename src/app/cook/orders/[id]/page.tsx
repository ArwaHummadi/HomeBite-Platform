// One order on its own page (links from the calendar, notifications and e-mails).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LiveClient from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { isServiceError } from "@/server/services/errors";
import * as orders from "@/server/services/orders";
import { cookBadges } from "@/server/services/cook-views";
import { noDriverYetFor } from "@/server/services/dispatch";
import CookShell from "../../CookShell";
import { orderWhen, StatusChip, TypeChip } from "../../_shared/bits";
import { cookFormTexts } from "../../_shared/texts";
import { OrderDetail } from "../OrderRow";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getT(cookMessages);
  return { title: `${t("common.orderNo", { id })} · ${t("cook.portal")}` };
}

export default async function CookOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orderId = Number(id);
  const cook = await requireApprovedCook(`/cook/orders/${id}`);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  let o: orders.OrderView;
  try {
    o = await orders.getOrderForCook(cook.id, orderId);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const { t, locale } = await getT(cookMessages);
  const settings = await getSettings();
  const badges = await cookBadges(cook.id);
  // «لم يقبل أي سائق الطلب بعد» once a cycle of offers ended without a driver
  const noDriver = o.awaitingDriver ? (await noDriverYetFor([o.id])).has(o.id) : false;
  const ctx = { t, locale, texts: cookFormTexts(t), pinLength: int(settings, "pin_length") };
  return (
    <CookShell
      cook={cook}
      title={t("common.orderNo", { id: o.id })}
      intro={orderWhen(o, locale, t)}
      badges={badges}
      actions={
        <Link className="btn l" href="/cook/orders">
          <Icon name="back" /> {t("cook.orders.backToList")}
        </Link>
      }
    >
      <LiveClient rooms={[`order:${o.id}`, `cook:${cook.id}`]} types={["order"]} pollSeconds={15} />
      <div className="glass" style={{ padding: "14px 16px" }}>
        <div className="row mb" style={{ gap: 8, flexWrap: "wrap" }}>
          <TypeChip order={o} t={t} />
          <StatusChip status={o.status} t={t} />
          {o.awaitingDriver ? <span className="chip am">{t("status.awaitingDriver")}</span> : null}
          {noDriver ? <span className="xs muted" data-test="no-driver-yet">{t("trk.noDriverYet")}</span> : null}
          <span className="sp" />
          <span className="muted sm">{t("cook.orders.customerLabel", { name: o.customer.fullName })}</span>
        </div>
        <OrderDetail o={o} ctx={ctx} />
      </div>
    </CookShell>
  );
}
