"use client";
// Buy a package, step "how" (spec I.6 "Buying a package" steps 1-2): two clear cards,
// «كلها توصيل» and «كلها استلام», chosen before paying. Delivery shows the saved addresses with the
// fee per delivery; pickup shows the kitchen's location and no fee. The summary and the pay button
// update at once in the browser from amounts the server computed for every choice; the server
// re-quotes the chosen one when the form is sent, so the browser never decides a price.
import { useState } from "react";
import Link from "next/link";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import type { FormState } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { fmtAmount } from "@/lib/money";

export interface BuyAddressOption {
  id: number;
  label: string;
  /** district, city · street */
  line: string;
  distanceKm: number;
  feePerDelivery: number;
  deliveryAmountPrepaid: number;
  total: number;
  outOfRadius: boolean;
}

export interface BuyChoiceProps {
  packageId: number;
  mealsAmount: number;
  mealsCount: number;
  cookName: string;
  kitchen: { place: string; mapsHref: string };
  addresses: BuyAddressOption[];
  initialMethod: "delivery" | "pickup";
  initialAddressId: number | null;
  cutoffHours: number;
  addAddressHref: string;
  validUntilText: string;
  texts: Record<string, string>;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
}

export default function BuyChoice(p: BuyChoiceProps) {
  const t = useT();
  const [method, setMethod] = useState<"delivery" | "pickup">(p.initialMethod);
  const [addressId, setAddressId] = useState<number | null>(p.initialAddressId);
  const chosen = p.addresses.find((a) => a.id === addressId) ?? null;
  const sar = (n: number) => `${fmtAmount(n)} ${t("common.sar")}`;
  const delivery = method === "delivery";
  const total = delivery && chosen ? chosen.total : p.mealsAmount;
  // what blocks paying: no address chosen, or an address outside the delivery range
  const problem: string | null = delivery ? (!chosen ? t("cust.buy.chooseAddress") : chosen.outOfRadius ? t("err.out_of_radius") : null) : null;

  const card = (m: "delivery" | "pickup") => {
    const on = method === m;
    const sub = m === "pickup" ? t("cust.buy.allPickupSub") : chosen && !chosen.outOfRadius ? t("cust.buy.allDeliverySub", { fee: fmtAmount(chosen.feePerDelivery), n: p.mealsCount }) : t("cust.buy.allDeliveryChoose");
    return (
      <button key={m} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => setMethod(m)} style={{ flex: "1 1 0", minWidth: 0, padding: "12px 10px" }} data-method={m} data-testid={`buy-${m}`}>
        {on ? (
          <span className="cb" style={{ position: "absolute", top: 10, insetInlineEnd: 10, borderRadius: "50%" }}>
            <Icon name="check" />
          </span>
        ) : null}
        <span className="nic" style={{ margin: "0 auto 6px" }}>
          <Icon name={m === "delivery" ? "car" : "bag"} />
        </span>
        <b style={{ display: "block", fontSize: 16 }}>{t(m === "delivery" ? "cust.buy.allDelivery" : "cust.buy.allPickup")}</b>
        <small style={{ fontSize: 12 }}>{sub}</small>
      </button>
    );
  };

  return (
    <>
      <div className="sec">{t("cust.buy.howTitle")}</div>
      <div className="mpick" role="radiogroup" aria-label={t("cust.buy.howTitle")}>
        {card("delivery")}
        {card("pickup")}
      </div>

      {delivery ? (
        <>
          <div className="sec">{t("cust.buy.deliverTo")}</div>
          {p.addresses.length === 0 ? (
            <div className="alert am" style={{ flexWrap: "wrap" }}>
              <Icon name="pin" />
              <span className="sp">{t("cust.buy.noAddress")}</span>
              <Link href={p.addAddressHref} className="btn l sm">
                {t("cust.addr.addNew")}
              </Link>
            </div>
          ) : (
            <div className="glass list" role="radiogroup" aria-label={t("cust.buy.deliverTo")}>
              {p.addresses.map((a) => {
                const on = addressId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className="li"
                    onClick={() => setAddressId(a.id)}
                    style={{ width: "100%", background: "none", border: 0, borderBottom: "1px solid var(--line)", font: "inherit", color: "inherit", textAlign: "start", cursor: "pointer" }}
                    data-address={a.label}
                  >
                    <span className={`rd ${on ? "on" : ""}`.trim()} />
                    <span className="sp" style={{ minWidth: 0 }}>
                      <b>{a.label}</b>
                      <span className="xs muted" style={{ display: "block" }}>
                        {a.line} · {t("cust.checkout.distanceFromCook", { km: a.distanceKm })}
                      </span>
                    </span>
                    {a.outOfRadius ? <span className="chip am">{t("cust.buy.outOfRadius")}</span> : <span className="xs n" style={{ fontWeight: 600 }}>{t("cust.buy.feePerDelivery", { fee: fmtAmount(a.feePerDelivery) })}</span>}
                  </button>
                );
              })}
              <Link href={p.addAddressHref} className="li" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
                <Icon name="plus" /> {t("cust.addr.addNew")}
              </Link>
            </div>
          )}
        </>
      ) : (
        <div className="glass row" style={{ padding: "12px 14px", marginTop: 10 }} data-testid="buy-pickup-place">
          <div className="nic">
            <Icon name="pin" />
          </div>
          <div className="sp" style={{ minWidth: 0 }}>
            <b>{t("cust.buy.pickupFrom", { cook: p.cookName })}</b>
            <div className="xs muted">{p.kitchen.place}</div>
          </div>
          <a className="btn l sm" href={p.kitchen.mapsHref} target="_blank" rel="noreferrer">
            <Icon name="map" /> {t("common.location")}
          </a>
        </div>
      )}

      <div className="alert gr mt">
        <Icon name="info" />
        <span>
          {t("cust.buy.switchLater", { hours: p.cutoffHours })} {t(delivery ? "cust.buy.switchNoteDelivery" : "cust.buy.switchNotePickup")}
        </span>
      </div>

      <div className="sec">{t("cust.buy.summary")}</div>
      <div className="glass" style={{ padding: "12px 16px" }} aria-live="polite">
        <div className="row sm">
          <span>{t("cust.buy.mealsAmount")}</span>
          <span className="sp" />
          <span className="n">{fmtAmount(p.mealsAmount)}</span>
        </div>
        {delivery && chosen && !chosen.outOfRadius ? (
          <div className="row sm" style={{ marginTop: 4 }}>
            <span>
              {t("cust.buy.deliveryPrepaid", { fee: fmtAmount(chosen.feePerDelivery), n: p.mealsCount })} ({t("cust.cart.approxKm", { km: chosen.distanceKm })})
            </span>
            <span className="sp" />
            <span className="n">{fmtAmount(chosen.deliveryAmountPrepaid)}</span>
          </div>
        ) : null}
        <div className="row" style={{ marginTop: 6, paddingTop: 8, borderTop: "1px solid var(--line)" }}>
          <b style={{ fontSize: 19 }}>{t("common.total")}</b>
          <span className="sp" />
          <b style={{ fontSize: 21 }} data-testid="package-total">
            <span className="n">{fmtAmount(total)}</span> <small>{t("common.sar")}</small>
          </b>
        </div>
        <div className="xs muted" style={{ marginTop: 2 }}>
          <Icon name="cal" size={14} /> {p.validUntilText}
        </div>
      </div>

      {problem ? (
        <div className="alert am mt" data-problem={chosen?.outOfRadius ? "out_of_radius" : "validation"}>
          <Icon name="alert" />
          <span>{problem}</span>
        </div>
      ) : null}

      <div className="alert gr mt">
        <Icon name="card" />
        <span>{t("cust.buy.cardOnly")}</span>
      </div>

      <ActionForm action={p.action} texts={p.texts} style={{ marginTop: 12 }}>
        <input type="hidden" name="packageId" value={p.packageId} />
        <input type="hidden" name="fulfillment" value={method} />
        <input type="hidden" name="addressId" value={delivery && addressId ? addressId : ""} />
        <FieldErr name="addressId" />
        <SubmitBtn className="btn g w lg" pendingText={t("common.loading")} disabled={problem !== null}>
          <Icon name="card" /> {t("cust.buy.payBtn", { amount: sar(total) })}
        </SubmitBtn>
      </ActionForm>
    </>
  );
}
