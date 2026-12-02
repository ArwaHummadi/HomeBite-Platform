// Cook settings: kitchen profile (name, description, city, district, logo, location), owner data
// and language, password, approval state with the permit document, and logout.
import type { Metadata } from "next";
import Link from "next/link";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import FileInput from "@/components/FileInput";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import LocationPicker from "@/components/LocationPicker";
import { Avatar, Chip, Field, Input, Select, Stars, Textarea } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtDate } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as accounts from "@/server/services/accounts";
import * as cities from "@/server/services/cities";
import { cookBadges, cookPermitUrl } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { cookFormTexts } from "../_shared/texts";
import { logoutAction } from "../logout/actions";
import { changePasswordAction, saveKitchenAction, saveOwnerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.settings")} · ${t("cook.portal")}` };
}

export default async function CookSettingsPage() {
  const cook = await requireApprovedCook("/cook/settings");
  const { t, locale } = await getT(cookMessages);
  const [profile, cityList, permitUrl, badges] = await Promise.all([accounts.getCookProfile(cook.id), cities.listCities(), cookPermitUrl(cook.id), cookBadges(cook.id)]);
  const texts = { ...cookFormTexts(t), passwordChanged: t("cook.settings.passwordChanged") };
  return (
    <CookShell cook={cook} title={t("cook.nav.settings")} intro={t("cook.settings.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="stack" style={{ flex: "1.4 1 520px" }}>
          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.settings.kitchen")}</b>
            </div>
            <ActionForm action={saveKitchenAction} texts={texts}>
              <div className="row mb" style={{ gap: 14 }}>
                <Avatar name={profile.kitchenName} src={profile.logoUrl} size={72} />
                <Field label={t("cook.settings.logo")} hint={t("cook.settings.logoHint")} className="sp">
                  <FileInput name="logo" kind="image" />
                  <FieldErr name="logo" />
                </Field>
              </div>
              <div className="grid2">
                <Field label={t("cook.auth.kitchenName")}>
                  <Input name="kitchenName" required minLength={2} maxLength={100} defaultValue={profile.kitchenName} />
                  <FieldErr name="kitchenName" />
                </Field>
                <Field label={t("common.city")}>
                  <Select name="cityId" required defaultValue={profile.cityId}>
                    {cityList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === "ar" ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </Select>
                  <FieldErr name="cityId" />
                </Field>
                <Field label={t("common.district")}>
                  <Input name="district" required minLength={2} maxLength={100} defaultValue={profile.district} />
                  <FieldErr name="district" />
                </Field>
                <Field label={t("cook.settings.publicPage")}>
                  <div className="in ltr">
                    <Link className="link" href={`/cooks/${profile.slug}`} target="_blank">
                      /cooks/{profile.slug}
                    </Link>
                  </div>
                </Field>
              </div>
              <Field label={t("cook.auth.bio")} hint={t("cook.auth.bioHint")}>
                <Textarea name="bio" required maxLength={1000} rows={3} defaultValue={profile.bio} />
                <FieldErr name="bio" />
              </Field>
              <LocationPicker initial={{ lat: profile.latitude, lng: profile.longitude }} />
              <div className="field" style={{ marginTop: -8 }}>
                <small className="muted sm">{t("cook.auth.locationHint")}</small>
                <FieldErr name="latitude" />
              </div>
              <SubmitBtn className="btn g" pendingText={t("common.loading")}>
                {t("common.save")}
              </SubmitBtn>
            </ActionForm>
          </div>

          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.auth.ownerSection")}</b>
            </div>
            <ActionForm action={saveOwnerAction} texts={texts}>
              <div className="grid3">
                <div className="grid2">
                  <Field label={t("common.firstName")}>
                    <Input name="firstName" defaultValue={profile.firstName} required minLength={2} maxLength={100} autoComplete="given-name" />
                    <FieldErr name="firstName" />
                  </Field>
                  <Field label={t("common.lastName")}>
                    <Input name="lastName" defaultValue={profile.lastName} required minLength={2} maxLength={100} autoComplete="family-name" />
                    <FieldErr name="lastName" />
                  </Field>
                </div>
                <Field label={t("common.phone")} hint={t("cook.auth.phoneHint")}>
                  <Input name="phone" type="tel" ltr required defaultValue={profile.phone} inputMode="tel" data-rule="phone" />
                  <FieldErr name="phone" />
                </Field>
                <Field label={t("common.language")}>
                  <Select name="preferredLanguage" defaultValue={profile.preferredLanguage}>
                    <option value="ar">{t("common.arabic")}</option>
                    <option value="en">{t("common.english")}</option>
                  </Select>
                  <FieldErr name="preferredLanguage" />
                </Field>
              </div>
              <Field label={t("common.email")} hint={t("cook.settings.emailHint")}>
                <div className="in ltr">{profile.email}</div>
              </Field>
              <SubmitBtn className="btn g" pendingText={t("common.loading")}>
                {t("common.save")}
              </SubmitBtn>
            </ActionForm>
          </div>
        </div>

        <div className="stack" style={{ flex: "1 1 320px" }}>
          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.settings.account")}</b>
              <span className="sp" />
              <Chip tone={profile.approvalStatus === "approved" ? "gr" : "am"} icon="shield">
                {t(`approval.${profile.approvalStatus}`)}
              </Chip>
            </div>
            <div className="list" style={{ padding: 0 }}>
              <div className="li">
                <span className="nic">
                  <Icon name="file" />
                </span>
                <div style={{ flex: 1 }}>
                  <b>{t("cook.auth.permit")}</b>
                  <div className="xs muted">{t("cook.settings.permitHint")}</div>
                </div>
                {permitUrl ? (
                  <a className="btn l sm" href={permitUrl} target="_blank" rel="noreferrer">
                    {t("common.view")}
                  </a>
                ) : null}
              </div>
              <div className="li">
                <span className="nic">
                  <Icon name="star" />
                </span>
                <div style={{ flex: 1 }}>
                  <b>{t("common.rating")}</b>
                  <div className="row" style={{ gap: 6 }}>
                    {profile.avgRating ? <Stars value={profile.avgRating} /> : null}
                    <span className="xs muted">{profile.avgRating ? profile.avgRating.toFixed(1) : t("common.noRatings")}</span>
                  </div>
                </div>
                <Link className="link sm" href="/cook/ratings">
                  {t("common.view")}
                </Link>
              </div>
              <div className="li">
                <span className="nic">
                  <Icon name="cal" />
                </span>
                <div style={{ flex: 1 }}>
                  <b>{t("cook.settings.memberSince")}</b>
                  <div className="xs muted">{fmtDate(profile.createdAt, locale, { day: "numeric", month: "long", year: "numeric" })}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.settings.password")}</b>
            </div>
            <ActionForm action={changePasswordAction} texts={texts}>
              <Field label={t("cook.settings.currentPassword")}>
                <PasswordInput name="current" />
                <FieldErr name="current" />
              </Field>
              <Field label={t("common.newPassword")}>
                <PasswordInput name="next" autoComplete="new-password" rules />
                <FieldErr name="next" />
              </Field>
              <Field label={t("common.passwordConfirm")}>
                <PasswordInput name="confirm" autoComplete="new-password" match="next" />
                <FieldErr name="confirm" />
              </Field>
              <SubmitBtn className="btn" pendingText={t("common.loading")}>
                {t("cook.settings.changePassword")}
              </SubmitBtn>
            </ActionForm>
          </div>

          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("common.logout")}</b>
            </div>
            <p className="muted sm" style={{ margin: "0 0 10px" }}>
              {t("cook.auth.logoutText")}
            </p>
            <form action={logoutAction}>
              <SubmitBtn className="btn l" pendingText={t("common.loading")}>
                <Icon name="lock" /> {t("common.logout")}
              </SubmitBtn>
            </form>
          </div>
        </div>
      </div>
    </CookShell>
  );
}
