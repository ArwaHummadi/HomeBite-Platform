// Home cook password reset from the e-mailed link. The link is checked when the page opens.
import Link from "next/link";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Field } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { ResetLinkInvalid } from "@/components/auth/ResetBits";
import { resetTokenValid } from "@/server/auth";
import { resetAction } from "./actions";

export default async function CookResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [{ t }, valid] = await Promise.all([getT(cookMessages), resetTokenValid("cook", token)]);
  const action = resetAction.bind(null, token);
  return (
    <AuthDesk
      art={
        <>
          <span className="chip wh" style={{ alignSelf: "flex-start", marginTop: 30 }}>
            <Icon name="cooks" /> {t("cook.portal")}
          </span>
          <h1 style={{ whiteSpace: "pre-line" }}>{t("cook.auth.welcome")}</h1>
        </>
      }
    >
      {!valid ? (
        <ResetLinkInvalid t={t} forgotHref="/cook/forgot-password" loginHref="/cook/login" buttonClass="btn w lg" />
      ) : (
        <>
          <h2>{t("cook.auth.resetTitle")}</h2>
          <ActionForm action={action} texts={formTexts(t)}>
            <Field label={t("common.newPassword")}>
              <PasswordInput name="password" autoComplete="new-password" rules />
              <FieldErr name="password" />
            </Field>
            <Field label={t("common.passwordConfirm")}>
              <PasswordInput name="confirm" autoComplete="new-password" match="password" />
              <FieldErr name="confirm" />
            </Field>
            <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
              {t("cook.auth.resetBtn")}
            </SubmitBtn>
          </ActionForm>
          <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
            <Link className="link" href="/cook/login">
              {t("common.login")}
            </Link>
          </div>
        </>
      )}
    </AuthDesk>
  );
}
