"use client";
// Cook registration as a wizard of three steps: account, kitchen, documents. It lives inside
// the page's <ActionForm>, and every step stays mounted (only hidden), so all typed values are kept
// and the last submit sends everything. "Next" checks only the fields of the current step, with the
// form's own checks and messages; a server error (or a late browser error) jumps back to the step
// that holds the first wrong field.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { checkControl, controlsOf, useActionFormContext } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";

export interface WizardLabels {
  /** "Step {n} of {total}" */
  stepOf: string;
  titles: string[];
  next: string;
  back: string;
}

/** Fields that live in hidden inputs (no browser check of their own) and the code they report when empty. */
const HIDDEN_REQUIRED: Record<string, string> = { latitude: "location" };

function cssName(name: string): string {
  return CSS.escape(name);
}

/** One line of the review step: the label and the control (by name) whose value it shows. */
export interface ReviewRow {
  label: string;
  name: string;
  /** password: dots instead of the value; location: latitude and longitude together */
  kind?: "text" | "password" | "location";
}

export interface ReviewConfig {
  /** short sentence above the list */
  hint: string;
  /** shown for an empty value */
  notSet: string;
  rows: ReviewRow[];
}

function reviewValue(form: HTMLFormElement, row: ReviewRow): string {
  const el = form.elements.namedItem(row.name);
  if (!el) return "";
  if (row.kind === "location") {
    const lat = (form.elements.namedItem("latitude") as HTMLInputElement | null)?.value;
    const lng = (form.elements.namedItem("longitude") as HTMLInputElement | null)?.value;
    return lat && lng ? `${lat}, ${lng}` : "";
  }
  if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.text ?? "";
  if (el instanceof HTMLInputElement && el.type === "file") return el.files?.[0]?.name ?? "";
  const value = (el as HTMLInputElement | HTMLTextAreaElement).value ?? "";
  return row.kind === "password" && value ? "••••••••" : value;
}

export default function CookRegisterWizard({ steps, labels, submit, review }: { steps: ReactNode[]; labels: WizardLabels; submit: ReactNode; review?: ReviewConfig }) {
  const ctx = useActionFormContext();
  const root = useRef<HTMLDivElement>(null);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState<{ label: string; value: string }[]>([]);
  const focusAfter = useRef<{ step: number; name?: string } | null>(null);
  const total = steps.length + (review ? 1 : 0);
  const last = total - 1;
  const fields = ctx?.fields ?? {};
  const fieldsKey = JSON.stringify(fields);

  const form = () => root.current?.closest("form") ?? null;

  /** Step that holds a field (its control or its message), or -1. */
  const stepOf = (name: string): number => panels.current.findIndex((p) => !!p?.querySelector(`[name="${cssName(name)}"], [data-err-for="${cssName(name)}"]`));

  const focusField = (name: string | undefined, at: number) => {
    const panel = panels.current[at];
    if (!panel) return;
    const target = name ? panel.querySelector<HTMLElement>(`[name="${cssName(name)}"]:not([type="hidden"])`) : panel.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea");
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    } else if (name) {
      panel.querySelector(`[data-err-for="${cssName(name)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };

  // The last step (review): read what the form holds now.
  useEffect(() => {
    if (!review || step !== steps.length) return;
    const f = form();
    if (f) setSummary(review.rows.map((r) => ({ label: r.label, value: reviewValue(f, r) })));
    // review rows are static
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // After a step change, focus what the change was for.
  useEffect(() => {
    const f = focusAfter.current;
    if (f && f.step === step) {
      focusAfter.current = null;
      focusField(f.name, step);
    }
  }, [step]);

  // An answer with wrong fields: go to the first step that holds one (when the current step holds none).
  useEffect(() => {
    const names = Object.keys(fields);
    if (!names.length) return;
    const holders = names.map((n) => ({ n, s: stepOf(n) })).filter((x) => x.s >= 0);
    if (!holders.length || holders.some((x) => x.s === step)) return;
    const first = holders.reduce((a, b) => (b.s < a.s ? b : a));
    focusAfter.current = { step: first.s, name: first.n };
    setStep(first.s);
    // `fields` is keyed by fieldsKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldsKey]);

  const next = () => {
    const f = form();
    const panel = panels.current[step];
    if (!f || !panel || !ctx) return;
    const found: Record<string, string> = {};
    const names: string[] = [];
    for (const el of controlsOf(f)) {
      if (!panel.contains(el)) continue;
      names.push(el.name);
      if (found[el.name]) continue;
      const code = checkControl(el, f);
      if (code) found[el.name] = code;
    }
    for (const [name, code] of Object.entries(HIDDEN_REQUIRED)) {
      const hidden = panel.querySelector<HTMLInputElement>(`input[type="hidden"][name="${cssName(name)}"]`);
      if (!hidden) continue;
      names.push(name);
      if (!hidden.value) found[name] = code;
    }
    for (const name of names) ctx.report(name, found[name] ?? null);
    const firstWrong = names.find((n) => found[n]);
    if (firstWrong) {
      focusField(firstWrong, step);
      return;
    }
    focusAfter.current = { step: step + 1 };
    setStep(step + 1);
    root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const back = () => {
    focusAfter.current = { step: step - 1 };
    setStep(step - 1);
    root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  // Enter inside a field moves to the next step instead of sending the form early.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || step === last) return;
    const el = e.target;
    if (el instanceof HTMLInputElement && el.type !== "file" && el.type !== "checkbox" && el.type !== "radio") {
      e.preventDefault();
      next();
    }
  };

  return (
    <div ref={root} onKeyDown={onKeyDown}>
      <div className="row mb" style={{ gap: 6, flexWrap: "wrap" }} aria-label={labels.stepOf.replace("{n}", String(step + 1)).replace("{total}", String(total))}>
        {labels.titles.map((title, i) => (
          <span key={title} className={`chip ${i < step ? "gr" : i === step ? "dk" : ""}`} aria-current={i === step ? "step" : undefined}>
            {i < step ? <Icon name="check" /> : null} {i + 1}. {title}
          </span>
        ))}
      </div>
      <div className="sec" style={{ marginTop: 0 }} aria-live="polite">
        {labels.stepOf.replace("{n}", String(step + 1)).replace("{total}", String(total))}
      </div>
      {steps.map((node, i) => (
        <div
          key={i}
          ref={(el) => {
            panels.current[i] = el;
          }}
          hidden={i !== step}
        >
          {node}
        </div>
      ))}
      {review ? (
        <div hidden={step !== steps.length} data-testid="review-step">
          <p className="muted sm" style={{ margin: "0 0 10px" }}>
            {review.hint}
          </p>
          <div className="glass" style={{ padding: "6px 16px" }}>
            {summary.map((r) => (
              <div key={r.label} className="row" style={{ gap: 10, padding: "9px 0", borderBottom: "1px solid var(--line, #E5E9E4)", alignItems: "flex-start" }}>
                <span className="muted sm" style={{ width: 130, flexShrink: 0 }}>
                  {r.label}
                </span>
                <b style={{ flex: 1, overflowWrap: "anywhere" }}>{r.value || review.notSet}</b>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <div className="row" style={{ gap: 10, marginTop: 6 }}>
        {step > 0 ? (
          <button type="button" className="btn l lg" onClick={back}>
            {labels.back}
          </button>
        ) : null}
        {step < last ? (
          <button type="button" className="btn g lg" onClick={next} style={{ flex: 1 }}>
            {labels.next}
          </button>
        ) : (
          <div style={{ flex: 1 }}>{submit}</div>
        )}
      </div>
    </div>
  );
}
