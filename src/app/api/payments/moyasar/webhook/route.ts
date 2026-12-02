// Moyasar webhook (D3 4.2, 4.4): accepted only with the shared secret token, then the payment is
// verified with Moyasar's API before being marked paid. Marking is idempotent, so the callback and
// the webhook can both arrive.
import { NextResponse, type NextRequest } from "next/server";
import { paymentProvider } from "@/server/providers/payment";
import { webhookTokenOk } from "@/server/providers/payment/moyasar";
import { getPaymentForPayPage, markPaymentPaid } from "@/server/services/payments";

export const dynamic = "force-dynamic";

interface MoyasarWebhookBody {
  id?: string;
  type?: string;
  secret_token?: string;
  data?: { id?: string; status?: string; amount?: number; metadata?: Record<string, string> };
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as MoyasarWebhookBody;
  if (!webhookTokenOk(req.headers.get("x-webhook-secret") ?? body.secret_token)) return NextResponse.json({ ok: false }, { status: 401 });
  const reference = body.data?.id;
  const paymentId = Number(body.data?.metadata?.paymentId);
  if (!reference || !Number.isInteger(paymentId) || paymentId <= 0) return NextResponse.json({ ok: false, error: "bad_payload" }, { status: 400 });
  const payment = await getPaymentForPayPage(paymentId);
  if (!payment) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  // a "failed" payment (time limit ran out) still accepts a late success; markPaymentPaid then refunds it
  if (payment.status !== "pending" && payment.status !== "failed") return NextResponse.json({ ok: true, already: true });
  const verified = await paymentProvider().verify(reference);
  if (verified.status === "paid" && Math.abs(verified.amount - payment.amount) < 0.005) {
    await markPaymentPaid(paymentId, { cardType: verified.cardType, last4: verified.last4, reference: verified.reference });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, status: verified.status }, { status: 202 });
}
