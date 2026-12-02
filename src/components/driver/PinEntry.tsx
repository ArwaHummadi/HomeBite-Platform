"use client";
// PIN boxes of the delivery confirmation (D3 14 ".pinbox", setting pin_length): one input per
// digit, auto-advance, paste support, a hidden "pin" field for the Server Action and the confirm
// button, enabled only when every box is filled.
import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { FieldErr, useFormPending } from "@/components/auth/ActionForm";
import { digitsOnly } from "@/lib/digits";

function ConfirmBtn({ label, pendingLabel, disabled }: { label: string; pendingLabel: string; disabled: boolean }) {
  const pending = useFormPending(); // ActionForm submits with a transition
  return (
    <button type="submit" className={`btn sp ${disabled ? "off" : ""}`.trim()} style={{ padding: "16px 10px", width: "100%", marginTop: 10 }} disabled={disabled || pending} data-test="confirm-delivery">
      {pending ? pendingLabel : label}
    </button>
  );
}

export default function PinEntry({ length, label, pendingLabel }: { length: number; label: string; pendingLabel: string }) {
  const n = Math.max(3, Math.min(8, length));
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: n }, () => ""));
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const pin = digits.join("");
  const complete = digits.every((d) => d !== "");

  const setAt = (i: number, v: string) => setDigits((d) => d.map((x, k) => (k === i ? v : x)));
  const focus = (i: number) => refs.current[Math.max(0, Math.min(n - 1, i))]?.focus();

  const onChange = (i: number, raw: string) => {
    const v = digitsOnly(raw); // Arabic-Indic digits count too
    if (!v) {
      setAt(i, "");
      return;
    }
    if (v.length > 1) {
      // several digits typed or pasted into one box
      setDigits((d) => d.map((x, k) => (k >= i && k - i < v.length ? v[k - i] : x)));
      focus(i + v.length);
      return;
    }
    setAt(i, v);
    focus(i + 1);
  };
  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i]) focus(i - 1);
    if (e.key === "ArrowLeft") focus(i - 1);
    if (e.key === "ArrowRight") focus(i + 1);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const v = digitsOnly(e.clipboardData.getData("text")).slice(0, n);
    if (!v) return;
    e.preventDefault();
    setDigits(Array.from({ length: n }, (_, k) => v[k] ?? ""));
    focus(v.length);
  };

  return (
    <div>
      <input type="hidden" name="pin" value={pin} />
      {/* the boxes share the row and shrink on a narrow phone; the button sits on its own row below */}
      <div className="row" style={{ gap: 6, direction: "ltr", flexWrap: "nowrap" }}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="pinbox"
            style={{ border: 0, textAlign: "center", font: "inherit", fontSize: 26, fontWeight: 700, flex: "1 1 0", minWidth: 0, maxWidth: 52, height: 56, padding: 0, outline: "none" }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={n}
            value={d}
            aria-label={`PIN ${i + 1}`}
            data-test={`pin-${i}`}
            onChange={(e) => onChange(i, e.target.value)}
            onKeyDown={(e) => onKey(i, e)}
            onPaste={onPaste}
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
      <ConfirmBtn label={label} pendingLabel={pendingLabel} disabled={!complete} />
      <FieldErr name="pin" />
    </div>
  );
}
