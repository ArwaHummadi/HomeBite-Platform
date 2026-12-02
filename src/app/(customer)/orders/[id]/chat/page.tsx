// Driver chat of an order (D3 4-6;: open from assignment until delivered/cancelled).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ChatThread from "@/components/customer/ChatThread";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/ui";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { requireCustomer } from "@/server/auth";
import { markRead, messages } from "@/server/services/chat";
import { isServiceError } from "@/server/services/errors";
import { getOrderForCustomer } from "@/server/services/orders";
import { getSettings } from "@/server/settings";
import { sendDriverMessageAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.orders.chatDriver") };
}

export default async function DriverChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const me = await requireCustomer(`/orders/${orderId}/chat`);
  const { t } = await getT(customerMessages);
  let view;
  let order;
  try {
    [view, order] = await Promise.all([messages({ kind: "order", orderId }, { role: "customer", id: me.id }), getOrderForCustomer(me.id, orderId)]);
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  if (!order.driver) {
    return (
      <PhoneShell back={`/orders/${orderId}`} title={t("cust.orders.chatDriver")} desk="mid">
        <div className="empty">{t("cust.chat.noDriverYet")}</div>
      </PhoneShell>
    );
  }
  await markRead({ kind: "order", orderId }, "customer");
  const settings = await getSettings();
  return (
    <PhoneShell
      back={`/orders/${orderId}`}
      desk="mid"
      title={
        <span className="row" style={{ gap: 10 }}>
          <Avatar name={order.driver.fullName} size={40} />
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 18, lineHeight: 1.2 }}>{order.driver.fullName}</span>
            <span className="xs muted" style={{ fontWeight: 400 }}>
              {t("common.driver")} · {t("common.orderNo", { id: orderId })}
            </span>
          </span>
        </span>
      }
      right={
        order.driver.phone ? (
          <a href={`tel:${order.driver.phone}`} className="iconbtn g" aria-label={t("cust.orders.callDriver")}>
            <Icon name="phone" />
          </a>
        ) : undefined
      }
    >
      <ChatThread kind="order" apiId={String(orderId)} room={view.room} open={view.open} pollSeconds={int(settings, "chat_refresh_interval_seconds")} initial={view.messages.map((m) => ({ id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() }))} send={sendDriverMessageAction.bind(null, orderId)} closedText={t("cust.chat.driverClosed")} />
    </PhoneShell>
  );
}
