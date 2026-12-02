// Read-only queries of the driver portal that no other service offers: the driver's three
// registration documents as signed links (D2 I.2, D3 3.2 "documents via signed links"; the
// profile service does not expose the file keys) and the small counters of the tab bar.
import { cache } from "react";
import { fileUrl } from "@/server/providers/storage";
import { unreadMessages } from "./chat";
import { countOffersForDriver } from "./dispatch";
import { ServiceError } from "./errors";
import { unreadCount } from "./notifications";
import { prisma } from "./shared";

export interface DriverDocumentLink {
  kind: "id" | "license" | "registration";
  /** signed, short-lived link to the private file; null when storage cannot serve it */
  url: string | null;
}

/** The driver's own documents (owner only: the id comes from the session). */
export async function driverDocuments(driverId: number): Promise<DriverDocumentLink[]> {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { idDocument: true, licenseDocument: true, vehicleRegistrationDocument: true } });
  if (!d) throw new ServiceError("not_found");
  return [
    { kind: "id", url: await fileUrl(d.idDocument) },
    { kind: "license", url: await fileUrl(d.licenseDocument) },
    { kind: "registration", url: await fileUrl(d.vehicleRegistrationDocument) },
  ];
}

export interface DriverBadges {
  offers: number;
  chats: number;
}

/** Counters shown on the driver's tab bar: live offers (a count query) and unread customer messages. */
// `cache` answers the second ask of one request from the first: the driver layout and the page both
// ask for the badges, and the offers are counted once per page view.
export const driverBadges = cache(async (driverId: number): Promise<DriverBadges> => {
  const [offers, chats] = await Promise.all([countOffersForDriver(driverId), unreadMessages("driver", driverId)]);
  return { offers, chats };
});

/** 1 when the driver has an unread notification (the bell dot); once per request, like the badges. */
export const driverUnread = cache(async (driverId: number): Promise<number> => unreadCount("driver", driverId).catch(() => 0));
