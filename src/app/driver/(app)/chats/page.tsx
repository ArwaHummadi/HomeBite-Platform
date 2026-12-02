// Driver's chats: only order threads (rule 26); threads of finished orders are read-only.
import type { Metadata } from "next";
import Link from "next/link";
import LiveClient from "@/components/LiveClient";
import PhoneShell from "@/components/PhoneShell";
import { Avatar, Empty } from "@/components/ui";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtAgo } from "@/lib/time";
import { chat } from "@/server/services";
import { driverPage } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.tab.chats")} · ${t("drv.portal")}` };
}

export default async function DriverChatsPage() {
  const { driver, t, locale, tabs } = await driverPage("/driver/chats");
  const threads = await chat.threadsForDriver(driver.id);
  return (
    <PhoneShell title={t("drv.tab.chats")} tabs={tabs} desk="mid">
      <LiveClient rooms={[`driver:${driver.id}`]} types={["chat", "order"]} pollSeconds={15} />
      {threads.length === 0 ? <Empty icon="chat">{t("drv.chats.empty")}</Empty> : null}
      {threads.length ? (
        <div className="glass list" data-test="chat-threads">
          {threads.map((th) => (
            <Link key={th.href} href={th.href} className="li" style={{ textDecoration: "none" }}>
              <Avatar name={th.title} />
              <div className="sp" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6 }}>
                  <b className="sm">{th.title}</b>
                  <span className="xs muted n">{th.subtitle}</span>
                  {!th.open ? <span className="chip">{t("drv.chats.closed")}</span> : null}
                </div>
                <div className="xs muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {th.lastMessage ? `${th.lastMessage.senderRole === "driver" ? `${t("drv.chats.you")}: ` : ""}${th.lastMessage.body}` : t("drv.chats.noMessages")}
                </div>
              </div>
              <div style={{ textAlign: "end", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                <span className="xs muted">{th.lastMessage ? fmtAgo(th.lastMessage.sentAt, locale) : ""}</span>
                {th.unread ? <span className="ubadge">{th.unread}</span> : null}
              </div>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="xs muted" style={{ margin: "10px 2px 0" }}>
        {t("drv.chats.note")}
      </div>
    </PhoneShell>
  );
}
