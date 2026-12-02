// Every Test Lab action that changes data writes one audit row whose event starts with "testlab.",
// so changed test data can always be traced on the admin audit page.
import { audit, clientIp } from "@/server/audit";

export async function labAudit(event: string, target?: { type: string; id: number | string }, meta?: Record<string, unknown>): Promise<void> {
  await audit({ event: `testlab.${event}`, actor: { role: "system" }, ip: await clientIp(), target, meta: { tool: "testlab", ...meta } });
}
