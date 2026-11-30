// Driver vehicle and plate. The plate is unique among
// drivers: checked here in code, on the canonical form of src/domain/plate.ts (there is no unique
// index on plate_number). After approval the vehicle is locked for the driver; only the
// administrator changes it, and every change is written to the audit log.
import { audit, clientIp } from "@/server/audit";
import { ServiceError } from "./errors";
import { prisma } from "./shared";

/** True when another driver already uses this plate (canonical form, e.g. «ا ب ح 4521»). */
export async function plateTaken(plateNumber: string, exceptDriverId?: number): Promise<boolean> {
  const other = await prisma.driver.findFirst({ where: { plateNumber, ...(exceptDriverId ? { NOT: { id: exceptDriverId } } : {}) }, select: { id: true } });
  return !!other;
}

export interface DriverVehicle {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  approvalStatus: "pending" | "approved" | "rejected";
  vehicleType: string;
  plateNumber: string;
}

export async function getDriverVehicle(driverId: number): Promise<DriverVehicle> {
  const d = await prisma.driver.findUnique({ where: { id: driverId }, select: { id: true, firstName: true, lastName: true, email: true, approvalStatus: true, vehicleType: true, plateNumber: true } });
  if (!d) throw new ServiceError("not_found");
  return d;
}

/** The administrator changes a driver's vehicle and plate (the values were checked by checkVehicleFields). */
export async function adminUpdateVehicle(adminId: number, driverId: number, data: { vehicleType: string; plateNumber: string }): Promise<void> {
  const before = await getDriverVehicle(driverId);
  if (await plateTaken(data.plateNumber, driverId)) throw new ServiceError("validation", { field: "plateDigits", code: "plate_taken" });
  await prisma.driver.update({ where: { id: driverId }, data: { vehicleType: data.vehicleType, plateNumber: data.plateNumber } });
  void audit({ event: "driver.vehicle_changed", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: "driver", id: driverId }, before: { vehicleType: before.vehicleType, plateNumber: before.plateNumber }, after: data });
}
