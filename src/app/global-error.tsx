"use client";
// Last-resort error page, used only when the root layout itself fails. It replaces
// the whole document, so it renders <html> and <body> and loads the app styles itself.
import "./globals.css";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="ar" dir="rtl">
      <body>
        <div className="login-wrap">
          <div className="card center" style={{ width: "100%", maxWidth: 440, padding: "36px 28px" }}>
            <img src="/img/brand/homebite-logo-charcoal.png" alt="" style={{ height: 56, margin: "0 auto 14px" }} />
            <b className="errt">حدث خطأ غير متوقع</b>
            <p className="errm">يُرجى إعادة المحاولة بعد قليل.</p>
            <p className="muted sm" lang="en" dir="ltr">
              Something went wrong. Please try again in a moment.
            </p>
            {error.digest ? (
              <p className="xs muted n" style={{ margin: "0 0 12px" }}>
                {error.digest}
              </p>
            ) : null}
            <div className="stack">
              <button type="button" className="btn g w" onClick={reset}>
                إعادة المحاولة · Try again
              </button>
              <a className="btn l w" href="/">
                الرئيسية · Home
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
