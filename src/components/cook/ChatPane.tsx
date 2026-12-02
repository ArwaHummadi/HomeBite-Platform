"use client";
// Cook side of a customer <-> cook thread (D2 I.9): messages arrive over the WebSocket
// room chat:cook:<customerId>:<cookId>; a polling fallback asks /api/chat/cook/<customerId>-<cookId>
// for newer messages (chat_refresh_interval_seconds). Sending goes through a Server Action.
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { useLive, useLiveConnected, type LiveEventMessage } from "@/components/LiveClient";
import { useLocale, useT } from "@/i18n/client";
import { fmtDate, fmtTime, riyadhDateString } from "@/lib/time";

export interface ChatMsg {
  id: number;
  senderRole: "customer" | "cook" | "driver";
  body: string;
  /** ISO string */
  sentAt: string;
}

export type SendAction = (body: string) => Promise<{ ok: true; message: ChatMsg } | { ok: false; error: string }>;

export default function ChatPane({ customerId, cookId, initial, open, pollSeconds, send }: { customerId: number; cookId: number; initial: ChatMsg[]; open: boolean; pollSeconds: number; send: SendAction }) {
  const t = useT();
  const locale = useLocale();
  const [msgs, setMsgs] = useState<ChatMsg[]>(initial);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const bottom = useRef<HTMLDivElement | null>(null);
  const room = `chat:cook:${customerId}:${cookId}`;
  const connected = useLiveConnected();
  // after two failed loads in a row a small note says the chat is reconnecting
  const [failures, setFailures] = useState(0);

  const add = (incoming: ChatMsg[]) =>
    setMsgs((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...prev, ...fresh].sort((a, b) => a.sentAt.localeCompare(b.sentAt)) : prev;
    });

  useLive({
    rooms: [room],
    types: ["chat"],
    refresh: false,
    onEvent: (e: LiveEventMessage) => {
      const m = e.data?.message as ChatMsg | undefined;
      if (m) add([m]);
    },
  });

  // Polling is only the fallback: it runs while the live socket is down. Newer messages
  // since the last one we hold; the request also marks them read on the server.
  const lastRef = useRef<string | null>(null);
  lastRef.current = msgs.length ? msgs[msgs.length - 1].sentAt : null;
  useEffect(() => {
    if (connected) {
      setFailures(0);
      return;
    }
    const id = setInterval(async () => {
      try {
        const q = lastRef.current ? `?since=${encodeURIComponent(lastRef.current)}` : "";
        const r = await fetch(`/api/chat/cook/${customerId}-${cookId}${q}`, { cache: "no-store" });
        if (r.status === 401 || r.status === 403) {
          // the session ended (for example the account was suspended): sign in again
          window.location.assign(`/cook/login?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as { ok: boolean; messages?: ChatMsg[] };
        if (!j.ok) throw new Error("not ok");
        setFailures(0);
        if (j.messages?.length) add(j.messages);
      } catch {
        setFailures((n) => n + 1);
      }
    }, Math.max(3, pollSeconds) * 1000);
    return () => clearInterval(id);
  }, [customerId, cookId, pollSeconds, connected]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);

  const submit = () => {
    const body = text.trim();
    if (!body || pending) return;
    setErr(null);
    start(async () => {
      try {
        const r = await send(body);
        if (r.ok) {
          setText("");
          add([r.message]);
        } else setErr(r.error === "generic" ? t("common.error.generic") : t(`err.${r.error}`));
      } catch {
        // the message stays in the box so it can be sent again
        setErr(navigator.onLine === false ? t("common.error.network") : t("common.error.server"));
      }
    });
  };

  let lastDay = "";
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 420, maxHeight: "calc(100vh - 260px)" }}>
      <div className="chat" style={{ flex: 1, overflowY: "auto", padding: "4px 6px 10px" }}>
        {msgs.length === 0 ? <div className="empty">{t("cook.chats.noMessages")}</div> : null}
        {msgs.map((m) => {
          const day = riyadhDateString(new Date(m.sentAt));
          const pill = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {pill ? <span className="daypill">{fmtDate(day, locale)}</span> : null}
              <div className={`bub ${m.senderRole === "cook" ? "me" : ""}`.trim()}>
                {m.body}
                <small>{fmtTime(m.sentAt, locale)}</small>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {open ? (
        <form
          className="row"
          style={{ gap: 8, marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input className="in" style={{ flex: 1, borderRadius: 999, minHeight: 48 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("cook.chats.placeholder")} maxLength={2000} aria-label={t("cook.chats.placeholder")} />
          <button type="submit" className="btn g" disabled={pending || !text.trim()} aria-label={t("common.submit")}>
            <Icon name="send" /> {t("common.submit")}
          </button>
        </form>
      ) : (
        <div className="alert ye mt">
          <Icon name="info" />
          <span>{t("cook.chats.readOnly")}</span>
        </div>
      )}
      {failures >= 2 ? (
        <div className="alert ye mt" role="status">
          <Icon name="info" />
          <span>{t("cook.chats.reconnecting")}</span>
        </div>
      ) : null}
      {err ? (
        <span className="err" role="alert">
          {err}
        </span>
      ) : null}
    </div>
  );
}
