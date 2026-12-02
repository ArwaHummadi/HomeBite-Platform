// Test Lab driver tools: POST {action, ...}.
//   place {lat, lng, hold?}   put the driver at a point through the real location path
//   hold {on}                 freeze the location at the current point (the phone cannot move it)
//   stale                     make the location older than the freshness time and keep it old
//   ping                      send the current point again now (the location becomes fresh)
//   availability {available}  the real availability switch
//   logout {loggedOut}        start (or cancel) the logout grace time
import { z } from "zod";
import { latSchema, lngSchema } from "@/lib/validation";
import { holdDriver, makeDriverStale, pingDriver, placeDriver, setDriverAvailable, setDriverLoggedOut } from "@/server/testlab/drivers";
import { labAudit } from "@/server/testlab/audit";
import { idParam, labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("place"), lat: latSchema, lng: lngSchema, hold: z.boolean().optional() }),
  z.object({ action: z.literal("hold"), on: z.boolean() }),
  z.object({ action: z.literal("stale") }),
  z.object({ action: z.literal("ping") }),
  z.object({ action: z.literal("availability"), available: z.boolean() }),
  z.object({ action: z.literal("logout"), loggedOut: z.boolean() }),
]);

export const POST = labRoute<{ id: string }>(async ({ params, body }) => {
  const id = idParam(params.id);
  const b = parseBody(schema, body);
  const target = { type: "driver", id };
  switch (b.action) {
    case "place": {
      const r = await placeDriver(id, b.lat, b.lng, { hold: b.hold });
      await labAudit("driver.place", target, { lat: b.lat, lng: b.lng, path: r.path, hold: r.hold?.mode ?? null, orderIds: r.orderIds });
      return { result: r };
    }
    case "hold": {
      const h = await holdDriver(id, b.on);
      await labAudit(b.on ? "driver.hold" : "driver.release", target);
      return { result: { hold: h } };
    }
    case "stale": {
      const r = await makeDriverStale(id);
      await labAudit("driver.stale", target, { ...r });
      return { result: r };
    }
    case "ping": {
      const r = await pingDriver(id);
      await labAudit("driver.ping", target, { path: r.path });
      return { result: r };
    }
    case "availability":
      await setDriverAvailable(id, b.available);
      await labAudit("driver.availability", target, { available: b.available });
      return { result: { available: b.available } };
    case "logout":
      await setDriverLoggedOut(id, b.loggedOut);
      await labAudit(b.loggedOut ? "driver.logout" : "driver.login", target);
      return { result: { loggedOut: b.loggedOut } };
  }
});
