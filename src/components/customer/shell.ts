// Server helpers shared by the customer pages: the tab bar with its unread badge and the
// notification bell state.
import { cache } from "react";
import { customerTabs } from "@/components/nav/customerTabs";
import type { TabItem } from "@/components/TabBar";
import type { TFunction } from "@/i18n/config";
import { unreadMessages } from "@/server/services/chat";
import { hasUnread } from "@/server/services/notifications";

// The layout and the page both ask for the same two numbers; `cache` answers the second ask of one
// request from the first, so each query runs once per page view.
const unreadChatsOf = cache(async (customerId: number): Promise<number> => {
  try {
    return await unreadMessages("customer", customerId);
  } catch {
    return 0;
  }
});
const hasUnreadOf = cache(async (customerId: number): Promise<boolean> => {
  try {
    return await hasUnread("customer", customerId);
  } catch {
    return false;
  }
});

/** Unread chat messages of the customer, once per request. */
export const unreadChatsFor = unreadChatsOf;

export async function tabsFor(t: TFunction, customerId: number | null): Promise<TabItem[]> {
  const chats = customerId ? await unreadChatsOf(customerId) : 0;
  return customerTabs(t, { chats });
}

export async function hasUnreadNotifications(customerId: number | null): Promise<boolean> {
  return customerId ? hasUnreadOf(customerId) : false;
}

/** Two-letter initials for the D3 avatar circle ("أق"). */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? "")
    .join("");
}
