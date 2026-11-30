// The four portals and their home pages (an error or 404 page links back to the
// home of the portal it belongs to, never to another portal).
export type PortalName = "customer" | "driver" | "cook" | "admin";

export const PORTAL_HOME: Record<PortalName, string> = { customer: "/", driver: "/driver", cook: "/cook", admin: "/admin" };

/** The portal a URL belongs to (used by the root error and 404 pages, which have no portal layout). */
export function portalOfPath(path: string): PortalName {
  const first = path.split("/")[1] ?? "";
  return first === "driver" || first === "cook" || first === "admin" ? first : "customer";
}

/** Customer and driver use the phone shell; cook and admin the desk shell. */
export function isPhonePortal(p: PortalName): boolean {
  return p === "customer" || p === "driver";
}
