// Daily capacity (D2 I.4): instant, scheduled and package orders of one cook and one
// day all consume the same capacity. Rejected and cancelled orders do not count, so a cancelled
// order frees its slot. A closed day accepts nothing. The limit is the day's override when one
// exists, otherwise the cook's daily capacity.

export const CAPACITY_CONSUMING_STATUSES = ["pending", "preparing", "ready", "on_the_way", "delivered"] as const;

export interface DayCapacity {
  limit: number;
  used: number;
  remaining: number;
  isClosed: boolean;
  isFull: boolean;
}

export function dayCapacity(params: { dailyCapacity: number; capacityOverride: number | null | undefined; isClosed: boolean; used: number }): DayCapacity {
  const limit = params.capacityOverride ?? params.dailyCapacity;
  const used = params.used;
  const remaining = Math.max(0, limit - used);
  return { limit, used, remaining, isClosed: params.isClosed, isFull: params.isClosed || used >= limit };
}

export function countsTowardCapacity(status: string): boolean {
  return (CAPACITY_CONSUMING_STATUSES as readonly string[]).includes(status);
}
