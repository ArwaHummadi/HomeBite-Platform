"use client";
// Helpers for forms driven by Server Actions: a submit button that shows a pending state, and a
// confirm button for destructive actions (uses a bottom sheet style message, not window.confirm).
// The pending state comes from the surrounding <ActionForm> (which submits with a transition), or
// from useFormStatus inside a plain <form action>.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useFormPending } from "@/components/auth/ActionForm";

export function SubmitBtn({ children, pendingText, className = "btn g w", disabled }: { children: ReactNode; pendingText?: string; className?: string; disabled?: boolean }) {
  const pending = useFormPending();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={pending}>
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

/** Layer of the confirmation sheet: above the tab bar, the floating bars and the offer banner. */
const CONFIRM_SHEET_Z = 60;

/**
 * Two-step confirmation inside a form: first click reveals the confirm/cancel pair (D3 sheets 4-3,
 * 2-8, 5-4 show the same pattern as a bottom sheet). `sheet` renders it as a D3 bottom sheet.
 *
 * The sheet is portalled into <body> in a fixed column as wide as the phone frame:
 * rendered in place it was positioned against the scrolling page body, so after
 * scrolling down it opened off-screen and under the tab bar. The trigger button stays inside the
 * form; the confirm button submits that form with requestSubmit(), so ActionForm and plain
 * `<form action>` forms both work. The sheet closes by itself when the submission ends.
 */
export function ConfirmSubmit(props: {
  label: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  title?: ReactNode;
  message?: ReactNode;
  className?: string;
  confirmClassName?: string;
  sheet?: boolean;
  /**
   * Runs when the trigger is pressed, with the surrounding form. Return false to stop (the
   * form is then submitted so its own checks show the field messages), "submit" to send the form at
   * once without the sheet, or { message } to show text built from what the form holds now.
   */
  prepare?: (form: HTMLFormElement) => false | "submit" | { message?: ReactNode; title?: ReactNode };
}) {
  return props.sheet === false ? <InlineConfirm {...props} /> : <SheetConfirm {...props} />;
}

function SheetConfirm({
  label,
  confirmLabel,
  cancelLabel,
  title,
  message,
  className = "btn l w",
  confirmClassName = "btn red w",
  prepare,
}: {
  label: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  title?: ReactNode;
  message?: ReactNode;
  className?: string;
  confirmClassName?: string;
  prepare?: (form: HTMLFormElement) => false | "submit" | { message?: ReactNode; title?: ReactNode };
}) {
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState<{ message?: ReactNode; title?: ReactNode } | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const pending = useFormPending();
  const trigger = useRef<HTMLButtonElement>(null);
  const wasPending = useRef(false);
  const titleId = useId();
  useEffect(() => setHost(document.body), []);
  // the form answered (an error is shown in the form, or the page moved on): close the sheet
  useEffect(() => {
    if (wasPending.current && !pending) setOpen(false);
    wasPending.current = pending;
  }, [pending]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const close = () => {
    if (!pending) setOpen(false);
  };
  const confirm = () => {
    const form = trigger.current?.closest("form");
    if (form) form.requestSubmit();
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        onClick={() => {
          const form = trigger.current?.closest("form");
          if (prepare && form) {
            const r = prepare(form);
            if (r === false || r === "submit") {
              form.requestSubmit();
              return;
            }
            setLive(r);
          }
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {label}
      </button>
      {open && host
        ? createPortal(
            // `.ov`: a phone-width column; on a wide screen a centred dialog
            <div className="ov" style={{ position: "fixed", inset: 0, margin: "0 auto", zIndex: CONFIRM_SHEET_Z }}>
              <div className="dim" onClick={close} />
              <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} style={{ maxHeight: "88vh", overflowY: "auto" }}>
                <div className="grab" />
                <div className="errs">
                  <div className="erricon ne">
                    <svg className="i" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 11v5M12 8v.01" />
                    </svg>
                  </div>
                  {live?.title ?? title ? (
                    <b className="errt" id={titleId}>
                      {live?.title ?? title}
                    </b>
                  ) : null}
                  {live?.message ?? message ? <p className="errm">{live?.message ?? message}</p> : null}
                  <div className="stack">
                    <button type="button" className={confirmClassName} onClick={confirm} disabled={pending} aria-busy={pending} autoFocus>
                      {confirmLabel}
                    </button>
                    <button type="button" className="btn soft w" onClick={close} disabled={pending}>
                      {cancelLabel}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            host,
          )
        : null}
    </>
  );
}

/** The in-place variant (desk pages: the pair replaces the button inside the row or card). */
function InlineConfirm({
  label,
  confirmLabel,
  cancelLabel,
  title,
  message,
  className = "btn l w",
  confirmClassName = "btn red w",
}: {
  label: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  title?: ReactNode;
  message?: ReactNode;
  className?: string;
  confirmClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const pending = useFormPending();
  if (!open) {
    return (
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="stack">
      {title ? <b className="errt">{title}</b> : null}
      {message ? <p className="errm">{message}</p> : null}
      <div className="stack">
        <button type="submit" className={confirmClassName} disabled={pending}>
          {confirmLabel}
        </button>
        <button type="button" className="btn soft w" onClick={() => setOpen(false)} disabled={pending}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
