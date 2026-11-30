"use client";
// The customer's cart lives in the browser (ARCHITECTURE: localStorage key `hb_cart`) and is
// mirrored into a compact cookie of the same name so the server-rendered checkout can read it.
// One cook per cart (D3 3-2); prices shown here are only a preview, the server re-quotes everything.
import { useSyncExternalStore } from "react";
import { clampQuantity, MAX_CART_LINES } from "@/domain/daily-quantity";

export const CART_KEY = "hb_cart";
export const CART_CLEAR_COOKIE = "hb_cart_clear";
export const LOC_KEY = "hb_loc";

export interface CartItem {
  mealId: number;
  name: string;
  price: number;
  qty: number;
  image: string | null;
}

export interface Cart {
  cookId: number;
  slug: string;
  kitchenName: string;
  items: CartItem[];
  fulfillment: "delivery" | "pickup";
  addressId?: number;
  orderType: "instant" | "scheduled";
  scheduledDate?: string;
  windowStart?: string;
  windowEnd?: string;
  notes: string;
}

/** The browsing position chosen on the home page (saved address, pickup or located point). */
export interface SavedLoc {
  lat: number;
  lng: number;
  /** address id, "pickup" or "me" (located / typed point) */
  addr: string;
  label: string;
  /** who saved it: "guest" or the customer id; another account's position is ignored */
  owner?: string;
}

const listeners = new Set<() => void>();
let cached: Cart | null | undefined;

function parse(raw: string | null): Cart | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as Cart;
    if (!c || typeof c.cookId !== "number" || !Array.isArray(c.items)) return null;
    return withinLimits({ ...c, notes: c.notes ?? "", orderType: c.orderType ?? "instant", fulfillment: c.fulfillment ?? "delivery" });
  } catch {
    return null;
  }
}

export function readCart(): Cart | null {
  if (cached !== undefined) return cached;
  try {
    cached = parse(localStorage.getItem(CART_KEY));
  } catch {
    cached = null;
  }
  return cached;
}

/** Cookie mirror: only what the server needs (ids, quantities, options), never prices. */
function mirrorCookie(cart: Cart | null): void {
  try {
    if (!cart || cart.items.length === 0) {
      document.cookie = `${CART_KEY}=; path=/; max-age=0; SameSite=Lax`;
      return;
    }
    const compact = {
      c: cart.cookId,
      s: cart.slug,
      f: cart.fulfillment,
      a: cart.addressId ?? null,
      o: cart.orderType,
      d: cart.scheduledDate ?? null,
      ws: cart.windowStart ?? null,
      we: cart.windowEnd ?? null,
      n: cart.notes.slice(0, 500),
      i: cart.items.map((it) => [it.mealId, it.qty]),
    };
    document.cookie = `${CART_KEY}=${encodeURIComponent(JSON.stringify(compact))}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax`;
  } catch {
    /* cookies disabled: the checkout will show an empty cart */
  }
}

/**
 * The cart within the technical limits of one order: quantities 1..cap and at most
 * MAX_CART_LINES meals, so the cookie always parses on the server (the old "above 50 the checkout
 * says the cart is empty" bug).
 */
function withinLimits(cart: Cart): Cart {
  const items = cart.items
    .map((i) => ({ ...i, qty: clampQuantity(i.qty) }))
    .filter((i) => i.qty > 0)
    .slice(0, MAX_CART_LINES);
  return { ...cart, items };
}

export function writeCart(cart: Cart | null): void {
  const limited = cart ? withinLimits(cart) : null;
  const next = limited && limited.items.length ? limited : null;
  cached = next;
  try {
    if (next) localStorage.setItem(CART_KEY, JSON.stringify(next));
    else localStorage.removeItem(CART_KEY);
  } catch {
    /* ignore */
  }
  mirrorCookie(next);
  listeners.forEach((l) => l());
}

export function clearCart(): void {
  writeCart(null);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === CART_KEY) {
      cached = undefined;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive cart; null on the server and during hydration. */
export function useCart(): Cart | null {
  return useSyncExternalStore(subscribe, readCart, () => null);
}

export function cartCount(cart: Cart | null): number {
  return cart ? cart.items.reduce((s, i) => s + i.qty, 0) : 0;
}

export function cartSubtotal(cart: Cart | null): number {
  return cart ? Math.round(cart.items.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100 : 0;
}

export function setQty(cart: Cart, mealId: number, qty: number): Cart {
  const items = cart.items.map((i) => (i.mealId === mealId ? { ...i, qty } : i)).filter((i) => i.qty > 0);
  return { ...cart, items };
}

/** The server told us the order was placed (cookie `hb_cart_clear`): forget the local cart. */
export function consumeClearFlag(): boolean {
  try {
    if (!document.cookie.split(";").some((c) => c.trim().startsWith(`${CART_CLEAR_COOKIE}=`))) return false;
    document.cookie = `${CART_CLEAR_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
    clearCart();
    return true;
  } catch {
    return false;
  }
}

// The saved browsing position belongs to one account. The customer layout tells this module who
// is signed in ("guest" or the customer id); a position saved by someone else is ignored and removed.
let locOwner = "guest";
export function setLocOwner(owner: string): void {
  locOwner = owner;
}

/** Removes the saved position when it belongs to another account (called once per page load). */
export function dropForeignLoc(): void {
  try {
    const raw = localStorage.getItem(LOC_KEY);
    if (!raw) return;
    const l = JSON.parse(raw) as SavedLoc;
    if ((l.owner ?? "guest") !== locOwner) localStorage.removeItem(LOC_KEY);
  } catch {
    /* ignore */
  }
}

export function readLoc(): SavedLoc | null {
  try {
    const raw = localStorage.getItem(LOC_KEY);
    if (!raw) return null;
    const l = JSON.parse(raw) as SavedLoc;
    if ((l.owner ?? "guest") !== locOwner) return null; // another account's position is never used
    return Number.isFinite(l.lat) && Number.isFinite(l.lng) ? l : null;
  } catch {
    return null;
  }
}

export function writeLoc(loc: SavedLoc | null): void {
  try {
    if (loc) localStorage.setItem(LOC_KEY, JSON.stringify({ ...loc, owner: locOwner }));
    else localStorage.removeItem(LOC_KEY);
  } catch {
    /* ignore */
  }
}

/** Query string of a browsing position, shared by the home page links. */
export function locQuery(loc: { lat: number; lng: number; addr?: string | null }, extra: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  p.set("lat", String(loc.lat));
  p.set("lng", String(loc.lng));
  if (loc.addr) p.set("addr", loc.addr);
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return p.toString();
}
