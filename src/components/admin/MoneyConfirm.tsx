"use client";
// Confirmation of a money action (payout, adjustment, compensation, refund): the sheet repeats
// WHO gets or pays and HOW MUCH, with names and never raw ids, and shows the new balance. It reads
// the amount typed (and the party chosen) from the surrounding form when the button is pressed; a
// form with a wrong field is not confirmed, its messages are shown instead.
import { useMemo } from "react";
import { ConfirmSubmit } from "@/components/FormBits";
import { fmtAmount, round2 } from "@/lib/money";

export interface MoneyParty {
  name: string;
  /** current wallet balance; null when the confirmation does not show a balance */
  balance: number | null;
}

export default function MoneyConfirm({
  label,
  confirmLabel,
  cancelLabel,
  title,
  /** text with {name}, {amount}, {signed}, {balance} and {after} placeholders */
  message,
  /** appended when the new balance is below zero (and {after} is its value) */
  negativeMessage,
  parties,
  /** name of the select that picks the party; leave out when there is one fixed party under the key "" */
  partyField,
  amountField = "amount",
  /** "payout": the balance goes down by the amount; "adjust": the signed amount is added; "none": no balance */
  mode,
  className,
  confirmClassName,
}: {
  label: string;
  confirmLabel: string;
  cancelLabel: string;
  title: string;
  message: string;
  negativeMessage?: string;
  parties: Record<string, MoneyParty>;
  partyField?: string;
  amountField?: string;
  mode: "payout" | "adjust" | "none";
  className?: string;
  confirmClassName?: string;
}) {
  const prepare = useMemo(
    () => (form: HTMLFormElement) => {
      const key = partyField ? String((form.elements.namedItem(partyField) as HTMLSelectElement | null)?.value ?? "") : "";
      const party = parties[key];
      const raw = String((form.elements.namedItem(amountField) as HTMLInputElement | null)?.value ?? "").trim();
      const amount = Number(raw);
      // an empty or wrong field is shown by the form's own checks, not confirmed
      if (!party || !raw || !Number.isFinite(amount) || amount === 0) return false as const;
      const balance = party.balance;
      const after = balance === null ? null : round2(mode === "payout" ? balance - amount : balance + amount);
      let text = message
        .replaceAll("{name}", party.name)
        .replaceAll("{amount}", fmtAmount(Math.abs(amount)))
        .replaceAll("{signed}", `${amount > 0 ? "+" : "-"}${fmtAmount(Math.abs(amount))}`)
        .replaceAll("{balance}", balance === null ? "" : fmtAmount(balance))
        .replaceAll("{after}", after === null ? "" : fmtAmount(after));
      if (after !== null && after < 0 && negativeMessage) text += ` ${negativeMessage.replaceAll("{after}", fmtAmount(after))}`;
      return { message: text };
    },
    [parties, partyField, amountField, mode, message, negativeMessage],
  );
  return <ConfirmSubmit label={label} confirmLabel={confirmLabel} cancelLabel={cancelLabel} title={title} className={className ?? "btn"} confirmClassName={confirmClassName ?? "btn g w"} prepare={prepare} />;
}
