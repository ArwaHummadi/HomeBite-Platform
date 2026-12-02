"use client";
// Start over: empties the data and loads the demo data again (accounts, meals, orders). Every
// account is back to the demo password and the settings to their defaults. Refused in production.
import { useEffect, useRef, useState } from "react";
import { useLab } from "../LabContext";
import { More, Steps, useL } from "../kit";

interface ResetState {
  running: boolean;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  lines: string[];
  from: number;
}

export default function ResetTab() {
  const { api, note } = useLab();
  const L = useL();
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [exit, setExit] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const seen = useRef(0);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const r = await api<{ reset: ResetState }>(`/api/testlab/reset?from=${seen.current}`, { quiet: true });
      if (!alive || !r.data) return;
      const s = r.data.reset;
      if (s.lines.length) {
        setLines((l) => [...l, ...s.lines]);
        for (const line of s.lines) note(`seed: ${line}`, /fail|error/i.test(line));
        seen.current += s.lines.length;
      }
      setRunning(s.running);
      setExit(s.exitCode);
    };
    void tick();
    const id = setInterval(() => void tick(), 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [api, note]);

  const start = async (history: boolean) => {
    if (!window.confirm(L("سيُحذف كل ما أُضيف أثناء الاختبار (طلبات، حسابات جديدة، تعديلات). هل تريد المتابعة؟", "Everything added while testing (orders, new accounts, changes) will be deleted. Continue?"))) return;
    seen.current = 0;
    setLines([]);
    setStarted(true);
    await api("/api/testlab/reset", { body: { confirm: "RESET", history }, label: history ? "reset data with demo orders" : "reset data (clean start)" });
  };

  return (
    <div>
      <Steps
        steps={[
          L("الضغط على الزر ثم تأكيد الرسالة.", "Press the button, then confirm the message."),
          L("الانتظار حتى تظهر رسالة «اكتمل التحميل» (قرابة دقيقة أو دقيقتين).", "Wait for the «Finished» message (about a minute or two)."),
          L("تعود جميع الحسابات إلى كلمة المرور HomeBite123، ويلزم تسجيل الدخول من جديد.", "Every account is back to the password HomeBite123, and logging in again is needed."),
        ]}
      />
      <div className="tl-card">
        <button type="button" className="tl-btn bad lg" disabled={running} onClick={() => void start(false)}>
          {running ? L("جارٍ تحميل البيانات…", "Loading the data…") : L("حذف كل شيء والبدء من جديد", "Delete everything and start clean")}
        </button>
        <p className="tl-muted" style={{ marginTop: 10 }}>
          {L("تبقى الحسابات والأسر والوجبات والباقات فقط: لا طلبات ولا مدفوعات ولا أرصدة.", "Only the accounts, kitchens, meals and packages stay: no orders, no payments, no balances.")}
        </p>
        {started && !running && exit === 0 ? <div className="tl-notice">{L("اكتمل التحميل. البيانات التجريبية جاهزة.", "Finished. The demo data is ready.")}</div> : null}
        {started && !running && exit !== null && exit !== 0 ? <div className="tl-notice bad">{L("لم يكتمل التحميل. يُرجى المحاولة مرة أخرى.", "It did not finish. Try again.")}</div> : null}
        <More label={L("البدء مع طلبات وأرصدة تجريبية جاهزة", "Start with ready-made demo orders and balances")}>
          <p className="tl-muted">{L("يضيف طلبات سابقة بكل الحالات، ومدفوعات، وأرصدة للأسر والسائقين، وتقييمات ومحادثات. مفيد لعرض التقارير والمحافظ دون إنشاء طلبات.", "Adds past orders in every status, payments, balances for cooks and drivers, ratings and chats. Useful to show reports and wallets without making orders.")}</p>
          <button type="button" className="tl-btn sm warn" disabled={running} onClick={() => void start(true)}>
            {L("حذف كل شيء وتحميل الطلبات التجريبية", "Delete everything and load the demo orders")}
          </button>
        </More>
        <More label={L("تفاصيل التنفيذ (للمطوّرين)", "Run details (for developers)")}>
          <pre className="tl-log">{lines.length ? lines.join("\n") : "-"}</pre>
        </More>
      </div>
    </div>
  );
}
