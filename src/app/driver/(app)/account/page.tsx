// Driver account (D2 I.3 "Update Profile", I.2 documents, I.9 ratings): profile form, the vehicle
// and plate (read only after approval), document status with signed links, rating,
// password change, notifications and logout. The logout sheet says how long the status stays
// "available" after logging out (setting logout_grace_minutes).
import type { Metadata } from "next";
import Link from "next/link";
import LangSwitch from "@/components/LangSwitch";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { ConfirmSubmit, SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Avatar, Chip, Field, Input, Select, Stars } from "@/components/ui";
import { vehicleLabel } from "@/domain/vehicle";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtSpanMinutes } from "@/lib/duration";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { accounts, ratings as ratingsService } from "@/server/services";
import { logoutGraceMinutes } from "@/server/services/availability";
import { driverDocuments } from "@/server/services/driver-views";
import { driverPage, driverTexts } from "@/app/driver/_lib/shell";
import { logoutAction } from "@/app/driver/logout/actions";
import { changePasswordAction, updateProfileAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.tab.account")} · ${t("drv.portal")}` };
}

export default async function DriverAccountPage() {
  const { driver, t, locale, tabs } = await driverPage("/driver/account");
  const [profile, docs, rating, graceMinutes] = await Promise.all([accounts.getDriverProfile(driver.id), driverDocuments(driver.id), ratingsService.driverRatings(driver.id, 5), logoutGraceMinutes()]);
  const logoutText = profile.isAvailable ? t("drv.auth.logoutGrace", { time: fmtSpanMinutes(graceMinutes, locale) }) : t("drv.auth.logoutOffline");
  const texts = driverTexts(t, { saved: t("drv.account.saved"), passwordChanged: t("drv.account.passwordChanged") });
  const docLabel: Record<string, string> = { id: t("drv.auth.idDoc"), license: t("drv.auth.licenseDoc"), registration: t("drv.auth.registrationDoc") };

  return (
    <PhoneShell title={t("drv.tab.account")} right={<span className="ph-only"><LangSwitch /></span>} tabs={tabs} desk="mid">
      <div className="card">
        <div className="row">
          <Avatar name={profile.fullName} size={56} />
          <div className="sp" style={{ minWidth: 0 }}>
            <b style={{ fontSize: 18, display: "block" }}>{profile.fullName}</b>
            <div className="xs muted n" style={{ textAlign: "start" }}>
              {profile.email}
            </div>
            <div className="xs muted">
              {vehicleLabel(profile.vehicleType, locale)} · <span className="n">{profile.plateNumber}</span>
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
          <Chip tone="gr" icon="check">
            {t(`approval.${profile.approvalStatus}`)}
          </Chip>
          <Chip tone={profile.accountStatus === "active" ? "" : "rd"}>{t(`account.${profile.accountStatus}`)}</Chip>
          <Chip tone={profile.isAvailable ? "gr" : ""} icon="car">
            {profile.isAvailable ? t("drv.home.available") : t("drv.home.unavailable")}
          </Chip>
        </div>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <Stars value={rating.average} />
          <span className="sm">
            <span className="n">{rating.average.toFixed(1)}</span> · {t("drv.history.ratingsCount", { n: rating.count })}
          </span>
          <span className="sp" />
          <span className="xs muted">{t("drv.account.memberSince", { date: fmtDate(profile.createdAt, locale) })}</span>
        </div>
      </div>

      <ActionForm action={updateProfileAction} texts={texts} className="card" style={{ marginTop: 12 }}>
        <div className="sec" style={{ margin: "0 0 10px" }}>
          {t("drv.account.personal")}
        </div>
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
        <Field label={t("common.phone")} hint={t("drv.auth.phoneHint")}>
          <Input name="phone" defaultValue={profile.phone} ltr required inputMode="tel" data-rule="phone" />
          <FieldErr name="phone" />
        </Field>
        <Field label={t("common.language")}>
          <Select name="preferredLanguage" defaultValue={profile.preferredLanguage}>
            <option value="ar">{t("common.arabic")}</option>
            <option value="en">{t("common.english")}</option>
          </Select>
          <FieldErr name="preferredLanguage" />
        </Field>
        <SubmitBtn className="btn g w" pendingText={t("common.loading")}>
          {t("common.save")}
        </SubmitBtn>
      </ActionForm>

      <div className="card" style={{ marginTop: 12 }} data-test="vehicle">
        <div className="sec" style={{ margin: "0 0 6px" }}>
          {t("drv.account.vehicle")}
        </div>
        <div className="list" style={{ padding: 0 }}>
          <div className="li">
            <span className="nic">
              <Icon name="car" />
            </span>
            <div className="sp" style={{ minWidth: 0 }}>
              <b className="sm">{vehicleLabel(profile.vehicleType, locale)}</b>
              <div className="xs muted">
                {t("drv.auth.plate")} · <span className="n">{profile.plateNumber}</span>
              </div>
            </div>
            <Icon name="lock" />
          </div>
        </div>
        <div className="xs muted" style={{ marginTop: 8 }}>
          {t("drv.account.vehicleLocked")}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }} data-test="documents">
        <div className="sec" style={{ margin: "0 0 6px" }}>
          {t("drv.account.documents")}
        </div>
        <div className="list" style={{ padding: 0 }}>
          {docs.map((d) => (
            <div key={d.kind} className="li">
              <span className="nic">
                <Icon name="file" />
              </span>
              <div className="sp">
                <b className="sm">{docLabel[d.kind]}</b>
                <div className="xs muted">{t("drv.account.uploaded")}</div>
              </div>
              {d.url ? (
                <a className="btn l sm" href={d.url} target="_blank" rel="noopener noreferrer">
                  {t("drv.account.viewDoc")}
                </a>
              ) : null}
            </div>
          ))}
        </div>
        <div className="xs muted" style={{ marginTop: 8 }}>
          {t("drv.account.docsNote")}
        </div>
      </div>

      {rating.rows.length ? (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="sec" style={{ margin: "0 0 6px" }}>
            {t("drv.account.rating")}
          </div>
          <div className="list" style={{ padding: 0 }}>
            {rating.rows.map((r) => (
              <div key={r.id} className="li" style={{ alignItems: "flex-start" }}>
                <div className="sp">
                  <div className="row" style={{ gap: 6 }}>
                    <Stars value={r.stars} />
                    <b className="sm">{r.customerName}</b>
                    <span className="xs muted">{fmtDateTime(r.createdAt, locale)}</span>
                  </div>
                  {r.comment ? <div className="sm" style={{ marginTop: 2 }}>{r.comment}</div> : null}
                </div>
                <Link className="xs link" href={`/driver/orders/${r.orderId}`}>
                  #{r.orderId}
                </Link>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <ActionForm action={changePasswordAction} texts={texts} className="card" style={{ marginTop: 12 }}>
        <div className="sec" style={{ margin: "0 0 10px" }}>
          {t("drv.account.password")}
        </div>
        <Field label={t("drv.account.currentPassword")}>
          <PasswordInput name="current" />
          <FieldErr name="current" />
        </Field>
        <Field label={t("common.newPassword")}>
          <PasswordInput name="password" autoComplete="new-password" rules />
          <FieldErr name="password" />
        </Field>
        <Field label={t("common.passwordConfirm")}>
          <PasswordInput name="confirm" autoComplete="new-password" match="password" />
          <FieldErr name="confirm" />
        </Field>
        <SubmitBtn className="btn l w" pendingText={t("common.loading")}>
          <Icon name="lock" /> {t("drv.account.changePassword")}
        </SubmitBtn>
      </ActionForm>

      <Link href="/driver/notifications" className="glass row" style={{ padding: "12px 14px", marginTop: 12, textDecoration: "none" }}>
        <span className="nic">
          <Icon name="bell" />
        </span>
        <b className="sm sp">{t("common.notifications")}</b>
        <Icon name="chevl" />
      </Link>

      <form action={logoutAction} style={{ marginTop: 16 }}>
        <ConfirmSubmit label={t("common.logout")} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} title={t("drv.auth.logoutTitle")} message={logoutText} className="btn l w" />
      </form>
    </PhoneShell>
  );
}
