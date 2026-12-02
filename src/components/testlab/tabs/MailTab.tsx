"use client";
// E-mail inbox of the test site: every e-mail the platform sends is kept here instead of being sent.
// Choose a message to read it; its links (for example the password reset link) open with one click.
import { useEffect, useState } from "react";
import type { MailRow } from "@/server/testlab/mailbox";
import type { StoredMail } from "@/server/providers/mail/inbox";
import { fmtClock, useLab, usePoll } from "../LabContext";
import { Steps, useL } from "../kit";

interface ListData {
  rows: MailRow[];
  tags: string[];
  total: number;
  count: number;
  latestId: number;
}
type Full = StoredMail & { links: string[] };

export default function MailTab() {
  const { api, version } = useLab();
  const L = useL();
  const [to, setTo] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [mail, setMail] = useState<Full | null>(null);
  const q = new URLSearchParams();
  if (to.trim()) q.set("to", to.trim());
  const { data } = usePoll<ListData>(`/api/testlab/mail?${q.toString()}`, 4000);

  useEffect(() => {
    if (picked === null) {
      setMail(null);
      return;
    }
    let alive = true;
    void api<{ mail: Full }>(`/api/testlab/mail?id=${picked}`, { quiet: true }).then((r) => {
      if (alive) setMail(r.data?.mail ?? null);
    });
    return () => {
      alive = false;
    };
  }, [picked, api, version]);

  const delAll = async () => {
    if (!window.confirm(L("حذف جميع الرسائل المعروضة؟", "Delete every message shown?"))) return;
    await api("/api/testlab/mail", { method: "DELETE", body: { all: true, to: to.trim() || undefined }, label: "delete mails" });
    setPicked(null);
  };

  return (
    <div>
      <Steps
        steps={[
          L("تنفيذ أي عملية ترسل بريداً في الموقع (مثل «نسيت كلمة المرور»).", "Do something on the site that sends an e-mail (such as «Forgot password»)."),
          L("تظهر الرسالة هنا خلال ثوانٍ؛ يُضغط عليها لقراءتها.", "The message appears here within seconds; press it to read it."),
          L("الأزرار الخضراء أعلى الرسالة تفتح الروابط التي بداخلها.", "The green buttons above the message open the links inside it."),
        ]}
      />
      <div className="tl-two">
        <div className="tl-card">
          <div className="tl-row">
            <label htmlFor="tl-mail-to">{L("بحث بالبريد", "Search by address")}</label>
            <input id="tl-mail-to" type="text" value={to} onChange={(e) => setTo(e.target.value)} className="tl-ltr" style={{ flex: 1 }} />
            <button type="button" className="tl-btn sm bad" onClick={() => void delAll()} disabled={!data?.rows.length}>
              {L("حذف الكل", "Delete all")}
            </button>
          </div>
          {data && !data.rows.length ? <p className="tl-empty">{L("لا توجد رسائل.", "No messages.")}</p> : null}
          {(data?.rows ?? []).map((r) => (
            <button key={r.id} type="button" onClick={() => setPicked(r.id)} className="tl-drv" style={{ display: "block", width: "100%", textAlign: "start", font: "inherit", background: r.id === picked ? "#F0F7EF" : "none", border: 0, borderBottom: "1px solid #EDF1EB" }}>
              <b>{r.subject}</b>
              <div className="tl-muted" style={{ fontSize: 13 }}>
                <span className="n">{r.to}</span> · <span className="n">{fmtClock(r.at)}</span>
              </div>
            </button>
          ))}
        </div>
        <div className="tl-card">
          {!mail ? (
            <p className="tl-empty">{picked ? "…" : L("يُرجى اختيار رسالة من القائمة.", "Choose a message from the list.")}</p>
          ) : (
            <>
              <h2>{mail.subject}</h2>
              <p className="tl-muted">
                {L("إلى", "To")} <span className="n">{mail.to}</span> · <span className="n">{fmtClock(mail.at)}</span>
              </p>
              {mail.links.length ? (
                <div className="tl-row" style={{ marginBottom: 10 }}>
                  {mail.links.map((href, i) => (
                    <a key={href} className="tl-btn sm go" href={href} target="_blank" rel="noopener noreferrer" title={href}>
                      {L(`فتح الرابط ${mail.links.length > 1 ? i + 1 : ""}`, `Open the link ${mail.links.length > 1 ? i + 1 : ""}`)} ↗
                    </a>
                  ))}
                </div>
              ) : null}
              {/* no scripts in the frame; a link clicked inside it may open in the whole tab */}
              <iframe title={mail.subject} sandbox="allow-top-navigation-by-user-activation allow-popups" srcDoc={mail.html} style={{ width: "100%", height: 480, border: "1px solid #DDE4DC", borderRadius: 12, background: "#fff" }} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
