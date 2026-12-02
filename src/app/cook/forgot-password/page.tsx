// Home cook "forgot password" (desktop two panels like the login).: validity from the
// settings; outside production the answer says where the test mail arrives.
import Link from "next/link";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { forgotSubtitle, forgotTexts, TestMailLink } from "@/components/auth/ResetBits";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { forgotAction } from "./actions";

export default async function CookForgotPage() {
  const { t } = await getT(cookMessages);
  const subtitle = await forgotSubtitle(t);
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
      <h2>{t("cook.auth.forgotTitle")}</h2>
      <p className="muted" style={{ margin: "-10px 0 18px" }}>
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
        <Link className="link" href="/cook/login">
          {t("cook.auth.backToLogin")}
        </Link>
      </div>
      <TestMailLink t={t} />
    </AuthDesk>
  );
}
