"use client";
// Card payments of the test site: a waiting payment can be finished from here as paid (the test
// card that succeeds), declined (the test card that is refused) or timed out (its time limit ends).
import { useState } from "react";
import type { PaymentRow } from "@/server/testlab/payments";
import { fmtIn, useLab, useNow, usePoll } from "../LabContext";
import { groupCardNumber, TEST_CARDS, type TestCardOutcome } from "@/domain/test-cards";
import { Steps, useL, useNames } from "../kit";

const FILTERS = ["pending", "paid", "failed", "refunded", "all"] as const;

interface Data {
  now: string;
  rows: PaymentRow[];
  counts: Record<string, number>;
}

export default function PaymentsTab() {
  const { api, note } = useLab();
  const L = useL();
  const names = useNames();
  const [status, setStatus] = useState<(typeof FILTERS)[number]>("pending");
  const { data, serverOffsetMs } = usePoll<Data>(`/api/testlab/payments?status=${status}`, 4000);
  const now = useNow(serverOffsetMs);

  const act = (p: PaymentRow, action: "pay" | "decline" | "expire") => void api("/api/testlab/payments", { body: { id: p.id, action }, label: `${action} payment #${p.id}` });
  const count = (f: (typeof FILTERS)[number]) => (!data?.counts || f === "all" ? "" : ` (${f === "refunded" ? (data.counts.refunded ?? 0) + (data.counts.partially_refunded ?? 0) : (data.counts[f] ?? 0)})`);
  const outcome: Record<TestCardOutcome, string> = {
    success: L("دفع ناجح", "payment succeeds"),
    declined: L("مرفوضة", "declined"),
    insufficient_funds: L("رصيد غير كافٍ", "not enough balance"),
    expired_card: L("بطاقة منتهية", "expired card"),
    wrong_cvc: L("رمز أمان خاطئ", "wrong security code"),
  };
  const copy = (n: string) => void navigator.clipboard?.writeText(n).then(() => note(`copied ${n}`));
  const chip = (s: string) => (s === "paid" ? "green" : s === "failed" ? "red" : s === "pending" ? "amber" : "purple");

  return (
    <div>
      <Steps
        steps={[
          L("عند اختيار العميل الدفع بالبطاقة تظهر الدفعة هنا بحالة «بانتظار الدفع».", "When a customer chooses to pay by card, the payment appears here as «pending»."),
          L("«تم الدفع» = نجحت البطاقة. «رفض البطاقة» = رُفضت. «إنهاء المهلة» = لم يدفع العميل في الوقت.", "«Paid» = the card worked. «Declined» = the card was refused. «Time out» = the customer did not pay in time."),
        ]}
        note={L("لا تُحرَّك أي أموال حقيقية في الموقع التجريبي.", "No real money moves on the test site.")}
      />
      <div className="tl-card">
        <h2>{L("بطاقات الاختبار لصفحة الدفع", "Test cards for the payment page")}</h2>
        <p className="tl-muted">{L("تُكتب إحدى هذه الأرقام في صفحة الدفع، مع أي اسم وأي تاريخ انتهاء قادم وأي رمز أمان من 3 أرقام. الضغط على الرقم ينسخه.", "Type one of these numbers on the payment page, with any name, any future expiry date and any 3-digit security code. Press a number to copy it.")}</p>
        {TEST_CARDS.map((c) => (
          <div key={c.number} className="tl-row" style={{ padding: "4px 0" }}>
            <button type="button" className="tl-btn sm tl-ltr" onClick={() => copy(c.number)}>
              {groupCardNumber(c.number)}
            </button>
            <span className={`tl-chip ${c.outcome === "success" ? "green" : "red"}`}>{outcome[c.outcome]}</span>
          </div>
        ))}
      </div>
      <div className="tl-card">
        <div className="tl-row" style={{ marginBottom: 10 }}>
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`tl-btn sm ${f === status ? "on" : ""}`} onClick={() => setStatus(f)}>
              {names.payment(f)}
              {count(f)}
            </button>
          ))}
        </div>
        {data && !data.rows.length ? <p className="tl-empty">{L("لا توجد مدفوعات بهذه الحالة.", "No payments with this status.")}</p> : null}
        {(data?.rows ?? []).map((p) => (
          <div key={p.id} className="tl-row" style={{ padding: "10px 0", borderBottom: "1px solid #EDF1EB" }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <b className="n">{p.amount.toFixed(2)} SAR</b> · <span className="tl-ltr">{p.target}</span>
              <div className="tl-muted" style={{ fontSize: 13 }}>
                {p.method === "cash" ? L("نقداً", "cash") : L("بطاقة", "card")}
                {p.expiresAt && p.status === "pending" && Date.parse(p.expiresAt) - now > 0 ? (
                  <>
                    {" · "}
                    {L("تنتهي المهلة بعد", "time left")} <span className="n">{fmtIn(Date.parse(p.expiresAt) - now)}</span>
                  </>
                ) : null}
              </div>
            </div>
            <span className={`tl-chip ${chip(p.status)}`}>{names.payment(p.status)}</span>
            {p.actionable ? (
              <>
                <button type="button" className="tl-btn sm go" onClick={() => act(p, "pay")}>
                  {L("تم الدفع", "Paid")}
                </button>
                <button type="button" className="tl-btn sm bad" onClick={() => act(p, "decline")}>
                  {L("رفض البطاقة", "Declined")}
                </button>
                <button type="button" className="tl-btn sm warn" onClick={() => act(p, "expire")}>
                  {L("إنهاء المهلة", "Time out")}
                </button>
              </>
            ) : p.method === "cash" && p.status === "pending" ? (
              <span className="tl-muted">{L("يُدفع نقداً عند التسليم", "paid in cash on delivery")}</span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
