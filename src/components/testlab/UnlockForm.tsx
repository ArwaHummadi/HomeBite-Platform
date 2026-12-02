"use client";
// The passcode page of the Test Lab on the test site. The passcode is the server's TESTLAB_KEY; it
// is typed once and kept for 12 hours in this browser.
import { useState, type FormEvent } from "react";
import type { LabEnvInfo } from "@/server/testlab/env-info";

type Lang = "ar" | "en";

export default function UnlockForm({ state, lang }: { state: "locked" | "no_key"; env: LabEnvInfo; lang: Lang }) {
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const messages: Record<string, string> = {
    wrong_key: L("رمز الدخول غير صحيح.", "Wrong passcode."),
    no_key: L("لم يُضبط رمز الدخول على الخادم (TESTLAB_KEY)، لذلك يبقى المختبر مقفلاً.", "No passcode is set on the server (TESTLAB_KEY), so the Test Lab stays locked."),
    network: L("تعذّر الوصول إلى الخادم.", "The server could not be reached."),
    cross_origin: L("يُرجى فتح المختبر من عنوان الموقع نفسه.", "Open the Test Lab from this site's own address."),
  };
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(state === "no_key" ? messages.no_key : null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim()) {
      setError(L("يُرجى كتابة رمز الدخول.", "Type the passcode."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/testlab/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; detail?: { minutes?: number } } | null;
      if (res.ok && body?.ok) {
        window.location.reload();
        return;
      }
      const code = body?.error ?? "error";
      const minutes = body?.detail?.minutes ?? 1;
      setError(code === "rate_limited" ? L(`محاولات كثيرة. يُرجى المحاولة بعد ${minutes} دقيقة.`, `Too many wrong tries. Try again in ${minutes} min.`) : (messages[code] ?? L("تعذّر فتح المختبر.", "The Test Lab could not be opened.")));
      setKey("");
    } catch {
      setError(messages.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-lock">
      <div className="tl-card">
        <div className="tl-row">
          <b style={{ fontSize: 18 }}>{L("مختبر الاختبار", "Test Lab")}</b>
          <span className="tl-badge">{L("موقع تجريبي", "test site")}</span>
        </div>
        <p className="tl-muted" style={{ marginTop: 10 }}>
          {L("أدوات اختبار منصة HomeBite لفريق المشروع. يُكتب رمز الدخول مرة واحدة ويبقى ١٢ ساعة في هذا المتصفح.", "Testing tools of the HomeBite platform for the project team. The passcode is typed once and kept for 12 hours in this browser.")}
        </p>
        {state === "locked" ? (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <input id="tl-key" type="password" autoComplete="current-password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder={L("رمز الدخول", "passcode")} aria-label={L("رمز الدخول", "passcode")} aria-invalid={!!error} aria-describedby={error ? "tl-key-err" : undefined} />
            <button type="submit" className="tl-btn go" disabled={busy}>
              {busy ? "…" : L("دخول", "Open")}
            </button>
          </form>
        ) : null}
        {error ? (
          <p id="tl-key-err" className="tl-err" role="alert" style={{ marginTop: 10 }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
