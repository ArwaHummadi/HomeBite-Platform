"use client";
// Fresh counters for the desktop navigation.
//
// The desktop top bar (customer) and side rail (driver) live in the portal layout, which Next.js
// does not render again on every page change. The pages already compute their tab bar with fresh
// counters (unread chats, open offers), so PhoneShell hands those numbers to this small store and the
// desktop navigation reads them from here. A page without a tab bar keeps the last numbers.
import { useEffect, useSyncExternalStore } from "react";

/** Counter per navigation address, e.g. { "/chats": 2 } or { "/driver": 1, "/driver/chats": 0 }. */
export type BadgeMap = Record<string, number>;

let current: BadgeMap | null = null;
const listeners = new Set<() => void>();

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The latest counters sent by a page, or null before any page sent them. */
export function useNavBadges(): BadgeMap | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/** Mounted by PhoneShell on pages with a tab bar: publishes that page's counters. */
export function NavBadgeSync({ badges }: { badges: BadgeMap }) {
  const key = JSON.stringify(badges);
  useEffect(() => {
    const next = JSON.parse(key) as BadgeMap;
    if (current && JSON.stringify(current) === key) return;
    current = next;
    listeners.forEach((l) => l());
  }, [key]);
  return null;
}
