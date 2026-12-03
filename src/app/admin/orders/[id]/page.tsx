// One order, full page (D2 I.10 "View All Orders" detail): the same detail block as the
// expandable row plus the refunds of its payment.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderDetail, StatusChip, TypeChip } from "@/components/admin/OrderDetail";
import ConfirmAction from "@/components/admin/ConfirmAction";
import { adminTexts } from "@/components/admin/texts";
import { Icon } from "@/components/icons";
import { Chip, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDateTime } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { isServiceError, orders } from "@/server/services";
import { adminBadges } from "@/server/services/admin-views";
import AdminShell from "../../AdminShell";
import { cancelOrderAction } from "./actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.ord.detailTitle", { id })} · ${t("adm.portal")}` };
}

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orderId = Number(id);
  const admin = await requireAdmin(`/admin/orders/${id}`);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const { t, locale } = await getT(adminMessages);
  let o: Awaited<ReturnType<typeof orders.getOrderForAdmin>>;
  try {
    o = await orders.getOrderForAdmin(orderId);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const badges = await adminBadges();
  return (
    <AdminShell
      admin={admin}
      title={t("adm.ord.detailTitle", { id: o.id })}
      intro={`${fmtDateTime(o.placedAt, locale)} · ${o.customer.fullName} · ${o.cook.kitchenName}`}
      badges={badges}
      actions={
        <Link className="btn l sm" href="/admin/orders">
          <Icon name="chevl" /> {t("adm.ord.back")}
        </Link>
      }
    >
      <div className="row" style={{ gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <TypeChip o={o} t={t} />
        {o.paymentPending ? <Chip tone="ye">{t("status.awaitingPayment")}</Chip> : <StatusChip status={o.status} t={t} />}
        {o.awaitingDriver ? <Chip tone="am">{t("status.awaitingDriver")}</Chip> : null}
        <Chip tone={o.fulfillmentType === "delivery" ? "bl" : ""} icon={o.fulfillmentType === "delivery" ? "car" : "bag"}>
          {t(o.fulfillmentType === "delivery" ? "common.delivery" : "common.pickup")}
        </Chip>
        <span className="sp" />
        {o.orderType === "package" ? <span className="muted sm">{o.purchase ? t("adm.ord.fromPackageNo", { id: o.purchase.id }) : t("adm.ord.fromPackage")}</span> : <Money value={o.totalAmount} locale={locale} className="price" />}
      </div>
      <div className="glass" style={{ padding: "16px 18px" }}>
        <OrderDetail o={o} refunds={o.refunds} t={t} locale={locale} full />
        <div className="row" style={{ marginTop: 14, flexWrap: "wrap" }}>
          {o.status === "pending" || o.status === "preparing" || o.status === "ready" ? (
            <ConfirmAction action={cancelOrderAction} texts={adminTexts(t, { done: t("adm.ord.cancelDone") })} hidden={{ orderId: o.id }} label={t("adm.ord.cancel")} confirmLabel={t("adm.ord.cancelConfirm")} title={t("adm.ord.cancelTitle")} message={t("adm.ord.cancelMsg")} reason={{ name: "reason", label: t("common.reason") }} />
          ) : null}
          <Link className="btn soft sm" href={o.orderType === "package" && o.purchase ? `/admin/refunds?tab=all&find=purchase&no=${o.purchase.id}` : `/admin/refunds?tab=all&orderId=${o.id}`}>
            <Icon name="refund" /> {t("adm.nav.refunds")}
          </Link>
          <Link className="btn soft sm" href={`/admin/orders?cookId=${o.cookId}`}>
            {t("common.cook")}: {o.cook.kitchenName}
          </Link>
          <Link className="btn soft sm" href={`/admin/orders?customerId=${o.customerId}`}>
            {t("common.customer")}: {o.customer.fullName}
          </Link>
        </div>
      </div>
    </AdminShell>
  );
}
