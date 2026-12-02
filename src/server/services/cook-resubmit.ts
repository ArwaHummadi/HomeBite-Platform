// A rejected cook corrects the registration and sends it again (cook side).
// The data of the registration stay in place and are filled into the form; a new permit is optional
// (the old one stays when none is chosen). The status goes back to "pending" and the rejection reason
// is cleared. Only a rejected cook can resubmit. The driver side is driver-resubmit.ts.
import { audit, clientIp } from "@/server/audit";
import { publish, room } from "@/server/events";
import { saveUpload } from "@/server/providers/storage";
import { mapsLink as buildMapsLink } from "@/lib/geo";
import { phrasePair } from "@/server/mail/templates";
import { ServiceError } from "./errors";
import { notify, notifyAdmins } from "./notifications";
import { prisma } from "./shared";

export interface CookResubmitInput {
  firstName: string;
  lastName: string;
  phone: string;
  kitchenName: string;
  bio: string;
  cityId: number;
  district: string;
  latitude: number;
  longitude: number;
  mapsLink?: string;
  permitFile: File | null;
}

export async function resubmitCookRegistration(cookId: number, i: CookResubmitInput): Promise<void> {
  const c = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { id: true, approvalStatus: true, email: true, kitchenName: true } });
  if (!c) throw new ServiceError("not_found");
  if (c.approvalStatus !== "rejected") throw new ServiceError("invalid_state");
  if (!(await prisma.city.findUnique({ where: { id: i.cityId } }))) throw new ServiceError("validation", { field: "cityId", code: "invalid" });
  const permitDocument = i.permitFile ? await saveUpload(i.permitFile, "private", "documents/cooks") : undefined;
  const upd = await prisma.homeCook.updateMany({
    where: { id: cookId, approvalStatus: "rejected" },
    data: {
      firstName: i.firstName.trim(),
      lastName: i.lastName.trim(),
      phone: i.phone,
      kitchenName: i.kitchenName.trim(),
      bio: i.bio.trim(),
      cityId: i.cityId,
      district: i.district.trim(),
      latitude: i.latitude,
      longitude: i.longitude,
      mapsLink: i.mapsLink || buildMapsLink({ lat: i.latitude, lng: i.longitude }),
      ...(permitDocument ? { permitDocument } : {}),
      approvalStatus: "pending",
      rejectionReason: null,
    },
  });
  if (upd.count === 0) throw new ServiceError("invalid_state");
  void audit({ event: "account.resubmit", actor: { role: "cook", id: cookId, email: c.email }, ip: await clientIp(), target: { type: "cook", id: cookId } });
  await publish({ type: "refresh", rooms: [room.admin()], data: { event: "cook_resubmitted", cookId } });
  await notify("cook", cookId, "application_received", { path: "/cook/pending" });
  await notifyAdmins("admin_new_application", { type: phrasePair("mail.applicant.cook"), applicant: i.kitchenName.trim() || c.kitchenName, path: "/admin/approvals" });
}
