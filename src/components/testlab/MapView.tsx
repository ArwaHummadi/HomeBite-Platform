"use client";
// The Test Lab map: Leaflet with OpenStreetMap tiles (no
// key, no billing). Loaded only inside the Test Lab, through next/dynamic with ssr:false, so no app
// page loads Leaflet; its stylesheet is imported by the Test Lab layout only. Markers are small
// HTML pins: square = kitchen, house = the chosen order's delivery address, dot = driver coloured
// by the state the offer rules see. Drivers can be dragged; the map reports clicks for "place here".
import * as L from "leaflet";
import { useEffect, useRef } from "react";
import type { LatLng } from "@/lib/geo";

export type PinState = "available" | "unavailable" | "stale" | "busy" | "inactive";

export interface ViewDriver {
  id: number;
  name: string;
  state: PinState;
  position: LatLng | null;
  held: boolean;
  sim: boolean;
  /** tooltip text */
  info: string;
}

export interface ViewCook {
  id: number;
  name: string;
  position: LatLng;
  approved: boolean;
  info: string;
}

export interface MapViewProps {
  cooks: ViewCook[];
  drivers: ViewDriver[];
  customer?: { position: LatLng; info: string } | null;
  selectedCookId?: number | null;
  selectedDriverId?: number | null;
  /** offer radius around the selected kitchen, km (dashed amber circle) */
  radiusKm?: number | null;
  /** customer search radius around the delivery address, km (thin blue circle) */
  searchRadiusKm?: number | null;
  /** points recorded for the order (solid blue line) */
  trail?: LatLng[];
  /** planned route of the simulator (dashed white line) */
  route?: LatLng[];
  draggable?: boolean;
  onDriverDrop?: (id: number, p: LatLng) => void;
  onMapClick?: (p: LatLng) => void;
  onCookClick?: (id: number) => void;
  onDriverClick?: (id: number) => void;
  /** when this changes the map zooms to show every pin */
  fitKey: string;
  height?: string;
}

