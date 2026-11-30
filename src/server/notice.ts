// Server side of the one-time notice: a Server Action that ends with redirect()
// calls flashNotice(key) first; the portal's <NoticeProvider> shows the toast on the next page and
// deletes the cookie. The cookie is readable by the page script on purpose: it holds only an i18n
// key and its placeholders, never personal data.
import { cookies } from "next/headers";
import { encodeNotice, NOTICE_COOKIE, NOTICE_COOKIE_SECONDS, type FlashNotice } from "@/lib/notice";

export async function flashNotice(key: string, opts: Omit<FlashNotice, "key"> = {}): Promise<void> {
  (await cookies()).set(NOTICE_COOKIE, encodeNotice({ key, ...opts }), { path: "/", maxAge: NOTICE_COOKIE_SECONDS, sameSite: "lax", httpOnly: false });
}
