"use client";
// Multi-select chips (D3 12: weekdays and allergens of a meal) that post as repeated hidden inputs.
import { useState } from "react";

export default function ChipPicker({ name, options, initial = [], onTone = "dk" }: { name: string; options: { key: string; label: string }[]; initial?: string[]; onTone?: "dk" | "gr" }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(initial));
  const toggle = (k: string) =>
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  return (
    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      {options.map((o) => {
        const on = sel.has(o.key);
        return (
          <button key={o.key} type="button" className={`chip ${on ? onTone : ""}`.trim()} style={{ padding: "7px 12px", border: 0, cursor: "pointer", font: "inherit", fontWeight: 600 }} aria-pressed={on} onClick={() => toggle(o.key)}>
            {o.label}
          </button>
        );
      })}
      {[...sel].map((k) => (
        <input key={k} type="hidden" name={name} value={k} />
      ))}
    </div>
  );
}
