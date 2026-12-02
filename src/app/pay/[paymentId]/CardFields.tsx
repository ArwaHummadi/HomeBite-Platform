"use client";
// Card fields of the built-in payment page (D3 1-19 / 3-6): brand detection from the first digits,
// grouped card number and MM / YY expiry. Rendered inside <ActionForm>, so <FieldErr> works here.
// While testing tools are on, the page passes the test cards; a tap fills the form.
import { useRef, useState } from "react";
import { FieldErr } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";
import { groupCardNumber } from "@/domain/test-cards";

/** A test card button: the number and what it does («دفع ناجح», «مرفوضة»…). */
export interface TestCardButton {
  number: string;
  label: string;
}

export interface CardLabels {
  title: string;
  name: string;
  number: string;
  expiry: string;
  cvc: string;
  brands: { mada: string; visa: string; mastercard: string };
}

type Brand = "mada" | "visa" | "mastercard" | "";

/** Display-only brand detection; the server decides what is stored (payment provider cardBrand). */
function brandOf(number: string): Brand {
  const n = number.replace(/\D/g, "");
  if (!n) return "";
  if (/^4/.test(n)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(n)) return "mastercard";
  if (/^(9|6)/.test(n)) return "mada";
  return "";
}

/** Name, expiry and security code a test card fills in (any valid values work). */
const TEST_FILL = { name: "TEST CARD", cvc: "123", yearsAhead: 2 };

export default function CardFields({ labels, testCards, testTitle }: { labels: CardLabels; testCards?: TestCardButton[]; testTitle?: string }) {
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const cvcRef = useRef<HTMLInputElement>(null);
  const fill = (cardNumber: string) => {
    setNumber(groupCardNumber(cardNumber));
    const yy = String((new Date().getFullYear() + TEST_FILL.yearsAhead) % 100).padStart(2, "0");
    setExpiry("12 / " + yy);
    if (nameRef.current && !nameRef.current.value) nameRef.current.value = TEST_FILL.name;
    if (cvcRef.current) cvcRef.current.value = TEST_FILL.cvc;
  };
  const brand = brandOf(number);
  const onNumber = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 19);
    setNumber(d.replace(/(\d{4})(?=\d)/g, "$1 "));
  };
  const onExpiry = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 4);
    setExpiry(d.length > 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d);
  };
  return (
    <div className="glass" style={{ padding: "16px 16px 8px", marginTop: 12 }}>
      <div className="row" style={{ marginBottom: 10, gap: 6 }}>
        <b>{labels.title}</b>
        <span className="sp" />
        {(["mada", "visa", "mastercard"] as const).map((b) => (
          <span key={b} className={`chip ${brand === b ? "dk" : ""}`.trim()}>
            {labels.brands[b]}
          </span>
        ))}
      </div>
      <div className="field">
        <label htmlFor="cc-name">{labels.name}</label>
        <input id="cc-name" ref={nameRef} className="in ltr" name="name" required minLength={2} maxLength={60} autoComplete="cc-name" style={{ textTransform: "uppercase" }} />
        <FieldErr name="name" />
      </div>
      <div className="field">
        <label htmlFor="cc-number">{labels.number}</label>
        <input id="cc-number" className="in ltr" name="number" required inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" value={number} onChange={(e) => onNumber(e.target.value)} style={{ letterSpacing: ".08em" }} />
        <FieldErr name="number" />
      </div>
      <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="cc-exp">{labels.expiry}</label>
          <input id="cc-exp" className="in ltr" name="expiry" required inputMode="numeric" autoComplete="cc-exp" placeholder="MM / YY" value={expiry} onChange={(e) => onExpiry(e.target.value)} />
          <FieldErr name="expiry" />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="cc-cvc">{labels.cvc}</label>
          <input id="cc-cvc" ref={cvcRef} className="in ltr" name="cvc" type="password" required inputMode="numeric" autoComplete="cc-csc" maxLength={4} placeholder="•••" />
          <FieldErr name="cvc" />
        </div>
      </div>
      {testCards?.length ? (
        <div className="alert ye" style={{ marginBottom: 8, display: "block" }} data-testid="test-cards">
          <div className="row" style={{ gap: 6 }}>
            <Icon name="info" />
            <b>{testTitle}</b>
          </div>
          <div className="test-cards">
            {testCards.map((c) => (
              <button key={c.number} type="button" className="pill" onClick={() => fill(c.number)}>
                {groupCardNumber(c.number)} · {c.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
