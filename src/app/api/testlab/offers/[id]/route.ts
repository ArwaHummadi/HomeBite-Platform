// Test Lab: act on one offer. POST {action: accept | reject | expire}; accept and reject
// run as the offer's driver through the real respondToOffer.
import { z } from "zod";
import { offerAction } from "@/server/testlab/dispatch";
import { idParam, labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ action: z.enum(["accept", "reject", "expire"]) });

export const POST = labRoute<{ id: string }>(async ({ params, body }) => {
  const { action } = parseBody(schema, body);
  return { result: await offerAction(idParam(params.id), action) };
});
