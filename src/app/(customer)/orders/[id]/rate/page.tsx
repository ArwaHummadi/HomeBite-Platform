// Rate a delivered order (D3 4-8 form, 4-9 thank-you view; D2 I.9, rule 25): stars and a comment
// for the cook and, when a driver delivered it, for the driver. Each party is rated once.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { customerFormTexts } from "@/components/customer/errors";
import StarsInput from "@/components/customer/StarsInput";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Avatar, Stars } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtDate } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { orderRatings } from "@/server/services/customer-views";
import { isServiceError } from "@/server/services/errors";
import { getOrderForCustomer, type CustomerOrderDetail } from "@/server/services/orders";
import { rateAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.rate.title") };
}

export default async function RatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const me = await requireCustomer(`/orders/${orderId}/rate`);
  const { t, locale } = await getT(customerMessages);
  let o: CustomerOrderDetail;
  try {
    o = await getOrderForCustomer(me.id, orderId);
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  const given = await orderRatings(me.id, orderId);
  const hasDriver = o.driver !== null;
  const allRated = given.cook !== null && (!hasDriver || given.driver !== null);
  const logo = o.cook.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={o.cook.logoUrl} width={48} height={48} alt="" style={{ width: 48, height: 48, borderRadius: 14 }} /> : <Avatar name={o.cook.kitchenName} size={48} />;

  // ---------------------------------------------------------------- 4-9: thank you
  if (sp.done || allRated) {
    return (
      <PhoneShell>
        <div style={{ paddingTop: 24 }} data-testid="rated">
          <div className="okicon">
            <Icon name="check" />
          </div>
          <h1 className="center" style={{ fontSize: 28, margin: "14px 0 2px" }}>
            {t("cust.rate.doneTitle")}
          </h1>
          <p className="muted center" style={{ margin: "0 0 14px" }}>
            {t("cust.rate.orderLine", { id: o.id, cook: o.cook.kitchenName })}
          </p>
          <div className="glass list">
            {given.cook ? (
              <div className="li">
                <span className="sp">{o.cook.kitchenName}</span>
                <Stars value={given.cook.stars} />
              </div>
            ) : null}
            {given.driver && o.driver ? (
              <div className="li">
                <span className="sp">{t("cust.rate.driverLine", { name: o.driver.fullName })}</span>
                <Stars value={given.driver.stars} />
              </div>
            ) : null}
          </div>
          {!allRated ? (
            <Link href={`/orders/${o.id}/rate`} className="btn l w lg" style={{ marginTop: 14 }}>
              <Icon name="star" /> {hasDriver && !given.driver ? t("cust.rate.rateDriver") : t("cust.rate.rateCook")}
            </Link>
          ) : null}
          <Link href="/" className="btn w lg" style={{ marginTop: allRated ? 14 : 8 }}>
            {t("cust.orders.backHome")}
          </Link>
        </div>
      </PhoneShell>
    );
  }

  const title = (
    <span style={{ display: "block", minWidth: 0 }}>
      <span style={{ display: "block", fontSize: 23, lineHeight: 1.2 }}>{t("cust.rate.title")}</span>
      <span className="xs muted" style={{ fontWeight: 400 }}>
        <span className="n">#{o.id}</span> · {fmtDate(o.deliveredAt ?? o.placedAt, locale)}
      </span>
    </span>
  );

  // ---------------------------------------------------------------- not delivered yet
  if (!o.canRate) {
    return (
      <PhoneShell back={`/orders/${o.id}`} title={title} desk="mid">
        <div className="alert ye" style={{ marginTop: 8 }}>
          <Icon name="info" />
          <span>{t("cust.rate.notDelivered")}</span>
        </div>
        <Link href={`/orders/${o.id}`} className="btn l w lg" style={{ marginTop: 12 }}>
          {t("common.details")}
        </Link>
      </PhoneShell>
    );
  }

  // ---------------------------------------------------------------- 4-8: the form
  const texts = { ...customerFormTexts(t), required: t("cust.rate.pickStars") };
  return (
    <PhoneShell back={`/orders/${o.id}`} title={title} desk="mid">
      <ActionForm action={rateAction.bind(null, o.id)} texts={texts}>
        <div className="glass" style={{ padding: "14px 16px", marginTop: 8 }} data-testid="rate-cook">
          <div className="row">
            {logo}
            <div className="sp">
              <b style={{ fontSize: 17 }}>{o.cook.kitchenName}</b>
              <div className="xs muted">{given.cook ? t("cust.rate.alreadyRated") : t("cust.rate.rateCook")}</div>
            </div>
          </div>
          {given.cook ? (
            <div className="center" style={{ margin: "12px 0 4px" }}>
              <Stars value={given.cook.stars} size="lg" />
            </div>
          ) : (
            <>
              <StarsInput name="cookStars" />
              <FieldErr name="cookStars" />
              <div className="field" style={{ margin: 0 }}>
                <textarea className="in" name="cookComment" rows={2} maxLength={500} placeholder={t("cust.rate.cookHint")} aria-label={t("cust.rate.cookHint")} style={{ minHeight: 64 }} />
              </div>
            </>
          )}
        </div>

        {o.driver ? (
          <div className="glass" style={{ padding: "14px 16px", marginTop: 10 }} data-testid="rate-driver">
            <div className="row">
              <Avatar name={o.driver.fullName} size={48} />
              <div className="sp">
                <b style={{ fontSize: 17 }}>{o.driver.fullName}</b>
                <div className="xs muted">{given.driver ? t("cust.rate.alreadyRated") : t("cust.rate.rateDriver")}</div>
              </div>
            </div>
            {given.driver ? (
              <div className="center" style={{ margin: "12px 0 4px" }}>
                <Stars value={given.driver.stars} size="lg" />
              </div>
            ) : (
              <>
                <StarsInput name="driverStars" />
                <FieldErr name="driverStars" />
                <div className="field" style={{ margin: 0 }}>
                  <textarea className="in" name="driverComment" rows={2} maxLength={500} placeholder={t("cust.rate.driverHint")} aria-label={t("cust.rate.driverHint")} style={{ minHeight: 64 }} />
                </div>
              </>
            )}
          </div>
        ) : null}

        <div style={{ marginTop: 14 }}>
          <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
            {t("cust.rate.submit")}
          </SubmitBtn>
        </div>
      </ActionForm>
    </PhoneShell>
  );
}
