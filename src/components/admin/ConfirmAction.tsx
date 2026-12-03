"use client";
// Two-step confirmation for the administrator's destructive actions (reject, suspend, end): the
// button opens a small centred card with the message, an optional reason field and confirm/cancel.
// The form posts to a Server Action with the FormState contract; the card closes on success and the
// outcome is said in a toast. Submitting with a transition (not <form action>)
// keeps the typed reason after an error; the reason is checked here first (no browser bubble).
import { startTransition, useActionState, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import type { FormState } from "@/components/auth/formState";
import { Icon } from "@/components/icons";
import { useNotice } from "@/components/Notice";
import { useT } from "@/i18n/client";
import { fieldText, fillText as fill } from "@/lib/formCodes";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export default function ConfirmAction({
  action,
  texts,
  hidden,
  label,
  confirmLabel,
  title,
  message,
  reason,
  className = "btn soft sm",
  confirmClassName = "btn red w",
  icon = "alert",
}: {
  action: Action;
  texts: Record<string, string>;
  hidden: Record<string, string | number>;
  label: ReactNode;
  confirmLabel: ReactNode;
  title: ReactNode;
  message?: ReactNode;
  /** adds a required textarea (e.g. the rejection reason) */
  reason?: { name: string; label: string };
  className?: string;
  confirmClassName?: string;
  icon?: string;
}) {
  const t = useT();
  const notice = useNotice();
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    try {
      return await action(prev, fd);
    } catch (e) {
      unstable_rethrow(e);
      return { error: typeof navigator !== "undefined" && navigator.onLine === false ? "network" : "server" };
    }
  }, null);
  useEffect(() => {
    if (!state?.ok) return;
    setOpen(false);
    const text = texts[state.ok] ?? texts.saved ?? texts.done;
    if (text) notice.ok(fill(text, state.vars));
    // once per answer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const error = state?.error ? fill(texts[state.error] ?? texts.generic ?? state.error, state.vars) : null;
  const reasonCode = missing ? "required" : reason ? state?.fields?.[reason.name] : undefined;
  const reasonErr = reasonCode ? fieldText(reasonCode, texts) : null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    if (reason && !String(fd.get(reason.name) ?? "").trim()) {
      setMissing(true);
      e.currentTarget.querySelector<HTMLTextAreaElement>("textarea")?.focus();
      return;
    }
    setMissing(false);
    startTransition(() => formAction(fd));
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open ? (
        <div role="presentation" onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 60, display: "grid", placeItems: "center", background: "rgba(22,32,26,.45)", padding: 16 }}>
          <form onSubmit={submit} noValidate role="dialog" aria-modal="true" className="card center" style={{ width: "min(440px, 100%)", background: "#fff" }} onClick={(e) => e.stopPropagation()}>
            {Object.entries(hidden).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={String(v)} />
            ))}
            <div className="erricon ne">
              <Icon name={icon} />
            </div>
            <b className="errt">{title}</b>
            {message ? <p className="errm">{message}</p> : null}
            {reason ? (
              <div className="field" style={{ textAlign: "start" }}>
                <label htmlFor={`${reason.name}-confirm`}>{reason.label}</label>
                <textarea id={`${reason.name}-confirm`} className="in" name={reason.name} required rows={3} aria-invalid={reasonErr ? true : undefined} onChange={() => setMissing(false)} />
                {reasonErr ? <span className="err">{reasonErr}</span> : null}
              </div>
            ) : null}
            {error ? (
              <div className="form-err" role="alert">
                {error}
              </div>
            ) : null}
            <div className="stack">
              <button type="submit" className={confirmClassName} disabled={pending} aria-busy={pending}>
                {confirmLabel}
              </button>
              <button type="button" className="btn soft w" onClick={() => setOpen(false)} disabled={pending}>
                {t("common.cancel")}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
