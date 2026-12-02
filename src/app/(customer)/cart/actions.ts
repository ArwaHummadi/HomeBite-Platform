"use server";
// Live quote of the cart (D2 I.5 step 4): the browser sends ids and options, the server prices.
// The cart re-asks only when the meals, the day, the address or the fulfilment change; quantity
// changes are computed in the browser from this answer.
import { z } from "zod";
import type { CartQuoteInput, CartQuoteResult } from "@/components/customer/types";
import { MAX_CART_LINES, MAX_QTY_PER_MEAL_IN_ORDER } from "@/domain/daily-quantity";
import type { OrderSlot } from "@/domain/opening";
import { dateSchema, hhmmSchema, idSchema, latSchema, lngSchema } from "@/lib/validation";
import { currentCustomer } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { errorCode } from "@/server/services/errors";
import { bookableSlotsFor, dayBlocksFor, quoteOrder } from "@/server/services/quotes";
import { prisma } from "@/server/services/shared";

const schema = z.object({
  cookId: idSchema,
  items: z.array(z.object({ mealId: idSchema, quantity: z.number().int().min(1).max(MAX_QTY_PER_MEAL_IN_ORDER) })).min(1).max(MAX_CART_LINES),
  fulfillmentType: z.enum(["delivery", "pickup"]),
  addressId: idSchema.optional(),
  latLng: z.object({ lat: latSchema, lng: lngSchema }).optional(),
  orderType: z.enum(["instant", "scheduled"]),
  scheduledDate: dateSchema.optional(),
  windowStart: hhmmSchema.optional(),
  windowEnd: hhmmSchema.optional(),
});

/** Problems that "order for later" can solve: the kitchen is closed now, or the chosen day is closed or full. */
const LATER_PROBLEMS = ["cook_closed", "day_closed", "capacity_full"];

export async function quoteCartAction(input: CartQuoteInput): Promise<CartQuoteResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const d = parsed.data;
  const me = await currentCustomer();
  try {
    const settings = await getSettings();
    const q = await quoteOrder(
      {
        customerId: me?.id,
        cookId: d.cookId,
        items: d.items,
        fulfillmentType: d.fulfillmentType,
        addressId: me ? d.addressId : undefined, // an address only counts for its owner
        latLng: me && d.addressId ? undefined : d.latLng, // guest preview position
        orderType: d.orderType,
        scheduledDate: d.scheduledDate,
        windowStart: d.windowStart,
        windowEnd: d.windowEnd,
      },
      prisma,
      settings,
    );
    let laterSlots: OrderSlot[] = [];
    let dayBlocks: { date: string; block: string | null }[] = [];
    const cook = await prisma.homeCook.findUnique({
      where: { id: d.cookId },
      select: { id: true, dailyCapacity: true, isOpenNow: true, openOverrideAt: true, workingHours: { select: { weekday: true, openTime: true, closeTime: true } }, meals: { where: { isActive: true }, select: { id: true, dailyQuantity: true } } },
    });
    if (cook) {
      if (q.problems.some((p) => LATER_PROBLEMS.includes(p))) laterSlots = await bookableSlotsFor(prisma, cook, settings, new Date(), cook.meals);
      // The day picker greys the days the cart cannot use, with the reason
      const cartMeals = await prisma.meal.findMany({ where: { id: { in: d.items.map((i) => i.mealId) }, cookId: cook.id }, select: { id: true, dailyQuantity: true, isActive: true, isAvailableToday: true, unavailableOn: true, days: { select: { weekday: true } } } });
      dayBlocks = await dayBlocksFor(prisma, cook, cartMeals.map((m) => ({ ...m, weekdays: m.days.map((x) => x.weekday) })));
    }
    return {
      ok: true,
      subtotal: q.subtotal,
      distanceKm: q.distanceKm,
      deliveryFee: q.deliveryFee,
      total: q.total,
      prepMinutes: q.prepMinutes,
      problems: q.problems,
      lines: q.lines.map((l) => ({ mealId: l.mealId, name: l.name, allergyMatches: l.allergyMatches, available: l.available, unitPrice: l.unitPrice, portionsLeft: l.portionsLeft, maxQuantity: l.maxQuantity })),
      cookDistrict: q.cook.district,
      openNow: q.cook.openNow,
      laterSlots,
      dayBlocks,
    };
  } catch (e) {
    const code = errorCode(e);
    if (code === "not_found") return { ok: false, error: code, stale: await staleOf(d.cookId, d.items.map((i) => i.mealId)) };
    return { ok: false, error: code };
  }
}

/** A meal that was deleted or a kitchen that is no longer available makes the whole quote fail; say which. */
async function staleOf(cookId: number, mealIds: number[]): Promise<{ kitchenGone: boolean; missingMealIds: number[] }> {
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { approvalStatus: true, accountStatus: true } });
  const kitchenGone = !cook || cook.approvalStatus !== "approved" || cook.accountStatus !== "active";
  const found = kitchenGone ? [] : await prisma.meal.findMany({ where: { id: { in: mealIds }, cookId }, select: { id: true } });
  const have = new Set(found.map((m) => m.id));
  return { kitchenGone, missingMealIds: kitchenGone ? [] : mealIds.filter((id) => !have.has(id)) };
}
