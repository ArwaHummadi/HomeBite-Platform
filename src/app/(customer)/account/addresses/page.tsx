// Saved addresses (D3 5-3 "عناويني"; D2 I.3): list with the default one first, edit, make default,
// delete with a confirmation sheet, and add a new one.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import ActionForm from "@/components/auth/ActionForm";
import { customerFormTexts } from "@/components/customer/errors";
import { SubmitBtn } from "@/components/FormBits";
import ConfirmSheet from "@/components/customer/ConfirmSheet";
import { tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { requireCustomer } from "@/server/auth";
import { listAddresses } from "@/server/services/accounts";
import { deleteAddressAction, setDefaultAddressAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.account.addresses") };
}

export default async function AddressesPage() {
  const me = await requireCustomer("/account/addresses");
  const { t, locale } = await getT(customerMessages);
  const [addresses, tabs] = await Promise.all([listAddresses(me.id), tabsFor(t, me.id)]);
  const texts = { ...customerFormTexts(t), defaultSet: t("cust.addr.defaultSet") };
  return (
    <PhoneShell back="/account" title={t("cust.account.addresses")} tabs={tabs}>
      {addresses.length === 0 ? <Empty icon="pin">{t("cust.addr.empty")}</Empty> : null}
      {/* cards in two columns on a wide screen */}
      <div className="dk-grid">
      {addresses.map((a) => (
        <div key={a.id} className="glass" style={{ padding: "14px 16px", marginBottom: 10 }} data-address={a.label}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <span className="nic">
              <Icon name="pin" />
            </span>
            <div className="sp" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 6 }}>
                <b style={{ fontSize: 17 }}>{a.label}</b>
                {a.isDefault ? <span className="chip gr">{t("cust.addr.default")}</span> : null}
              </div>
              <div className="xs muted">
                {a.district}، {a.cityName[locale]}
              </div>
              <div className="xs muted">{a.streetDetails}</div>
              <a className="link xs" href={a.mapsLink} target="_blank" rel="noreferrer">
                {t("common.openInMaps")}
              </a>
            </div>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <Link href={`/account/addresses/${a.id}`} className="btn l sm">
              <Icon name="edit" /> {t("common.edit")}
            </Link>
            {!a.isDefault ? (
              <ActionForm action={setDefaultAddressAction} texts={texts} feedback="toast">
                <input type="hidden" name="addressId" value={a.id} />
                <SubmitBtn className="btn l sm" pendingText={t("common.loading")}>
                  <Icon name="check" /> {t("cust.addr.setDefault")}
                </SubmitBtn>
              </ActionForm>
            ) : null}
            <span className="sp" />
            <ConfirmSheet
              label={
                <>
                  <Icon name="x" /> {t("common.delete")}
                </>
              }
              className="btn soft sm"
              style={{ color: "var(--red)" }}
              icon="pin"
              tone="am"
              title={t("cust.addr.deleteTitle")}
              lines={[t("cust.addr.deleteText", { label: a.label })]}
              confirmLabel={t("cust.addr.deleteYes")}
              cancelLabel={t("cust.cal.back")}
              action={deleteAddressAction.bind(null, a.id)}
            />
          </div>
        </div>
      ))}
      </div>
      <Link href="/account/addresses/new" className="btn g w lg" style={{ marginTop: 4 }}>
        <Icon name="plus" /> {t("cust.addr.addNew")}
      </Link>
    </PhoneShell>
  );
}
