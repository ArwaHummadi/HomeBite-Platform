"use client";
// Live counter under the package meals table: fixed quantities of the chosen meals against the
// package's total meals. It reads the form itself (total, ticked meals, quantities) so the table stays
// a server-rendered table. The rule is the same pure function the server uses (checkPackageQuantities).
// Two hidden inputs carry the problem as a custom validity, so <ActionForm> blocks the save and shows
// the message under the field: "quantity" (over / under) and "meals" (nothing chosen).
import { useEffect, useRef, useState } from "react";
import { useActionFormContext } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";
import { checkPackageQuantities, type PackageQuantityCheck } from "@/domain/packages";

export interface CounterTexts {
  /** placeholders: {set} {total} {left} */
  over: string;
  under: string;
  ok: string;
  none: string;
}

type Snapshot = { total: number | null; meals: { fixedQty: number | null }[] };

function readForm(form: HTMLFormElement): Snapshot {
  const totalRaw = (form.elements.namedItem("mealsCount") as HTMLInputElement | null)?.value ?? "";
  const total = /^\d+$/.test(totalRaw.trim()) && Number(totalRaw) > 0 ? Number(totalRaw) : null;
  const meals: Snapshot["meals"] = [];
  for (const box of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name^="meal_"]'))) {
    if (!box.checked) continue;
    const qty = (form.elements.namedItem(`qty_${box.name.slice(5)}`) as HTMLInputElement | null)?.value.trim() ?? "";
    meals.push({ fixedQty: /^\d+$/.test(qty) && Number(qty) > 0 ? Number(qty) : null });
  }
  return { total, meals };
}

function fill(s: string, c: PackageQuantityCheck): string {
  return s.replaceAll("{set}", String(c.set)).replaceAll("{total}", String(c.total)).replaceAll("{left}", String(c.left));
}

export default function PackageQuantityCounter({ initial, texts }: { initial: Snapshot; texts: CounterTexts }) {
  const form = useActionFormContext();
  const marker = useRef<HTMLSpanElement>(null);
  const quantityInput = useRef<HTMLInputElement>(null);
  const mealsInput = useRef<HTMLInputElement>(null);
  const [snap, setSnap] = useState<Snapshot>(initial);
  const report = form?.report;

  useEffect(() => {
    const el = marker.current?.closest("form");
    if (!el) return;
    const read = () => setSnap(readForm(el));
    read();
    el.addEventListener("input", read);
    el.addEventListener("change", read);
    return () => {
      el.removeEventListener("input", read);
      el.removeEventListener("change", read);
    };
  }, []);

  const check = snap.total === null ? null : checkPackageQuantities({ total: snap.total, meals: snap.meals });
  const status = check?.status ?? null;
  const none = snap.meals.length === 0;

  // The problem blocks the save through the hidden inputs; a fixed problem clears its old message.
  useEffect(() => {
    quantityInput.current?.setCustomValidity(status === "over" ? "qty_over" : status === "under" ? "qty_under" : "");
    mealsInput.current?.setCustomValidity(none ? "none_selected" : "");
    if (status !== "over" && status !== "under") report?.("quantity", null);
    if (!none) report?.("meals", null);
  }, [status, none, report]);

  let tone = "";
  let text = "";
  let icon = "info";
  if (none) {
    tone = "";
    text = texts.none;
  } else if (check) {
    text = fill(texts[check.status === "none_selected" ? "none" : check.status], check);
    tone = check.status === "over" ? "rdw" : check.status === "under" ? "am" : "gr";
    icon = check.status === "ok" ? "check" : "alert";
  }

  return (
    <>
      <span ref={marker} hidden />
      <input ref={quantityInput} name="quantity" className="sr-only" tabIndex={-1} aria-hidden="true" defaultValue="" />
      <input ref={mealsInput} name="meals" className="sr-only" tabIndex={-1} aria-hidden="true" defaultValue="" />
      {text ? (
        <div className={`alert ${tone} mb`} role="status" aria-live="polite">
          <Icon name={icon} />
          <span>{text}</span>
        </div>
      ) : null}
    </>
  );
}
