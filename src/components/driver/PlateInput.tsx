"use client";
// Saudi plate input: two boxes side by side, numbers and letters,
// with a live preview drawn like the plate (Arabic on top, Latin below). Arabic or Latin letters and
// Arabic-Indic or Latin digits are accepted; the rules are in src/domain/plate.ts and run again on
// the server. A wrong part reports its code to the surrounding ActionForm (custom validity), so the
// message appears under the boxes in the page language and the focus goes to the wrong box.
import { useEffect, useId, useRef, useState } from "react";
import { FieldErr } from "@/components/auth/ActionForm";
import { useT } from "@/i18n/client";
import { parsePlateDigits, parsePlateLetters, PLATE_DIGITS_MAX, previewPlateLetters, toArabicDigits, toAsciiDigits } from "@/domain/plate";

/** Longest text accepted in the letters box (three letters with spaces, «هـ» counts two). */
const LETTERS_INPUT_MAX = 8;

function digitsCode(raw: string): string {
  const r = parsePlateDigits(raw);
  return r.ok || r.code === "required" ? "" : r.code;
}
function lettersCode(raw: string): string {
  const r = parsePlateLetters(raw);
  return r.ok || r.code === "required" ? "" : r.code;
}

export default function PlateInput({ defaultDigits = "", defaultLetters = "" }: { defaultDigits?: string; defaultLetters?: string }) {
  const t = useT();
  const [digits, setDigits] = useState(defaultDigits);
  const [letters, setLetters] = useState(defaultLetters);
  const digitsRef = useRef<HTMLInputElement>(null);
  const lettersRef = useRef<HTMLInputElement>(null);
  const id = useId();

  // the browser check of the form reads these codes (empty = valid; "required" is the native check)
  useEffect(() => digitsRef.current?.setCustomValidity(digitsCode(digits)), [digits]);
  useEffect(() => lettersRef.current?.setCustomValidity(lettersCode(letters)), [letters]);

  const shownDigits = toAsciiDigits(digits).replace(/\D/g, "").slice(0, PLATE_DIGITS_MAX);
  const shownLetters = previewPlateLetters(letters);
  const tidy = () => {
    const d = parsePlateDigits(digits);
    if (d.ok) setDigits(d.digits);
    const l = parsePlateLetters(letters);
    if (l.ok) setLetters(l.letters.join(" "));
  };
  const cell = { padding: "6px 10px", textAlign: "center" as const, fontWeight: 700, minHeight: 34 };

  return (
    <div className="field" data-test="plate-input">
      <div className="grid2">
        <div>
          <label className="xs muted" htmlFor={`${id}-d`}>
            {t("veh.plateDigits")}
          </label>
          <input ref={digitsRef} id={`${id}-d`} className="in ltr n" name="plateDigits" value={digits} onChange={(e) => setDigits(e.target.value)} onBlur={tidy} required inputMode="numeric" autoComplete="off" maxLength={PLATE_DIGITS_MAX} placeholder="4521" dir="ltr" aria-describedby={`${id}-h`} />
        </div>
        <div>
          <label className="xs muted" htmlFor={`${id}-l`}>
            {t("veh.plateLetters")}
          </label>
          <input ref={lettersRef} id={`${id}-l`} className="in" name="plateLetters" value={letters} onChange={(e) => setLetters(e.target.value)} onBlur={tidy} required autoComplete="off" autoCapitalize="characters" maxLength={LETTERS_INPUT_MAX} placeholder="ا ب ح / ABJ" dir="auto" aria-describedby={`${id}-h`} />
        </div>
      </div>
      <FieldErr name="plateDigits" />
      <FieldErr name="plateLetters" />
      <small className="muted sm" id={`${id}-h`}>
        {t("veh.plateHint")}
      </small>
      <div className="row" style={{ marginTop: 6, gap: 10 }}>
        <span className="xs muted">{t("veh.platePreview")}</span>
        <div dir="ltr" aria-label={t("veh.platePreview")} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "2px solid var(--ink)", borderRadius: 10, overflow: "hidden", background: "#fff", minWidth: 180 }} data-test="plate-preview">
          <div style={{ borderRight: "1px solid var(--line)" }}>
            <div className="n" style={{ ...cell, borderBottom: "1px solid var(--line)" }}>{shownDigits ? toArabicDigits(shownDigits) : "—"}</div>
            <div className="n" style={cell}>{shownDigits || "—"}</div>
          </div>
          <div>
            <div dir="rtl" style={{ ...cell, borderBottom: "1px solid var(--line)" }}>{shownLetters.length ? shownLetters.map((l) => l.ar).join(" ") : "—"}</div>
            <div style={cell}>{shownLetters.length ? shownLetters.map((l) => l.en).join(" ") : "—"}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
