// Moyasar browser return (D3 4.2): the browser's return alone is never trusted. The server asks
// Moyasar for the payment, checks status and amount against its own record and only then marks it
// paid (idempotently); the webhook confirms the same status later.
import type { NextRequest } from "next/server";
import { paymentProvider } from "@/server/providers/payment";
import { getPaymentForPayPage, markPaymentPaid } from "@/server/services/payments";
import { localRedirect } from "@/server/url";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const reference = req.nextUrl.searchParams.get("id");
  const paymentId = Number(req.nextUrl.searchParams.get("paymentId"));
  // relative redirects only: req.url carries the server's bind address, not the public one
  const back = (ok: boolean, url: string) => localRedirect(ok ? url : `/pay/${paymentId}?error=1`);
  if (!Number.isInteger(paymentId) || paymentId <= 0) return localRedirect("/");
  if (!reference) return back(false, "");
  const payment = await getPaymentForPayPage(paymentId);
  if (!payment) return localRedirect("/");
  // a "failed" payment (time limit ran out) still accepts a late success; markPaymentPaid then refunds it
  if (payment.status !== "pending" && payment.status !== "failed") return back(true, payment.returnUrl); // already confirmed (webhook or refresh)
  try {
    const verified = await paymentProvider().verify(reference);
    if (verified.status === "paid" && Math.abs(verified.amount - payment.amount) < 0.005) {
      await markPaymentPaid(paymentId, { cardType: verified.cardType, last4: verified.last4, reference: verified.reference });
      return back(true, payment.returnUrl);
    }
  } catch (err) {
    console.error("[moyasar.callback]", err);
  }
  return back(false, "");
}
