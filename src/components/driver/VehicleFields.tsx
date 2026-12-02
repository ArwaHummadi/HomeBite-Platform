"use client";
// The vehicle inputs: vehicle type, make and model, model
// year, colour and the Saudi plate. The server joins them into DRIVER.vehicle_type and
// DRIVER.plate_number (checkVehicleFields in src/domain/vehicle.ts). Used inside an ActionForm by the
// driver registration and the administrator's vehicle page. Labels come from the common messages.
import { FieldErr } from "@/components/auth/ActionForm";
import { Field, Input, Select } from "@/components/ui";
import { VEHICLE_TYPES } from "@/domain/lists";
import { VEHICLE_COLORS, VEHICLE_MODEL_MAX, VEHICLE_MODEL_MIN, VEHICLE_YEAR_MIN } from "@/domain/vehicle";
import { useLocale, useT } from "@/i18n/client";
import PlateInput from "./PlateInput";

export interface VehicleDefaults {
  kind?: string;
  model?: string;
  year?: number | null;
  color?: string;
  plateDigits?: string;
  plateLetters?: string;
}

export default function VehicleFields({ initial = {}, yearMax }: { initial?: VehicleDefaults; yearMax: number }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <Field label={t("veh.kind")}>
        <Select name="vehicleType" required defaultValue={initial.kind ?? ""}>
          <option value="" disabled>
            {t("veh.kindPick")}
          </option>
          {VEHICLE_TYPES.map((v) => (
            <option key={v.key} value={v.key}>
              {v[locale]}
            </option>
          ))}
        </Select>
        <FieldErr name="vehicleType" />
      </Field>
      <Field label={t("veh.model")} hint={t("veh.modelHint")}>
        <Input name="vehicleModel" required minLength={VEHICLE_MODEL_MIN} maxLength={VEHICLE_MODEL_MAX} autoComplete="off" defaultValue={initial.model ?? ""} />
        <FieldErr name="vehicleModel" />
      </Field>
      <div className="grid2">
        <Field label={t("veh.year")}>
          <Input name="vehicleYear" type="number" inputMode="numeric" ltr required min={VEHICLE_YEAR_MIN} max={yearMax} step={1} defaultValue={initial.year ?? ""} />
          <FieldErr name="vehicleYear" />
        </Field>
        <Field label={t("veh.color")}>
          <Select name="vehicleColor" required defaultValue={initial.color ?? ""}>
            <option value="" disabled>
              {t("veh.colorPick")}
            </option>
            {VEHICLE_COLORS.map((c) => (
              <option key={c.key} value={c.key}>
                {c[locale]}
              </option>
            ))}
          </Select>
          <FieldErr name="vehicleColor" />
        </Field>
      </div>
      <div className="xs muted" style={{ fontWeight: 600, margin: "2px 2px 4px" }}>
        {t("veh.plate")}
      </div>
      <PlateInput defaultDigits={initial.plateDigits ?? ""} defaultLetters={initial.plateLetters ?? ""} />
    </>
  );
}
