// /cook/chats/[customerId]: one thread, live over the WebSocket room with a polling fallback.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChatPane from "@/components/cook/ChatPane";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import * as chat from "@/server/services/chat";
import { isServiceError } from "@/server/services/errors";
import ChatsLayout from "../ChatsLayout";
import { sendMessageAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.chats")} · ${t("cook.portal")}` };
}

export default async function CookChatPage({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId: raw } = await params;
  const customerId = Number(raw);
  const cook = await requireApprovedCook(`/cook/chats/${raw}`);
  if (!Number.isInteger(customerId) || customerId <= 0) notFound();
  const thread = { kind: "cook" as const, customerId, cookId: cook.id };
  let view: chat.ThreadView;
  try {
    view = await chat.messages(thread, { role: "cook", id: cook.id });
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  await chat.markRead(thread, "cook");
  const [threads, settings] = await Promise.all([chat.threadsForCook(cook.id), getSettings()]);
  const initial = view.messages.map((m) => ({ id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() }));
  return (
    <ChatsLayout cook={cook} threads={threads} selected={customerId} title={view.customer.fullName}>
      <ChatPane customerId={customerId} cookId={cook.id} initial={initial} open={view.open} pollSeconds={int(settings, "chat_refresh_interval_seconds")} send={sendMessageAction.bind(null, customerId)} />
    </ChatsLayout>
  );
}
