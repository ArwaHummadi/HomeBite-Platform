// Customer logout confirmation (D3 prototype p_logout). The actual logout is the POST action.
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import LogoutCard from "@/components/auth/LogoutCard";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { currentCustomer } from "@/server/auth";
import { logoutAction } from "./actions";

export default async function LogoutPage() {
  if (!(await currentCustomer())) redirect("/");
  const { t } = await getT(customerMessages);
  return (
    <PhoneShell>
      <AuthHead close="/account" />
      <div style={{ marginTop: 40 }}>
        <LogoutCard title={t("cust.auth.logoutTitle")} text={t("cust.auth.logoutText")} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} cancelHref="/account" pendingLabel={t("common.loading")} action={logoutAction} />
      </div>
    </PhoneShell>
  );
}
