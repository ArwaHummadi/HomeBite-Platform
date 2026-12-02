// Chat with the customer of one order (D2 I.9 "Customer-Driver Chat").
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ChatThread, { type ChatMessagePlain } from "@/components/driver/ChatThread";
import { Chip } from "@/components/ui";
import { int } from "@/domain/settings";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { getSettings } from "@/server/settings";
import { chat } from "@/server/services";
import type { ThreadView } from "@/server/services/chat";
import { isServiceError } from "@/server/services/errors";
import { driverPage } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.chat.title")} · ${t("common.orderNo", { id })}` };
}

export default async function DriverOrderChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const { driver, t } = await driverPage(`/driver/orders/${orderId}/chat`);
  const thread = { kind: "order" as const, orderId };
  let view: ThreadView;
  try {
    view = await chat.messages(thread, { role: "driver", id: driver.id });
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  await chat.markRead(thread, "driver"); // opening the thread reads the customer's messages
  const settings = await getSettings();
  const initial: ChatMessagePlain[] = view.messages.map((m) => ({ id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() }));
  return (
    <PhoneShell back={`/driver/orders/${orderId}`} desk="mid" title={view.title} right={<Chip tone={view.open ? "gr" : ""}>{view.open ? t("drv.chat.openChip") : t("drv.chat.closedChip")}</Chip>}>
      <div className="xs muted" style={{ marginBottom: 8 }}>
        {t("drv.chat.about", { id: orderId })}
      </div>
      <ChatThread orderId={orderId} roomName={view.room} initial={initial} open={view.open} pollSeconds={int(settings, "chat_refresh_interval_seconds")} />
    </PhoneShell>
  );
}
