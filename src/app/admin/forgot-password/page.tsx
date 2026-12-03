// Administrator "forgot password" (dark desktop panel like the login).: validity from
// the settings; outside production the answer says where the test mail arrives.
import Link from "next/link";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { forgotSubtitle, forgotTexts, TestMailLink } from "@/components/auth/ResetBits";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { forgotAction } from "./actions";

export default async function AdminForgotPage() {
  const { t } = await getT(adminMessages);
  const subtitle = await forgotSubtitle(t);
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
      <h2 style={{ margin: "14px 0 6px" }}>{t("adm.auth.forgotTitle")}</h2>
      <p className="muted" style={{ margin: "0 0 18px" }}>
        {subtitle}
      </p>
      <ActionForm action={forgotAction} texts={forgotTexts(t)} okToast={false}>
        <Field label={t("common.email")}>
          <Input name="email" type="email" ltr required autoComplete="email" inputMode="email" />
          <FieldErr name="email" />
        </Field>
        <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
          {t("common.sendResetLink")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
        <Link className="link" href="/admin/login">
          {t("adm.auth.backToLogin")}
        </Link>
      </div>
      <TestMailLink t={t} />
    </AuthDesk>
  );
}
