"use client";
// Delivery windows on the admin settings page: one row per window with a start and an end time
// chosen from lists, so the stored text ("08:00-10:00 فطور; 12:00-14:00 غداء; …") is always in the
// right form. The names of the windows are kept as they are.
import { useState } from "react";
import { parseWindows } from "@/domain/settings";

/** Times offered in the lists: every half hour of the day. */
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export default function WindowsField({ name, id, value, labels }: { name: string; id: string; value: string; labels: { from: string; to: string } }) {
  const [rows, setRows] = useState(() => parseWindows(value));
  const set = (i: number, part: "start" | "end", v: string) => setRows((r) => r.map((w, j) => (j === i ? { ...w, [part]: v } : w)));
  const text = rows.map((w) => `${w.start}-${w.end} ${w.name}`.trim()).join("; ");
  // a stored time that is not on the half hour stays selectable
  const options = (current: string) => (TIMES.includes(current) ? TIMES : [...TIMES, current].sort());
  return (
    <div id={id} className="win-rows">
      <input type="hidden" name={name} value={text} />
      {rows.map((w, i) => (
        <div className="win-row" key={i}>
          <b>{w.name}</b>
          <label className="sm muted">
            {labels.from}
            <select className="in n" value={w.start} onChange={(e) => set(i, "start", e.target.value)} aria-label={`${w.name} ${labels.from}`}>
              {options(w.start).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="sm muted">
            {labels.to}
            <select className="in n" value={w.end} onChange={(e) => set(i, "end", e.target.value)} aria-label={`${w.name} ${labels.to}`}>
              {options(w.end).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
      ))}
    </div>
  );
}
