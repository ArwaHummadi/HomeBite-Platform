// Two-panel desktop auth page (D3 09 cook login, 16 admin login): an art panel with the brand and a
// headline, and a white form panel. `dark` gives the administrator's charcoal panel; `foot` is an
// optional line at the bottom of the art panel (e.g. "secure connection"); `wide` for long forms.
import type { CSSProperties, ReactNode } from "react";
import LangSwitch from "@/components/LangSwitch";

export default function AuthDesk({ art, foot, dark = false, wide = false, children }: { art: ReactNode; foot?: ReactNode; dark?: boolean; wide?: boolean; children: ReactNode }) {
  const artStyle: CSSProperties | undefined = dark ? { background: "linear-gradient(150deg,#1D2B22,#2F4A37)", color: "#fff" } : undefined;
  const panelsStyle: CSSProperties | undefined = wide ? { width: "min(1180px,100%)" } : undefined;
  return (
    <div className="login-wrap">
      <div className="login-panels" style={panelsStyle}>
        <div className="login-art" style={artStyle}>
          <img src={dark ? "/img/brand/homebite-logo-white.png" : "/img/brand/homebite-logo-charcoal.png"} style={{ height: 64, width: "auto", alignSelf: "flex-start" }} alt="" />
          {art}
          <span className="sp" />
          <div className="row" style={{ marginTop: 24, gap: 8 }}>
            {foot}
            <span className="sp" />
            <LangSwitch />
          </div>
        </div>
        <div className="login-form" style={wide ? { flex: "1 1 60%" } : undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}
