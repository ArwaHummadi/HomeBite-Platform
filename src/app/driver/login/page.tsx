// Driver login (D3 13): phone layout with the dark hero card.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import SessionNotice from "@/components/SessionNotice";
import RememberRow from "@/components/auth/RememberRow";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Icon } from "@/components/icons";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";
import { currentDriver, safeNextPath } from "@/server/auth";
import DriverHero from "../DriverHero";
import { loginAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("common.login")} · ${t("drv.portal")}` };
}

export default async function DriverLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/driver");
  const me = await currentDriver();
  if (me) redirect(me.approvalStatus === "approved" ? next : "/driver/pending");
  const { t } = await getT(driverMessages);
  return (
    <PhoneShell>
      <DriverHero title={t("drv.auth.heroTitle")} text={t("drv.auth.heroText")} />
      <div style={{ marginTop: 22 }}>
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
          <RememberRow label={t("common.rememberMe")} forgotHref="/driver/forgot-password" forgotLabel={t("common.forgotPassword")} />
          <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
            {t("drv.auth.enter")}
          </SubmitBtn>
        </ActionForm>
        <div className="center" style={{ marginTop: 12, fontSize: 15 }}>
          {t("common.noAccount")}{" "}
          <Link className="link" href="/driver/register">
            {t("drv.auth.registerLink")}
          </Link>
        </div>
        <div className="alert ye" style={{ marginTop: 18 }}>
          <Icon name="info" />
          <span>{t("drv.auth.loginNote")}</span>
        </div>
      </div>
    </PhoneShell>
  );
}
