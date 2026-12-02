// Test Lab drive simulator. GET the simulations; POST
//   {action:"start", orderId, speedKmh?, intervalSeconds?, auto?}
//   {action:"pause"|"resume"|"step"|"stop", orderId, speedKmh?, intervalSeconds?, auto?}
//   {action:"clear"}  forget the finished simulations
import { z } from "zod";
import { clearFinishedSims, controlSim, listSims, startSim } from "@/server/testlab/simulator";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const auto = z.object({ ready: z.boolean().optional(), collected: z.boolean().optional(), delivered: z.boolean().optional() }).optional();
const orderId = z.number().int().positive();

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), orderId, speedKmh: z.number().optional(), intervalSeconds: z.number().optional(), auto }),
  z.object({ action: z.enum(["pause", "resume", "step", "stop"]), orderId, speedKmh: z.number().optional(), intervalSeconds: z.number().optional(), auto }),
  z.object({ action: z.literal("clear") }),
]);

export const GET = labRoute(async () => ({ sims: listSims() }));

export const POST = labRoute(async ({ body }) => {
  const b = parseBody(schema, body);
  if (b.action === "clear") return { result: { cleared: clearFinishedSims() }, sims: listSims() };
  const patch = { speedKmh: b.speedKmh, intervalSeconds: b.intervalSeconds, auto: b.auto };
  const sim = b.action === "start" ? await startSim({ orderId: b.orderId, ...patch }) : await controlSim(b.orderId, b.action, patch);
  return { sim, sims: listSims() };
});
