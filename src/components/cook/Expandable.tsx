"use client";
// Expandable row of the cook screens (D3 10 orders `.ord` → `.odet`, D3 11 preparation list `.pi` →
// `.pdet`). The head and the detail are rendered on the server and passed as children; this component
// only keeps the open state. `actions` (accept / reject buttons in the head) do not toggle the row.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";

export default function Expandable({ kind, isNew = false, defaultOpen = false, head, actions, children }: { kind: "ord" | "pi"; isNew?: boolean; defaultOpen?: boolean; head: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const cls = [kind, isNew ? "new" : "", open ? "open" : ""].filter(Boolean).join(" ");
  return (
    <>
      <div className={cls} role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={(e) => (e.key === "Enter" || e.key === " " ? (e.preventDefault(), setOpen((v) => !v)) : undefined)} style={{ cursor: "pointer" }}>
        <span className="chev">
          <Icon name={open ? "chevd" : "chevl"} />
        </span>
        {head}
        {actions ? (
          <div className="c6" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            {actions}
          </div>
        ) : null}
      </div>
      {open ? <div className={kind === "ord" ? "odet" : "pdet"}>{children}</div> : null}
    </>
  );
}
