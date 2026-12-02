// Test Lab timings. GET the last server timings and the RSC fetch counter; DELETE clears them.
import { clearTimings, readTimings } from "@/server/testlab/timings";
import { labAudit } from "@/server/testlab/audit";
import { labRoute } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

export const GET = labRoute(async ({ req }) => {
  const n = Number(req.nextUrl.searchParams.get("limit") ?? 100);
  return { ...readTimings(Number.isInteger(n) && n > 0 ? Math.min(n, 300) : 100) };
});

export const DELETE = labRoute(async () => {
  clearTimings();
  await labAudit("timings.clear");
  return { result: "cleared" };
});
