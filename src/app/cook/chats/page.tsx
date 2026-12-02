// /cook/chats: the threads with customers; pick one to open it on the right.
import type { Metadata } from "next";
import { Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import * as chat from "@/server/services/chat";
import ChatsLayout from "./ChatsLayout";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.chats")} · ${t("cook.portal")}` };
}

export default async function CookChatsPage() {
  const cook = await requireApprovedCook("/cook/chats");
  const { t } = await getT(cookMessages);
  const threads = await chat.threadsForCook(cook.id);
  return (
    <ChatsLayout cook={cook} threads={threads}>
      <Empty icon="chat">{threads.length ? t("cook.chats.pickOne") : t("cook.chats.emptyHint")}</Empty>
    </ChatsLayout>
  );
}
