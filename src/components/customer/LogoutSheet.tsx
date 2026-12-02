"use client";
// Logout button with the D3 confirmation sheet (5-4). The confirm button posts the logout Server
// Action, which ends the customer session and redirects.
import { useState, type ReactNode } from "react";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Sheet } from "./Overlay";

export default function LogoutSheet({ label, title, text, confirmLabel, cancelLabel, pendingLabel, action }: { label: ReactNode; title: string; text: string; confirmLabel: string; cancelLabel: string; pendingLabel: string; action: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn soft w lg" style={{ marginTop: 14, color: "var(--red)" }} onClick={() => setOpen(true)} data-testid="logout">
        {label}
      </button>
      {open ? (
        <Sheet onClose={() => setOpen(false)}>
          <div className="errs" style={{ paddingBottom: 10 }}>
            <div className="erricon ne">
              <Icon name="user" />
            </div>
            <b className="errt">{title}</b>
            <p className="errm">{text}</p>
            <form action={action}>
              <SubmitBtn className="btn red w lg" pendingText={pendingLabel}>
                {confirmLabel}
              </SubmitBtn>
            </form>
            <button type="button" className="btn soft w lg" style={{ marginTop: 8 }} onClick={() => setOpen(false)}>
              {cancelLabel}
            </button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
