// A rejected cook opens the registration again with the data filled in, corrects it and sends it
// for review. Same wizard as the registration, without the account step (e-mail and
// password stay), and the permit is optional.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import CookRegisterWizard, { type ReviewRow } from "@/components/cook/CookRegisterWizard";
import FileInput from "@/components/FileInput";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import LocationPicker from "@/components/LocationPicker";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { COOK_PROFILE_LIMITS } from "@/domain/limits";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireCook } from "@/server/auth";
import { prisma } from "@/server/db";
import { resubmitCookAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: t("cook.auth.resubmitBtn") };
}

export default async function CookUpdatePage() {
  const cook = await requireCook("/cook/pending/update");
  if (cook.approvalStatus !== "rejected") redirect(cook.approvalStatus === "approved" ? "/cook" : "/cook/pending");
  const { t, locale } = await getT(cookMessages);
  const cities = await prisma.city.findMany({ orderBy: { id: "asc" } });
  const reviewRows: ReviewRow[] = [
    { label: t("common.firstName"), name: "firstName" },
    { label: t("common.lastName"), name: "lastName" },
    { label: t("common.phone"), name: "phone" },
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
          <h1>{cook.kitchenName}</h1>
        </>
      }
    >
      <h2>{t("cook.auth.resubmitTitle")}</h2>
      {cook.rejectionReason ? (
        <div className="alert rdw mb">
          <Icon name="alert" />
          <div>
            <b>{t("cook.auth.rejectionReason")}</b>
            <div>{cook.rejectionReason}</div>
          </div>
        </div>
      ) : null}
      <div className="alert gr mb">
        <Icon name="info" />
        <span>{t("cook.auth.resubmitHint")}</span>
      </div>
      <ActionForm action={resubmitCookAction} texts={formTexts(t)}>
        <CookRegisterWizard
          labels={{ stepOf: t("cook.auth.stepOf", { n: "{n}", total: "{total}" }), titles: [t("cook.auth.ownerSection"), t("cook.auth.stepKitchen"), t("cook.auth.stepDocuments"), t("cook.auth.stepReview")], next: t("cook.auth.next"), back: t("common.back") }}
          review={{ hint: t("cook.auth.reviewHint"), notSet: t("cook.auth.reviewNotSet"), rows: reviewRows }}
          submit={
            <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
              {t("cook.auth.resubmitBtn")}
            </SubmitBtn>
          }
          steps={[
            <>
              <div className="sec">{t("cook.auth.ownerSection")}</div>
              <div className="grid2">
                <Field label={t("common.firstName")}>
                  <Input name="firstName" required minLength={COOK_PROFILE_LIMITS.nameMin} maxLength={COOK_PROFILE_LIMITS.nameMax} defaultValue={cook.firstName} autoComplete="given-name" />
                  <FieldErr name="firstName" />
                </Field>
                <Field label={t("common.lastName")}>
                  <Input name="lastName" required minLength={COOK_PROFILE_LIMITS.nameMin} maxLength={COOK_PROFILE_LIMITS.nameMax} defaultValue={cook.lastName} autoComplete="family-name" />
                  <FieldErr name="lastName" />
                </Field>
                <Field label={t("common.phone")} hint={t("cook.auth.phoneHint")}>
                  <Input name="phone" type="tel" ltr required defaultValue={cook.phone} autoComplete="tel" inputMode="tel" placeholder="05xxxxxxxx" data-rule="phone" />
                  <FieldErr name="phone" />
                </Field>
              </div>
            </>,
            <>
              <div className="sec">{t("cook.auth.kitchenSection")}</div>
              <div className="grid2">
                <Field label={t("cook.auth.kitchenName")}>
                  <Input name="kitchenName" required minLength={COOK_PROFILE_LIMITS.kitchenNameMin} maxLength={COOK_PROFILE_LIMITS.kitchenNameMax} defaultValue={cook.kitchenName} />
                  <FieldErr name="kitchenName" />
                </Field>
                <Field label={t("common.city")}>
                  <Select name="cityId" required defaultValue={String(cook.cityId)}>
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === "ar" ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </Select>
                  <FieldErr name="cityId" />
                </Field>
                <Field label={t("common.district")}>
                  <Input name="district" required minLength={COOK_PROFILE_LIMITS.districtMin} maxLength={COOK_PROFILE_LIMITS.districtMax} defaultValue={cook.district} />
                  <FieldErr name="district" />
                </Field>
              </div>
              <Field label={t("cook.auth.bio")} hint={t("cook.auth.bioHint")}>
                <Textarea name="bio" required minLength={COOK_PROFILE_LIMITS.bioMin} maxLength={COOK_PROFILE_LIMITS.bioMax} rows={3} defaultValue={cook.bio} />
                <FieldErr name="bio" />
              </Field>
              <LocationPicker initial={{ lat: Number(cook.latitude), lng: Number(cook.longitude) }} />
              <div className="field" style={{ marginTop: -8 }}>
                <small className="muted sm">{t("cook.auth.locationHint")}</small>
                <FieldErr name="latitude" />
              </div>
            </>,
            <>
              <div className="sec">{t("cook.auth.documentsSection")}</div>
              <Field label={t("cook.auth.permit")} hint={t("cook.auth.resubmitPermitHint")}>
                <FileInput name="permit" kind="document" />
                <FieldErr name="permit" />
              </Field>
            </>,
          ]}
        />
      </ActionForm>
    </AuthDesk>
  );
}
