// Driver registration (D2 I.2 / D3 3.1 completeness: vehicle type, plate number, ID document,
// driving licence and vehicle registration are all required; documents are images or PDF). The
// vehicle is asked as type, make and model, year and colour (saved together) and the
// plate as numbers + letters with a live preview and the Saudi plate check.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import FileInput from "@/components/FileInput";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import VehicleFields from "@/components/driver/VehicleFields";
import { vehicleFormTexts } from "@/components/driver/vehicleTexts";
import { Field, Input, Select } from "@/components/ui";
import { vehicleYearMax } from "@/domain/vehicle";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";
import { currentDriver } from "@/server/auth";
import DriverHero from "../DriverHero";
import { registerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: t("drv.auth.registerTitle") };
}

export default async function DriverRegisterPage() {
  const me = await currentDriver();
  if (me) redirect(me.approvalStatus === "approved" ? "/driver" : "/driver/pending");
  const { t, locale } = await getT(driverMessages);
  return (
    <PhoneShell>
      <DriverHero title={t("drv.auth.registerTitle")} text={t("drv.auth.registerSub")} />
      <div style={{ marginTop: 18 }}>
        <div className="alert gr mb">
          <Icon name="info" />
          <span>{t("drv.auth.completeness")}</span>
        </div>
        <ActionForm action={registerAction} texts={{ ...formTexts(t), ...vehicleFormTexts(t) }}>
          <div className="grid2">
            <Field label={t("common.firstName")}>
              <Input name="firstName" required minLength={2} maxLength={100} autoComplete="given-name" />
              <FieldErr name="firstName" />
            </Field>
            <Field label={t("common.lastName")}>
              <Input name="lastName" required minLength={2} maxLength={100} autoComplete="family-name" />
              <FieldErr name="lastName" />
            </Field>
          </div>
          <Field label={t("common.email")}>
            <Input name="email" type="email" ltr required autoComplete="email" inputMode="email" />
            <FieldErr name="email" />
          </Field>
          <Field label={t("common.phone")} hint={t("drv.auth.phoneHint")}>
            <Input name="phone" type="tel" ltr required autoComplete="tel" inputMode="tel" placeholder="05xxxxxxxx" data-rule="phone" />
            <FieldErr name="phone" />
          </Field>
          <Field label={t("common.password")}>
            <PasswordInput name="password" autoComplete="new-password" rules />
            <FieldErr name="password" />
          </Field>
          <Field label={t("common.passwordConfirm")}>
            <PasswordInput name="confirm" autoComplete="new-password" match="password" />
            <FieldErr name="confirm" />
          </Field>
          <Field label={t("common.language")}>
            <Select name="preferredLanguage" defaultValue={locale}>
              <option value="ar">{t("common.arabic")}</option>
              <option value="en">{t("common.english")}</option>
            </Select>
            <FieldErr name="preferredLanguage" />
          </Field>

          <div className="sec">{t("drv.auth.vehicleSection")}</div>
          <VehicleFields yearMax={vehicleYearMax()} />
          <Field label={t("drv.auth.idDoc")} hint={t("drv.auth.docsHint")}>
            <FileInput name="idFile" kind="document" required />
            <FieldErr name="idFile" />
          </Field>
          <Field label={t("drv.auth.licenseDoc")}>
            <FileInput name="licenseFile" kind="document" required />
            <FieldErr name="licenseFile" />
          </Field>
          <Field label={t("drv.auth.registrationDoc")}>
            <FileInput name="registrationFile" kind="document" required />
            <FieldErr name="registrationFile" />
          </Field>
          <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
            {t("common.register")}
          </SubmitBtn>
        </ActionForm>
        <div className="center" style={{ marginTop: 12, fontSize: 15 }}>
          {t("common.haveAccount")}{" "}
          <Link className="link" href="/driver/login">
            {t("common.login")}
          </Link>
        </div>
      </div>
    </PhoneShell>
  );
}
