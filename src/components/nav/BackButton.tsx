"use client";
// Back arrow of the phone shell and the trail it reads.
//
// NavTrail (mounted once in the customer and driver layouts) writes the addresses visited in this tab
// to sessionStorage. BackButton then steps back in the browser history when the previous page is a
// page of the same portal worth seeing again, so the kitchen keeps its search, filter and scroll
// position; otherwise it opens the fixed parent page given by the page ("fallback"). The rules are
// pure functions in src/lib/back-nav.ts.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, type MouseEvent } from "react";
import { Icon } from "@/components/icons";
import { locQuery, readLoc, useCart } from "@/components/customer/cart";
import { useT } from "@/i18n/client";
import { backTarget, nextTrail, type NavKind } from "@/lib/back-nav";

const TRAIL_KEY = "hb_trail";

let popped = false;
let replacing = false;

function readTrail(): string[] {
  try {
    const raw = sessionStorage.getItem(TRAIL_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeTrail(trail: string[]): void {
  try {
    sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail));
  } catch {
    /* private mode: the arrow then always uses the fallback */
  }
}

function hereUrl(): string {
  return window.location.pathname + window.location.search;
}

/** Records every page change of this tab (push, Back/Forward, or the arrow's own replacement). */
export function NavTrail() {
  const path = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    const onPop = () => {
      popped = true;
    };
    window.addEventListener("popstate", onPop);
    // a full page load reached with the browser's Back or Forward button counts as a history step
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === "back_forward") popped = true;
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const how: NavKind = popped ? "pop" : replacing ? "replace" : "push";
    popped = false;
    replacing = false;
    writeTrail(nextTrail(readTrail(), hereUrl(), how));
  }, [path, search]);
  return null;
}

/**
 * The round back arrow of the top bar. `fallback` is the parent page; with `cartCook` the parent is
 * the kitchen of the cart (at the saved browsing position) when the cart has meals.
 */
export default function BackButton({ fallback, cartCook = false }: { fallback: string; cartCook?: boolean }) {
  const t = useT();
  const router = useRouter();
  const cart = useCart();
  const parent = cartCook && cart?.slug ? `/cooks/${cart.slug}` : fallback;

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // keep "open in a new tab" and similar gestures working as a normal link
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const target = backTarget(readTrail(), hereUrl(), parent);
    if (target === "history") {
      router.back();
      return;
    }
    let to = target;
    if (cartCook && cart?.slug && to === parent) {
      const loc = readLoc();
      if (loc) to = `${parent}?${locQuery(loc)}`;
    }
    replacing = true;
    router.replace(to);
  };

  return (
    <Link className="back" href={parent} aria-label={t("common.back")} onClick={onClick}>
      <Icon name="back" />
    </Link>
  );
}
