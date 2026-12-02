// Two-pane desktop chat layout of the cook portal: the threads list and the open thread.
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtAgo } from "@/lib/time";
import type { ThreadSummary } from "@/server/services/chat";
import { cookBadges } from "@/server/services/cook-views";
import CookShell, { type CookShellCook } from "../CookShell";

export default async function ChatsLayout({ cook, threads, selected, title, children }: { cook: CookShellCook & { id: number }; threads: ThreadSummary[]; selected?: number; title?: string; children: ReactNode }) {
  const { t, locale } = await getT(cookMessages);
  const badges = await cookBadges(cook.id);
  return (
    <CookShell cook={cook} title={t("cook.nav.chats")} intro={t("cook.chats.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "stretch", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "0 1 320px", minWidth: 260, padding: "8px 6px" }}>
          {threads.length === 0 ? (
            <div className="empty">{t("cook.chats.empty")}</div>
          ) : (
            <div className="list" style={{ padding: "0 8px" }}>
              {threads.map((th) => {
                const cid = th.thread.kind === "cook" ? th.thread.customerId : 0;
                const on = cid === selected;
                return (
                  <Link key={th.href} href={th.href} className="li" style={{ textDecoration: "none", background: on ? "rgba(167,211,166,.18)" : undefined, borderRadius: 14, padding: "10px 8px" }}>
                    <Avatar name={th.title} src={th.avatarUrl} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <b style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{th.title}</b>
                        {th.lastMessage ? <span className="xs muted">{fmtAgo(th.lastMessage.sentAt, locale)}</span> : null}
                      </div>
                      <div className="sm muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {th.lastMessage ? `${th.lastMessage.senderRole === "cook" ? t("cook.chats.you") + ": " : ""}${th.lastMessage.body}` : ""}
                      </div>
                    </div>
                    {th.unread ? <span className="ubadge">{th.unread}</span> : null}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 480px", padding: "14px 18px", minHeight: 480 }}>
          {title ? (
            <div className="card-h">
              <span className="nic">
                <Icon name="chat" />
              </span>
              <b>{title}</b>
            </div>
          ) : null}
          {children}
        </div>
      </div>
    </CookShell>
  );
}
