// Administrator login (D3 16): dark art panel, no registration (accounts are created by the team).
import type { Metadata } from "next";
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
import { adminMessages } from "@/i18n/messages/admin";
import { currentAdmin, safeNextPath } from "@/server/auth";
import { loginAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("common.login")} · ${t("adm.portal")}` };
}

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/admin");
  if (await currentAdmin()) redirect(next);
  const { t } = await getT(adminMessages);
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
      <h2 style={{ margin: "14px 0 22px" }}>{t("common.login")}</h2>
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
        <RememberRow label={t("adm.auth.rememberDevice")} forgotHref="/admin/forgot-password" forgotLabel={t("common.forgotPassword")} />
        <SubmitBtn className="btn w lg" pendingText={t("common.loading")}>
          {t("adm.auth.enter")}
        </SubmitBtn>
      </ActionForm>
      <div className="alert gr" style={{ marginTop: 22 }}>
        <Icon name="info" />
        <span>{t("adm.auth.note")}</span>
      </div>
    </AuthDesk>
  );
}
