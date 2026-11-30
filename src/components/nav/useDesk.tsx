"use client";
// Screen-width helpers of the adaptive shells.
//
// The phone layout is the server's default. Parts that exist only on a wide screen (the customer top
// bar, the driver side rail) or only on a narrow one (the cook and admin bottom bar) are rendered in
// the browser once the width is known, so a phone never carries a hidden copy of the navigation
// (screen readers and tests then see one set of links, one availability switch, one heading).
// The breakpoints must stay equal to the @media rules of globals.css (" " block).
import { useSyncExternalStore, type ReactNode } from "react";

/** Customer and driver portals switch to the desktop arrangement from this width (px). */
export const DESK_MIN_PX = 1024;
/** Cook and admin portals switch to the phone arrangement (drawer + bottom bar) at this width and below (px). */
export const DESK_PORTAL_PHONE_MAX_PX = 900;

const DESK_QUERY = `(min-width: ${DESK_MIN_PX}px)`;
const DESK_PORTAL_PHONE_QUERY = `(max-width: ${DESK_PORTAL_PHONE_MAX_PX}px)`;

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    // the server does not know the width: render the default (phone for customer/driver, desk for cook/admin)
    () => false,
  );
}

/** True on a wide screen (customer and driver desktop layout). */
export function useIsDesk(): boolean {
  return useMedia(DESK_QUERY);
}

/** True on a narrow screen in the cook and admin portals (drawer + bottom bar). */
export function useIsDeskPortalPhone(): boolean {
  return useMedia(DESK_PORTAL_PHONE_QUERY);
}

/** Renders its children only on a wide screen. */
export function DeskOnly({ children }: { children: ReactNode }) {
  return useIsDesk() ? <>{children}</> : null;
}
