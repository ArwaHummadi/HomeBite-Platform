// Test Lab order picker: GET ?scope=open|all.
import { listLabOrders } from "@/server/testlab/orders";
import { labRoute } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

export const GET = labRoute(async ({ req }) => ({ orders: await listLabOrders(req.nextUrl.searchParams.get("scope") === "all" ? "all" : "open") }));
