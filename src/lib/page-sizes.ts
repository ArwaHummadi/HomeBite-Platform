// Page sizes of the lists that grow with «عرض المزيد». One named constant per
// list; the ShowMore link raises the `?limit=` search parameter by one page size. They are technical
// constants, not business settings. Both the customer pages and the admin and cook pages
// use this file.
export const PAGE_SIZE = {
  customerOrders: 20,
  customerNotifications: 20,
  customerPackages: 12,
  customerChats: 20,
  cookRatings: 10,
  adminList: 25,
  cookList: 20,
} as const;

/** The largest `limit` a page accepts, so a hand-edited URL cannot ask for everything at once. */
export const LIMIT_CAP = 500;

/** Reads `?limit=` from a search parameter: a whole number, at least one page, never above the cap. */
export function readLimit(raw: string | string[] | undefined, pageSize: number): number {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isFinite(v) || v < pageSize) return pageSize;
  return Math.min(LIMIT_CAP, Math.floor(v));
}
