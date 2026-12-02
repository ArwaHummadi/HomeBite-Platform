// Driver password reset from the e-mailed link. The link is checked when the page opens.
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Field } from "@/components/ui";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";
import { ResetLinkInvalid } from "@/components/auth/ResetBits";
import { resetTokenValid } from "@/server/auth";
import { resetAction } from "./actions";

export default async function DriverResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [{ t }, valid] = await Promise.all([getT(driverMessages), resetTokenValid("driver", token)]);
  const action = resetAction.bind(null, token);
  if (!valid) {
    return (
      <PhoneShell>
        <AuthHead close="/driver/login" />
        <div style={{ marginTop: 26 }}>
          <ResetLinkInvalid t={t} forgotHref="/driver/forgot-password" loginHref="/driver/login" />
        </div>
      </PhoneShell>
    );
  }
  return (
    <PhoneShell>
      <AuthHead close="/driver/login" />
      <h1 style={{ fontSize: 30, margin: "26px 0 18px", lineHeight: 1.25 }}>{t("drv.auth.resetTitle")}</h1>
      <ActionForm action={action} texts={formTexts(t)}>
        <Field label={t("common.newPassword")}>
          <PasswordInput name="password" autoComplete="new-password" rules />
          <FieldErr name="password" />
        </Field>
        <Field label={t("common.passwordConfirm")}>
          <PasswordInput name="confirm" autoComplete="new-password" match="password" />
          <FieldErr name="confirm" />
        </Field>
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
          {t("drv.auth.resetBtn")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
        <Link className="link" href="/driver/login">
          {t("common.login")}
        </Link>
      </div>
    </PhoneShell>
  );
}
