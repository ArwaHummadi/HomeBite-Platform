// "Remember me" checkbox and the forgot-password link of the login forms (D3 05/09/13/16).
import Link from "next/link";

export default function RememberRow({ label, forgotHref, forgotLabel }: { label: string; forgotHref: string; forgotLabel: string }) {
  return (
    <div className="row sm" style={{ margin: "2px 2px 14px" }}>
      <label className="row" style={{ gap: 8, cursor: "pointer" }}>
        <input type="checkbox" name="remember" style={{ width: 20, height: 20, margin: 0, accentColor: "var(--gd)" }} />
        {label}
      </label>
      <span className="sp" />
      <Link className="link" href={forgotHref}>
        {forgotLabel}
      </Link>
    </div>
  );
}
