// Brand row of the phone auth pages (D3 05, 5-5): logo, name, language switch and an optional
// close button that returns to the page the visitor came from.
import Link from "next/link";
import { Icon } from "@/components/icons";
import LangSwitch from "@/components/LangSwitch";
import { getT } from "@/i18n/server";

export default async function AuthHead({ close }: { close?: string }) {
  const { t } = await getT();
  return (
    <div className="row" style={{ paddingTop: 2 }}>
      <img src="/img/brand/homebite-logo-charcoal.png" style={{ height: 34 }} alt="" />
      <b style={{ fontSize: 20 }}>{t("app.name")}</b>
      <span className="sp" />
      <LangSwitch />
      {close ? (
        <Link className="iconbtn" href={close} aria-label={t("common.close")}>
          <Icon name="x" />
        </Link>
      ) : null}
    </div>
  );
}
