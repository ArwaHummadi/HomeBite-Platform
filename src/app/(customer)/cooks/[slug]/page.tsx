// Kitchen page (D3 03, 1-13 closed kitchen, 1-14 packages, 1-15 ratings, 3-1..3-3): menu with the
// cart steppers (client), packages with "buy" or "open my package", ratings with the distribution.
// The menu is grouped by category; a closed kitchen shows an amber card with its next
// opening time and stays fully browsable, its window opens only on "add now".
// On a wide screen the menu is a grid of cards beside a sticky cart panel; the
// back arrow returns to the home list as it was (search, category, scroll), or to it with the category.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import MenuList from "@/components/customer/MenuList";
import CartPanel from "@/components/customer/CartPanel";
import { DeskOnly } from "@/components/nav/useDesk";
import { activePurchaseOfPackage } from "@/server/services/customer-views";
import { Icon } from "@/components/icons";
import { Avatar, Money, Stars } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { toLatLng, type LatLng } from "@/lib/geo";
import { addDays, fmtDate, fmtHhmm, riyadhDateString } from "@/lib/time";
import { CATEGORIES } from "@/domain/lists";
import { int, windows } from "@/domain/settings";
import { currentCustomer } from "@/server/auth";
import { listAddresses } from "@/server/services/accounts";
import { getCookPage } from "@/server/services/browse";
import { isServiceError } from "@/server/services/errors";
import { getSettings } from "@/server/settings";

type SP = { lat?: string; lng?: string; addr?: string; tab?: string; cat?: string };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: slug };
}

