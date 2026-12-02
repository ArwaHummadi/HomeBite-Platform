// Test Lab payments. GET ?status=pending|paid|failed|refunded|all; POST {id, action: pay|decline|expire}
// on a pending card payment, through the real payment service functions.
import { z } from "zod";
import { actOnPayment, listPayments, PAYMENT_FILTERS, type PaymentFilter } from "@/server/testlab/payments";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ id: z.number().int().positive(), action: z.enum(["pay", "decline", "expire"]) });

export const GET = labRoute(async ({ req }) => {
  const s = req.nextUrl.searchParams.get("status") ?? "pending";
  const filter: PaymentFilter = (PAYMENT_FILTERS as readonly string[]).includes(s) ? (s as PaymentFilter) : "pending";
  return { now: new Date().toISOString(), filter, ...(await listPayments(filter)) };
});

export const POST = labRoute(async ({ body }) => {
  const b = parseBody(schema, body);
  return { result: await actOnPayment(b.id, b.action) };
});
