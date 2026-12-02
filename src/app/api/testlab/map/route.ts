// Test Lab map data: GET ?order=<id>&cook=<id>.
import { mapState } from "@/server/testlab/map";
import { labRoute } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

function optionalId(v: string | null): number | null {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
}

export const GET = labRoute(async ({ req }) => {
  const q = req.nextUrl.searchParams;
  return { map: await mapState({ orderId: optionalId(q.get("order")), cookId: optionalId(q.get("cook")) }) };
});
