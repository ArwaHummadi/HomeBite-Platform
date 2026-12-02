"use client";
// Bottom sheets, dims and floating bars of the phone screens (D3 .sheet/.dim/.cart-bar/.chatin).
// The window scrolls, so these are portalled to <body> inside a fixed column that has
// the same width as .app-phone; the D3 classes then position themselves against that column.
// The column is the class `.ov`; on a wide screen the dim covers the window and a sheet
// becomes a centred dialog (globals.css). A sheet with `dock` opens inside the page's `.dk-dock` box
// instead (the booking panel beside the package calendar), without a dim.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { useIsDesk } from "@/components/nav/useDesk";
import { useT } from "@/i18n/client";

export default function Overlay({ children, dim = false, onClose, zIndex = 50 }: { children: ReactNode; dim?: boolean; onClose?: () => void; zIndex?: number }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    if (!dim || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dim, onClose]);
  if (!host) return null;
  return createPortal(
    <div className="ov" style={{ position: "fixed", inset: 0, margin: "0 auto", zIndex, pointerEvents: dim ? "auto" : "none" }}>
      {dim ? <div className="dim" onClick={onClose} /> : null}
      {/* pointer-events is inherited: the sheet / bar children receive clicks, the empty space does not */}
      <div style={{ pointerEvents: "auto" }}>{children}</div>
    </div>,
    host,
  );
}

/** A D3 bottom sheet with the grab handle. */
export function Sheet({ children, onClose, style, dock = false }: { children: ReactNode; onClose?: () => void; style?: React.CSSProperties; dock?: boolean }) {
  const t = useT();
  const desk = useIsDesk();
  // read during render: a sheet only opens after a tap, when the page (and its dock box) is in place
  const dockEl = dock && desk && typeof document !== "undefined" ? document.querySelector<HTMLElement>(".dk-dock") : null;
  useEffect(() => {
    if (!dockEl || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dockEl, onClose]);
  if (dockEl) {
    return createPortal(
      <div className="sheet" role="region">
        {onClose ? (
          <div className="row" style={{ justifyContent: "flex-end", marginBottom: -6 }}>
            <button type="button" className="iconbtn" onClick={onClose} aria-label={t("common.close")}>
              <Icon name="x" />
            </button>
          </div>
        ) : null}
        {children}
      </div>,
      dockEl,
    );
  }
  return (
    <Overlay dim onClose={onClose}>
      <div className="sheet" style={{ maxHeight: "88dvh", overflowY: "auto", overscrollBehavior: "contain", ...style }}>
        <div className="grab" />
        {children}
      </div>
    </Overlay>
  );
}

/** Message sheet (D3 sheet_msg): icon, title, lines and stacked buttons. */
export function MessageSheet({
  icon = "alert",
  tone = "",
  title,
  lines,
  buttons,
  onClose,
  error,
}: {
  icon?: string;
  tone?: "" | "am" | "ne";
  title: ReactNode;
  lines: ReactNode[];
  buttons: { label: ReactNode; onClick: () => void; cls: string; disabled?: boolean }[];
  onClose?: () => void;
  error?: string | null;
}) {
  return (
    <Sheet onClose={onClose}>
      <div className="errs" style={{ paddingBottom: 10 }}>
        <div className={`erricon ${tone}`.trim()}>
          <Icon name={icon} />
        </div>
        <b className="errt">{title}</b>
        {lines.map((l, i) => (
          <p key={i} className="errm" style={i ? { marginTop: 0 } : undefined}>
            {l}
          </p>
        ))}
        {error ? (
          <div className="form-err" role="alert" style={{ textAlign: "start" }}>
            {error}
          </div>
        ) : null}
        {buttons.map((b, i) => (
          <button key={i} type="button" className={`btn ${b.cls} w lg`} style={i ? { marginTop: 8 } : undefined} onClick={b.onClick} disabled={b.disabled}>
            {b.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
