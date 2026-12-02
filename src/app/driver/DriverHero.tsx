// Dark hero card at the top of the driver auth pages (D3 13), with the language switch above it.
import LangSwitch from "@/components/LangSwitch";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";

export default async function DriverHero({ title, text }: { title: string; text?: string }) {
  const { t } = await getT(driverMessages);
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="sp" />
        <LangSwitch />
      </div>
      <div style={{ padding: "24px 18px 22px", background: "linear-gradient(150deg,#1D2B22,#2F4A37)", borderRadius: 30, textAlign: "center", color: "#fff" }}>
        <img src="/img/brand/homebite-logo-white.png" style={{ height: 50, margin: "0 auto 10px" }} alt="" />
        <span className="chip" style={{ marginBottom: 10, background: "rgba(255,255,255,.14)", color: "#fff" }}>
          <Icon name="car" /> {t("drv.portal")}
        </span>
        <h1 style={{ fontSize: 29, margin: 0, lineHeight: 1.3 }}>{title}</h1>
        {text ? <p style={{ margin: "6px 0 0", color: "#C9D6CC" }}>{text}</p> : null}
      </div>
    </>
  );
}
