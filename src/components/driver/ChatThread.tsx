"use client";
// Order chat thread of the driver (D3 4-6 style bubbles, D2 I.9): bubbles, a sticky input, live
// delivery over the WebSocket room of the thread, and a polling fallback on the GET route (setting
// chat_refresh_interval_seconds; the GET also marks the customer's messages read). Read-only once
// the order is delivered or cancelled.
// The input is never disabled (the keyboard stays open after «إرسال»), a sent message
// shows at once as a faded bubble and turns red with «إعادة الإرسال» if it fails, and a new message
// scrolls down only when the driver is at the bottom (otherwise a «رسائل جديدة» pill shows).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { sendMessageAction, type SendResult } from "@/app/driver/(app)/orders/[id]/chat/actions";
import { useLive } from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { useChatScroll } from "@/components/useChatScroll";
import { useLocale, useT } from "@/i18n/client";
import { fmtDateTime } from "@/lib/time";

export interface ChatMessagePlain {
  id: number;
  senderRole: "customer" | "cook" | "driver";
  body: string;
  sentAt: string;
}

export default function ChatThread({ orderId, roomName, initial, open: openInitial, pollSeconds }: { orderId: number; roomName: string; initial: ChatMessagePlain[]; open: boolean; pollSeconds: number }) {
  const t = useT();
  const locale = useLocale();
  const [messages, setMessages] = useState<ChatMessagePlain[]>(initial);
  const [open, setOpen] = useState(openInitial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ key: number; body: string; failed: boolean }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const lastAt = useRef<string | undefined>(initial[initial.length - 1]?.sentAt);

  const add = (incoming: ChatMessagePlain[]) =>
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      if (!fresh.length) return prev;
      const next = [...prev, ...fresh].sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.id - b.id);
      lastAt.current = next[next.length - 1]?.sentAt;
      return next;
    });

  useLive({
    rooms: [roomName],
    types: ["chat"],
    refresh: false,
    onEvent: (e) => {
      const d = e.data as { thread?: { kind: string; orderId?: number }; message?: ChatMessagePlain } | undefined;
      if (d?.thread?.kind === "order" && d.thread.orderId === orderId && d.message) add([d.message]);
    },
  });

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      try {
        const since = lastAt.current;
        const res = await fetch(`/api/chat/order/${orderId}${since ? `?since=${encodeURIComponent(since)}` : ""}`, { cache: "no-store" });
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { ok: boolean; open?: boolean; messages?: ChatMessagePlain[] };
        if (!data.ok || stopped) return;
        if (data.messages?.length) add(data.messages);
        if (typeof data.open === "boolean") setOpen(data.open);
      } catch {
        /* next tick */
      }
    };
    const id = setInterval(() => void tick(), Math.max(2, pollSeconds) * 1000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [orderId, pollSeconds]);

  const { unseen, jump } = useChatScroll(messages.length + pending.length, pending.length > 0 || messages[messages.length - 1]?.senderRole === "driver");

  /** Sends one message (new, or a failed one again) and keeps its bubble in sync. */
  const deliver = async (key: number, body: string) => {
    let r: SendResult;
    try {
      r = await sendMessageAction({ orderId, body });
    } catch {
      r = { ok: false, error: "network" };
    }
    if (r.ok) {
      setPending((cur) => cur.filter((p) => p.key !== key));
      add([r.message]);
      return;
    }
    setPending((cur) => cur.map((p) => (p.key === key ? { ...p, failed: true } : p)));
    setError(r.error === "invalid_state" ? t("drv.chat.closed") : r.error === "rate_limited" ? t("err.rate_limited") : r.error === "network" ? t("common.error.network") : t("common.error.generic"));
    if (r.error === "invalid_state") setOpen(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setError(null);
    const key = nextKey.current++;
    setPending((cur) => [...cur, { key, body, failed: false }]);
    setText("");
    inputRef.current?.focus();
    void deliver(key, body);
  };

  const retry = (key: number, body: string) => {
    setError(null);
    setPending((cur) => cur.map((p) => (p.key === key ? { ...p, failed: false } : p)));
    void deliver(key, body);
  };

  return (
    <>
      <div className="chat" data-test="chat-thread" style={{ flex: "1 0 auto" }}>
        {messages.length === 0 && pending.length === 0 ? <div className="empty">{t("drv.chat.empty")}</div> : null}
        {messages.map((m) => (
          <div key={m.id} className={`bub ${m.senderRole === "driver" ? "me" : ""}`.trim()} data-test="bubble" data-mine={m.senderRole === "driver" ? "1" : "0"}>
            {m.body}
            <small className="n">{fmtDateTime(m.sentAt, locale)}</small>
          </div>
        ))}
        {pending.map((p) => (
          <div key={`p${p.key}`} className={`bub me ${p.failed ? "failed" : "sending"}`} data-test="bubble-pending" aria-live="polite">
            {p.body}
            {p.failed ? (
              <span className="bub-fail">
                <Icon name="alert" size={14} />
                {t("chat.notSent")} ·
                <button type="button" onClick={() => retry(p.key, p.body)}>
                  {t("chat.retry")}
                </button>
              </span>
            ) : (
              <small>{t("chat.sending")}</small>
            )}
          </div>
        ))}
      </div>
      {unseen > 0 ? (
        <div className="new-pill">
          <button type="button" onClick={jump}>
            {t("chat.newMessages")} <span className="n">({unseen})</span> <Icon name="chevd" />
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="form-err" role="alert" style={{ marginTop: 10 }}>
          {error}
        </div>
      ) : null}
      {open ? (
        <div className="chat-in">
          <form onSubmit={submit} className="chatin">
            <input
              ref={inputRef}
              className="in"
              style={{ flex: 1, minWidth: 0 }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("drv.chat.placeholder")}
              aria-label={t("drv.chat.placeholder")}
              maxLength={2000}
              enterKeyHint="send"
              data-test="chat-input"
            />
            {/* the field stays usable (and focused) while a message is being sent */}
            <button type="submit" className="iconbtn g" aria-label={t("common.submit")} disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} data-test="chat-send">
              <Icon name="send" />
            </button>
          </form>
        </div>
      ) : (
        <div className="alert ye" style={{ marginTop: 14 }} data-test="chat-closed">
          <Icon name="lock" />
          <span>{t("drv.chat.closed")}</span>
        </div>
      )}
    </>
  );
}
