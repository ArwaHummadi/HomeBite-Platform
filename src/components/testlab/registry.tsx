"use client";
// The Test Lab tab registry: one entry per tab, each tab loaded on demand (next/dynamic), so the lab
// page only downloads the tools that are opened (Leaflet comes with the map tabs only).
//
// How to add a tab (for example T5 "ACCOUNTS"):
//   1. Name it in tabs-meta.ts: { id: "accounts", label: "ACCOUNTS", title: "...", tool: "T5" }.
//   2. Write src/components/testlab/tabs/AccountsTab.tsx: a client component with no props that
//      reads the shared state and calls the API through useLab() / usePoll() from LabContext.
//   3. Map it below: accounts: dynamic(() => import("./tabs/AccountsTab"), { ssr: false, loading }).
//   4. Server side: helpers in src/server/testlab/<tool>.ts that call the real services, and routes
//      in src/app/api/testlab/<tool>/route.ts whose handlers are made with labRoute() (the guard,
//      a unit test checks it) and write labAudit("<tool>.<action>") for every change.
import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { LAB_TAB_META, type LabTabMeta } from "./tabs-meta";

const loading = () => <div className="tl-pad tl-muted">…</div>;

const COMPONENTS: Record<string, ComponentType> = {
  map: dynamic(() => import("./tabs/MapTab"), { ssr: false, loading }),
  dispatch: dynamic(() => import("./tabs/DispatchTab"), { ssr: false, loading }),
  clock: dynamic(() => import("./tabs/ClockTab"), { ssr: false, loading }),
  accounts: dynamic(() => import("./tabs/AccountsTab"), { ssr: false, loading }),
  mail: dynamic(() => import("./tabs/MailTab"), { ssr: false, loading }),
  payments: dynamic(() => import("./tabs/PaymentsTab"), { ssr: false, loading }),
  reset: dynamic(() => import("./tabs/ResetTab"), { ssr: false, loading }),
};

export interface LabTab extends LabTabMeta {
  Component: ComponentType;
}

function Missing() {
  return <div className="tl-pad tl-err">This tab has no component in registry.tsx yet.</div>;
}

export const LAB_TABS: LabTab[] = LAB_TAB_META.map((m) => ({ ...m, Component: COMPONENTS[m.id] ?? Missing }));
