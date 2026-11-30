// Order statuses (D2 I.12) and the transitions each role may trigger.

export const ORDER_STATUSES = ["pending", "preparing", "ready", "on_the_way", "delivered", "rejected", "cancelled"] as const;
export type OrderStatusKey = (typeof ORDER_STATUSES)[number];

export const ACTIVE_ORDER_STATUSES: OrderStatusKey[] = ["pending", "preparing", "ready", "on_the_way"];
export const FINAL_ORDER_STATUSES: OrderStatusKey[] = ["delivered", "rejected", "cancelled"];

export const STATUS_LABEL: Record<OrderStatusKey, { ar: string; en: string }> = {
  pending: { ar: "بانتظار القبول", en: "Awaiting acceptance" },
  preparing: { ar: "قيد التحضير", en: "Preparing" },
  ready: { ar: "جاهز", en: "Ready" },
  on_the_way: { ar: "في الطريق", en: "On the way" },
  delivered: { ar: "تم التسليم", en: "Delivered" },
  rejected: { ar: "مرفوض", en: "Rejected" },
  cancelled: { ar: "ملغي", en: "Cancelled" },
};

/** Chip colour class of the D3 design for each status. */
export const STATUS_CHIP: Record<OrderStatusKey, string> = {
  pending: "ye",
  preparing: "am",
  ready: "bl",
  on_the_way: "bl",
  delivered: "gr",
  rejected: "rd",
  cancelled: "rd",
};

export function canCustomerCancel(status: string): boolean {
  return status === "pending";
}

export function canCookAccept(status: string): boolean {
  return status === "pending";
}

export function canCookMarkReady(status: string): boolean {
  return status === "preparing";
}

export function canDriverCollect(status: string): boolean {
  return status === "ready";
}

export function canDeliver(status: string): boolean {
  return status === "on_the_way" || status === "ready"; // ready = pickup by the customer at the kitchen
}

/** On-screen type: the database keeps instant/scheduled/package, the screen shows instant/scheduled. */
export function displayType(orderType: string): "instant" | "scheduled" {
  return orderType === "instant" ? "instant" : "scheduled";
}
