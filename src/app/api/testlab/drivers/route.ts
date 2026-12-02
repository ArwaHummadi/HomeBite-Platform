// Test Lab: POST {action:"release_all_holds"}; every phone reports its own position again.
import { z } from "zod";
import { releaseAllLabHolds } from "@/server/testlab/hold";
import { labAudit } from "@/server/testlab/audit";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ action: z.literal("release_all_holds") });

export const POST = labRoute(async ({ body }) => {
  parseBody(schema, body);
  const released = releaseAllLabHolds();
  await labAudit("driver.release_all", undefined, { released });
  return { result: { released } };
});
