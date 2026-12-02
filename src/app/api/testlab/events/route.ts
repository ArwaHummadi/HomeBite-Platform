// Test Lab events. GET ?since=N the live events after sequence number N (the first call
// also starts the listener); DELETE clears the list.
import { clearFeed, ensureFeed, readFeed } from "@/server/testlab/events-feed";
import { labAudit } from "@/server/testlab/audit";
import { labRoute } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

export const GET = labRoute(async ({ req }) => {
  ensureFeed();
  const since = Number(req.nextUrl.searchParams.get("since") ?? 0);
  return { ...readFeed(Number.isInteger(since) && since > 0 ? since : 0) };
});

export const DELETE = labRoute(async () => {
  clearFeed();
  await labAudit("events.clear");
  return { result: "cleared" };
});
