"use client";
// One notice system for every portal: short toasts for success and errors, in the
// existing `.toast` style (dark pill). Each portal layout mounts <NoticeProvider>; components call
// useNotice().ok(text) / .error(text). Success toasts hide by themselves; error toasts stay until
// they are closed or the page changes. After a redirect, the one-time cookie hb_notice (set on the
// server with flashNotice) is read here once and shown.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { cookieValue, decodeNotice, NOTICE_COOKIE, type NoticeTone } from "@/lib/notice";

/** How long a success toast stays, in milliseconds. */
const OK_MS = 4000;
/** At most this many toasts at once; older ones leave first. */
const MAX_VISIBLE = 3;

export interface NoticeApi {
  show: (text: string, tone?: NoticeTone) => void;
  ok: (text: string) => void;
  error: (text: string) => void;
}

interface Item {
  id: number;
  tone: NoticeTone;
  text: string;
}

const NOOP: NoticeApi = { show: () => {}, ok: () => {}, error: () => {} };
const NoticeContext = createContext<NoticeApi | null>(null);

/** The portal's notice functions; outside a provider (e.g. the payment page) they do nothing. */
export function useNotice(): NoticeApi {
  return useContext(NoticeContext) ?? NOOP;
}

export default function NoticeProvider({ placement = "phone", children }: { placement?: "phone" | "desk"; children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((list) => list.filter((n) => n.id !== id));
  }, []);

  const show = useCallback(
    (text: string, tone: NoticeTone = "ok") => {
      if (!text) return;
      const id = nextId.current++;
      setItems((list) => [...list.filter((n) => n.text !== text), { id, tone, text }].slice(-MAX_VISIBLE));
      if (tone === "ok") timers.current.set(id, setTimeout(() => dismiss(id), OK_MS));
    },
    [dismiss],
  );

  const api = useMemo<NoticeApi>(() => ({ show, ok: (s) => show(s, "ok"), error: (s) => show(s, "error") }), [show]);

  // A new page: error toasts of the previous page go, then the one-time notice of a redirect shows.
  useEffect(() => {
    setItems((list) => list.filter((n) => n.tone === "ok"));
    const raw = cookieValue(document.cookie, NOTICE_COOKIE);
    if (raw === null) return;
    document.cookie = `${NOTICE_COOKIE}=; Max-Age=0; path=/; SameSite=Lax`;
    const flash = decodeNotice(raw);
    if (flash) show(t(flash.key, flash.vars), flash.tone);
    // t changes with the language only; the cookie is read once per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, show]);

  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const timer of all.values()) clearTimeout(timer);
      all.clear();
    };
  }, []);

  return (
    <NoticeContext.Provider value={api}>
      {children}
      <div className={`toasts ${placement}`} aria-live="polite">
        {items.map((n) => (
          <div key={n.id} className={`toast ${n.tone}`} role={n.tone === "error" ? "alert" : "status"}>
            <Icon name={n.tone === "error" ? "alert" : "checkc"} />
            <span className="sp">{n.text}</span>
            <button type="button" className="toast-x" onClick={() => dismiss(n.id)} aria-label={t("common.close")}>
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
    </NoticeContext.Provider>
  );
}
