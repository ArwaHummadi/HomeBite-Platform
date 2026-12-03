// Administrator password reset from the e-mailed link. The link is checked when the page opens.
import Link from "next/link";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Field } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { ResetLinkInvalid } from "@/components/auth/ResetBits";
import { resetTokenValid } from "@/server/auth";
import { resetAction } from "./actions";

export default async function AdminResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [{ t }, valid] = await Promise.all([getT(adminMessages), resetTokenValid("admin", token)]);
  const action = resetAction.bind(null, token);
  return (
    <AuthDesk
      dark
      art={<h1 style={{ whiteSpace: "pre-line", margin: "34px 0 10px" }}>{t("adm.auth.artTitle")}</h1>}
      foot={
        <span className="row" style={{ gap: 8, color: "#C9D6CC", fontSize: 14 }}>
          <Icon name="lock" /> {t("adm.auth.secure")}
        </span>
      }
    >
      <span className="chip gr">
        <Icon name="shield" /> {t("adm.auth.chip")}
      </span>
      {!valid ? (
        <div style={{ marginTop: 18 }}>
          <ResetLinkInvalid t={t} forgotHref="/admin/forgot-password" loginHref="/admin/login" buttonClass="btn w lg" />
        </div>
      ) : (
        <>
          <h2 style={{ margin: "14px 0 22px" }}>{t("adm.auth.resetTitle")}</h2>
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
              {t("adm.auth.resetBtn")}
            </SubmitBtn>
          </ActionForm>
          <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
            <Link className="link" href="/admin/login">
              {t("common.login")}
            </Link>
          </div>
        </>
      )}
    </AuthDesk>
  );
}
