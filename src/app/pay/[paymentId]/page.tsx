// Payment page (D3 1-19 / 3-6), shared by orders, package purchases and featured ads. The payer
// (customer or cook) must be logged in; the return address always comes from the service, never
// from the URL. Provider "mock" renders the built-in card form, "moyasar" renders Moyasar's form.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import ActionForm from "@/components/auth/ActionForm";
import { formTexts } from "@/components/auth/formState";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import LangSwitch from "@/components/LangSwitch";
import { getT } from "@/i18n/server";
import { fmtAmount } from "@/lib/money";
import { currentCook, currentCustomer, LOGIN_PATH } from "@/server/auth";
import { getPaymentForPayPage } from "@/server/services/payments";
import CardFields from "./CardFields";
import MoyasarForm from "./MoyasarForm";
import { payMessages } from "./messages";
import { payAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(payMessages);
  return { title: t("pay.cardTitle") };
}

export default async function PayPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  const id = Number(paymentId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const p = await getPaymentForPayPage(id);
  if (!p) notFound();

  // Only the payer may open the page (D3 4.1 ownership check).
  const me = p.payer.role === "customer" ? await currentCustomer() : await currentCook();
  if (!me) redirect(`${LOGIN_PATH[p.payer.role]}?next=${encodeURIComponent(`/pay/${id}`)}`);
  if (me.id !== p.payer.id) notFound();
  if (p.method !== "card") redirect(p.returnUrl);

  const { t, locale } = await getT(payMessages);
  const amountText = `${fmtAmount(p.amount)} ${t("common.sar")}`;
  const open = p.status === "pending" && !p.expired;
  // One message per cause; the test-card outcomes exist only while testing tools are on
  const texts = {
    ...formTexts(t),
    invalid_card: t("pay.c.failed"),
    already_paid: t("pay.alreadyPaid"),
    expired: t("pay.cancelled"),
    declined: t("pay.c.declined"),
    insufficient_funds: t("pay.c.insufficient"),
    expired_card: t("pay.c.expiredCard"),
    wrong_cvc: t("pay.c.wrongCvc"),
    card_number: t("pay.c.badNumber"),
    card_name: t("pay.c.badName"),
    card_expiry: t("pay.c.badExpiry"),
    card_cvc: t("pay.c.badCvc"),
  };

  return (
    <PhoneShell>
      <div className="row" style={{ marginBottom: 12 }}>
        <Link className="iconbtn" href={p.returnUrl} aria-label={t("pay.back")}>
          <span style={locale === "en" ? { display: "inline-flex", transform: "scaleX(-1)" } : { display: "inline-flex" }}>
            <Icon name="back" />
          </span>
        </Link>
        <b style={{ fontSize: 23 }}>{t("pay.cardTitle")}</b>
        <span className="sp" />
        <LangSwitch />
      </div>

      <div className="glass" style={{ padding: "16px 18px", textAlign: "center" }}>
        <div className="sm muted">
          {t("pay.amountDue")} · {p.description[locale]}
        </div>
        <div style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.3 }}>
          <span className="n">{fmtAmount(p.amount)}</span> <span style={{ fontSize: 20 }}>{t("common.sar")}</span>
        </div>
      </div>

      {!open ? (
        <div className="mt">
          <div className={`alert ${p.expired ? "am" : "gr"}`}>
            <Icon name={p.expired ? "alert" : "checkc"} />
            <span>{p.expired ? t("pay.cancelled") : t("pay.alreadyPaid")}</span>
          </div>
          <Link className="btn l w mt" href={p.returnUrl}>
            {t("pay.back")}
          </Link>
        </div>
      ) : p.provider === "moyasar" && p.moyasar ? (
        <div className="glass mt" style={{ padding: 16 }}>
          <MoyasarForm config={p.moyasar} />
          <div className="xs muted center mt">
            <Icon name="lock" size={14} /> {t("pay.viaMoyasar")}
          </div>
        </div>
      ) : (
        <>
          <ActionForm action={payAction.bind(null, id)} texts={texts}>
            <CardFields
              labels={{
                title: t("pay.cardDetails"),
                name: t("pay.cardName"),
                number: t("pay.cardNumber"),
                expiry: t("pay.expiry"),
                cvc: t("pay.cvc"),
                brands: { mada: t("pay.brand.mada"), visa: t("pay.brand.visa"), mastercard: t("pay.brand.mastercard") },
              }}
            />
            <div style={{ marginTop: 14 }}>
              <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
                <Icon name="lock" /> {t("pay.c.payNow", { amount: amountText })}
              </SubmitBtn>
            </div>
          </ActionForm>
          <div className="xs muted center" style={{ marginTop: 10 }}>
            <Icon name="lock" size={14} /> {t("pay.secure")}
          </div>
          {/* the test cards (inside the card form) are for development and test only; production keeps the page without them */}
        </>
      )}
    </PhoneShell>
  );
}
