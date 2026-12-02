// Add or edit an address (D2 I.3; ADDRESS: label, city, district, street details, coordinates,
// default). `/account/addresses/new?next=/checkout` comes back to the page that asked for it.
// Every value stays after an error (ActionForm); the city list is sorted by name in
// the page language and starts on «اختيار المدينة», or on the city of the customer's latest address;
// the location block shows its accuracy and a map check (LocationPicker).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import LocationPicker from "@/components/LocationPicker";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { customerFormTexts } from "@/components/customer/errors";
import { SubmitBtn } from "@/components/FormBits";
import { Field, Input, Select } from "@/components/ui";
import { ADDRESS_LABELS } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { requireCustomer, safeNextPath } from "@/server/auth";
import { getAddress, listAddresses, type AddressRow } from "@/server/services/accounts";
import { listCities } from "@/server/services/cities";
import { saveAddressAction } from "../actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, { t }] = await Promise.all([params, getT(customerMessages)]);
  return { title: id === "new" ? t("cust.addr.newTitle") : t("cust.addr.editTitle") };
}

export default async function AddressFormPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ next?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const isNew = id === "new";
  const addressId = isNew ? null : Number(id);
  if (!isNew && (!Number.isInteger(addressId) || (addressId ?? 0) <= 0)) notFound();
  const me = await requireCustomer(`/account/addresses/${id}`);
  const { t, locale } = await getT(customerMessages);
  let address: AddressRow | null = null;
  if (addressId !== null) {
    address = await getAddress(me.id, addressId);
    if (!address) notFound();
  }
  const [allCities, mine] = await Promise.all([listCities(), isNew ? listAddresses(me.id) : Promise.resolve([] as AddressRow[])]);
  const cities = [...allCities].sort((a, b) => (locale === "ar" ? a.nameAr.localeCompare(b.nameAr, "ar") : a.nameEn.localeCompare(b.nameEn, "en")));
  // a new address starts on the city of the latest saved address; otherwise the customer chooses it
  const latest = mine.reduce<AddressRow | null>((acc, a) => (!acc || a.id > acc.id ? a : acc), null);
  const cityDefault = address ? String(address.cityId) : latest && cities.some((c) => c.id === latest.cityId) ? String(latest.cityId) : "";
  const next = safeNextPath(sp.next, "/account/addresses");
  const texts = customerFormTexts(t);
  // The label is stored as text (ADDRESS.label); the fixed list offers the usual names, and an
  // address saved earlier with another name keeps it.
  const labels = ADDRESS_LABELS.map((l) => l[locale]);
  if (address && !labels.includes(address.label)) labels.unshift(address.label);

  return (
    <PhoneShell back={next} title={isNew ? t("cust.addr.newTitle") : t("cust.addr.editTitle")} desk="mid">
      <ActionForm action={saveAddressAction.bind(null, addressId, next)} texts={texts} className="card">
        <Field label={t("cust.addr.label")}>
          <Select name="label" defaultValue={address?.label ?? labels[0]} required>
            {labels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
          <FieldErr name="label" />
        </Field>
        <Field label={t("common.city")}>
          <Select name="cityId" defaultValue={cityDefault} required>
            <option value="" disabled>
              {t("cust.addr.chooseCity")}
            </option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {locale === "ar" ? c.nameAr : c.nameEn}
              </option>
            ))}
          </Select>
          <FieldErr name="cityId" />
        </Field>
        <Field label={t("common.district")}>
          <Input name="district" defaultValue={address?.district ?? ""} required minLength={2} maxLength={80} />
          <FieldErr name="district" />
        </Field>
        <Field label={t("cust.addr.street")} hint={t("cust.addr.streetHint")}>
          <Input name="streetDetails" defaultValue={address?.streetDetails ?? ""} required minLength={2} maxLength={200} />
          <FieldErr name="streetDetails" />
        </Field>
        <LocationPicker initial={address ? { lat: address.latitude, lng: address.longitude } : null} />
        <FieldErr name="latitude" />
        <label className="row sm" style={{ gap: 8, margin: "4px 2px 14px", cursor: "pointer" }}>
          <input type="checkbox" name="isDefault" defaultChecked={address?.isDefault ?? false} style={{ width: 20, height: 20, margin: 0, accentColor: "var(--gd)" }} />
          {t("cust.addr.makeDefault")}
        </label>
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
          {t("common.save")}
        </SubmitBtn>
      </ActionForm>
    </PhoneShell>
  );
}
