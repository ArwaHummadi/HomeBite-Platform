// A rejected driver corrects the registration and sends it again (driver side).
// The data of the registration stay in place and are filled into the form; new documents are
// optional (the old ones stay when none is chosen). The status goes back to "pending" and the
// rejection reason is cleared. Only a rejected driver can resubmit.
import { audit, clientIp } from "@/server/audit";
import { publish, room } from "@/server/events";
import { saveUpload } from "@/server/providers/storage";
import { phrasePair } from "@/server/mail/templates";
import { ServiceError } from "./errors";
import { notify, notifyAdmins } from "./notifications";
import { prisma } from "./shared";
import { plateTaken } from "./vehicles";

export interface DriverResubmitInput {
  firstName: string;
  lastName: string;
  phone: string;
  vehicleType: string;
  plateNumber: string;
  idFile: File | null;
  licenseFile: File | null;
  registrationFile: File | null;
}

export async function resubmitDriverRegistration(driverId: number, i: DriverResubmitInput): Promise<void> {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { id: true, approvalStatus: true, email: true } });
  if (!d) throw new ServiceError("not_found");
  if (d.approvalStatus !== "rejected") throw new ServiceError("invalid_state");
  if (await plateTaken(i.plateNumber, driverId)) throw new ServiceError("validation", { field: "plateDigits", code: "plate_taken" });
  const docs: { idDocument?: string; licenseDocument?: string; vehicleRegistrationDocument?: string } = {};
  if (i.idFile) docs.idDocument = await saveUpload(i.idFile, "private", "documents/drivers");
  if (i.licenseFile) docs.licenseDocument = await saveUpload(i.licenseFile, "private", "documents/drivers");
  if (i.registrationFile) docs.vehicleRegistrationDocument = await saveUpload(i.registrationFile, "private", "documents/drivers");
  const upd = await prisma.driver.updateMany({
    where: { id: driverId, approvalStatus: "rejected" },
    data: { firstName: i.firstName.trim(), lastName: i.lastName.trim(), phone: i.phone, vehicleType: i.vehicleType, plateNumber: i.plateNumber.trim(), ...docs, approvalStatus: "pending", rejectionReason: null },
  });
  if (upd.count === 0) throw new ServiceError("invalid_state");
  void audit({ event: "account.resubmit", actor: { role: "driver", id: driverId, email: d.email }, ip: await clientIp(), target: { type: "driver", id: driverId } });
  await publish({ type: "refresh", rooms: [room.admin()], data: { event: "driver_resubmitted", driverId } });
  await notify("driver", driverId, "application_received", { path: "/driver/pending" });
  await notifyAdmins("admin_new_application", { type: phrasePair("mail.applicant.driver"), applicant: `${i.firstName.trim()} ${i.lastName.trim()}`, path: "/admin/approvals" });
}
