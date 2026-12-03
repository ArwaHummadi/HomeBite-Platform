// Refunds and compensations (D2 I.10 "Process Refund", "Record Wallet Adjustment"):
// pending / all tabs, approve or reject each pending refund, and the three manual forms.
// (E-02): money actions ask for a confirmation that names the party and the amount, a
// refund that failed at the provider can be tried again, failure texts are sentences, and the refund
// form looks an order, package or payment up by its number instead of asking for internal ids.
import type { Metadata } from "next";
import Link from "next/link";
import { RefundChip } from "@/components/admin/OrderDetail";
import ConfirmAction from "@/components/admin/ConfirmAction";
import MoneyConfirm from "@/components/admin/MoneyConfirm";
import PageNotice, { pageParam } from "@/components/admin/PageNotice";
import { refundFailureText, refundReasonText, refundRetryable } from "@/components/admin/refundText";
import { adminTexts } from "@/components/admin/texts";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { ConfirmSubmit, SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import ShowMore from "@/components/ShowMore";
import { Alert, Chip, Empty, Field, Input, Money, Select, Textarea } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtAmount } from "@/lib/money";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { fmtDateTime } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { refunds } from "@/server/services";
import { adminBadges, cookOptions, driverOptions, refundTarget, walletBalances } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import { adjustmentAction, approveRefundAction, createRefundAction, rejectRefundAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.refunds")} · ${t("adm.portal")}` };
}

