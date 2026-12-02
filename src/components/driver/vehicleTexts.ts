// Code -> text of the vehicle and plate field errors (src/domain/vehicle.ts, plate.ts), added to a
// form's texts map on the server. Used by the driver registration and the administrator's form.
import type { TFunction } from "@/i18n/config";

export function vehicleFormTexts(t: TFunction): Record<string, string> {
  return {
    plate_digits: t("veh.err.plateDigits"),
    plate_letters: t("veh.err.plateLetters"),
    plate_letter: t("veh.err.plateLetter"),
    plate_taken: t("veh.err.plateTaken"),
  };
}
