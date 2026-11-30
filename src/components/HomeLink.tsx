"use client";
// "Home" button of the root error and 404 pages: it goes to the home of the portal the current URL
// belongs to (/cook, /admin, /driver or the customer home), never to another portal.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isPhonePortal, PORTAL_HOME, portalOfPath } from "@/components/nav/portals";

export default function HomeLink({ home, dashboard, className = "btn g w" }: { home: string; dashboard: string; className?: string }) {
  const portal = portalOfPath(usePathname() ?? "/");
  return (
    <Link className={className} href={PORTAL_HOME[portal]}>
      {isPhonePortal(portal) ? home : dashboard}
    </Link>
  );
}
