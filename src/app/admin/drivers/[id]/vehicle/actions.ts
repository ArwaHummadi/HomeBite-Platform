"use server";
// The administrator changes a driver's vehicle and plate (locked for the driver after
// approval, the admin can edit them). Same checks as the driver registration (src/domain/vehicle.ts)
// and the plate stays unique among drivers (services/vehicles.ts).
import { revalidatePath } from "next/cache";
import { runAdminAction } from "@/components/admin/actionRunner";
import type { FormState } from "@/components/auth/formState";
import { checkVehicleFields } from "@/domain/vehicle";
import { idSchema } from "@/lib/validation";
import { adminUpdateVehicle } from "@/server/services/vehicles";

function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

export async function updateVehicleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = idSchema.safeParse(formData.get("driverId"));
  if (!id.success) return { error: "validation" };
  const vehicle = checkVehicleFields((name) => str(formData, name));
  if (!vehicle.ok) return { fields: vehicle.fields };
  return runAdminAction(async (admin) => {
    await adminUpdateVehicle(admin.id, id.data, { vehicleType: vehicle.vehicleType, plateNumber: vehicle.plateNumber });
    revalidatePath(`/admin/drivers/${id.data}/vehicle`);
    revalidatePath("/admin/accounts");
    return { ok: "vehicleSaved" };
  });
}