/** Jubail, the city of the demo data. */
const DEFAULT_CENTER: L.LatLngExpression = [27.0046, 49.646];
const DEFAULT_ZOOM = 12;
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Tooltip text as safe HTML (names come from the database; Leaflet sets tooltip strings as HTML). */
function tip(s: string): string {
  return esc(s).split("\n").join("<br>");
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function driverIcon(d: ViewDriver, selected: boolean): L.DivIcon {
  const cls = ["tl-d", d.state, d.held ? "held" : "", d.sim ? "sim" : "", selected ? "sel" : ""].filter(Boolean).join(" ");
  return L.divIcon({ className: "tl-pin", html: `<div class="${cls}">${esc(initials(d.name))}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
}

function cookIcon(c: ViewCook, selected: boolean): L.DivIcon {
  const cls = ["tl-c", c.approved ? "" : "off", selected ? "sel" : ""].filter(Boolean).join(" ");
  const size = selected ? 20 : 16;
  return L.divIcon({ className: "tl-pin", html: `<div class="${cls}"></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

const homeIcon = L.divIcon({ className: "tl-pin", html: '<div class="tl-h">H</div>', iconSize: [20, 20], iconAnchor: [10, 10] });

const ll = (p: LatLng): L.LatLngExpression => [p.lat, p.lng];

export default function MapView(p: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const cookLayer = useRef<L.LayerGroup | null>(null);
  const overlay = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<number, { marker: L.Marker; key: string }>());
  const dragging = useRef(new Set<number>());
  const fitted = useRef<string | null>(null);
  // the latest callbacks, so Leaflet handlers bound once always call the current ones
  const cb = useRef(p);
  cb.current = p;

  // create the map once
  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, zoomControl: true, attributionControl: true });
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    cookLayer.current = L.layerGroup().addTo(m);
    overlay.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => cb.current.onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    const all = markers.current;
    return () => {
      all.clear();
      m.remove();
      map.current = null;
    };
  }, []);

  // kitchens
  useEffect(() => {
    const layer = cookLayer.current;
    if (!layer) return;
    layer.clearLayers();
    for (const c of p.cooks) {
      const mk = L.marker(ll(c.position), { icon: cookIcon(c, c.id === p.selectedCookId), keyboard: false, zIndexOffset: -100 });
      mk.bindTooltip(tip(c.info), { direction: "top", offset: [0, -8] });
      mk.on("click", () => cb.current.onCookClick?.(c.id));
      layer.addLayer(mk);
    }
  }, [p.cooks, p.selectedCookId]);

  // drivers: markers are kept between updates so a drag is never interrupted by a refresh
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<number>();
    for (const d of p.drivers) {
      if (!d.position) continue;
      seen.add(d.id);
      const selected = d.id === p.selectedDriverId;
      const key = `${d.state}|${d.held}|${d.sim}|${selected}|${d.name}`;
      const known = markers.current.get(d.id);
      if (!known) {
        const mk = L.marker(ll(d.position), { icon: driverIcon(d, selected), draggable: !!p.draggable, autoPan: true, zIndexOffset: 500 });
        mk.bindTooltip(tip(d.info), { direction: "top", offset: [0, -10] });
        mk.on("click", () => cb.current.onDriverClick?.(d.id));
        mk.on("dragstart", () => dragging.current.add(d.id));
        mk.on("dragend", () => {
          dragging.current.delete(d.id);
          const at = mk.getLatLng();
          cb.current.onDriverDrop?.(d.id, { lat: at.lat, lng: at.lng });
        });
        mk.addTo(m);
        markers.current.set(d.id, { marker: mk, key });
        continue;
      }
      if (dragging.current.has(d.id)) continue;
      known.marker.setLatLng(ll(d.position));
      known.marker.setTooltipContent(tip(d.info));
      if (known.key !== key) {
        known.marker.setIcon(driverIcon(d, selected));
        known.key = key;
      }
      if (p.draggable) known.marker.dragging?.enable();
      else known.marker.dragging?.disable();
    }
    for (const [id, { marker }] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
  }, [p.drivers, p.selectedDriverId, p.draggable]);

  // circles, the delivery address, the trail and the planned route
  useEffect(() => {
    const layer = overlay.current;
    if (!layer) return;
    layer.clearLayers();
    const cook = p.cooks.find((c) => c.id === p.selectedCookId);
    if (cook && p.radiusKm && p.radiusKm > 0) {
      L.circle(ll(cook.position), { radius: p.radiusKm * 1000, color: "#F5C400", weight: 2, dashArray: "8 6", fillColor: "#F5C400", fillOpacity: 0.05, interactive: false }).addTo(layer);
    }
    if (p.customer) {
      if (p.searchRadiusKm && p.searchRadiusKm > 0) L.circle(ll(p.customer.position), { radius: p.searchRadiusKm * 1000, color: "#58A6FF", weight: 1, dashArray: "2 6", fill: false, interactive: false }).addTo(layer);
      L.marker(ll(p.customer.position), { icon: homeIcon, keyboard: false }).bindTooltip(tip(p.customer.info), { direction: "top", offset: [0, -10] }).addTo(layer);
    }
    if (p.route && p.route.length > 1) L.polyline(p.route.map(ll), { color: "#E6EDF3", weight: 2, dashArray: "4 6", opacity: 0.8, interactive: false }).addTo(layer);
    if (p.trail && p.trail.length > 1) L.polyline(p.trail.map(ll), { color: "#58A6FF", weight: 3, opacity: 0.9, interactive: false }).addTo(layer);
  }, [p.cooks, p.selectedCookId, p.radiusKm, p.customer, p.searchRadiusKm, p.route, p.trail]);

  // zoom to every pin when the view changes (first data, another order)
  useEffect(() => {
    const m = map.current;
    if (!m || fitted.current === p.fitKey) return;
    const pts: L.LatLngExpression[] = [];
    for (const c of p.cooks) pts.push(ll(c.position));
    for (const d of p.drivers) if (d.position) pts.push(ll(d.position));
    if (p.customer) pts.push(ll(p.customer.position));
    for (const r of p.route ?? []) pts.push(ll(r));
    if (!pts.length) return;
    fitted.current = p.fitKey;
    m.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
  }, [p.fitKey, p.cooks, p.drivers, p.customer, p.route]);

  return <div ref={box} className="tl-map" style={p.height ? { height: p.height } : undefined} role="application" aria-label="Test Lab map" />;
}
