// Home cook registration (D2 I.1 / D3 3.1 completeness: kitchen name, description, city, permit
// photo and the kitchen location are all required; the permit is an image or PDF).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import FileInput from "@/components/FileInput";
import CookRegisterWizard, { type ReviewRow } from "@/components/cook/CookRegisterWizard";
import { COOK_PROFILE_LIMITS } from "@/domain/limits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import LocationPicker from "@/components/LocationPicker";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { currentCook } from "@/server/auth";
import { prisma } from "@/server/db";
import { registerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: t("cook.auth.registerTitle") };
}

export default async function CookRegisterPage() {
  const me = await currentCook();
  if (me) redirect(me.approvalStatus === "approved" ? "/cook" : "/cook/pending");
  const { t, locale } = await getT(cookMessages);
  const cities = await prisma.city.findMany({ orderBy: { id: "asc" } });
  // what the last step lists before sending (passwords as dots)
  const reviewRows: ReviewRow[] = [
    { label: t("common.firstName"), name: "firstName" },
    { label: t("common.lastName"), name: "lastName" },
    { label: t("common.email"), name: "email" },
    { label: t("common.phone"), name: "phone" },
    { label: t("common.language"), name: "preferredLanguage" },
    { label: t("common.password"), name: "password", kind: "password" },
    { label: t("cook.auth.kitchenName"), name: "kitchenName" },
    { label: t("common.city"), name: "cityId" },
    { label: t("common.district"), name: "district" },
    { label: t("cook.auth.bio"), name: "bio" },
    { label: t("common.location"), name: "latitude", kind: "location" },
    { label: t("cook.auth.permit"), name: "permit" },
  ];
  return (
    <AuthDesk
      wide
      art={
        <>
          <span className="chip wh" style={{ alignSelf: "flex-start", marginTop: 30 }}>
            <Icon name="cooks" /> {t("cook.portal")}
          </span>
          <h1 style={{ whiteSpace: "pre-line" }}>{t("cook.auth.registerArt")}</h1>
        </>
      }
    >
      <h2>{t("cook.auth.registerTitle")}</h2>
      <div className="alert gr mb">
        <Icon name="info" />
        <span>{t("cook.auth.completeness")}</span>
      </div>
      <ActionForm action={registerAction} texts={formTexts(t)}>
        <CookRegisterWizard
          labels={{ stepOf: t("cook.auth.stepOf", { n: "{n}", total: "{total}" }), titles: [t("cook.auth.stepAccount"), t("cook.auth.stepKitchen"), t("cook.auth.stepDocuments"), t("cook.auth.stepReview")], next: t("cook.auth.next"), back: t("common.back") }}
          review={{ hint: t("cook.auth.reviewHint"), notSet: t("cook.auth.reviewNotSet"), rows: reviewRows }}
          submit={
            <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
              {t("common.register")}
            </SubmitBtn>
          }
          steps={[
            <>
              <div className="sec">{t("cook.auth.ownerSection")}</div>
              <div className="grid2">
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
                <Field label={t("common.phone")} hint={t("cook.auth.phoneHint")}>
                  <Input name="phone" type="tel" ltr required autoComplete="tel" inputMode="tel" placeholder="05xxxxxxxx" data-rule="phone" />
                  <FieldErr name="phone" />
                </Field>
                <Field label={t("common.language")}>
                  <Select name="preferredLanguage" defaultValue={locale}>
                    <option value="ar">{t("common.arabic")}</option>
                    <option value="en">{t("common.english")}</option>
                  </Select>
                  <FieldErr name="preferredLanguage" />
                </Field>
                <Field label={t("common.password")}>
                  <PasswordInput name="password" autoComplete="new-password" rules />
                  <FieldErr name="password" />
                </Field>
                <Field label={t("common.passwordConfirm")}>
                  <PasswordInput name="confirm" autoComplete="new-password" match="password" />
                  <FieldErr name="confirm" />
                </Field>
              </div>
            </>,
            <>
              <div className="sec">{t("cook.auth.kitchenSection")}</div>
              <div className="grid2">
                <Field label={t("cook.auth.kitchenName")}>
                  <Input name="kitchenName" required minLength={2} maxLength={100} />
                  <FieldErr name="kitchenName" />
                </Field>
                <Field label={t("common.city")}>
                  <Select name="cityId" required defaultValue="">
                    <option value="" disabled>
                      {t("cook.auth.selectCity")}
                    </option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === "ar" ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </Select>
                  <FieldErr name="cityId" />
                </Field>
                <Field label={t("common.district")}>
                  <Input name="district" required minLength={2} maxLength={100} />
                  <FieldErr name="district" />
                </Field>
              </div>
              <Field label={t("cook.auth.bio")} hint={t("cook.auth.bioHint")}>
                <Textarea name="bio" required minLength={COOK_PROFILE_LIMITS.bioMin} maxLength={COOK_PROFILE_LIMITS.bioMax} rows={3} />
                <FieldErr name="bio" />
              </Field>
              <LocationPicker />
              <div className="field" style={{ marginTop: -8 }}>
                <small className="muted sm">{t("cook.auth.locationHint")}</small>
                <FieldErr name="latitude" />
              </div>
            </>,
            <>
              <div className="sec">{t("cook.auth.documentsSection")}</div>
              <Field label={t("cook.auth.permit")} hint={t("cook.auth.permitHint")}>
                <FileInput name="permit" kind="document" required />
                <FieldErr name="permit" />
              </Field>
            </>,
          ]}
        />
      </ActionForm>
      <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
        {t("common.haveAccount")}{" "}
        <Link className="link" href="/cook/login">
          {t("common.login")}
        </Link>
      </div>
    </AuthDesk>
  );
}
