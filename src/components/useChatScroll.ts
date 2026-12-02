"use client";
// Scrolling of a chat thread. The page itself scrolls, so
// "at the bottom" means the window is scrolled to the end. A new message scrolls the thread down only
// when the reader is already near the bottom, or when it is the reader's own message; otherwise the
// view stays where it is and a «رسائل جديدة» pill counts the messages below.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Distance from the end of the page (px) that still counts as "reading the latest messages". */
const NEAR_BOTTOM_PX = 160;

function isNearBottom(): boolean {
  const d = document.documentElement;
  return window.innerHeight + window.scrollY >= d.scrollHeight - NEAR_BOTTOM_PX;
}

function toBottom(smooth: boolean): void {
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? "smooth" : ("instant" as ScrollBehavior) });
}

export function useChatScroll(count: number, lastIsMine: boolean) {
  const [unseen, setUnseen] = useState(0);
  const near = useRef(true);
  const prev = useRef(count);

  // where the reader is, measured before new messages change the page height
  useEffect(() => {
    const onScroll = () => {
      near.current = isNearBottom();
      if (near.current) setUnseen(0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // the thread opens on its latest message
  useLayoutEffect(() => {
    toBottom(false);
    near.current = true;
  }, []);

  useEffect(() => {
    const added = count - prev.current;
    prev.current = count;
    if (added <= 0) return;
    if (lastIsMine || near.current) toBottom(true);
    else setUnseen((n) => n + added);
  }, [count, lastIsMine]);

  const jump = useCallback(() => {
    setUnseen(0);
    toBottom(true);
  }, []);

  return { unseen, jump };
}
