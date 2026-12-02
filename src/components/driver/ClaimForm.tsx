"use client";
// A one-button claim form of the scheduled page ("احجز"): hidden fields, the row
// content given as children, the submit button, and the action's error under the row. `disabled`
// keeps the row but greys the button (the driver is at the maximum of active deliveries).
import { useActionState, type CSSProperties, type ReactNode } from "react";
import type { FormAction } from "@/components/auth/ActionForm";
import type { FormState } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";

export default function ClaimForm({
  action,
  texts,
  fields,
  label,
  pendingLabel,
  className = "btn l sm",
  children,
  style,
  testId,
  disabled = false,
}: {
  action: FormAction;
  texts: Record<string, string>;
  fields: Record<string, string | number>;
  label: ReactNode;
  pendingLabel: string;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
  testId?: string;
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, null);
  const error = state?.error ? (texts[state.error] ?? texts.generic ?? state.error) : null;
  const ok = state?.ok ? (texts[state.ok] ?? state.ok) : null;
  return (
    <form action={formAction} style={style} data-test={testId}>
      <div className="row">
        {children}
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={String(v)} />
        ))}
        {ok ? (
          <span className="chip gr">{ok}</span>
        ) : (
          <SubmitBtn className={className} pendingText={pendingLabel} disabled={disabled}>
            {label}
          </SubmitBtn>
        )}
      </div>
      {error ? (
        <div className="form-err" role="alert" style={{ marginTop: 6, marginBottom: 0 }}>
          {error}
        </div>
      ) : null}
    </form>
  );
}
