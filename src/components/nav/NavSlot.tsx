"use client";
// Places a piece of a page into the desktop top bar: on a wide screen its children
// move into the bar's slot, on a phone they stay where the page put them. The home page uses it for
// the "التوصيل إلى" position picker, which the mockup shows in the top bar.
// The bar registers its slot element here (setNavSlot); the bar and the page may appear in either
// order, so the slot is a small store that NavSlot listens to.
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useIsDesk } from "./useDesk";

let slotEl: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** Ref callback of the top bar's slot element. */
export function setNavSlot(el: HTMLElement | null): void {
  if (slotEl === el) return;
  slotEl = el;
  listeners.forEach((l) => l());
}

function useNavSlotEl(): HTMLElement | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => slotEl,
    () => null,
  );
}

export default function NavSlot({ children }: { children: ReactNode }) {
  const desk = useIsDesk();
  const slot = useNavSlotEl();
  if (desk && slot) return createPortal(children, slot);
  if (desk) return null;
  return <>{children}</>;
}
