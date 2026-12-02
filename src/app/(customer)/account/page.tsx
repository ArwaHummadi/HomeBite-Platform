// My account (D3 5-3, 5-4; D2 I.3 "Update Profile"): profile summary, allergies, saved addresses,
// the profile form (name, phone, language, allergies, dietary notes), password change and logout.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import LangSwitch from "@/components/LangSwitch";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { customerFormTexts } from "@/components/customer/errors";
import LogoutSheet from "@/components/customer/LogoutSheet";
import { hasUnreadNotifications, tabsFor } from "@/components/customer/shell";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Avatar, Field, Input, Select, Textarea } from "@/components/ui";
import { ALLERGIES, labelOf } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtDate } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { getCustomerProfile, listAddresses } from "@/server/services/accounts";
import { logoutAction } from "../logout/actions";
import { changePasswordAction, updateProfileAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.tab.account") };
}

export default async function AccountPage() {
  const me = await requireCustomer("/account");
  const { t, locale } = await getT(customerMessages);
  const [profile, addresses, tabs, unread] = await Promise.all([getCustomerProfile(me.id), listAddresses(me.id), tabsFor(t, me.id), hasUnreadNotifications(me.id)]);
  const texts = customerFormTexts(t);

  return (
    <PhoneShell tabs={tabs}>
      <div className="row" style={{ margin: "0 0 10px" }}>
        <b style={{ fontSize: 30 }}>{t("cust.tab.account")}</b>
        <span className="sp" />
        {/* the top bar of a wide screen has the language and the notifications */}
        <span className="row ph-only" style={{ gap: 12 }}>
          <LangSwitch />
          <Link href="/notifications" className="iconbtn" aria-label={t("common.notifications")}>
            <Icon name="bell" />
            {unread ? <i className="dot" /> : null}
          </Link>
        </span>
      </div>

      <div className="dk2 eq">
      <div className="dk-main">
      <div className="glass row" style={{ padding: "14px 16px" }}>
        <Avatar name={profile.fullName} size={58} />
        <div className="sp" style={{ minWidth: 0 }}>
          <b style={{ fontSize: 19 }}>{profile.fullName}</b>
          <div className="xs muted n" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
            {profile.email}
          </div>
          <div className="xs muted n" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
            {profile.phone}
          </div>
          <div className="xs muted">{t("cust.account.memberSince", { date: fmtDate(profile.createdAt, locale, { month: "long", year: "numeric" }) })}</div>
        </div>
        <a href="#profile" className="iconbtn" aria-label={t("common.edit")}>
          <Icon name="edit" />
        </a>
      </div>

      <div className="sec">{t("cust.account.allergies")}</div>
      <div className="glass row" style={{ padding: "12px 16px", flexWrap: "wrap", gap: 6 }}>
        {profile.allergies.length ? (
          profile.allergies.map((k) => (
            <span key={k} className="chip red">
              <Icon name="alert" /> {labelOf(ALLERGIES, k, locale)}
            </span>
          ))
        ) : (
          <span className="sm muted">{t("cust.account.noAllergies")}</span>
        )}
        <span className="sp" />
        <a href="#profile" className="sm link">
          {t("common.edit")}
        </a>
      </div>

      <div className="sec">{t("cust.account.addresses")}</div>
      <div className="glass list">
        {addresses.map((a) => (
          <Link key={a.id} href={`/account/addresses/${a.id}`} className="li" style={{ textDecoration: "none" }}>
            <Icon name="pin" />
            <div className="sp" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 6 }}>
                <b>{a.label}</b>
                {a.isDefault ? <span className="chip gr">{t("cust.addr.default")}</span> : null}
              </div>
              <div className="xs muted">
                {a.district}، {a.cityName[locale]} · {a.streetDetails}
              </div>
            </div>
          </Link>
        ))}
        <Link href="/account/addresses/new?next=/account" className="li" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
          <Icon name="plus" /> {t("cust.addr.addNew")}
        </Link>
        <Link href="/account/addresses" className="li" style={{ textDecoration: "none" }}>
          <Icon name="list" />
          <span className="sp sm">{t("cust.account.manageAddresses")}</span>
          <Icon name="chevl" />
        </Link>
      </div>

      </div>

      <div className="dk-side">
      <div id="profile" className="sec">
        {t("cust.account.profile")}
      </div>
      <ActionForm action={updateProfileAction} texts={texts} className="card">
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
        <Field label={t("common.phone")} hint={t("cust.auth.phoneHint")}>
          <Input name="phone" defaultValue={profile.phone} ltr required inputMode="tel" autoComplete="tel" data-rule="phone" />
          <FieldErr name="phone" />
        </Field>
        <Field label={t("common.language")}>
          <Select name="preferredLanguage" defaultValue={profile.preferredLanguage}>
            <option value="ar">{t("common.arabic")}</option>
            <option value="en">{t("common.english")}</option>
          </Select>
          <FieldErr name="preferredLanguage" />
        </Field>
        <Field label={t("cust.auth.allergies")} hint={t("cust.auth.allergiesHint")}>
          <div className="pill-row">
            {ALLERGIES.map((a) => (
              <label key={a.key} className="pill" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" name="allergies" value={a.key} defaultChecked={profile.allergies.includes(a.key)} style={{ margin: 0, accentColor: "var(--gd)" }} />
                {a[locale]}
              </label>
            ))}
          </div>
          <FieldErr name="allergies" />
        </Field>
        <Field label={t("cust.auth.dietaryNotes")}>
          <Textarea name="dietaryNotes" defaultValue={profile.dietaryNotes ?? ""} maxLength={500} rows={3} placeholder={t("cust.auth.dietaryNotesHint")} />
          <FieldErr name="dietaryNotes" />
        </Field>
        <SubmitBtn className="btn g w" pendingText={t("common.loading")}>
          {t("common.save")}
        </SubmitBtn>
      </ActionForm>

      <div className="sec">{t("cust.account.password")}</div>
      <ActionForm action={changePasswordAction} texts={texts} className="card">
        <Field label={t("cust.account.currentPassword")}>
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
          <Icon name="lock" /> {t("cust.account.changePassword")}
        </SubmitBtn>
      </ActionForm>

      <LogoutSheet label={t("common.logout")} title={t("cust.account.logoutQ")} text={t("cust.account.logoutText")} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} pendingLabel={t("common.loading")} action={logoutAction} />
      </div>
      </div>
    </PhoneShell>
  );
}
