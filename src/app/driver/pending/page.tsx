// Shown to a logged-in driver whose registration is pending or rejected (D2 I.2, D3 13 note).
import type { Metadata } from "next";
import { displayName } from "@/domain/names";
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import FileInput from "@/components/FileInput";
import LiveClient from "@/components/LiveClient";
import VehicleFields from "@/components/driver/VehicleFields";
import { vehicleFormTexts } from "@/components/driver/vehicleTexts";
import { Field, Input } from "@/components/ui";
import { parseStoredPlate } from "@/domain/plate";
import { parseVehicle, vehicleYearMax } from "@/domain/vehicle";
import { Icon } from "@/components/icons";
import { vehicleLabel } from "@/domain/vehicle";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";
import { requireDriver } from "@/server/auth";
import DriverHero from "../DriverHero";
import { logoutAction } from "../logout/actions";
import { resubmitAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: t("drv.auth.pendingTitle") };
}

export default async function DriverPendingPage() {
  const driver = await requireDriver("/driver/pending");
  if (driver.approvalStatus === "approved") redirect("/driver");
  const { t, locale } = await getT(driverMessages);
  const rejected = driver.approvalStatus === "rejected";
  const v = parseVehicle(driver.vehicleType);
  const plate = parseStoredPlate(driver.plateNumber);
  return (
    <PhoneShell>
      {/* the administrator's decision arrives as a notification to this driver; the page then reloads itself */}
      <LiveClient rooms={[`driver:${driver.id}`]} types={["notification"]} pollSeconds={30} />
      <DriverHero title={rejected ? t("drv.auth.rejectedTitle") : t("drv.auth.pendingTitle")} />
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <b style={{ fontSize: 17 }}>{displayName(driver)}</b>
          <span className="sp" />
          <span className={`chip ${rejected ? "rd" : "am"}`}>
            <Icon name={rejected ? "alert" : "clock"} /> {t(`approval.${driver.approvalStatus}`)}
          </span>
        </div>
        <div className="sm muted" style={{ marginBottom: 10 }}>
          {vehicleLabel(driver.vehicleType, locale)} · <span className="n">{driver.plateNumber}</span>
        </div>
        <p style={{ margin: "0 0 12px", lineHeight: 1.8 }}>{rejected ? t("drv.auth.rejectedText") : t("drv.auth.pendingText")}</p>
        {rejected && driver.rejectionReason ? (
          <div className="alert rdw">
            <Icon name="alert" />
            <div>
              <b>{t("drv.auth.rejectionReason")}</b>
              <div>{driver.rejectionReason}</div>
            </div>
          </div>
        ) : (
          <div className="alert ye">
            <Icon name="info" />
            <span>{t("drv.auth.loginNote")}</span>
          </div>
        )}
      </div>
      {rejected ? (
        <div className="card" style={{ marginTop: 16 }}>
          <b style={{ fontSize: 17 }}>{t("drv.auth.resubmitTitle")}</b>
          <p className="sm muted" style={{ margin: "6px 0 12px" }}>
            {t("drv.auth.resubmitHint")}
          </p>
          <ActionForm action={resubmitAction} texts={{ ...formTexts(t), ...vehicleFormTexts(t) }}>
            <div className="grid2">
              <Field label={t("common.firstName")}>
                <Input name="firstName" required minLength={2} maxLength={100} autoComplete="given-name" defaultValue={driver.firstName} />
                <FieldErr name="firstName" />
              </Field>
              <Field label={t("common.lastName")}>
                <Input name="lastName" required minLength={2} maxLength={100} autoComplete="family-name" defaultValue={driver.lastName} />
                <FieldErr name="lastName" />
              </Field>
            </div>
            <Field label={t("common.phone")} hint={t("drv.auth.phoneHint")}>
              <Input name="phone" type="tel" ltr required autoComplete="tel" inputMode="tel" data-rule="phone" defaultValue={driver.phone} />
              <FieldErr name="phone" />
            </Field>
            <div className="sec">{t("drv.auth.vehicleSection")}</div>
            <VehicleFields yearMax={vehicleYearMax()} initial={{ kind: v.kind, model: v.model, year: v.year, color: v.color, plateDigits: plate?.digits ?? "", plateLetters: plate ? plate.letters.join(" ") : "" }} />
            <div className="sm muted" style={{ margin: "4px 0 6px" }}>
              {t("drv.auth.resubmitDocs")}
            </div>
            <Field label={t("drv.auth.idDoc")}>
              <FileInput name="idFile" kind="document" />
              <FieldErr name="idFile" />
            </Field>
            <Field label={t("drv.auth.licenseDoc")}>
              <FileInput name="licenseFile" kind="document" />
              <FieldErr name="licenseFile" />
            </Field>
            <Field label={t("drv.auth.registrationDoc")}>
              <FileInput name="registrationFile" kind="document" />
              <FieldErr name="registrationFile" />
            </Field>
            <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
              {t("drv.auth.resubmitBtn")}
            </SubmitBtn>
          </ActionForm>
        </div>
      ) : null}
      <form action={logoutAction} style={{ marginTop: 16 }}>
        <SubmitBtn className="btn l w" pendingText={t("common.loading")}>
          <Icon name="lock" /> {t("common.logout")}
        </SubmitBtn>
      </form>
    </PhoneShell>
  );
}
