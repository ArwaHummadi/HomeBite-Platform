"use client";
// The floating Test Lab launcher: a small dark, monospace
// button with a hazard border at the bottom corner of the content side (away from the cook and admin
// sidebar), lifted above the tab bar and the cart bar on phones. It opens a short menu with links
// to the lab's tabs (in a new browser tab, so the app page stays as it is). Alt+T hides or shows it.
// Its look is deliberately not the app's: it is a developer tool. Not rendered on /testlab itself.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LAB_TAB_META } from "./tabs-meta";

const HIDE_KEY = "hb_testlab_launcher_hidden";
const SIDE_KEY = "hb_testlab_launcher_side";
const DOT_KEY = "hb_testlab_launcher_dot";

/** An open sheet or dialog of the app (the launcher hides on phones while one is open). */
const SHEET_SELECTOR = ".dim, .sheet, [role=dialog], dialog[open]";

const CSS = `
.hb-tl-l{position:fixed;z-index:1000;bottom:calc(16px + env(safe-area-inset-bottom,0px));font:12px/1.35 ui-monospace,"Cascadia Mono",Consolas,monospace;color:#E6EDF3}
.hb-tl-l.r{right:12px}
.hb-tl-l.l{left:12px}
@media (max-width:760px){
.hb-tl-l{bottom:calc(var(--hb-tabbar-h,64px) + 10px + env(safe-area-inset-bottom,0px))}
.hb-tl-l.r{right:6px}
.hb-tl-l.l{left:6px}
.hb-tl-l.sheet-open{display:none}
.hb-tl-btn{padding:2px 7px;font-size:11px}
}
.hb-tl-btn{display:flex;align-items:center;gap:5px;background:#0B0F14;color:#F5C400;border:2px solid #F5C400;border-image:repeating-linear-gradient(45deg,#F5C400 0 6px,#111 6px 12px) 2;padding:4px 8px;font:inherit;font-weight:700;letter-spacing:.04em;cursor:grab;opacity:.92;touch-action:none;user-select:none}
.hb-tl-btn:hover,.hb-tl-btn[aria-expanded=true]{opacity:1}
.hb-tl-dot{width:28px;height:28px;border-radius:50%;background:#0B0F14;border:2px solid #F5C400;color:#F5C400;font-size:13px;line-height:1;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;opacity:.85}
.hb-tl-btn:focus-visible,.hb-tl-dot:focus-visible,.hb-tl-menu a:focus-visible,.hb-tl-menu button:focus-visible{outline:2px solid #58A6FF;outline-offset:2px}
.hb-tl-menu{position:absolute;bottom:calc(100% + 6px);min-width:230px;background:#161B22;border:1px solid #30363D;border-radius:4px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.45)}
.hb-tl-l.r .hb-tl-menu{right:0}
.hb-tl-l.l .hb-tl-menu{left:0}
.hb-tl-menu .hd{padding:2px 6px 6px;color:#8B949E;border-bottom:1px solid #30363D;margin-bottom:4px}
.hb-tl-menu .hd b{color:#F5C400}
.hb-tl-menu a,.hb-tl-menu button{display:block;width:100%;text-align:left;background:none;border:0;color:#E6EDF3;font:inherit;padding:4px 6px;border-radius:3px;text-decoration:none;cursor:pointer}
.hb-tl-menu a:hover,.hb-tl-menu button:hover{background:#30363D}
.hb-tl-menu small{color:#8B949E}
`;

/** The order of the page the launcher sits on, if any (so the lab can open on it). */
function orderOfPath(path: string): number | null {
  const m = path.match(/^\/(?:cook\/|driver\/|admin\/)?orders\/(\d+)/);
  return m ? Number(m[1]) : null;
}

export default function Launcher({ env }: { env: string }) {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [side, setSide] = useState<"l" | "r">("r");
  const [dot, setDot] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);

  useEffect(() => {
    try {
      setHidden(sessionStorage.getItem(HIDE_KEY) === "1");
      setDot(sessionStorage.getItem(DOT_KEY) === "1");
      const saved = sessionStorage.getItem(SIDE_KEY);
      // default: the content side, the end of the reading direction
      setSide(saved === "l" || saved === "r" ? saved : document.documentElement.dir === "rtl" ? "l" : "r");
    } catch {
      /* storage blocked: stay visible */
    }
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "t" && e.key !== "T")) return;
      e.preventDefault();
      setHidden((h) => {
        const next = !h;
        try {
          sessionStorage.setItem(HIDE_KEY, next ? "1" : "0");
        } catch {
          /* ignore */
        }
        return next;
      });
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setOpen(false), [path]);

  // watch for an open sheet or dialog (a cheap check when the page structure changes)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      timer = null;
      setSheetOpen(!!document.querySelector(SHEET_SELECTOR));
    };
    check();
    const mo = new MutationObserver(() => {
      if (!timer) timer = setTimeout(check, 150);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  const remember = (key: string, value: string) => {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  };
  const setDotPersist = (v: boolean) => {
    setDot(v);
    setOpen(false);
    remember(DOT_KEY, v ? "1" : "0");
  };
  // drag sideways to dock on the other side; a click without a drag opens the menu
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (drag.current && Math.abs(e.clientX - drag.current.x) > 8) drag.current.moved = true;
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      const next = e.clientX < window.innerWidth / 2 ? "l" : "r";
      setSide(next);
      remember(SIDE_KEY, next);
    } else setOpen((o) => !o);
  };

  if (hidden || path.startsWith("/testlab")) return null;
  const order = orderOfPath(path);
  const hide = () => {
    try {
      sessionStorage.setItem(HIDE_KEY, "1");
    } catch {
      /* ignore */
    }
    setHidden(true);
  };

  return (
    <div className={`hb-tl-l ${side}${sheetOpen ? " sheet-open" : ""}`} data-testlab-launcher="">
      <style>{CSS}</style>
      {open ? (
        <div className="hb-tl-menu" role="menu" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          {/* the menu opens towards the page; its text is always English, left to right */}
          <div dir="rtl" lang="ar">
            <div className="hd">
              مختبر الاختبار · Test Lab
            </div>
            {order ? (
              <a role="menuitem" href={`/testlab?tab=dispatch&order=${order}`} target="_blank" rel="noopener noreferrer">
                هذا الطلب في المختبر (#{order}) ↗
              </a>
            ) : null}
            {LAB_TAB_META.map((t) => (
              <a key={t.id} role="menuitem" href={`/testlab?tab=${t.id}${order ? `&order=${order}` : ""}`} target="_blank" rel="noopener noreferrer">
                {t.labelAr} ↗
              </a>
            ))}
            <button type="button" role="menuitem" onClick={() => setDotPersist(true)}>
              تصغير الزر
            </button>
            <button type="button" role="menuitem" onClick={hide}>
              إخفاء الزر <small>(Alt+T لإظهاره)</small>
            </button>
          </div>
        </div>
      ) : null}
      {dot ? (
        <button type="button" className="hb-tl-dot" dir="ltr" lang="en" onClick={() => setDotPersist(false)} title="Test Lab (click to expand)" aria-label="Expand the Test Lab button">
          <span aria-hidden>🧪</span>
        </button>
      ) : (
        <button type="button" className="hb-tl-btn" dir="ltr" lang="en" aria-expanded={open} aria-haspopup="menu" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen((o) => !o))} title="Test Lab (drag sideways to move it, Alt+T hides it)">
          <span aria-hidden>🧪</span> Lab
        </button>
      )}
    </div>
  );
}
