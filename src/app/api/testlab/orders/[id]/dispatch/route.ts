// Test Lab dispatch of one order: GET the offers, waves and next-wave reasons;
// POST {action: start | next_wave | expire_offers | end_cooldown | stop}.
import { z } from "zod";
import { dispatchAction, dispatchView } from "@/server/testlab/dispatch";
import { idParam, labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ action: z.enum(["start", "next_wave", "expire_offers", "end_cooldown", "stop"]) });

export const GET = labRoute<{ id: string }>(async ({ params }) => ({ dispatch: await dispatchView(idParam(params.id)) }));

export const POST = labRoute<{ id: string }>(async ({ params, body }) => {
  const { action } = parseBody(schema, body);
  return { result: await dispatchAction(idParam(params.id), action) };
});
