"use client";
// Switches the interface language in place: POST /api/locale sets the cookie (and the
// logged-in account's language), the page direction flips at once and router.refresh() renders
// the same page again in the new language. The address does not change, no history entry is
// added, and whatever was typed in the page's fields stays. If the request fails, the link's own
// address (the no-JavaScript fallback) is opened instead.
import { useRouter } from "next/navigation";
import { useState, useTransition, type MouseEvent } from "react";

export default function LangSwitchButton({ className, to, label, fallbackHref }: { className: string; to: "ar" | "en"; label: string; fallbackHref: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();

  async function onClick(e: MouseEvent<HTMLAnchorElement>) {
    // keep "open in a new tab" and similar gestures working as a normal link
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (busy || pending) return;
    setBusy(true);
    try {
      const res = await fetch("/api/locale", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: to }), credentials: "same-origin" });
      if (!res.ok) throw new Error(`locale ${res.status}`);
      document.documentElement.lang = to;
      document.documentElement.dir = to === "ar" ? "rtl" : "ltr";
      startTransition(() => router.refresh());
    } catch {
      window.location.assign(fallbackHref);
    } finally {
      setBusy(false);
    }
  }

  return (
    <a className={className} href={fallbackHref} rel="nofollow" lang={to} onClick={onClick} aria-busy={busy || pending || undefined} style={busy || pending ? { opacity: 0.6 } : undefined}>
      {label}
    </a>
  );
}
