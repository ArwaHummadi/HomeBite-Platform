"use client";
// One chat thread (D3 1-16 cook chat, 4-6 driver chat): bubbles grouped by day, live append over
// the WebSocket room, polling fallback through /api/chat/<kind>/<id>?since=, read-only banner when
// the thread is closed.
// - the input is never disabled, so the keyboard stays open and the cursor stays in it after «إرسال»;
// - a sent message shows at once as a faded bubble; if it fails it turns red with «إعادة الإرسال»;
// - the input is part of the page (sticky at the bottom), so the keyboard lifts it on every phone;
// - a new message scrolls down only when the reader is at the bottom; otherwise a «رسائل جديدة» pill shows.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { useChatScroll } from "@/components/useChatScroll";
import { useLocale, useT } from "@/i18n/client";
import { addDays, fmtDate, fmtTime, riyadhDateString } from "@/lib/time";
import type { ChatMsg, SendResult } from "./types";

/** A message of this customer that the server has not confirmed yet. */
interface PendingMsg {
  key: number;
  body: string;
  sentAt: string;
  failed: boolean;
}

export default function ChatThread({
  kind,
  apiId,
  room,
  initial,
  open,
  pollSeconds,
  send,
  closedText,
}: {
  kind: "cook" | "order";
  apiId: string;
  room: string;
  initial: ChatMsg[];
  open: boolean;
  pollSeconds: number;
  send: (body: string) => Promise<SendResult>;
  closedText: string;
}) {
  const t = useT();
  const locale = useLocale();
  const [msgs, setMsgs] = useState<ChatMsg[]>(initial);
  const [pending, setPending] = useState<PendingMsg[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const last = useRef<string>(initial.length ? initial[initial.length - 1].sentAt : new Date(0).toISOString());

  const append = useCallback((incoming: ChatMsg[]) => {
    if (!incoming.length) return;
    setMsgs((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      const add = incoming.filter((m) => !seen.has(m.id));
      if (!add.length) return cur;
      const next = [...cur, ...add].sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.id - b.id);
      last.current = next[next.length - 1].sentAt;
      return next;
    });
  }, []);

  useLive({
    rooms: [room],
    types: ["chat"],
    refresh: false,
    onEvent: (e) => {
      const m = e.data?.message as ChatMsg | undefined;
      if (m && typeof m.id === "number") append([m]);
    },
  });

  // Polling fallback (setting chat_refresh_interval_seconds); harmless next to the socket thanks to the id de-duplication.
  useEffect(() => {
    if (pollSeconds <= 0) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/chat/${kind}/${apiId}?since=${encodeURIComponent(last.current)}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { ok: boolean; messages?: ChatMsg[] };
        if (j.ok && j.messages) append(j.messages);
      } catch {
        /* offline */
      }
    }, pollSeconds * 1000);
    return () => clearInterval(id);
  }, [kind, apiId, pollSeconds, append]);

  const total = msgs.length + pending.length;
  const lastIsMine = pending.length > 0 || msgs[msgs.length - 1]?.senderRole === "customer";
  const { unseen, jump } = useChatScroll(total, lastIsMine);

  /** Sends one message (a new one, or a failed one again) and keeps the bubble in sync. */
  const deliver = async (key: number, body: string) => {
    let r: SendResult;
    try {
      r = await send(body);
    } catch {
      r = { ok: false, error: "network" };
    }
    if (r.ok) {
      setPending((cur) => cur.filter((p) => p.key !== key));
      append([r.message]);
      return;
    }
    setPending((cur) => cur.map((p) => (p.key === key ? { ...p, failed: true } : p)));
    setErr(r.error === "network" ? t("common.error.network") : t(`err.${r.error}`));
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setErr(null);
    const key = nextKey.current++;
    setPending((cur) => [...cur, { key, body, sentAt: new Date().toISOString(), failed: false }]);
    setText("");
    input.current?.focus();
    void deliver(key, body);
  };

  const retry = (p: PendingMsg) => {
    setErr(null);
    setPending((cur) => cur.map((x) => (x.key === p.key ? { ...x, failed: false } : x)));
    void deliver(p.key, p.body);
  };

  const today = riyadhDateString();
  const yesterday = addDays(today, -1);
  const dayLabel = (iso: string) => {
    const d = riyadhDateString(new Date(iso));
    if (d === today) return t("common.today");
    if (d === yesterday) return t("cust.chat.yesterday");
    return fmtDate(d, locale);
  };

  let lastDay = "";
  return (
    <>
      <div className="chat" style={{ flex: "1 0 auto" }}>
        {msgs.length === 0 && pending.length === 0 ? <div className="empty">{t("cust.chat.empty")}</div> : null}
        {msgs.map((m) => {
          const d = riyadhDateString(new Date(m.sentAt));
          const pill = d !== lastDay ? <span className="daypill">{dayLabel(m.sentAt)}</span> : null;
          lastDay = d;
          const me = m.senderRole === "customer";
          return (
            <FragmentWithKey key={m.id}>
              {pill}
              <div className={`bub ${me ? "me" : ""}`.trim()}>
                {m.body}
                <small>{fmtTime(m.sentAt, locale)}</small>
              </div>
            </FragmentWithKey>
          );
        })}
        {pending.map((p) => (
          <div key={`p${p.key}`} className={`bub me ${p.failed ? "failed" : "sending"}`} aria-live="polite">
            {p.body}
            {p.failed ? (
              <span className="bub-fail">
                <Icon name="alert" size={14} />
                {t("chat.notSent")} ·
                <button type="button" onClick={() => retry(p)}>
                  {t("chat.retry")}
                </button>
              </span>
            ) : (
              <small>{t("chat.sending")}</small>
            )}
          </div>
        ))}
        {!open ? (
          <div className="alert ye" style={{ marginTop: 8 }}>
            <Icon name="lock" />
            <span>{closedText}</span>
          </div>
        ) : null}
      </div>
      {unseen > 0 ? (
        <div className="new-pill">
          <button type="button" onClick={jump}>
            {t("chat.newMessages")} <span className="n">({unseen})</span> <Icon name="chevd" />
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="chat-in">
          <form
            className="chatin"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
              {err ? (
                <div className="form-err" role="alert" style={{ margin: 0, padding: "6px 12px" }}>
                  {err}
                </div>
              ) : null}
              <input ref={input} className="in" placeholder={t("cust.chat.placeholder")} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label={t("cust.chat.placeholder")} enterKeyHint="send" />
            </div>
            {/* only the button waits for text; the field itself stays usable (and focused) while sending */}
            <button type="submit" className="iconbtn g" aria-label={t("common.submit")} disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()}>
              <Icon name="send" />
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}

function FragmentWithKey({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
