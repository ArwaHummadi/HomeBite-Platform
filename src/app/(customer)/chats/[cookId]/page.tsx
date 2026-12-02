// Chat with a kitchen (D3 1-16; D2 I.9): bubbles grouped by day, live over the WebSocket room
// chat:cook:<customerId>:<cookId> with the polling fallback /api/chat/cook/<customerId>-<cookId>.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ChatThread from "@/components/customer/ChatThread";
import { Avatar } from "@/components/ui";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { requireCustomer } from "@/server/auth";
import { markRead, messages, type ThreadView } from "@/server/services/chat";
import { cookChatHeader } from "@/server/services/customer-views";
import { isServiceError } from "@/server/services/errors";
import { getSettings } from "@/server/settings";
import { sendCookMessageAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.chat.cookSub") };
}

export default async function CookChatPage({ params }: { params: Promise<{ cookId: string }> }) {
  const { cookId: raw } = await params;
  const cookId = Number(raw);
  if (!Number.isInteger(cookId) || cookId <= 0) notFound();
  const me = await requireCustomer(`/chats/${cookId}`);
  const { t } = await getT(customerMessages);
  const header = await cookChatHeader(cookId);
  if (!header) notFound();
  const thread = { kind: "cook" as const, customerId: me.id, cookId };
  let view: ThreadView;
  try {
    view = await messages(thread, { role: "customer", id: me.id });
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  await markRead(thread, "customer");
  const settings = await getSettings();

  return (
    <PhoneShell
      back="/chats"
      desk="mid"
      title={
        <Link href={`/cooks/${header.slug}`} className="row" style={{ gap: 10, textDecoration: "none" }}>
          {header.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={header.logoUrl} width={44} height={44} alt="" style={{ width: 44, height: 44, borderRadius: 12 }} /> : <Avatar name={header.kitchenName} size={44} />}
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 18, lineHeight: 1.2 }}>{header.kitchenName}</span>
            <span className="xs muted" style={{ fontWeight: 400 }}>
              {t("cust.chat.cookSub")}
            </span>
          </span>
        </Link>
      }
    >
      <ChatThread
        kind="cook"
        apiId={`${me.id}-${cookId}`}
        room={view.room}
        open={view.open}
        pollSeconds={int(settings, "chat_refresh_interval_seconds")}
        initial={view.messages.map((m) => ({ id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() }))}
        send={sendCookMessageAction.bind(null, cookId)}
        closedText={t("cust.chat.cookClosed")}
      />
    </PhoneShell>
  );
}
