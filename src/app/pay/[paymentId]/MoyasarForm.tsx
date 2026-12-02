"use client";
// Moyasar hosted card form (provider "moyasar"): loads Moyasar's script and stylesheet and mounts
// the form with the settings prepared on the server (moyasarFormConfig). The callback URL in the
// settings verifies the payment with Moyasar before anything is marked paid (D3 4.2).
import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";

declare global {
  interface Window {
    Moyasar?: { init: (options: Record<string, unknown>) => void };
  }
}

export default function MoyasarForm({ config }: { config: Record<string, unknown> }) {
  const mounted = useRef(false);
  const init = useCallback(() => {
    if (mounted.current || !window.Moyasar) return;
    mounted.current = true;
    window.Moyasar.init({ element: ".mysr-form", ...config });
  }, [config]);
  useEffect(() => {
    init(); // the script may already be in the page (client-side navigation back to this page)
  }, [init]);
  return (
    <>
      <link rel="stylesheet" href="https://cdn.moyasar.com/mpf/1.14.0/moyasar.css" />
      <Script src="https://cdn.moyasar.com/mpf/1.14.0/moyasar.js" strategy="afterInteractive" onLoad={init} />
      <div className="mysr-form" />
    </>
  );
}
