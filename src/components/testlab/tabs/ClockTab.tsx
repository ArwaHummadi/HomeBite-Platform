"use client";
// Skip a waiting time: the list of things the platform is waiting for (an offer's time, the cook's
// answer, a payment's time limit, a package's end…), each with one button that ends the wait now.
// The button moves back only the time that rule reads, then runs the job that acts on it, once.
import type { JobRow, TimerRow } from "@/server/testlab/clock";
import { fmtIn, useLab, useNow, usePoll } from "../LabContext";
import { More, Steps, useL } from "../kit";

const POLL_MS = 5000;

interface ClockData {
  now: string;
  timers: TimerRow[];
  jobs: JobRow[];
}

type Pair = [ar: string, en: string];
/** What each wait is, and what happens when it ends, in plain words. */
const WAITS: Record<string, { name: Pair; then: Pair }> = {
  offer_timeout: { name: ["مهلة رد السائق على العرض", "Driver's time to answer an offer"], then: ["ينتهي العرض ويُرسل إلى السائقين التاليين", "the offer ends and goes to the next drivers"] },
  dispatch_cooldown: { name: ["استراحة بعد عدم قبول أي سائق", "Pause after no driver accepted"], then: ["يُعاد عرض الطلب على السائقين", "the order is offered to drivers again"] },
  cook_response: { name: ["مهلة رد الأسرة على الطلب", "Cook's time to answer an order"], then: ["يُلغى الطلب لعدم رد الأسرة", "the order is cancelled: the cook did not answer"] },
  pending_prompt: { name: ["سؤال العميل: الانتظار أم الإلغاء", "Customer's «wait or cancel» question"], then: ["يظهر السؤال للعميل في صفحة الطلب", "the question shows on the customer's order page"] },
  payment_limit: { name: ["مهلة الدفع بالبطاقة", "Card payment time limit"], then: ["تنتهي الدفعة ويُلغى ما يخصها", "the payment ends and what it paid for is cancelled"] },
  logout_grace: { name: ["مهلة السائق بعد تسجيل الخروج", "Driver's time after logging out"], then: ["يصبح السائق غير متاح", "the driver becomes unavailable"] },
  day_before_reminder: { name: ["تذكير اليوم السابق للطلب المجدول", "Day-before reminder of a scheduled order"], then: ["يُرسل التذكير", "the reminder is sent"] },
  package_expiry: { name: ["انتهاء صلاحية الباقة", "Package end date"], then: ["تنتهي الباقة", "the package ends"] },
  package_warning: { name: ["تنبيه قرب انتهاء الباقة", "Package ending-soon notice"], then: ["يُرسل التنبيه للعميل", "the notice is sent to the customer"] },
  package_credit: { name: ["مستحقات الأسرة عن باقة لم تُحجز", "Cook's credit for an unbooked package"], then: ["تُسجَّل المستحقات للأسرة", "the credit is recorded for the cook"] },
  featured_expiry: { name: ["انتهاء الإعلان المميز", "Featured ad end"], then: ["ينتهي الإعلان", "the ad ends"] },
  package_cutoff: { name: ["آخر موعد لتعديل يوم في الباقة", "Last time to change a package day"], then: ["يُفحص عند محاولة العميل التعديل", "checked when the customer tries to change the day"] },
};

export default function ClockTab() {
  const { api } = useLab();
  const L = useL();
  const { data, serverOffsetMs } = usePoll<ClockData>("/api/testlab/clock", POLL_MS);
  const now = useNow(serverOffsetMs);
  const timers = data?.timers ?? [];

  const makeDue = (t: TimerRow) => void api("/api/testlab/clock", { body: { action: "make_due", kind: t.kind, id: t.id }, label: `make due: ${t.rule} #${t.id}` });
  const runJob = (name: string) => void api("/api/testlab/clock", { body: { action: "run_job", job: name }, label: `run ${name}` });

  return (
    <div>
      <Steps
        steps={[
          L("القائمة أدناه تعرض كل ما تنتظره المنصة الآن، والوقت المتبقي.", "The list below shows everything the platform is waiting for now, and the time left."),
          L("الضغط على «إنهاء الانتظار الآن» ينفّذ ما كان سيحدث عند انتهاء المهلة.", "Press «End the wait now» to make happen what would happen when the time runs out."),
        ]}
      />
      <div className="tl-card">
        {!data ? <p className="tl-muted">…</p> : null}
        {data && timers.length === 0 ? <p className="tl-empty">{L("لا يوجد انتظار الآن.", "Nothing is waiting now.")}</p> : null}
        {timers.map((t) => {
          const left = t.dueAt ? Date.parse(t.dueAt) - now : null;
          const w = WAITS[t.kind];
          return (
            <div key={`${t.kind}-${t.id}`} className="tl-row" style={{ padding: "10px 0", borderBottom: "1px solid #EDF1EB" }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <b>{w ? L(w.name[0], w.name[1]) : t.rule}</b>
                <div className="tl-muted tl-ltr" style={{ fontSize: 13, textAlign: "start" }}>
                  {t.item}
                </div>
                {w ? (
                  <div className="tl-muted" style={{ fontSize: 13 }}>
                    {L("عند الانتهاء", "When it ends")}: {L(w.then[0], w.then[1])}
                  </div>
                ) : null}
              </div>
              <span className="tl-chip amber">{left === null ? "-" : left <= 0 ? L("انتهت المهلة", "time is up") : <span className="n">{fmtIn(left)}</span>}</span>
              <button type="button" className="tl-btn sm go" disabled={!t.canMakeDue} onClick={() => makeDue(t)}>
                {L("إنهاء الانتظار الآن", "End the wait now")}
              </button>
            </div>
          );
        })}
        <More label={L("تشغيل مهام الخادم يدوياً (للمطوّرين)", "Run the server's jobs by hand (for developers)")}>
          <div className="tl-row">
            {(data?.jobs ?? []).map((j) => (
              <button key={j.name} type="button" className="tl-btn sm tl-ltr" onClick={() => runJob(j.name)} title={j.schedule}>
                {j.name}
              </button>
            ))}
          </div>
        </More>
      </div>
    </div>
  );
}