export default async function RefundsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/refunds");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const tab = pageParam(sp.tab) === "all" ? "all" : "pending";
  const orderIdParam = Number(pageParam(sp.orderId));
  const orderId = Number.isInteger(orderIdParam) && orderIdParam > 0 ? orderIdParam : undefined;
  const limit = readLimit(sp.limit, PAGE_SIZE.adminList);
  // the refund form looks up one order, package or payment by its number and shows what it found
  const findParam = pageParam(sp.find);
  const findKind = findParam === "purchase" || findParam === "payment" ? findParam : "order";
  const findNoParam = Number(pageParam(sp.no) || (findParam ? "" : (orderId ?? "")));
  const findNo = Number.isInteger(findNoParam) && findNoParam > 0 ? findNoParam : null;
  // the approval card of one refund: who bears it, with the limits and a suggested split
  const approveParam = Number(pageParam(sp.approve));
  const approveId = Number.isInteger(approveParam) && approveParam > 0 ? approveParam : null;
  const [loaded, cooks, drivers, badges, balances, target, approving, split] = await Promise.all([
    refunds.listRefunds({ open: tab === "pending" ? true : undefined, orderId, limit: limit + 1 }),
    cookOptions(),
    driverOptions(),
    adminBadges(),
    walletBalances(),
    findNo ? refundTarget(findKind, findNo) : Promise.resolve(null),
    approveId ? refunds.getRefund(approveId) : Promise.resolve(null),
    approveId ? refunds.refundSplitInfo(approveId) : Promise.resolve(null),
  ]);
  const canApprove = approving && split && (approving.status === "pending" || refundRetryable(approving.status, approving.failureReason));
  const hasMore = loaded.length > limit;
  const rows = loaded.slice(0, limit);
  const texts = adminTexts(t, {
    created: t("adm.ref.created"),
    adj_done: t("adm.ref.adjDone"),
    target: t("adm.ref.needTarget"),
  });
  const doneText = (code: string, parts: string[]) => (code === "refund_succeeded" ? t("adm.ref.doneSucceeded", { id: parts[0] ?? "" }) : code === "refund_failed" ? t("adm.ref.doneFailed", { id: parts[0] ?? "", reason: refundFailureText(parts.slice(1).join(":"), t) || "—" }) : null);
  const back = `/admin/refunds?tab=all${orderId ? `&orderId=${orderId}` : ""}`;
  const partyMap = (kind: "cook" | "driver") => Object.fromEntries((kind === "cook" ? cooks : drivers).map((x) => [`${kind}:${x.id}`, { name: x.name, balance: (kind === "cook" ? balances.cooks : balances.drivers)[x.id] ?? 0 }]));
  const parties = { ...partyMap("cook"), ...partyMap("driver") };
  const partySelect = (name: string) => (
    <Select name={name} required defaultValue="">
      <option value="" disabled>
        {t("adm.choose")}
      </option>
      <optgroup label={t("adm.ref.cooksGroup")}>
        {cooks.map((c) => (
          <option key={`c${c.id}`} value={`cook:${c.id}`}>
            {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label={t("adm.ref.driversGroup")}>
        {drivers.map((d) => (
          <option key={`d${d.id}`} value={`driver:${d.id}`}>
            {d.name}
          </option>
        ))}
      </optgroup>
    </Select>
  );
  // approving opens the card below, where the administrator chooses who bears the refund
  const approveForm = (r: (typeof rows)[number], retry: boolean) => (
    <Link className={retry ? "btn l sm" : "btn g sm"} href={`/admin/refunds?tab=${tab}${orderId ? `&orderId=${orderId}` : ""}&approve=${r.id}#approve`}>
      <Icon name={retry ? "refund" : "check"} /> {t(retry ? "adm.ref.retry" : "adm.ref.approve")}
    </Link>
  );
  const targetText = (r: { orderId: number | null; purchaseId: number | null; paymentId: number; dayFee: boolean; ad: boolean }) =>
    r.ad ? t("adm.ref.targetAd") : r.dayFee && r.orderId ? t("adm.ref.targetDayFee", { id: r.orderId }) : r.orderId ? t("common.orderNo", { id: r.orderId }) : r.purchaseId ? t("adm.ref.purchase", { id: r.purchaseId }) : t("adm.ref.paymentNo", { id: r.paymentId });

  return (
    <AdminShell admin={admin} title={t("adm.nav.refunds")} intro={t("adm.ref.intro")} badges={badges}>
      <PageNotice done={pageParam(sp.done)} error={pageParam(sp.error)} texts={texts} doneText={doneText} />
      <div className="row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        <div className="seg" style={{ width: 280 }}>
          <Link className={tab === "pending" ? "on" : ""} href={`/admin/refunds?tab=pending${orderId ? `&orderId=${orderId}` : ""}`}>
            {t("adm.ref.tabPending")}
            {badges.refunds ? ` · ${badges.refunds}` : ""}
          </Link>
          <Link className={tab === "all" ? "on" : ""} href={`/admin/refunds?tab=all${orderId ? `&orderId=${orderId}` : ""}`}>
            {t("adm.ref.tabAll")}
          </Link>
        </div>
        {orderId ? (
          <Chip tone="bl">
            {t("common.orderNo", { id: orderId })}{" "}
            <Link href={`/admin/refunds?tab=${tab}`} aria-label={t("adm.clear")}>
              <Icon name="x" />
            </Link>
          </Chip>
        ) : null}
      </div>

      <div className="glass" style={{ padding: "14px 18px" }}>
        {rows.length === 0 ? (
          <Empty icon="refund">{t("adm.ref.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("adm.ref.refund")}</th>
                  <th>{t("adm.ref.payment")}</th>
                  <th>{t("adm.ref.payer")}</th>
                  <th>{t("adm.ref.target")}</th>
                  <th>{t("common.amount")}</th>
                  <th>{t("common.reason")}</th>
                  <th>{t("adm.ref.requested")}</th>
                  <th>{t("common.status")}</th>
                  <th className="r">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-refund={r.id}>
                    <td>
                      <b className="n">#{r.id}</b>
                    </td>
                    <td>
                      <span className="n">#{r.paymentId}</span>
                      <div className="sm muted">
                        {t(r.payment.method === "card" ? "common.card" : "common.cash")}
                        {r.payment.cardLast4 ? <span className="n"> •••• {r.payment.cardLast4}</span> : null} · <Money value={r.payment.amount} locale={locale} className="" />
                      </div>
                    </td>
                    <td>
                      {r.payer.name}
                      <div className="sm muted">{t(`adm.kind.${r.payer.role}`)}</div>
                    </td>
                    <td>
                      {r.orderId ? (
                        <Link className="link n" href={`/admin/orders/${r.orderId}`}>
                          {targetText(r)}
                        </Link>
                      ) : (
                        targetText(r)
                      )}
                      {r.orderItemId ? <div className="sm muted">{t("adm.ref.item", { id: r.orderItemId })}</div> : null}
                    </td>
                    <td>
                      <Money value={r.amount} locale={locale} />
                      {r.status === "succeeded" ? (
                        <div className="sm muted" data-testid="refund-source">
                          {r.chargedToCook > 0 ? `${t("adm.ref.srcCook")} ${fmtAmount(r.chargedToCook)} · ` : ""}
                          {r.chargedToDriver > 0 ? `${t("adm.ref.srcDriver")} ${fmtAmount(r.chargedToDriver)} · ` : ""}
                          {t("adm.ref.srcPlatform")} {fmtAmount(Math.max(0, r.amount - r.chargedToCook - r.chargedToDriver))}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ maxWidth: 260 }}>{refundReasonText(r.reason, t)}</td>
                    <td className="sm muted">{fmtDateTime(r.requestedAt, locale)}</td>
                    <td>
                      <RefundChip status={r.status} t={t} />
                      {r.failureReason ? <div className="sm muted">{refundFailureText(r.failureReason, t)}</div> : null}
                      {r.gatewayReference && r.status === "succeeded" ? r.gatewayReference.startsWith("cash") ? <div className="sm muted">{t(`adm.ref.cashBy.${r.gatewayReference.split(":")[1] ?? "platform"}`)}</div> : <div className="sm muted n">{r.gatewayReference}</div> : null}
                    </td>
                    <td className="r">
                      {r.status === "pending" ? (
                        <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                          <ConfirmAction action={rejectRefundAction} texts={texts} hidden={{ refundId: r.id }} label={t("adm.ref.reject")} confirmLabel={t("adm.ref.rejectConfirm")} title={t("adm.ref.rejectTitle")} message={t("adm.ref.rejectMsg")} reason={{ name: "reason", label: t("common.reason") }} />
                          {approveForm(r, false)}
                        </div>
                      ) : refundRetryable(r.status, r.failureReason) ? (
                        <div className="row" style={{ justifyContent: "flex-end" }}>
                          {approveForm(r, true)}
                        </div>
                      ) : r.processedAt ? (
                        <span className="sm muted">{fmtDateTime(r.processedAt, locale)}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ShowMore shown={rows.length} hasMore={hasMore} pageSize={PAGE_SIZE.adminList} limit={limit} params={{ tab, orderId: orderId ? String(orderId) : undefined }} />
      </div>

      {approveId ? (
        <div className="glass" id="approve" style={{ padding: "16px 18px", marginTop: 16 }} data-testid="approve-card">
          <div className="card-h">
            <b>{t("adm.ref.approveCard", { id: approveId })}</b>
            <span className="sp" />
            <Link className="btn l sm" href={`/admin/refunds?tab=${tab}${orderId ? `&orderId=${orderId}` : ""}`}>
              {t("common.cancel")}
            </Link>
          </div>
          {!canApprove || !approving || !split ? (
            <Alert tone="am" icon="alert">
              {t("adm.ref.approveGone")}
            </Alert>
          ) : (
            <form action={approveRefundAction}>
              <input type="hidden" name="refundId" value={approving.id} />
              <input type="hidden" name="back" value={back} />
              <p style={{ margin: "0 0 10px" }}>
                {t("adm.ref.approveLine", { amount: fmtAmount(approving.amount), name: approving.payer.name || "—" })} · {targetText(approving)} · {refundReasonText(approving.reason, t)}
              </p>
              <div className="sec">{t("adm.ref.whoBears")}</div>
              <p className="sm muted" style={{ margin: "0 0 10px" }}>
                {t("adm.ref.whoBearsNote")}
              </p>
              <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
                {split.cook ? (
                  <Field label={`${t("adm.ref.fromCook", { name: split.cook.name })} (${t("common.sar")})`} hint={t("adm.ref.shareHint", { max: fmtAmount(split.cook.max), credited: fmtAmount(split.cook.credited) })}>
                    <Input name="cook" type="number" step="0.01" min="0" max={fmtAmount(split.cook.max)} inputMode="decimal" ltr defaultValue={fmtAmount(split.cook.suggested)} />
                  </Field>
                ) : null}
                {split.driver ? (
                  <Field label={`${t("adm.ref.fromDriver", { name: split.driver.name })} (${t("common.sar")})`} hint={t("adm.ref.shareHint", { max: fmtAmount(split.driver.max), credited: fmtAmount(split.driver.credited) })}>
                    <Input name="driver" type="number" step="0.01" min="0" max={fmtAmount(split.driver.max)} inputMode="decimal" ltr defaultValue={fmtAmount(split.driver.suggested)} />
                  </Field>
                ) : null}
                <Field label={`${t("adm.ref.fromPlatform")} (${t("common.sar")})`} hint={t("adm.ref.platformHint")}>
                  <Input name="platformShown" ltr readOnly disabled defaultValue={fmtAmount(split.platformSuggested)} />
                </Field>
              </div>
              {!split.cook && !split.driver ? <p className="sm muted">{t("adm.ref.noParty")}</p> : null}
              {split.cash ? (
                <Field label={t("adm.ref.cashByLabel")} hint={t("adm.ref.cashNote")}>
                  <Select name="cashBy" defaultValue="platform">
                    <option value="platform">{t("adm.ref.cashBy.platform")}</option>
                    {split.cook ? <option value="cook">{t("adm.ref.cashBy.cook")}</option> : null}
                    {split.driver ? <option value="driver">{t("adm.ref.cashBy.driver")}</option> : null}
                  </Select>
                </Field>
              ) : null}
              {split.purchase?.canCancel ? (
                <label className="row" style={{ gap: 8, margin: "6px 0 12px" }}>
                  <input type="checkbox" name="cancelPackage" value="1" />
                  <span>{t("adm.ref.cancelPackage")}</span>
                </label>
              ) : null}
              <ConfirmSubmit
                label={
                  <>
                    <Icon name="check" /> {t("adm.ref.approve")}
                  </>
                }
                confirmLabel={t("adm.ref.approveConfirm")}
                cancelLabel={t("common.cancel")}
                title={t("adm.ref.approveTitle")}
                message={t("adm.ref.approveMsg", { amount: fmtAmount(approving.amount), name: approving.payer.name || "—", id: approving.id })}
                className="btn g"
                confirmClassName="btn g w"
              />
            </form>
          )}
        </div>
      ) : null}

      <div className="sec" style={{ marginTop: 20 }}>
        {t("adm.ref.forms")}
      </div>
      <div className="row" style={{ gap: 16, alignItems: "stretch", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1 1 320px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.ref.createTitle")}</b>
          </div>
          <p className="sm muted" style={{ margin: "0 0 10px" }}>
            {t("adm.ref.createIntro")}
          </p>
          <form method="get" className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <input type="hidden" name="tab" value={tab} />
            <Field label={t("adm.ref.findKind")}>
              <Select name="find" defaultValue={findKind}>
                <option value="order">{t("adm.ref.findOrder")}</option>
                <option value="purchase">{t("adm.ref.findPurchase")}</option>
                <option value="payment">{t("adm.ref.findPayment")}</option>
              </Select>
            </Field>
            <Field label={t("adm.ref.findNo")}>
              <Input name="no" type="number" min={1} step={1} inputMode="numeric" ltr defaultValue={findNo ?? ""} required />
            </Field>
            <button type="submit" className="btn l sm" style={{ marginBottom: 12 }}>
              {t("adm.ref.find")}
            </button>
          </form>
          {findNo && !target ? (
            <Alert tone="am" icon="alert">
              {t("adm.ref.findNone")}
            </Alert>
          ) : null}
          {target ? (
            <ActionForm action={createRefundAction} texts={texts} resetOnSuccess>
              <input type="hidden" name="paymentId" value={target.paymentId} />
              <div className="glass" style={{ padding: "10px 14px", marginBottom: 10 }} data-testid="refund-target">
                <b>{target.payerName || "—"}</b>
                <div className="sm muted">
                  {t(target.kind === "order" ? "adm.ref.findOrder" : target.kind === "purchase" ? "adm.ref.findPurchase" : "adm.ref.findPayment")} <span className="n">#{target.number}</span> · {t(target.method === "card" ? "common.card" : "common.cash")} · <Money value={target.amount} locale={locale} className="" />
                </div>
                <div className="sm">{t("adm.ref.remaining", { amount: fmtAmount(target.remaining) })}</div>
                {target.packageHint ? (
                  <div className="sm" data-testid="package-hint">
                    {t("adm.ref.packageHint", { meals: fmtAmount(target.packageHint.mealsAmount), consumed: fmtAmount(target.packageHint.consumedValue), delivery: fmtAmount(target.packageHint.unusedDelivery), suggested: fmtAmount(target.packageHint.suggested) })}
                  </div>
                ) : null}
                {target.running ? <div className="sm" style={{ color: "var(--red)" }}>{t("adm.ref.runningNote")}</div> : null}
              </div>
              <Field label={`${t("common.amount")} (${t("common.sar")})`}>
                <Input name="amount" type="number" step="0.01" min="0.01" max={fmtAmount(target.remaining)} inputMode="decimal" ltr required defaultValue={fmtAmount(target.packageHint ? target.packageHint.suggested : target.remaining)} />
                <FieldErr name="amount" />
              </Field>
              {target.items.length ? (
                <Field label={t("adm.ref.itemPick")}>
                  <Select name="orderItemId" defaultValue="">
                    <option value="">{t("adm.ref.itemWhole")}</option>
                    {target.items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.label} · {fmtAmount(i.remaining)} {t("common.sar")}
                      </option>
                    ))}
                  </Select>
                  <FieldErr name="orderItemId" />
                </Field>
              ) : null}
              <Field label={t("common.reason")}>
                <Textarea name="reason" required rows={2} maxLength={500} />
                <FieldErr name="reason" />
              </Field>
              <SubmitBtn className="btn" pendingText={t("common.loading")} disabled={target.status === "pending" || target.status === "failed" || target.remaining <= 0 || target.running}>
                <Icon name="refund" /> {t("adm.ref.createTitle")}
              </SubmitBtn>
            </ActionForm>
          ) : null}
        </div>
        <div className="glass" style={{ flex: "1 1 280px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.ref.adjTitle")}</b>
          </div>
          <p className="sm muted" style={{ margin: "0 0 10px" }}>
            {t("adm.ref.adjIntro")}
          </p>
          <ActionForm action={adjustmentAction} texts={texts} resetOnSuccess>
            <Field label={t("adm.ref.party")}>
              {partySelect("target")}
              <FieldErr name="target" />
            </Field>
            <Field label={t("adm.ref.signedAmount")} hint={`${t("common.approx")} +25.00 / -25.00`}>
              <Input name="amount" type="number" step="0.01" max="999999" min="-999999" inputMode="decimal" ltr required placeholder={fmtAmount(0)} />
              <FieldErr name="amount" />
            </Field>
            <Field label={t("common.description")}>
              <Input name="description" required maxLength={300} />
              <FieldErr name="description" />
            </Field>
            <MoneyConfirm label={t("adm.ref.adjTitle")} confirmLabel={t("adm.ref.adjConfirm")} cancelLabel={t("common.cancel")} title={t("adm.ref.adjSheetTitle")} message={t("adm.ref.adjSheetMsg")} negativeMessage={t("adm.ref.negativeMsg")} parties={parties} partyField="target" mode="adjust" />
          </ActionForm>
        </div>
      </div>
    </AdminShell>
  );
}
