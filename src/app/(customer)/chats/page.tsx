// Chats (D3 5-2; D2 I.9): threads with kitchens (any time) and with the drivers of
// the customer's orders, newest first, with the unread count of each thread.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import { hasUnreadNotifications, tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Avatar, Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { addDays, fmtDate, fmtTime, riyadhDateString } from "@/lib/time";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { requireCustomer } from "@/server/auth";
import { threadsForCustomer } from "@/server/services/chat";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.tab.chats") };
}

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ limit?: string }> }) {
  const me = await requireCustomer("/chats");
  const { t, locale } = await getT(customerMessages);
  const sp = await searchParams;
  const limit = readLimit(sp.limit, PAGE_SIZE.customerChats);
  const [allThreads, tabs, unread] = await Promise.all([threadsForCustomer(me.id), tabsFor(t, me.id), hasUnreadNotifications(me.id)]);
  const threads = allThreads.slice(0, limit);
  const today = riyadhDateString();
  const yesterday = addDays(today, -1);
  const when = (d: Date) => {
    const day = riyadhDateString(d);
    if (day === today) return fmtTime(d, locale);
    if (day === yesterday) return t("cust.chat.yesterday");
    return fmtDate(day, locale, { day: "numeric", month: "short" });
  };

  return (
    <PhoneShell tabs={tabs} desk="mid">
      <LiveClient rooms={[`customer:${me.id}`]} types={["chat"]} pollSeconds={15} />
      <div className="row" style={{ margin: "0 0 10px" }}>
        <b style={{ fontSize: 30 }}>{t("cust.tab.chats")}</b>
        <span className="sp" />
        <Link href="/notifications" className="iconbtn ph-only" aria-label={t("common.notifications")}>
          <Icon name="bell" />
          {unread ? <i className="dot" /> : null}
        </Link>
      </div>
      {threads.length === 0 ? <Empty icon="chat">{t("cust.chats.empty")}</Empty> : null}
      {threads.length ? (
        <div className="glass list" data-testid="threads">
          {threads.map((th) => {
            const key = th.thread.kind === "cook" ? `c${th.thread.cookId}` : `o${th.thread.orderId}`;
            const last = th.lastMessage;
            const preview = last ? `${last.senderRole === "customer" ? t("cust.chats.you") : ""}${last.body}` : t("cust.chats.noMessages");
            return (
              <Link key={key} href={th.href} className="li" style={{ textDecoration: "none" }} data-thread={key}>
                {th.avatarUrl ? <img loading="lazy" decoding="async" className="logo" src={th.avatarUrl} width={48} height={48} alt="" style={{ width: 48, height: 48, borderRadius: 14 }} /> : <Avatar name={th.title} size={48} />}
                <div className="sp" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{th.title}</b>
                    {th.thread.kind === "order" ? <span className="chip">{t("cust.chats.driver", { id: th.thread.orderId })}</span> : null}
                    <span className="sp" />
                    {last ? <span className="xs muted" style={{ whiteSpace: "nowrap" }}>{when(last.sentAt)}</span> : null}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`xs sp ${th.unread ? "" : "muted"}`.trim()} style={{ fontWeight: th.unread ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                      {preview}
                    </span>
                    {!th.open ? <span className="xs muted">{t("cust.chats.readOnly")}</span> : null}
                    {th.unread ? <span className="ubadge">{th.unread}</span> : null}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : null}
      <ShowMore shown={threads.length} total={allThreads.length} pageSize={PAGE_SIZE.customerChats} limit={limit} />
    </PhoneShell>
  );
}
