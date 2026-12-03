"use client";
// Expandable order rows of the administrator (D3 cook/admin order lists: .ord head + .odet detail).
// The head and the detail are rendered on the server and passed as nodes; this component only
// keeps which row is open.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";

export interface OrderRowNode {
  id: number;
  head: ReactNode;
  detail: ReactNode;
  tone?: "" | "new";
}

export default function OrderRows({ rows, header }: { rows: OrderRowNode[]; header?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      {header ? <div className="ord h">{header}</div> : null}
      {rows.map((r) => {
        const on = open === r.id;
        return (
          <div key={r.id}>
            <div className={`ord ${r.tone ?? ""} ${on ? "open" : ""}`.trim()} role="button" tabIndex={0} aria-expanded={on} onClick={() => setOpen(on ? null : r.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " " ? (e.preventDefault(), setOpen(on ? null : r.id)) : null)} style={{ cursor: "pointer" }}>
              {r.head}
              <span className="chev">
                <Icon name={on ? "x" : "chevd"} />
              </span>
            </div>
            {on ? <div className="odet">{r.detail}</div> : null}
          </div>
        );
      })}
    </div>
  );
}
