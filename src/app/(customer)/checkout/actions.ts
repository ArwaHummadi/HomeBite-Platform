"use server";
// Place the order (D2 I.5 steps 4-6: login required). The cart comes from the cookie,
// the address and payment method from the form; the orders service re-quotes and freezes amounts.
import { z } from "zod";
import { redirect } from "next/navigation";
import { zodFields, type FormState } from "@/components/auth/formState";
import { clearCartCookie, readCartCookie } from "@/components/customer/cartCookie";
import { idSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { errorCode } from "@/server/services/errors";
import { placeOrder, type PlaceOrderResult } from "@/server/services/orders";

const schema = z.object({
  paymentMethod: z.enum(["card", "cash"]),
  fulfillment: z.enum(["delivery", "pickup"]),
  addressId: z.preprocess((v) => (v === "" || v === null ? undefined : v), idSchema.optional()),
});

export async function placeOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireCustomer("/checkout");
  const cart = await readCartCookie();
  if (!cart) return { error: "cart_empty" };
  const parsed = schema.safeParse({ paymentMethod: formData.get("paymentMethod"), fulfillment: formData.get("fulfillment"), addressId: formData.get("addressId") });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const d = parsed.data;
  if (d.fulfillment === "delivery" && !d.addressId) return { fields: { addressId: "required" } };
  let res: PlaceOrderResult;
  try {
    res = await placeOrder(
      me.id,
      {
        cookId: cart.cookId,
        items: cart.items,
        fulfillmentType: d.fulfillment,
        addressId: d.fulfillment === "delivery" ? d.addressId : undefined,
        orderType: cart.orderType,
        scheduledDate: cart.scheduledDate,
        windowStart: cart.windowStart,
        windowEnd: cart.windowEnd,
      },
      { paymentMethod: d.paymentMethod, notes: cart.notes },
    );
  } catch (e) {
    return { error: errorCode(e) };
  }
  await clearCartCookie();
  redirect(res.redirectUrl ?? `/orders/${res.orderId}?placed=1`);
}
