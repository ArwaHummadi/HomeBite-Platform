// Home cook login (D3 09): desktop two panels, art on the start side.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthDesk from "@/components/auth/AuthDesk";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import SessionNotice from "@/components/SessionNotice";
import RememberRow from "@/components/auth/RememberRow";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { currentCook, safeNextPath } from "@/server/auth";
import { loginAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("common.login")} · ${t("cook.portal")}` };
}

export default async function CookLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/cook");
  const me = await currentCook();
  if (me) redirect(me.approvalStatus === "approved" ? next : "/cook/pending");
  const { t } = await getT(cookMessages);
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
      <h2>{t("common.login")}</h2>
      <SessionNotice />
      <ActionForm action={loginAction} texts={formTexts(t)}>
        <input type="hidden" name="next" value={next} />
        <Field label={t("common.email")}>
          <Input name="email" type="email" ltr required autoComplete="email" inputMode="email" />
          <FieldErr name="email" />
        </Field>
        <Field label={t("common.password")}>
          <PasswordInput name="password" />
          <FieldErr name="password" />
        </Field>
        <RememberRow label={t("common.rememberMe")} forgotHref="/cook/forgot-password" forgotLabel={t("common.forgotPassword")} />
        <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
          {t("cook.auth.enter")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 14, fontSize: 15 }}>
        {t("common.noAccount")}{" "}
        <Link className="link" href="/cook/register">
          {t("cook.auth.registerLink")}
        </Link>
      </div>
      <div className="alert ye" style={{ marginTop: 20 }}>
        <Icon name="info" />
        <span>{t("cook.auth.loginNote")}</span>
      </div>
    </AuthDesk>
  );
}
