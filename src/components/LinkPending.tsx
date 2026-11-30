"use client";
// Pending mark of a navigation link: placed inside a <Link>, it lights up at once
// when that link is tapped and the next page is still loading (the tab icon pulses; a side menu link
// shows a small spinner). The CSS delays it a little so fast pages do not flicker.
import { useLinkStatus } from "next/link";

export default function LinkPending({ variant = "tab" }: { variant?: "tab" | "nav" }) {
  const { pending } = useLinkStatus();
  return <span className={`lp ${variant} ${pending ? "on" : ""}`.trim()} aria-hidden="true" />;
}
