"use client";
// A D3 `.tog` switch bound to a Server Action: flips at once, calls the action, and rolls back when
// the service refuses (codes -> err.<code>). The outcome is said in a toast:
// `okText` on success (one text, or one per new state; default "Changes saved"), the refusal reason otherwise.
import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { useNotice } from "@/components/Notice";
import { Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";

export type ToggleAction = (next: boolean) => Promise<{ error?: string } | void>;

export default function ActionToggle({ on, label, action, className, okText }: { on: boolean; label?: string; action: ToggleAction; className?: string; okText?: string | { on: string; off: string } }) {
  const t = useT();
  const notice = useNotice();
  const [state, setState] = useState(on);
  const [pending, start] = useTransition();
  useEffect(() => setState(on), [on]);
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <Toggle
        on={state}
        label={label}
        disabled={pending}
        onClick={() => {
          const next = !state;
          setState(next);
          start(async () => {
            let error: string | null = null;
            try {
              const r = await action(next);
              error = r && r.error ? r.error : null;
            } catch (e) {
              unstable_rethrow(e);
              error = "server";
            }
            if (!error) {
              notice.ok(typeof okText === "string" ? okText : okText ? (next ? okText.on : okText.off) : t("common.saved"));
              return;
            }
            setState(!next);
            notice.error(error === "generic" ? t("common.error.generic") : error === "server" ? t("common.error.server") : t(`err.${error}`));
          });
        }}
      />
    </span>
  );
}
