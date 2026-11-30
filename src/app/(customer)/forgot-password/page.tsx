// Customer "forgot password": asks for the e-mail and always answers the same way.
// The validity comes from the settings, and outside production the answer says where
// the test mail arrives.
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { forgotSubtitle, forgotTexts, TestMailLink } from "@/components/auth/ResetBits";
import { SubmitBtn } from "@/components/FormBits";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { forgotAction } from "./actions";

export default async function ForgotPasswordPage() {
  const { t } = await getT(customerMessages);
  const subtitle = await forgotSubtitle(t);
  return (
    <PhoneShell>
      <AuthHead close="/login" />
      <h1 style={{ fontSize: 30, margin: "26px 0 4px", lineHeight: 1.25 }}>{t("cust.auth.forgotTitle")}</h1>
      <p className="muted" style={{ margin: "0 0 18px" }}>
        {subtitle}
      </p>
      <ActionForm action={forgotAction} texts={forgotTexts(t)} okToast={false}>
        <Field label={t("common.email")}>
          <Input name="email" type="email" ltr required autoComplete="email" inputMode="email" />
          <FieldErr name="email" />
        </Field>
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
          {t("common.sendResetLink")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
        <Link className="link" href="/login">
          {t("cust.auth.backToLogin")}
        </Link>
      </div>
      <TestMailLink t={t} />
    </PhoneShell>
  );
}
