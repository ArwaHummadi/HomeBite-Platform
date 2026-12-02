"use client";
// The order chooser shared by the order tools: open orders by default, finished ones on request.
import { useState } from "react";
import type { LabOrderRow } from "@/server/testlab/orders";
import { usePoll } from "./LabContext";
import { useL, useNames } from "./kit";

const POLL_MS = 5000;

export default function OrderPicker({ value, onChange, filter, label }: { value: number | null; onChange: (id: number | null) => void; filter?: (o: LabOrderRow) => boolean; label?: string }) {
  const L = useL();
  const names = useNames();
  const [all, setAll] = useState(false);
  const { data } = usePoll<{ orders: LabOrderRow[] }>(`/api/testlab/orders?scope=${all ? "all" : "open"}`, POLL_MS);
  const orders = (data?.orders ?? []).filter((o) => !filter || filter(o) || o.id === value);
  const known = value === null || orders.some((o) => o.id === value);
  const text = (o: LabOrderRow) => `#${o.id} · ${o.cook} ← ${o.customer} · ${names.order(o.status)}${o.driver ? ` · ${o.driver.name}` : ""}`;
  return (
    <div className="tl-row">
      <label htmlFor="tl-order">{label ?? L("الطلب", "Order")}</label>
      <select id="tl-order" value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} style={{ flex: 1, minWidth: 220 }}>
        <option value="">{L("(يُرجى اختيار طلب)", "(choose an order)")}</option>
        {!known ? <option value={value!}>#{value}</option> : null}
        {orders.map((o) => (
          <option key={o.id} value={o.id}>
            {text(o)}
          </option>
        ))}
      </select>
      <label className="tl-check">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {L("إظهار الطلبات المنتهية", "show finished orders")}
      </label>
    </div>
  );
}
