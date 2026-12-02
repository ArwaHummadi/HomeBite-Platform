// Test Lab reset data. POST {confirm:"RESET"} starts the demo seed as a child process;
// GET ?from=N returns its state and the output lines after line N.
import { z } from "zod";
import { readReset, startReset } from "@/server/testlab/reset";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

export const GET = labRoute(async ({ req }) => {
  const from = Number(req.nextUrl.searchParams.get("from") ?? 0);
  return { reset: readReset(Number.isInteger(from) && from > 0 ? from : 0) };
});

export const POST = labRoute(async ({ body }) => {
  const b = parseBody(z.object({ confirm: z.string().max(20), history: z.boolean().optional() }), body);
  await startReset(b.confirm, b.history === true);
  return { result: "started" };
});
