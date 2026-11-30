// Wallet transactions (D2 I.8). Pure functions that decide which signed transactions an event
// produces; the service layer stores them. A balance is always the sum of a party's rows.
import { pct, round2 } from "@/lib/money";

export type WalletTxType = "order_credit" | "package_credit" | "delivery_credit" | "cash_share" | "compensation" | "payout" | "adjustment";

export interface WalletTxDraft {
  type: WalletTxType;
  party: "cook" | "driver";
  amount: number; // signed
  descriptionKey: string;
}

export interface DeliveredOrderFacts {
  orderType: "instant" | "scheduled" | "package";
  fulfillmentType: "delivery" | "pickup";
  paymentMethod: "card" | "cash";
  subtotal: number;
  commissionAmount: number;
  deliveryFee: number;
  /** cash handed over by the customer, when paid in cash */
  cashCollected: number;
  driverShareRate: number;
  hasDriver: boolean;
}

/**
 * Transactions created when an order is delivered:
 * - order credit to the cook (instant/scheduled only: package meals were credited at the package level)
 * - delivery credit to the driver (delivery orders)
 * - cash share: the party that holds the cash owes the whole cash amount to the platform
 */
export function transactionsForDelivery(f: DeliveredOrderFacts): WalletTxDraft[] {
  const out: WalletTxDraft[] = [];
  if (f.orderType !== "package") {
    out.push({ type: "order_credit", party: "cook", amount: round2(f.subtotal - f.commissionAmount), descriptionKey: "order_credit" });
  }
  if (f.fulfillmentType === "delivery" && f.hasDriver) {
    const share = pct(f.deliveryFee, f.driverShareRate);
    out.push({ type: "delivery_credit", party: "driver", amount: round2(f.deliveryFee - share), descriptionKey: "delivery_credit" });
  }
  if (f.paymentMethod === "cash" && f.cashCollected > 0) {
    const holder = f.fulfillmentType === "pickup" ? "cook" : "driver";
    out.push({ type: "cash_share", party: holder, amount: round2(-f.cashCollected), descriptionKey: "cash_share" });
  }
  return out;
}

/** Package credit (once per purchase): meals amount minus the platform share. */
export function packageCreditAmount(mealsAmount: number, commissionAmount: number): number {
  return round2(mealsAmount - commissionAmount);
}

export function balance(rows: { amount: unknown }[]): number {
  return round2(rows.reduce((s, r) => s + Number(r.amount), 0));
}
