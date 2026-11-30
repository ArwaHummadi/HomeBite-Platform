// Customer registration (D2 I.3 fields: name, e-mail, phone, password, language, allergies from the
// platform list, dietary notes). Phone layout like the login page.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { ALLERGIES } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { currentCustomer, safeNextPath } from "@/server/auth";
import { registerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("common.register") };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/");
  if (await currentCustomer()) redirect(next);
  const { t, locale } = await getT(customerMessages);
  const q = sp.next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <PhoneShell>
      <AuthHead close="/" />
      <h1 style={{ fontSize: 30, margin: "22px 0 4px", lineHeight: 1.25 }}>{t("cust.auth.registerTitle")}</h1>
      <p className="muted" style={{ margin: "0 0 16px" }}>
        {t("cust.auth.registerSub")}
      </p>
      <ActionForm action={registerAction} texts={formTexts(t)}>
        <input type="hidden" name="next" value={next} />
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
        <Field label={t("common.phone")} hint={t("cust.auth.phoneHint")}>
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
        <Field label={t("cust.auth.allergies")} hint={t("cust.auth.allergiesHint")}>
          <div className="pill-row">
            {ALLERGIES.map((a) => (
              <label key={a.key} className="pill" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" name="allergies" value={a.key} style={{ margin: 0, accentColor: "var(--gd)" }} />
                {a[locale]}
              </label>
            ))}
          </div>
        </Field>
        <Field label={t("cust.auth.dietaryNotes")}>
          <Textarea name="dietaryNotes" maxLength={500} rows={3} placeholder={t("cust.auth.dietaryNotesHint")} />
          <FieldErr name="dietaryNotes" />
        </Field>
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
          {t("common.register")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 12, fontSize: 15 }}>
        {t("common.haveAccount")}{" "}
        <Link className="link" href={`/login${q}`}>
          {t("common.login")}
        </Link>
      </div>
    </PhoneShell>
  );
}
