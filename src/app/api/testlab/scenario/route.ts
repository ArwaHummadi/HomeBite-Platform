// Test Lab quick scenario. GET the customers and cooks that can be chosen; POST
// {customerId?, cookId?} builds one instant delivery order through the real services and answers with the steps.
import { z } from "zod";
import { runScenario, scenarioChoices } from "@/server/testlab/scenario";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ customerId: z.number().int().positive().optional(), cookId: z.number().int().positive().optional() });

export const GET = labRoute(async () => ({ ...(await scenarioChoices()) }));

export const POST = labRoute(async ({ body }) => ({ result: await runScenario(parseBody(schema, body)) }));
