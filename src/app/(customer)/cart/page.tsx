// Cart (D3 04, 1-17, 3-4). The cart itself lives in the browser; the server only provides the
// settings the screen needs (windows, lead time, today) and the saved addresses.
import type { Metadata } from "next";
import PhoneShell from "@/components/PhoneShell";
import CartPage from "@/components/customer/CartPage";
import { int, windows } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { riyadhDateString } from "@/lib/time";
import { currentCustomer } from "@/server/auth";
import { listAddresses } from "@/server/services/accounts";
import { getSettings } from "@/server/settings";
import { quoteCartAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.cart.title") };
}

export default async function Cart() {
  const [me, { t }, settings] = await Promise.all([currentCustomer(), getT(customerMessages), getSettings()]);
  const addresses = me ? await listAddresses(me.id) : [];
  return (
    // the back arrow returns to the previous page, or to the kitchen of the cart
    <PhoneShell back="/" backToCartCook title={t("cust.cart.title")}>
      <CartPage
        today={riyadhDateString()}
        windows={windows(settings)}
        leadHours={int(settings, "package_booking_lead_time_hours")}
        me={me ? { addresses: addresses.map((a) => ({ id: a.id, label: a.label, district: a.district })), defaultAddressId: (addresses.find((a) => a.isDefault) ?? addresses[0])?.id ?? null } : null}
        quote={quoteCartAction}
      />
    </PhoneShell>
  );
}
