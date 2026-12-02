// Test Lab clock. GET the waiting timers and the worker jobs; POST
//   {action:"make_due", kind, id}  move the timestamp the rule reads, then run its job once
//   {action:"run_job", job}        run one worker job once, now
import { z } from "zod";
import { dueList, jobRows, makeDue, runJob, type TimerKind } from "@/server/testlab/clock";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const KINDS = ["offer_timeout", "dispatch_cooldown", "cook_response", "pending_prompt", "payment_limit", "logout_grace", "day_before_reminder", "package_expiry", "package_warning", "package_credit", "featured_expiry", "package_cutoff"] as const satisfies readonly TimerKind[];

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("make_due"), kind: z.enum(KINDS), id: z.number().int().positive() }),
  z.object({ action: z.literal("run_job"), job: z.string().min(1).max(60) }),
]);

export const GET = labRoute(async () => ({ now: new Date().toISOString(), timers: await dueList(), jobs: jobRows() }));

export const POST = labRoute(async ({ body }) => {
  const b = parseBody(schema, body);
  return { result: b.action === "make_due" ? await makeDue(b.kind, b.id) : await runJob(b.job) };
});
