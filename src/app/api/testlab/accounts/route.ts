// Test Lab accounts. GET the accounts of every portal and who is signed in here; POST
//   {action:"login_as", portal, id}   a real session for that account (after the real status checks)
//   {action:"logout_all"}             ends the session of every portal in this browser
import { z } from "zod";
import { listAccounts, loginAs, logoutAll } from "@/server/testlab/accounts";
import { labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login_as"), portal: z.enum(["customer", "cook", "driver", "admin"]), id: z.number().int().positive() }),
  z.object({ action: z.literal("logout_all") }),
]);

export const GET = labRoute(async () => ({ ...(await listAccounts()) }));

export const POST = labRoute(async ({ body }) => {
  const b = parseBody(schema, body);
  if (b.action === "login_as") return { result: await loginAs(b.portal, b.id) };
  return { result: { loggedOut: await logoutAll() } };
});
