"use client";
// Unexpected-error boundary for the pages outside the four portals (payment page, portal layouts).
// The portals have their own error.tsx inside their frame. Client component without access to the
// server translator, so both languages are shown; "Home" goes to the current portal's home.
import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import HomeLink from "@/components/HomeLink";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
  }, [error]);
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div className="login-wrap">
      <div className="card center" style={{ width: "100%", maxWidth: 440, padding: "36px 28px" }}>
        <img src="/img/brand/homebite-logo-charcoal.png" alt="" style={{ height: 56, margin: "0 auto 14px" }} />
        <b className="errt" lang="ar" dir="rtl">
          حدث خطأ غير متوقع
        </b>
        <p className="errm" lang="ar" dir="rtl">
          يُرجى إعادة المحاولة، والعودة إلى الصفحة الرئيسية عند تكرار المشكلة.
        </p>
        <p className="muted sm" lang="en" dir="ltr">
          Something went wrong. Please try again, or go back to the home page if it happens again.
        </p>
        {error.digest ? (
          <p className="xs muted n" style={{ margin: "0 0 12px" }}>
            {error.digest}
          </p>
        ) : null}
        <div className="stack">
          <button type="button" className="btn g w" onClick={retry}>
            إعادة المحاولة · Try again
          </button>
          <HomeLink className="btn l w" home="الرئيسية · Home" dashboard="لوحة التحكم · Dashboard" />
        </div>
      </div>
    </div>
  );
}
