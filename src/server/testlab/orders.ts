// Order picker of the Test Lab tabs: the orders still in progress (or the latest ones), newest first.
import { prisma } from "@/server/db";
import { NAME_SELECT, displayName } from "@/domain/names";
import { dateOnly } from "@/lib/time";

export interface LabOrderRow {
  id: number;
  status: string;
  orderType: string;
  fulfillmentType: string;
  dispatchState: string | null;
  placedAt: string;
  scheduledDate: string | null;
  cook: string;
  customer: string;
  driver: { id: number; name: string } | null;
}

const OPEN = ["pending", "preparing", "ready", "on_the_way"] as const;
const LIMIT = 100;

export async function listLabOrders(scope: "open" | "all" = "open"): Promise<LabOrderRow[]> {
  const rows = await prisma.order.findMany({
    where: scope === "open" ? { status: { in: [...OPEN] } } : {},
    orderBy: { id: "desc" },
    take: LIMIT,
    select: {
      id: true,
      status: true,
      orderType: true,
      fulfillmentType: true,
      dispatchState: true,
      placedAt: true,
      scheduledDate: true,
      cook: { select: { kitchenName: true } },
      customer: { select: NAME_SELECT },
      driver: { select: { id: true, ...NAME_SELECT } },
    },
  });
  return rows.map((o) => ({
    id: o.id,
    status: o.status,
    orderType: o.orderType,
    fulfillmentType: o.fulfillmentType,
    dispatchState: o.dispatchState,
    placedAt: o.placedAt.toISOString(),
    scheduledDate: o.scheduledDate ? dateOnly(o.scheduledDate) : null,
    cook: o.cook.kitchenName,
    customer: displayName(o.customer),
    driver: o.driver ? { id: o.driver.id, name: displayName(o.driver) } : null,
  }));
}
