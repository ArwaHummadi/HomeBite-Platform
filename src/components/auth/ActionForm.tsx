"use client";
// Form driven by a Server Action, used by every form of the four portals.
// The action returns codes (FormState); the `texts` map (built on the server with t())
// turns them into messages. Fields stay server-rendered children; <FieldErr name> shows the error of
// one field from the shared context.
//
// - It submits with onSubmit + startTransition, not <form action>, so React 19 does not reset the
//   fields after an answer: every value stays after an error. Only the password fields are emptied
//   after each server answer; <PasswordInput> listens for that.
// - The browser checks the fields first with our own messages in the page language (noValidate, so
//   no browser bubbles), then the server stays the authority. The first wrong field gets the focus.
// - A success shows the green line and a toast. A thrown action or a lost connection shows a message
//   in the form instead of the error page, and nothing typed is lost.
import { createContext, startTransition, useActionState, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { unstable_rethrow } from "next/navigation";
import { useNotice } from "@/components/Notice";
import { codeFromValidity, fieldText, fillText, isSaudiMobile } from "@/lib/formCodes";
import { passwordOk } from "@/lib/password";
import { ACTION_BODY_LIMIT_BYTES, clientFileProblem, type UploadKind } from "@/lib/uploads";
import type { FormState } from "./formState";

export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

interface FormCtx {
  /** field name -> code currently shown (browser checks first, then the server's answer) */
  fields: Record<string, string>;
  texts: Record<string, string>;
  pending: boolean;
  /** bumped after every server answer; <PasswordInput> empties itself (all, or only `names`) */
  secrets: { round: number; names: string[] | null };
  /** a control reports its own problem at once (e.g. <FileInput> after a file is picked); null clears */
  report: (name: string, code: string | null) => void;
  /** <FieldErr> tells the form which fields show their message under the field */
  register: (name: string) => () => void;
}

const Ctx = createContext<FormCtx | null>(null);

/** The surrounding ActionForm, or null outside one. */
export function useActionFormContext(): FormCtx | null {
  return useContext(Ctx);
}

/** True while the surrounding form is being sent (ActionForm, or a plain <form action>). */
export function useFormPending(): boolean {
  const ctx = useContext(Ctx);
  const status = useFormStatus();
  return ctx ? ctx.pending : status.pending;
}

export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isControl(el: unknown): el is Control {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

/** Named, enabled, visible controls of the form in page order. */
export function controlsOf(form: HTMLFormElement): Control[] {
  return Array.from(form.elements).filter((el): el is Control => isControl(el) && !!el.name && !el.disabled && !(el instanceof HTMLInputElement && el.type === "hidden"));
}

/** Browser check of one control: native constraints with our codes, then the data-* rules. */
export function checkControl(el: Control, form: HTMLFormElement): string | null {
  if (el.dataset.busy === "1") return "file_busy";
  if (el.willValidate) {
    const input = el instanceof HTMLInputElement ? el : null;
    const text = el instanceof HTMLSelectElement ? null : (el as HTMLInputElement | HTMLTextAreaElement);
    const code = codeFromValidity(el.validity, {
      type: el.type,
      minLength: text?.minLength,
      maxLength: text?.maxLength,
      min: input?.min,
      max: input?.max,
      step: input?.step,
      customMessage: el.validationMessage,
      patternCode: el.dataset.patternCode,
    });
    if (code) return code;
  }
  const value = el.value;
  if (value && el.dataset.rule === "password" && !passwordOk(value)) return "password";
  if (value && el.dataset.rule === "phone" && !isSaudiMobile(value)) return "phone";
  const match = el.dataset.match;
  if (match) {
    const other = form.elements.namedItem(match) as { value?: string } | null;
    if (other && typeof other.value === "string" && other.value !== value) return "match";
  }
  if (el instanceof HTMLInputElement && el.type === "file" && el.dataset.kind) {
    for (const f of Array.from(el.files ?? [])) {
      const p = clientFileProblem(f, el.dataset.kind as UploadKind);
      if (p) return p;
    }
  }
  return null;
}

function filesBytes(form: HTMLFormElement): number {
  let n = 0;
  for (const el of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="file"]'))) for (const f of Array.from(el.files ?? [])) n += f.size;
  return n;
}

/** FormData with the pressed button's name/value (as a native submit would send it). */
function formDataWith(form: HTMLFormElement, submitter: HTMLElement | null): FormData {
  try {
    return new FormData(form, submitter);
  } catch {
    const fd = new FormData(form);
    if (submitter instanceof HTMLButtonElement && submitter.name) fd.append(submitter.name, submitter.value);
    return fd;
  }
}

/** Error code of a failure before or during the request (no answer from the action). */
function transportCode(e: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "network";
  const msg = e instanceof Error ? e.message : String(e);
  if (/body exceeded|body size|payload too large|\b413\b/i.test(msg)) return "files_total";
  // the site was updated after this page was opened: the page's form no longer exists on the server
  if (/server action/i.test(msg) && /not found|failed to find|older or newer/i.test(msg)) return "stale";
  if (e instanceof TypeError) return "network";
  return "server";
}

const TRANSPORT_CODES = ["network", "server", "files_total", "stale"];

function scrollBehavior(): ScrollBehavior {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/** Focuses the first field with a code (page order); for hidden fields, brings their message into view. */
function focusFirst(form: HTMLFormElement, codes: Record<string, string>): void {
  const names = new Set(Object.keys(codes));
  const target = controlsOf(form).find((el) => names.has(el.name));
  if (target) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    return;
  }
  for (const span of Array.from(form.querySelectorAll<HTMLElement>("[data-err-for]"))) {
    if (names.has(span.dataset.errFor ?? "")) {
      span.scrollIntoView({ block: "center", behavior: scrollBehavior() });
      return;
    }
  }
}

export default function ActionForm({
  action,
  texts,
  children,
  className,
  style,
  resetOnSuccess = false,
  feedback = "inline",
  okToast = true,
}: {
  action: FormAction;
  texts: Record<string, string>;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** empty the form after a success (forms that create something and stay on the page) */
  resetOnSuccess?: boolean;
  /** "inline": messages in the form (plus a success toast); "toast": success and errors as toasts only (small forms in rows) */
  feedback?: "inline" | "toast";
  /** with feedback "inline": also show the success as a toast */
  okToast?: boolean;
}) {
  const notice = useNotice();
  const formRef = useRef<HTMLFormElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(new Map<string, number>());
  const [client, setClient] = useState<Record<string, string>>({});
  const [clientError, setClientError] = useState<string | null>(null);
  // server field messages the user started fixing, for the current answer only
  const [dismissed, setDismissed] = useState<{ of: FormState; names: ReadonlySet<string> }>({ of: null, names: new Set() });
  const [secrets, setSecrets] = useState<{ round: number; names: string[] | null }>({ round: 0, names: null });

  const run = useCallback(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      try {
        return await action(prev, fd);
      } catch (e) {
        unstable_rethrow(e); // redirect() and notFound() keep working
        console.error(e);
        return { error: transportCode(e) };
      }
    },
    [action],
  );
  const [state, dispatch, pending] = useActionState<FormState, FormData>(run, null);

  const serverFields = state?.fields ?? {};
  const gone = dismissed.of === state ? dismissed.names : null;
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(serverFields)) if (!gone?.has(k)) fields[k] = v;
  Object.assign(fields, client);
  const fieldsKey = JSON.stringify(fields);

  const text = (code: string, vars?: Record<string, string | number>) => fillText(texts[code] ?? texts.generic ?? code, vars);
  const okText = state?.ok ? fillText(texts[state.ok] ?? texts.saved ?? texts.done ?? "", state.vars) : "";

  // One pass per answer of the action.
  useEffect(() => {
    if (!state) return;
    const form = formRef.current;
    const answered = !state.error || !TRANSPORT_CODES.includes(state.error);
    if (answered) setSecrets((s) => ({ round: s.round + 1, names: null }));
    if (state.ok) {
      if (resetOnSuccess && form) {
        form.reset();
        setClient({});
      }
      if (okText && (feedback === "toast" || okToast)) notice.ok(okText);
    }
    if (state.error && feedback === "toast") notice.error(text(state.error, state.vars));
    if (state.fields && Object.keys(state.fields).length && form) focusFirst(form, state.fields);
    else if (state.error && feedback === "inline") {
      errRef.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
      errRef.current?.focus({ preventScroll: true });
    }
    // once per answer: `state` is a new object each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // aria-invalid / aria-describedby on the controls that show a message (red border in CSS).
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    for (const el of controlsOf(form)) {
      if (fields[el.name]) {
        el.setAttribute("aria-invalid", "true");
        const err = form.querySelector(`[data-err-for="${CSS.escape(el.name)}"]`);
        if (err?.id) el.setAttribute("aria-describedby", err.id);
        el.dataset.hbInvalid = "1";
      } else if (el.dataset.hbInvalid) {
        el.removeAttribute("aria-invalid");
        el.removeAttribute("aria-describedby");
        delete el.dataset.hbInvalid;
      }
    }
    // fieldsKey carries `fields`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldsKey]);

  const setClientCode = useCallback((name: string, code: string | null) => {
    setClient((prev) => {
      if ((prev[name] ?? null) === code) return prev;
      const next = { ...prev };
      if (code) next[name] = code;
      else delete next[name];
      return next;
    });
  }, []);

  const register = useCallback((name: string) => {
    const m = shownRef.current;
    m.set(name, (m.get(name) ?? 0) + 1);
    return () => {
      const n = (m.get(name) ?? 1) - 1;
      if (n <= 0) m.delete(name);
      else m.set(name, n);
    };
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const found: Record<string, string> = {};
    for (const el of controlsOf(form)) {
      if (found[el.name]) continue;
      const code = checkControl(el, form);
      if (code) found[el.name] = code;
    }
    if (Object.keys(found).length) {
      setClient(found);
      // a wrong confirmation is typed again (message: «يُرجى إعادة كتابة التأكيد»)
      const retype = Object.entries(found)
        .filter(([, c]) => c === "match")
        .map(([n]) => n);
      if (retype.length) setSecrets((s) => ({ round: s.round + 1, names: retype }));
      focusFirst(form, found);
      return;
    }
    if (filesBytes(form) > ACTION_BODY_LIMIT_BYTES) {
      setClientError("files_total");
      requestAnimationFrame(() => errRef.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() }));
      return;
    }
    setClient({});
    setClientError(null);
    const fd = formDataWith(form, (e.nativeEvent as SubmitEvent).submitter ?? null);
    startTransition(() => dispatch(fd));
  };

  // Editing a field hides its old message, or re-checks it when the browser had found the problem.
  const onEdit = (e: FormEvent<HTMLFormElement>) => {
    const el = e.target;
    const form = formRef.current;
    if (!isControl(el) || !el.name || !form) return;
    const name = el.name;
    if (serverFields[name] && !gone?.has(name)) setDismissed((d) => ({ of: state, names: new Set(d.of === state ? d.names : []).add(name) }));
    if (client[name]) setClientCode(name, checkControl(el, form));
    for (const other of controlsOf(form)) if (other.dataset.match === name && client[other.name]) setClientCode(other.name, checkControl(other, form));
    if (clientError === "files_total" && el instanceof HTMLInputElement && el.type === "file") setClientError(null);
  };

  // Leaving a filled field checks it at once (empty fields are flagged on submit only).
  const onBlurField = (e: FocusEvent<HTMLFormElement>) => {
    const el = e.target;
    const form = formRef.current;
    if (!isControl(el) || !el.name || !form) return;
    if (el instanceof HTMLInputElement && el.type === "file") return;
    if (el.dataset.rule === "password") return; // the live checklist under the field already guides
    const to = e.relatedTarget as Node | null;
    if (to && el.parentElement?.contains(to)) return; // e.g. the show-password button of this field
    if (!el.value && !client[el.name]) return;
    setClientCode(el.name, checkControl(el, form));
  };

  const ctx = useMemo<FormCtx>(() => ({ fields, texts, pending, secrets, report: setClientCode, register }), [fieldsKey, texts, pending, secrets, setClientCode, register]); // eslint-disable-line react-hooks/exhaustive-deps

  // Form-level lines: the action's error, a browser-side form error, and field codes of fields that
  // have no <FieldErr> on the page (so no message is ever silent).
  const lines: string[] = [];
  if (state?.error && feedback === "inline") lines.push(text(state.error, state.vars));
  if (clientError) lines.push(text(clientError));
  for (const [name, code] of Object.entries(fields)) if (!shownRef.current.has(name)) lines.push(fieldText(code, texts));

  return (
    <Ctx.Provider value={ctx}>
      <form ref={formRef} method="post" noValidate onSubmit={onSubmit} onChange={onEdit} onBlur={onBlurField} className={className} style={style} aria-busy={pending || undefined}>
        {lines.length ? (
          <div ref={errRef} tabIndex={-1} className="form-err" role="alert">
            {lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        ) : null}
        {okText && feedback === "inline" ? (
          <div className="form-ok" role="status">
            {okText}
          </div>
        ) : null}
        {children}
      </form>
    </Ctx.Provider>
  );
}

/** The message of one field, under the field (ar/en from the form's texts, limits filled in). */
export function FieldErr({ name }: { name: string }) {
  const ctx = useContext(Ctx);
  const id = useId();
  const register = ctx?.register;
  useEffect(() => register?.(name), [register, name]);
  const code = ctx?.fields[name];
  if (!ctx || !code) return null;
  return (
    <span className="err" id={id} data-err-for={name}>
      {fieldText(code, ctx.texts)}
    </span>
  );
}
