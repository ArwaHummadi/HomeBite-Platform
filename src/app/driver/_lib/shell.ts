// Shared start of every driver page: the approved driver of the session, the translator, the tab
// bar with its counters, and the code -> text map used by the forms of this portal.
import { formTexts } from "@/components/auth/formState";
import { PASSWORD_MIN } from "@/lib/password";
import { driverTabs } from "@/components/nav/driverTabs";
import type { TFunction } from "@/i18n/config";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { requireApprovedDriver } from "@/server/auth";
import { driverBadges } from "@/server/services/driver-views";
import type { OrderView } from "@/server/services/orders";

export async function driverPage(next: string) {
  const driver = await requireApprovedDriver(next);
  const [{ t, locale }, badges] = await Promise.all([getT(driverMessages), driverBadges(driver.id)]);
  return { driver, t, locale, badges, tabs: driverTabs(t, badges) };
}

/** Form texts of the portal: the shared codes plus the service error codes the driver can meet. */
export function driverTexts(t: TFunction, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...formTexts(t),
    offer_taken: t("err.offer_taken"),
    bad_pin: t("err.bad_pin"),
    invalid_state: t("err.invalid_state"),
    driver_unavailable: t("err.driver_unavailable"),
    driver_busy: t("err.driver_busy"),
    wrong: t("drv.account.wrongPassword"),
    too_small: t("common.error.password", { n: PASSWORD_MIN }),
    ...extra,
  };
}

/** Payment line of an order card: card, cash to collect, or prepaid package (rule 21). */
export function paymentLabel(o: Pick<OrderView, "payment">, t: TFunction): string {
  if (o.payment?.method === "cash") return t("drv.offers.cashCollect");
  if (o.payment?.method === "card") return t("drv.offers.paidByCard");
  return t("drv.order.prepaidPackage");
}
