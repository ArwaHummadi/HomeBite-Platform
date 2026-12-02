// Moyasar provider (D3 technology table). Used when MOYASAR_SECRET_KEY and MOYASAR_PUBLISHABLE_KEY
// are set. The card form is Moyasar's hosted form rendered on /pay/<id>; the callback and the
// webhook both verify the payment with Moyasar's API before the payment is marked paid.
import type { PaymentProvider, VerifiedPayment } from "./index";

const API = "https://api.moyasar.com/v1";

function authHeader(): string {
  return "Basic " + Buffer.from(`${process.env.MOYASAR_SECRET_KEY}:`).toString("base64");
}

interface MoyasarPayment {
  id: string;
  status: string; // initiated | paid | failed | authorized | captured | refunded | voided
  amount: number; // halalas
  source?: { type?: string; company?: string; number?: string };
}

export const moyasarProvider: PaymentProvider = {
  name: "moyasar",
  async start(input) {
    return { redirectUrl: `/pay/${input.paymentId}?return=${encodeURIComponent(input.returnUrl)}` };
  },
  async verify(reference): Promise<VerifiedPayment> {
    const res = await fetch(`${API}/payments/${encodeURIComponent(reference)}`, { headers: { Authorization: authHeader() }, cache: "no-store" });
    if (!res.ok) return { status: "failed", amount: 0, reference };
    const p = (await res.json()) as MoyasarPayment;
    const status = p.status === "paid" || p.status === "captured" ? "paid" : p.status === "initiated" || p.status === "authorized" ? "pending" : "failed";
    return {
      status,
      amount: Math.round(p.amount) / 100,
      cardType: p.source?.company ?? p.source?.type,
      last4: p.source?.number ? p.source.number.replace(/\D/g, "").slice(-4) : undefined,
      reference: p.id,
    };
  },
  async refund(reference, amount) {
    const res = await fetch(`${API}/payments/${encodeURIComponent(reference)}/refund`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Math.round(amount * 100) }),
    });
    if (!res.ok) return { ok: false, error: `moyasar_${res.status}` };
    const p = (await res.json()) as MoyasarPayment;
    return { ok: true, reference: p.id };
  },
};

/** Settings handed to the browser for Moyasar's form. */
export function moyasarFormConfig(amountSar: number, description: string, callbackUrl: string, metadata: Record<string, string>) {
  return {
    publishable_api_key: process.env.MOYASAR_PUBLISHABLE_KEY,
    amount: Math.round(amountSar * 100),
    currency: "SAR",
    description,
    callback_url: callbackUrl,
    methods: ["creditcard"],
    metadata,
  };
}

export function webhookTokenOk(provided: string | null | undefined): boolean {
  const expected = process.env.MOYASAR_WEBHOOK_SECRET;
  return !!expected && !!provided && provided === expected;
}
