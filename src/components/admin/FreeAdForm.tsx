"use client";
// The administrator's "create a free ad" form. The submit button opens a confirmation window
// (same look as ConfirmAction) saying the ad is free and a cash payment of 0 will be recorded; the
// confirm button submits the form. The start date defaults to the day after the chosen cook's
// current ad ends, so the dates never overlap by default; the server refuses overlapping dates.
import { useEffect, useState } from "react";
import ActionForm, { FieldErr, useFormPending, type FormAction } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";
import { Field, Input, Select } from "@/components/ui";
import { addDays } from "@/lib/time";

export interface FreeAdLabels {
  cook: string;
  choose: string;
  start: string;
  end: string;
  startHint: string;
  create: string;
  confirmTitle: string;
  confirmText: string;
  confirm: string;
  cancel: string;
  pending: string;
}

/** The two buttons: "create" opens the window; the window's confirm button submits the surrounding form (requestSubmit). */
function CreateWithConfirm({ labels }: { labels: FreeAdLabels }) {
  const [open, setOpen] = useState(false);
  const pending = useFormPending();
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)} disabled={pending} aria-busy={pending || undefined}>
        <Icon name="plus" /> {pending ? labels.pending : labels.create}
      </button>
      {open ? (
        <div role="presentation" onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 60, display: "grid", placeItems: "center", background: "rgba(22,32,26,.45)", padding: 16 }}>
          <div role="dialog" aria-modal="true" aria-labelledby="free-ad-title" className="card center" style={{ width: "min(440px, 100%)", background: "#fff" }} onClick={(e) => e.stopPropagation()}>
            <div className="erricon ne">
              <Icon name="ads" />
            </div>
            <b className="errt" id="free-ad-title">
              {labels.confirmTitle}
            </b>
            <p className="errm">{labels.confirmText}</p>
            <div className="stack">
              <button
                type="button"
                className="btn w"
                onClick={(e) => {
                  // Submit first, then close: a submit button removed by the closing window before the
                  // browser sends the form cancels the submission (the free ad was never created).
                  e.currentTarget.closest("form")?.requestSubmit();
                  setOpen(false);
                }}
              >
                {labels.confirm}
              </button>
              <button type="button" className="btn soft w" onClick={() => setOpen(false)}>
                {labels.cancel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function FreeAdForm({
  action,
  texts,
  cooks,
  nextStart,
  today,
  labels,
}: {
  action: FormAction;
  texts: Record<string, string>;
  cooks: { id: number; name: string }[];
  /** per cook: the day after the cook's active or pending ad ends (cooks without one are missing) */
  nextStart: Record<number, string>;
  today: string;
  labels: FreeAdLabels;
}) {
  const [cookId, setCookId] = useState("");
  const startFor = (id: string) => nextStart[Number(id)] ?? today;
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 6));
  // Choosing a cook (or a new answer from the server) moves the dates to the first free week.
  const nextKey = JSON.stringify(nextStart);
  useEffect(() => {
    const s = startFor(cookId);
    setStart(s);
    setEnd(addDays(s, 6));
    // startFor reads nextStart, which nextKey carries
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookId, nextKey, today]);
  return (
    <ActionForm action={action} texts={texts}>
      <Field label={labels.cook}>
        <Select name="cookId" required value={cookId} onChange={(e) => setCookId(e.target.value)}>
          <option value="" disabled>
            {labels.choose}
          </option>
          {cooks.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <FieldErr name="cookId" />
      </Field>
      <div className="grid2">
        <Field label={labels.start} hint={labels.startHint}>
          <Input name="startDate" type="date" ltr required value={start} onChange={(e) => setStart(e.target.value)} />
          <FieldErr name="startDate" />
        </Field>
        <Field label={labels.end}>
          <Input name="endDate" type="date" ltr required value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          <FieldErr name="endDate" />
        </Field>
      </div>
      <CreateWithConfirm labels={labels} />
    </ActionForm>
  );
}
