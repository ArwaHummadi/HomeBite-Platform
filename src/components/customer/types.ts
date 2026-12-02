// Plain types shared by the customer client components and their Server Actions.

export interface CartQuoteInput {
  cookId: number;
  items: { mealId: number; quantity: number }[];
  fulfillmentType: "delivery" | "pickup";
  addressId?: number;
  latLng?: { lat: number; lng: number };
  orderType: "instant" | "scheduled";
  scheduledDate?: string;
  windowStart?: string;
  windowEnd?: string;
}

export type CartQuoteResult =
  | {
      ok: true;
      subtotal: number;
      distanceKm: number | null;
      deliveryFee: number;
      total: number;
      prepMinutes: number | null;
      problems: string[];
      lines: {
        mealId: number;
        name: string;
        allergyMatches: string[];
        available: boolean;
        /** server price of one portion (the cart computes line totals and the subtotal from it) */
        unitPrice: number;
        /** portions left on the order's day; null = no daily limit */
        portionsLeft: number | null;
        /** highest quantity this order may hold of the meal */
        maxQuantity: number;
      }[];
      cookDistrict: string;
      openNow: boolean;
      /** when the kitchen is closed now or the chosen day is not bookable: the nearest bookable slots */
      laterSlots: { date: string; windowStart: string; windowEnd: string; soldOutMealIds?: number[] }[];
      /** The next seven days of the day picker, with the reason a day cannot be chosen (null = it can) */
      dayBlocks: { date: string; block: "closed" | "full" | "sold_out" | "meal_unavailable" | string | null }[];
    }
  | {
      ok: false;
      error: string;
      /** For "not_found", what is missing: the whole kitchen, or some meals of the cart */
      stale?: { kitchenGone: boolean; missingMealIds: number[] };
    };

export interface ChatMsg {
  id: number;
  senderRole: "customer" | "cook" | "driver";
  body: string;
  sentAt: string;
}

export type SendResult = { ok: true; message: ChatMsg } | { ok: false; error: string };

export interface CalendarDayDto {
  date: string;
  weekday: number;
  state: "past" | "booked" | "bookable" | "closed" | "full" | "lead_time" | "expired" | "no_credit";
  booking: CalendarBookingDto | null;
  bookableWindows: string[];
  /** Package meals with no portions left on this day (MEAL.daily_quantity) */
  soldOut: number[];
}

/** A booked day; adds how it is received and the state of its own delivery fee. */
export interface CalendarBookingDto {
  orderId: number;
  windowStart: string;
  windowEnd: string;
  mealId: number;
  mealName: string;
  status: string;
  canChange: boolean;
  pin?: string | null;
  method: "delivery" | "pickup";
  fee: number;
  /** none | due (unpaid card payment) | paid | refunded */
  feeState: "none" | "due" | "paid" | "refunded";
  feeAmount: number;
  feePaymentId: number | null;
  addressLabel: string | null;
}

/** A saved address a pickup package may deliver one day to, with that day's fee. */
export interface DayDeliveryOptionDto {
  addressId: number;
  label: string;
  district: string;
  distanceKm: number;
  fee: number;
  outOfRadius: boolean;
}

export interface CalendarMealDto {
  mealId: number;
  name: string;
  imageUrl: string | null;
  weekdays: number[];
  fixedQuantity: number | null;
  remainingQuantity: number | null;
  isActive: boolean;
  /** false when the cook switched the meal off for today ("not available today") */
  availableToday: boolean;
}

export interface CalendarDto {
  purchaseId: number;
  year: number;
  month: number;
  monthOffset: 0 | 1;
  today: string;
  days: CalendarDayDto[];
  windows: { start: string; end: string; name: string }[];
  meals: CalendarMealDto[];
  leadHours: number;
  cutoffHours: number;
  remainingMeals: number;
  active: boolean;
  /** kitchen name for the message sheets (D3 2-5, 2-10) */
  cookName: string;
  /** The method chosen at purchase and what one day's switch means */
  purchaseMethod: "delivery" | "pickup";
  purchaseAddressLabel: string | null;
  prepaidFee: number;
  deliveryOptions: DayDeliveryOptionDto[];
  kitchen: { district: string; mapsHref: string };
  payMinutes: number;
  /** where "add an address" comes back to */
  selfPath: string;
}

/** payUrl: a delivery day of a pickup package goes to the payment page; refund: a refunded day fee. */
export type BookingResult = { ok: true; orderId?: number; payUrl?: string; refund?: number | null } | { ok: false; error: string };
