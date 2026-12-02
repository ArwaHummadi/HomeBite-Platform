"use client";
// Delivery PIN boxes (D3 `.pinbox`): one digit per box, auto-advance, written to a hidden `pin` input
// for the Server Action (D2 I.5 step 11: the cook enters the customer's PIN at pickup).
import { useRef, useState } from "react";
import { digitsOnly } from "@/lib/digits";

export default function PinEntry({ length = 4, name = "pin" }: { length?: number; name?: string }) {
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length }, () => ""));
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const set = (i: number, v: string) => {
    const d = digitsOnly(v).slice(-1); // Arabic-Indic digits count too
    setDigits((prev) => {
      const next = [...prev];
      next[i] = d;
      return next;
    });
    if (d && i < length - 1) refs.current[i + 1]?.focus();
  };
  return (
    <div className="row" style={{ gap: 8, direction: "ltr", justifyContent: "flex-start" }}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="pinbox"
          style={{ border: 0, textAlign: "center", font: "inherit", fontSize: 26, fontWeight: 700, outline: "none" }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={d}
          aria-label={`PIN ${i + 1}`}
          onChange={(e) => set(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus();
          }}
          onPaste={(e) => {
            const text = digitsOnly(e.clipboardData.getData("text")).slice(0, length);
            if (text.length > 1) {
              e.preventDefault();
              setDigits(Array.from({ length }, (_, k) => text[k] ?? ""));
              refs.current[Math.min(text.length, length) - 1]?.focus();
            }
          }}
        />
      ))}
      <input type="hidden" name={name} value={digits.join("")} />
    </div>
  );
}
