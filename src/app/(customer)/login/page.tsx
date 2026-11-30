// Customer login (D3 05 when coming from checkout, 5-5 otherwise). Phone layout.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import SessionNotice from "@/components/SessionNotice";
import RememberRow from "@/components/auth/RememberRow";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import PasswordInput from "@/components/PasswordInput";
import { Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { currentCustomer, safeNextPath } from "@/server/auth";
import { loginAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("common.login") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/");
  if (await currentCustomer()) redirect(next);
  const { t } = await getT(customerMessages);
  const checkout = next.startsWith("/checkout");
  const q = sp.next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <PhoneShell>
      <AuthHead close={checkout ? "/cart" : "/"} />
      <h1 style={{ fontSize: 34, margin: "26px 0 4px", lineHeight: 1.25 }}>{checkout ? t("cust.auth.loginCheckoutTitle") : t("cust.auth.loginTitle")}</h1>
      <p className="muted" style={{ margin: "0 0 18px" }}>
        {checkout ? t("cust.auth.loginCheckoutSub") : t("cust.auth.loginSub")}
      </p>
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
        <RememberRow label={t("common.rememberMe")} forgotHref="/forgot-password" forgotLabel={t("common.forgotPassword")} />
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
          {t("cust.auth.enter")}
        </SubmitBtn>
      </ActionForm>
      <div className="center" style={{ marginTop: 12, fontSize: 15 }}>
        {t("cust.auth.newHere")}{" "}
        <Link className="link" href={`/register${q}`}>
          {t("cust.auth.registerLink")}
        </Link>
      </div>
    </PhoneShell>
  );
}