export default async function CookPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const [{ slug }, sp, me, { t, locale }] = await Promise.all([params, searchParams, currentCustomer(), getT(customerMessages)]);
  let pos: LatLng | null = toLatLng(sp.lat, sp.lng);
  let addr = sp.addr ?? null;
  let defaultAddressId: number | undefined;
  if (me) {
    const addresses = await listAddresses(me.id);
    const def = addresses.find((a) => a.isDefault) ?? addresses[0];
    defaultAddressId = addr && /^\d+$/.test(addr) && addresses.some((a) => a.id === Number(addr)) ? Number(addr) : def?.id;
    if (!pos && def) {
      pos = { lat: def.latitude, lng: def.longitude };
      addr = String(def.id);
    }
  }
  let page;
  try {
    page = await getCookPage(slug, me?.id ?? null, pos);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const tab = sp.tab === "packages" || sp.tab === "ratings" ? sp.tab : "menu";
  const q = new URLSearchParams();
  if (pos) {
    q.set("lat", String(pos.lat));
    q.set("lng", String(pos.lng));
    if (addr) q.set("addr", addr);
  }
  // the home list keeps the category the kitchen was opened from
  const backQ = new URLSearchParams(q);
  if (sp.cat && CATEGORIES.some((c) => c.key === sp.cat)) backQ.set("cat", sp.cat);
  const back = backQ.toString() ? `/?${backQ.toString()}` : "/";
  const tabHref = (x: string) => {
    const p = new URLSearchParams(q);
    if (x !== "menu") p.set("tab", x);
    return `/cooks/${slug}${p.toString() ? `?${p.toString()}` : ""}`;
  };
  const [purchases, settings] = await Promise.all([me && page.packages.length ? activePurchaseOfPackage(me.id, page.packages.map((p) => p.id)) : Promise.resolve(new Map()), getSettings()]);

  const dist = page.ratings.reduce<Record<number, number>>((acc, r) => ((acc[r.stars] = (acc[r.stars] ?? 0) + 1), acc), {});
  const shown = page.ratings.length;

  // closed kitchen: "opens today / tomorrow / on Sunday at 4:00 pm", from the working hours
  const today = riyadhDateString();
  const inSentence = (s: string) => (locale === "en" ? s.toLowerCase() : s); // "opens today at …"
  const opens = page.nextOpening
    ? {
        day: page.nextOpening.date === today ? inSentence(t("common.today")) : page.nextOpening.date === addDays(today, 1) ? inSentence(t("common.tomorrow")) : fmtDate(page.nextOpening.date, locale, { weekday: "long" }),
        time: fmtHhmm(page.nextOpening.time, locale),
      }
    : null;
  const closedLines = [opens ? t("cust.closed.textOpens", opens) : t("cust.closed.text")];
  const initialCategory = CATEGORIES.some((c) => c.key === sp.cat) ? sp.cat : undefined;

  return (
    <PhoneShell
      back={back}
      right={
        <Link href={`/chats/${page.id}`} className="btn l sm" data-testid="chat-cook">
          <Icon name="chat" /> {t("cust.cook.chat")}
        </Link>
      }
      hasBar={tab === "menu" && !page.closedTemporarily}
    >
      <div className="glass cook-hero" style={{ padding: 14, background: "linear-gradient(120deg,#C2E2BC,#DDEFA9)", border: 0, borderRadius: 26 }}>
        <div className="row">
          {page.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={page.logoUrl} width={64} height={64} alt="" style={{ width: 64, height: 64 }} /> : <Avatar name={page.kitchenName} size={64} />}
          <div style={{ minWidth: 0 }}>
            <b style={{ fontSize: 25, lineHeight: 1.2, display: "block" }}>{page.kitchenName}</b>
            <div className="sm" style={{ color: "#2C3A2F" }}>
              {page.bio ? `${page.bio} · ` : ""}
              {page.district}، {page.cityName[locale]}
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
          <span className="chip wh">
            <span className="dot8" style={page.openNow ? undefined : { background: "#9AA39C" }} /> {page.openNow ? t("common.openNow") : t("common.closedNow")}
          </span>
          <span className="chip wh">
            <Icon name="star" /> <span className="n">{page.avgRating.toFixed(1)}</span> · {t("cust.cook.ratingsCount", { n: page.ratingCount })}
          </span>
          {page.distanceKm !== null ? (
            <span className="chip wh">
              ≈ <span className="n">{page.distanceKm}</span> {t("common.km")}
            </span>
          ) : null}
          {page.featured ? <span className="chip dk">{t("common.featured")}</span> : null}
        </div>
      </div>

      {page.closedTemporarily ? (
        <>
          {/* suspended kitchen: nothing can be ordered or bought; a package holder still reaches the package */}
          <div className="alert am" style={{ marginTop: 10 }} role="status" data-testid="kitchen-suspended">
            <Icon name="clock" />
            <span>
              <b>{t("cust.suspended.title")}</b>
              <br />
              {t("cust.suspended.text")}
            </span>
          </div>
          {page.packages
            .filter((p) => purchases.get(p.id))
            .map((p) => (
              <Link key={p.id} href={`/packages/${purchases.get(p.id).purchaseId}`} className="btn g w" style={{ marginTop: 10 }}>
                <Icon name="cal" /> {p.name} · {t("cust.cook.openMyPackage", { n: purchases.get(p.id).remainingMeals })}
              </Link>
            ))}
          <Link href={back} className="btn l w" style={{ marginTop: 10 }}>
            {t("cust.suspended.others")}
          </Link>
        </>
      ) : (
      <div className="dk2" style={{ marginTop: 10 }}>
      <div className="dk-main">
      {!page.openNow ? (
        <div className="alert am closed-card" style={{ marginTop: 10 }} role="status" data-testid="closed-card">
          <Icon name="clock" />
          <span>
            <b>{opens ? t("cust.closed.bannerOpens", opens) : t("cust.closed.banner")}</b>
            <br />
            {t("cust.closed.bannerSub")}
          </span>
        </div>
      ) : null}
      {page.withinRadius === false ? (
        <div className="alert am" style={{ marginTop: 10 }}>
          <Icon name="alert" />
          <span>{t("cust.cook.outOfRadius")}</span>
        </div>
      ) : null}

      <div className="seg" style={{ margin: "12px 0 10px" }}>
        <Link href={tabHref("menu")} className={tab === "menu" ? "on" : ""}>
          {t("cust.cook.tabMenu")}
        </Link>
        <Link href={tabHref("packages")} className={tab === "packages" ? "on" : ""}>
          {t("cust.cook.tabPackages")}
        </Link>
        <Link href={tabHref("ratings")} className={tab === "ratings" ? "on" : ""}>
          {t("cust.cook.tabRatings")}
        </Link>
      </div>

      {tab === "menu" ? (
        <MenuList
          cook={{ id: page.id, slug: page.slug, kitchenName: page.kitchenName, openNow: page.openNow, closedLines, laterSlots: page.laterSlots }}
          meals={page.meals.map((m) => ({
            id: m.id,
            name: m.name,
            description: m.description,
            category: m.category,
            price: m.price,
            imageUrl: m.imageUrl,
            prepTimeMinutes: m.prepTimeMinutes,
            allergens: m.allergens,
            allergyMatches: m.allergyMatches,
            weekdays: m.weekdays,
            availableToday: m.availableToday,
            todayWeekdayOk: m.todayWeekdayOk,
            portionsLeftToday: m.portionsLeftToday,
          }))}
          defaultFulfillment={addr === "pickup" ? "pickup" : "delivery"}
          defaultAddressId={defaultAddressId}
          othersHref={back}
          initialCategory={initialCategory}
        />
      ) : null}

      {tab === "packages" ? (
        page.packages.length === 0 ? (
          <div className="empty">{t("cust.cook.noPackages")}</div>
        ) : (
          page.packages.map((p) => {
            const mine = purchases.get(p.id);
            return (
              <div key={p.id} className="glass" style={{ padding: "14px 16px", marginBottom: 10 }} data-package={p.name}>
                <div className="row">
                  <b style={{ fontSize: 18 }}>{p.name}</b>
                  <span className="sp" />
                  {mine ? <span className="chip gr">{t("cust.cook.activePackage")}</span> : null}
                </div>
                {p.description ? (
                  <div className="xs muted" style={{ marginTop: 2 }}>
                    {p.description}
                  </div>
                ) : null}
                <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  {p.meals.map((m) => (
                    <span key={m.mealId} className="chip">
                      {m.name}
                      {m.quantity ? (
                        <>
                          {" "}
                          × <span className="n">{m.quantity}</span>
                        </>
                      ) : null}
                    </span>
                  ))}
                </div>
                <div className="row sm" style={{ marginTop: 10 }}>
                  <span>{t("cust.cook.packageTerms", { meals: p.mealsCount, days: p.validityDays })}</span>
                  <span className="sp" />
                  <b style={{ fontSize: 17 }}>
                    <Money value={p.price} locale={locale} className="" />
                  </b>
                </div>
                {mine ? (
                  <Link href={`/packages/${mine.purchaseId}`} className="btn g w" style={{ marginTop: 10 }}>
                    <Icon name="cal" /> {t("cust.cook.openMyPackage", { n: mine.remainingMeals })}
                  </Link>
                ) : (
                  <Link href={`/packages/buy/${p.id}`} className="btn g w" style={{ marginTop: 10 }}>
                    <Icon name="box" /> {t("cust.cook.buyPackage")}
                  </Link>
                )}
              </div>
            );
          })
        )
      ) : null}

      {tab === "ratings" ? (
        <>
          <div className="glass row" style={{ padding: "12px 16px", gap: 16, alignItems: "center" }}>
            <div className="center">
              <b style={{ fontSize: 40, lineHeight: 1.1 }} className="n">
                {page.avgRating.toFixed(1)}
              </b>
              <div>
                <Stars value={page.avgRating} />
              </div>
              <div className="xs muted">{t("cust.cook.ratingsCount", { n: page.ratingCount })}</div>
            </div>
            <div className="sp">
              {[5, 4, 3, 2, 1].map((s) => (
                <div key={s} className="row xs" style={{ gap: 8, marginTop: 3 }}>
                  <span style={{ width: 28 }} className="n">
                    {s} ★
                  </span>
                  <div className="prog sp" style={{ height: 7 }}>
                    <i style={{ width: `${shown ? Math.round(((dist[s] ?? 0) / shown) * 100) : 0}%` }} />
                  </div>
                  <span style={{ width: 26, textAlign: "left" }} className="n">
                    {dist[s] ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="glass list" style={{ marginTop: 10 }}>
            {page.ratings.length === 0 ? <div className="empty">{t("common.noRatings")}</div> : null}
            {page.ratings.map((r) => (
              <div key={r.id} className="li" style={{ display: "block" }}>
                <div className="row">
                  <b className="sm">{r.customerName}</b>
                  <Stars value={r.stars} />
                  <span className="sp" />
                  <span className="xs muted">{fmtDate(r.createdAt, locale)}</span>
                </div>
                {r.comment ? (
                  <div className="sm" style={{ marginTop: 3 }}>
                    {r.comment}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
      </div>
      <aside className="dk-side sticky">
        <DeskOnly>
          <CartPanel
            cook={{ id: page.id, kitchenName: page.kitchenName, laterSlots: page.laterSlots }}
            portionsLeft={Object.fromEntries(page.meals.map((m) => [m.id, m.portionsLeftToday]))}
            windows={windows(settings)}
            leadHours={int(settings, "package_booking_lead_time_hours")}
            today={today}
            defaultAddressId={defaultAddressId}
          />
        </DeskOnly>
      </aside>
      </div>
      )}
    </PhoneShell>
  );
}
