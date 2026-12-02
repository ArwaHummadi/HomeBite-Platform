"use client";
// A button that opens a D3 confirmation sheet (4-3, 2-8, 5-4) and runs a Server Action on confirm.
// The action returns { ok: true } or { error: code }; codes are shown through t("err.<code>").
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { MessageSheet } from "./Overlay";

/** `vars` fills the placeholders of the error text (e.g. the name of the package that uses an address). */
export type ActionResult = { ok: true; redirect?: string } | { error: string; vars?: Record<string, string | number> };

export default function ConfirmSheet({
  label,
  title,
  lines,
  confirmLabel,
  cancelLabel,
  action,
  className = "btn soft lg sp",
  style,
  icon = "alert",
  tone = "",
  confirmCls = "red",
  afterOk,
}: {
  label: ReactNode;
  title: ReactNode;
  lines: ReactNode[];
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  action: () => Promise<ActionResult>;
  className?: string;
  style?: React.CSSProperties;
  icon?: string;
  tone?: "" | "am" | "ne";
  confirmCls?: string;
  /** where to go after success (defaults to a refresh of the current page) */
  afterOk?: string;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      setErr(null);
      const r = await action();
      if ("error" in r) {
        setErr(t(`err.${r.error}`, r.vars));
        return;
      }
      setOpen(false);
      const to = r.redirect ?? afterOk;
      // a refresh right after push would cancel the navigation; the pushed page is rendered fresh anyway
      if (to) router.push(to);
      else router.refresh();
    });
  return (
    <>
      <button type="button" className={className} style={style} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open ? (
        <MessageSheet
          icon={icon}
          tone={tone}
          title={title}
          lines={lines}
          error={err}
          onClose={() => (pending ? null : setOpen(false))}
          buttons={[
            { label: pending ? t("common.loading") : confirmLabel, onClick: run, cls: confirmCls, disabled: pending },
            { label: cancelLabel ?? t("common.cancel"), onClick: () => setOpen(false), cls: "soft", disabled: pending },
          ]}
        />
      ) : null}
    </>
  );
}

/** Small inline icon + text helper for sheet lines. */
export function IconText({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <span className="row" style={{ gap: 6, display: "inline-flex" }}>
      <Icon name={icon} />
      {children}
    </span>
  );
}
