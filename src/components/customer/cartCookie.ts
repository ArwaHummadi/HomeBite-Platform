// Server side of the cart: the compact `hb_cart` cookie written by src/components/customer/cart.ts.
// Only ids, quantities and options travel in it; the quote service prices everything again.
import { cookies } from "next/headers";
import { z } from "zod";
import { MAX_CART_LINES, MAX_QTY_PER_MEAL_IN_ORDER } from "@/domain/daily-quantity";
import { dateSchema, hhmmSchema, idSchema } from "@/lib/validation";

export const CART_COOKIE = "hb_cart";
export const CART_CLEAR_COOKIE = "hb_cart_clear";

const schema = z.object({
  c: idSchema,
  s: z.string().max(120).optional(),
  f: z.enum(["delivery", "pickup"]),
  a: idSchema.nullable().optional(),
  o: z.enum(["instant", "scheduled"]),
  d: dateSchema.nullable().optional(),
  ws: hhmmSchema.nullable().optional(),
  we: hhmmSchema.nullable().optional(),
  n: z.string().max(500).optional(),
  i: z.array(z.tuple([idSchema, z.number().int().min(1).max(MAX_QTY_PER_MEAL_IN_ORDER)])).min(1).max(MAX_CART_LINES),
});

export interface ServerCart {
  cookId: number;
  slug: string;
  fulfillment: "delivery" | "pickup";
  addressId: number | null;
  orderType: "instant" | "scheduled";
  scheduledDate?: string;
  windowStart?: string;
  windowEnd?: string;
  notes: string;
  items: { mealId: number; quantity: number }[];
}

/** The cart cookie: missing (empty cart), unreadable (damaged or over the limits), or the cart. */
export type CartCookieState = { state: "none" } | { state: "invalid" } | { state: "ok"; cart: ServerCart };

export async function readCartCookie(): Promise<ServerCart | null> {
  const s = await readCartCookieState();
  return s.state === "ok" ? s.cart : null;
}

/**
 * Like readCartCookie, but tells an empty cart from an unreadable one, so the
 * checkout can say «تعذّرت قراءة السلة» with a way back to the cart instead of "the cart is empty".
 */
export async function readCartCookieState(): Promise<CartCookieState> {
  const raw = (await cookies()).get(CART_COOKIE)?.value;
  if (!raw) return { state: "none" };
  const cart = parseCartCookie(raw);
  return cart ? { state: "ok", cart } : { state: "invalid" };
}

function parseCartCookie(raw: string): ServerCart | null {
  try {
    const parsed = schema.safeParse(JSON.parse(decodeURIComponent(raw)));
    if (!parsed.success) return null;
    const c = parsed.data;
    const items = new Map<number, number>();
    for (const [mealId, qty] of c.i) items.set(mealId, (items.get(mealId) ?? 0) + qty);
    return {
      cookId: c.c,
      slug: c.s ?? "",
      fulfillment: c.f,
      addressId: c.a ?? null,
      orderType: c.o,
      scheduledDate: c.o === "scheduled" ? (c.d ?? undefined) : undefined,
      windowStart: c.o === "scheduled" ? (c.ws ?? undefined) : undefined,
      windowEnd: c.o === "scheduled" ? (c.we ?? undefined) : undefined,
      notes: c.n ?? "",
      items: [...items.entries()].map(([mealId, quantity]) => ({ mealId, quantity })),
    };
  } catch {
    return null;
  }
}

/** Server Actions only: forget the cart and tell the browser to forget its copy (CartSync). */
export async function clearCartCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(CART_COOKIE);
  jar.set(CART_CLEAR_COOKIE, "1", { path: "/", maxAge: 600, sameSite: "lax" });
}
