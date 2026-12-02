// Payment provider. The default is the built-in payment page (mock) that looks like a
// card gateway and stores only the card type and the last four digits. When MOYASAR keys are set,
// the Moyasar provider is used: the card form is Moyasar's, the server verifies the payment with
// Moyasar before marking it paid, and the webhook confirms the same status (D3 4.2).
import { mockProvider } from "./mock";
import { moyasarProvider } from "./moyasar";

export interface StartPaymentInput {
  paymentId: number;
  amount: number; // SAR
  description: string;
  returnUrl: string; // where to send the customer after success
  locale: "ar" | "en";
}

export interface VerifiedPayment {
  status: "paid" | "failed" | "pending";
  amount: number;
  cardType?: string;
  last4?: string;
  reference: string;
}

export interface PaymentProvider {
  readonly name: "mock" | "moyasar";
  /** URL of the page where the customer enters the card */
  start(input: StartPaymentInput): Promise<{ redirectUrl: string }>;
  /** Server-side verification of a gateway reference */
  verify(reference: string): Promise<VerifiedPayment>;
  /** Refund (full or partial) of a paid reference */
  refund(reference: string, amount: number, reason: string): Promise<{ ok: boolean; reference?: string; error?: string }>;
}

export function paymentProvider(): PaymentProvider {
  const want = (process.env.PAYMENT_PROVIDER ?? "mock").toLowerCase();
  if (want === "moyasar" && process.env.MOYASAR_SECRET_KEY && process.env.MOYASAR_PUBLISHABLE_KEY) return moyasarProvider;
  return mockProvider;
}

/** Card brand from the first digits (mock page and display only). */
export function cardBrand(number: string): string {
  const n = number.replace(/\D/g, "");
  if (/^4/.test(n)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(n)) return "mastercard";
  if (/^(3[47])/.test(n)) return "amex";
  if (/^(9|6)/.test(n)) return "mada";
  return "card";
}

export function luhnOk(number: string): boolean {
  const n = number.replace(/\D/g, "");
  if (n.length < 12 || n.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = Number(n[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}
