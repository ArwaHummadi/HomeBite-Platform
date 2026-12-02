// Home and browse (D3 01, 02, 1-10..1-13; D2 I.5 steps 1-2). The browsing
// position comes from the URL (?lat&lng&addr) so the server renders the list; a visitor without a
// position sees the landing card (01) and chooses "locate me" or coordinates.
// On a wide screen the position picker moves into the top bar, the bar's search
// replaces the page's, and the kitchens form a grid of cards (3 columns, 2 below 1280 px). The cart
// strip shows on the phone home page when the cart has meals.
import type { Metadata } from "next";
import { displayName } from "@/domain/names";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import AddressPicker from "@/components/customer/AddressPicker";
import HomeCartBar from "@/components/customer/HomeCartBar";
import NavSlot from "@/components/nav/NavSlot";
import { hasUnreadNotifications, initials, tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Avatar, Empty } from "@/components/ui";
import LangSwitch from "@/components/LangSwitch";
import { CATEGORIES } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { toLatLng, type LatLng } from "@/lib/geo";
import { currentCustomer } from "@/server/auth";
import { listAddresses } from "@/server/services/accounts";
import { listCooks, type CookCard } from "@/server/services/browse";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.tab.home") };
}

type SP = { lat?: string; lng?: string; addr?: string; q?: string; cat?: string; sort?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [me, { t, locale }] = await Promise.all([currentCustomer(), getT(customerMessages)]);
  const addresses = me ? await listAddresses(me.id) : [];

  // Position: URL first; a logged-in customer without one starts from the default address.
  let pos: LatLng | null = toLatLng(sp.lat, sp.lng);
  const hasParams = pos !== null;
  let addr = sp.addr ?? null;
  if (!pos && me) {
    const def = addresses.find((a) => a.isDefault) ?? addresses[0];
    if (def) {
      pos = { lat: def.latitude, lng: def.longitude };
      addr = String(def.id);
    }
  }
  const chosen = addr && /^\d+$/.test(addr) ? addresses.find((a) => a.id === Number(addr)) : undefined;
  const label = addr === "pickup" ? t("common.pickup") : chosen ? chosen.label : t("cust.home.myLocation");
  const current = pos ? { lat: pos.lat, lng: pos.lng, addr: addr ?? "me", label } : null;

  const q = (sp.q ?? "").trim();
  const cat = CATEGORIES.some((c) => c.key === sp.cat) ? sp.cat! : "";
  const sort: "nearest" | "rating" = sp.sort === "rating" ? "rating" : "nearest";
  const cooks = pos ? await listCooks({ lat: pos.lat, lng: pos.lng, query: q || undefined, category: cat || undefined, sort }) : [];
  const [tabs, unread] = await Promise.all([tabsFor(t, me?.id ?? null), hasUnreadNotifications(me?.id ?? null)]);

  const base: Record<string, string> = {};
  if (pos) {
    base.lat = String(pos.lat);
    base.lng = String(pos.lng);
    if (addr) base.addr = addr;
  }
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams(base);
    if (q) p.set("q", q);
    if (cat) p.set("cat", cat);
    if (sort !== "nearest") p.set("sort", sort);
    for (const [k, v] of Object.entries(extra)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const s = p.toString();
    return s ? `/?${s}` : "/";
  };
  // the kitchen opens at the chosen category's section
  const cookHref = (c: CookCard) => {
    const p = new URLSearchParams(base);
    if (cat && c.categories.includes(cat)) p.set("cat", cat);
    const s = p.toString();
    return `/cooks/${c.slug}${s ? `?${s}` : ""}`;
  };

  const pickerAddresses = addresses.map((a) => ({ id: a.id, label: a.label, district: a.district, streetDetails: a.streetDetails, lat: a.latitude, lng: a.longitude }));
  const right = me ? (
    <>
      <Link href="/notifications" className="iconbtn" aria-label={t("common.notifications")}>
        <Icon name="bell" />
        {unread ? <i className="dot" /> : null}
      </Link>
      <Link href="/account" aria-label={t("common.account")} style={{ textDecoration: "none" }}>
        <Avatar name={displayName(me)} size={42} />
      </Link>
    </>
  ) : (
    <>
      <LangSwitch />
      <Link href="/login" className="btn l sm">
        {t("cust.auth.enter")}
      </Link>
    </>
  );

  // ---------------------------------------------------------------- landing (no position yet)
  if (!pos) {
    return (
      <PhoneShell tabs={tabs}>
        <div className="dk-center">
        <div className="row ph-only" style={{ marginBottom: 12 }}>
          <img src="/img/brand/homebite-logo-charcoal.png" style={{ height: 32 }} alt="" />
          <b style={{ fontSize: 20 }}>{t("app.name")}</b>
          <span className="sp" />
          {right}
        </div>
        <h1 style={{ fontSize: 40, lineHeight: 1.18, margin: "10px 0 8px", letterSpacing: "-.01em" }}>{t("cust.home.heroTitle")}</h1>
        <p className="muted" style={{ fontSize: 16, margin: "0 0 14px" }}>
          {t("cust.home.heroText")}
        </p>
        <AddressPicker addresses={pickerAddresses} current={null} hasParams={hasParams} loggedIn={!!me} variant="card" />
        <div className="glass row" style={{ marginTop: 14, padding: "14px 16px", background: "linear-gradient(120deg,#B9DEB4,#D6EC9F)", border: 0 }}>
          <div>
            <b style={{ fontSize: 16.5 }}>{t("cust.home.joinTitle")}</b>
            <div className="sm" style={{ color: "#2C3A2F" }}>
              {t("cust.home.joinText")}
            </div>
          </div>
          <span className="sp" />
          <div className="stack" style={{ gap: 6 }}>
            <Link href="/cook/register" className="btn l sm">
              {t("cust.home.joinCook")}
            </Link>
            <Link href="/driver/register" className="btn l sm">
              {t("cust.home.joinDriver")}
            </Link>
          </div>
        </div>
        </div>
        <HomeCartBar />
      </PhoneShell>
    );
  }

  // ---------------------------------------------------------------- browse list
  const featured = cooks.filter((c) => c.featured);
  const rest = cooks.filter((c) => !c.featured);
  const mealsText = (c: CookCard) => c.mealNames.join(locale === "ar" ? "، " : ", ");
  const openChip = (c: CookCard) => (c.openNow ? <span className="chip gr">{t("common.openNow")}</span> : <span className="chip">{t("cust.home.closedOrderLater")}</span>);

  return (
    <PhoneShell tabs={tabs}>
      {/* on a wide screen the picker moves into the top bar (NavSlot), which also has the bell and the account */}
      <div className="row ph-only" style={{ marginBottom: 12 }}>
        <NavSlot>
          <AddressPicker addresses={pickerAddresses} current={current} hasParams={hasParams} loggedIn={!!me} />
        </NavSlot>
        <span className="sp" />
        {right}
      </div>

      <form method="get" action="/" className="glass row ph-only" style={{ padding: "6px 8px 6px 14px", borderRadius: 16, gap: 8 }} role="search">
        {Object.entries(base).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {cat ? <input type="hidden" name="cat" value={cat} /> : null}
        {sort !== "nearest" ? <input type="hidden" name="sort" value={sort} /> : null}
        <Icon name="search" />
        <input name="q" defaultValue={q} placeholder={t("cust.home.searchPlaceholder")} aria-label={t("common.search")} style={{ flex: 1, border: 0, background: "transparent", font: "inherit", fontSize: 15, outline: "none", minWidth: 0 }} />
        {q ? (
          <Link href={href({ q: undefined })} className="iconbtn" style={{ width: 36, height: 36 }} aria-label={t("common.close")}>
            <Icon name="x" />
          </Link>
        ) : null}
        <button type="submit" className="btn g sm">
          {t("common.search")}
        </button>
      </form>

      <div className="row" style={{ gap: 8, margin: "12px 2px 2px" }}>
        <span className="xs muted">{t("cust.home.sort")}</span>
        <Link href={href({ sort: undefined })} className={`chip ${sort === "nearest" ? "dk" : "wh"}`} style={{ padding: "5px 14px", fontSize: 14, border: sort === "nearest" ? 0 : "1px solid var(--line)", textDecoration: "none" }}>
          {t("cust.home.sortNearest")}
        </Link>
        <Link href={href({ sort: "rating" })} className={`chip ${sort === "rating" ? "dk" : "wh"}`} style={{ padding: "5px 14px", fontSize: 14, border: sort === "rating" ? 0 : "1px solid var(--line)", textDecoration: "none" }}>
          {t("cust.home.sortRating")}
        </Link>
      </div>

      <div className="row hscroll" style={{ gap: 6, margin: "10px 0 2px", paddingBottom: 4 }}>
        <Link href={href({ cat: undefined })} className={`pill ${cat ? "" : "on"}`.trim()}>
          {t("common.all")}
        </Link>
        {CATEGORIES.map((c) => (
          <Link key={c.key} href={href({ cat: c.key })} className={`pill ${cat === c.key ? "on" : ""}`.trim()} style={{ whiteSpace: "nowrap" }}>
            {c[locale]}
          </Link>
        ))}
      </div>

      {cooks.length === 0 ? (
        <Empty icon="cooks">
          <div>{q || cat ? t("cust.home.noMatch") : t("cust.home.noneInRadius")}</div>
          <div className="xs" style={{ marginTop: 6 }}>
            {t("cust.home.noneHint")}
          </div>
        </Empty>
      ) : null}

      {featured.length ? <div className="sec">{t("common.featured")}</div> : null}
      <div className="dk-grid c3">
      {featured.map((c) => (
        <Link key={c.id} href={cookHref(c)} className="glass row" style={{ padding: 10, borderRadius: 22, background: "linear-gradient(120deg,#C2E2BC,#DDEFA9)", border: 0, marginBottom: 10, textDecoration: "none" }} data-cook={c.slug}>
          {c.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={c.logoUrl} width={62} height={62} alt="" style={{ width: 62, height: 62 }} /> : <Avatar name={c.kitchenName} size={62} />}
          <div className="sp" style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 6 }}>
              <b style={{ fontSize: 17 }}>{c.kitchenName}</b>
              <span className="chip dk">{t("common.featured")}</span>
            </div>
            <div className="xs" style={{ color: "#2C3A2F" }}>
              {mealsText(c)}
            </div>
            <div className="row" style={{ gap: 5, marginTop: 5, flexWrap: "wrap" }}>
              <span className="chip wh">
                ≈ <span className="n">{c.distanceKm}</span> {t("common.km")}
              </span>
              <span className="chip wh">
                <Icon name="star" /> <span className="n">{c.avgRating.toFixed(1)}</span>
              </span>
              {c.openNow ? <span className="chip wh">{t("common.openNow")}</span> : <span className="chip wh">{t("common.closedNow")}</span>}
            </div>
          </div>
        </Link>
      ))}
      </div>

      {rest.length ? <div className="sec">{sort === "rating" ? t("cust.home.topRated") : t("cust.home.nearest")}</div> : null}
      {rest.length ? (
        <div className="glass list dk-cards c3">
          {rest.map((c) => (
            <Link key={c.id} href={cookHref(c)} className="li" style={{ textDecoration: "none" }} data-cook={c.slug}>
              {c.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={c.logoUrl} width={50} height={50} alt="" style={{ width: 50, height: 50, borderRadius: 14 }} /> : <Avatar name={c.kitchenName} size={50} />}
              <div className="sp" style={{ minWidth: 0 }}>
                <b>{c.kitchenName}</b>
                <div className="xs muted">
                  ≈ <span className="n">{c.distanceKm}</span> {t("common.km")} · {mealsText(c)}
                </div>
                <span style={{ display: "inline-block", marginTop: 3 }}>{openChip(c)}</span>
              </div>
              <span className="sm" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                <Icon name="star" size={14} /> <span className="n">{c.avgRating.toFixed(1)}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      {!me ? (
        <div className="glass row" style={{ marginTop: 14, padding: "12px 16px" }}>
          <div className="sm">{t("cust.home.loginHint")}</div>
          <span className="sp" />
          <Link href="/login" className="btn l sm">
            {t("common.login")}
          </Link>
        </div>
      ) : null}
      {me && initials(displayName(me)) ? null : null}
      <HomeCartBar />
    </PhoneShell>
  );
}
