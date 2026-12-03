// A driver's vehicle and plate, edited by the administrator (after approval the driver
// sees them read only). Reached from the drivers' rows of the accounts page.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/auth/ActionForm";
import { adminTexts } from "@/components/admin/texts";
import VehicleFields from "@/components/driver/VehicleFields";
import { vehicleFormTexts } from "@/components/driver/vehicleTexts";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Hidden } from "@/components/ui";
import { displayName } from "@/domain/names";
import { parseStoredPlate } from "@/domain/plate";
import { parseVehicle, vehicleLabel, vehicleYearMax } from "@/domain/vehicle";
import { adminMessages } from "@/i18n/messages/admin";
import { getT } from "@/i18n/server";
import { requireAdmin } from "@/server/auth";
import { adminBadges } from "@/server/services/admin-views";
import { isServiceError } from "@/server/services/errors";
import { getDriverVehicle, type DriverVehicle } from "@/server/services/vehicles";
import AdminShell from "../../../AdminShell";
import { updateVehicleAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.veh.title")} · ${t("adm.portal")}` };
}

async function load(id: number): Promise<DriverVehicle> {
  try {
    return await getDriverVehicle(id);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
}

export default async function DriverVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const driverId = Number(id);
  const admin = await requireAdmin(`/admin/drivers/${id}/vehicle`);
  if (!Number.isInteger(driverId) || driverId <= 0) notFound();
  const [d, badges, { t, locale }] = await Promise.all([load(driverId), adminBadges(), getT(adminMessages)]);
  const v = parseVehicle(d.vehicleType);
  const plate = parseStoredPlate(d.plateNumber);
  const texts = adminTexts(t, { ...vehicleFormTexts(t), vehicleSaved: t("adm.veh.saved") });

  return (
    <AdminShell
      admin={admin}
      title={`${t("adm.veh.title")} · ${displayName(d)}`}
      intro={t("adm.veh.intro")}
      badges={badges}
      actions={
        <Link className="btn l" href={`/admin/accounts?kind=driver&q=${encodeURIComponent(d.email)}`}>
          <Icon name="back" /> {t("adm.veh.back")}
        </Link>
      }
    >
      <div className="glass" style={{ padding: "16px 18px", maxWidth: 620 }}>
        <div className="sm muted" style={{ marginBottom: 10 }}>
          {t("adm.veh.current")}: <b>{vehicleLabel(d.vehicleType, locale)}</b> · <span className="n">{d.plateNumber}</span>
        </div>
        {plate ? null : (
          <div className="alert ye" style={{ marginBottom: 10 }}>
            <Icon name="info" />
            <span>{t("adm.veh.oldPlate")}</span>
          </div>
        )}
        <ActionForm action={updateVehicleAction} texts={texts}>
          <Hidden name="driverId" value={d.id} />
          <VehicleFields yearMax={vehicleYearMax()} initial={{ kind: v.kind, model: v.model, year: v.year, color: v.color, plateDigits: plate?.digits ?? "", plateLetters: plate ? plate.letters.join(" ") : "" }} />
          <SubmitBtn className="btn g w" pendingText={t("common.loading")}>
            {t("common.save")}
          </SubmitBtn>
        </ActionForm>
      </div>
    </AdminShell>
  );
}
