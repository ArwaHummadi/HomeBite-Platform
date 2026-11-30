"use client";
// Mounted once in the customer layout: forgets the local cart after the server placed the order
// (cookie hb_cart_clear) and re-mirrors the cart cookie when it was lost (e.g. cleared cookies).
import { useEffect } from "react";
import { CART_KEY, consumeClearFlag, dropForeignLoc, readCart, setLocOwner, writeCart } from "./cart";

/** `owner` is "guest" or the signed-in customer's id: the saved browsing position belongs to one account. */
export default function CartSync({ owner = "guest" }: { owner?: string }) {
  setLocOwner(owner); // set while rendering, so the children's effects already read the right owner
  useEffect(() => {
    dropForeignLoc(); // the account changed (logout, another login): forget the old position
    if (consumeClearFlag()) return;
    const cart = readCart();
    if (cart && !document.cookie.split(";").some((c) => c.trim().startsWith(`${CART_KEY}=`))) writeCart(cart);
  }, []);
  return null;
}
