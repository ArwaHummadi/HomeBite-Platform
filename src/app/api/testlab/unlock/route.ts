// Test Lab passcode. POST {key} unlocks this browser for
// LAB_COOKIE_HOURS; DELETE locks it again. Works while the lab is locked, still 404 in production.
// Wrong passcodes are counted per client address with the platform's rate-limit module (the same
// window and limit as failed logins, in a bucket of their own) and written to the audit log.
import { z } from "zod";
import { appEnv } from "@/server/env";
import { checkRate, ipKey, noteRate } from "@/server/rate-limit";
import { keysMatch, labKeyRequired } from "@/server/testlab/access";
import { clearLabCookie, labKey, writeLabCookie } from "@/server/testlab/guard";
import { labAudit } from "@/server/testlab/audit";
import { LabError, labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.object({ key: z.string().max(500) });

export const POST = labRoute(
  async ({ body }) => {
    const { key } = parseBody(schema, body);
    const configured = labKey();
    if (!labKeyRequired(appEnv(), configured)) return { unlocked: true, required: false };
    if (!configured) throw new LabError("no_key", 409, { hint: "TESTLAB_KEY is not set on the server" });
    const bucket = `testlab:${await ipKey()}`;
    const gate = await checkRate("login", bucket);
    if (!gate.ok) {
      await labAudit("unlock_rate_limited");
      throw new LabError("rate_limited", 429, { minutes: gate.minutes });
    }
    if (!keysMatch(key, configured)) {
      await noteRate("login", bucket);
      await labAudit("unlock_failed");
      throw new LabError("wrong_key", 401);
    }
    await writeLabCookie();
    await labAudit("unlock");
    return { unlocked: true, required: true };
  },
  { allowLocked: true },
);

export const DELETE = labRoute(
  async () => {
    await clearLabCookie();
    await labAudit("lock");
    return { locked: true };
  },
  { allowLocked: true },
);
