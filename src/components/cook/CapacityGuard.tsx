"use client";
// Save button of a capacity form: when the typed capacity is lower than the orders already
// booked, a confirmation shows the number and the capacity is saved only after it. Otherwise the
// form is sent at once. The hidden field `confirmLow` tells the server the cook confirmed.
import { useRef } from "react";
import { ConfirmSubmit } from "@/components/FormBits";

export default function CapacityGuard({
  field,
  booked,
  label,
  title,
  message,
  confirmLabel,
  cancelLabel,
  className = "btn g",
}: {
  /** name of the capacity input in the surrounding form */
  field: string;
  /** orders already booked on the day */
  booked: number;
  label: string;
  title: string;
  /** text with {booked} and {capacity} */
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  className?: string;
}) {
  const flag = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={flag} type="hidden" name="confirmLow" defaultValue="" />
      <ConfirmSubmit
        label={label}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        title={title}
        className={className}
        confirmClassName="btn g w"
        prepare={(form) => {
          const raw = String((form.elements.namedItem(field) as HTMLInputElement | null)?.value ?? "").trim();
          const capacity = Number(raw);
          const low = raw !== "" && Number.isFinite(capacity) && capacity < booked;
          if (flag.current) flag.current.value = low ? "1" : "";
          if (!low) return "submit";
          return { message: message.replace("{booked}", String(booked)).replace("{capacity}", String(capacity)) };
        }}
      />
    </>
  );
}
