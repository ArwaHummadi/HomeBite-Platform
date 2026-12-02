"use client";
// A small map for choosing a point: tap the map or drag the pin. Leaflet with OpenStreetMap tiles
// (no key). Loaded through next/dynamic with ssr:false by LocationPicker, so pages without a
// location field never load Leaflet.
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { LatLngPoint } from "@/lib/maps-link";

/** Jubail, the city of the demo data: where the map opens when no point is set yet. */
const DEFAULT_CENTER: L.LatLngExpression = [27.0046, 49.646];
const DEFAULT_ZOOM = 12;
/** Zoom used when a point is set (street level). */
const POINT_ZOOM = 16;
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// Satellite pictures (Esri World Imagery, no key): in districts where the street map is nearly
// empty, the buildings themselves show where the place is.
const SATELLITE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SATELLITE_ATTRIBUTION = "Tiles &copy; Esri";

const PIN = L.divIcon({
  className: "",
  html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#2F6B3A;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);transform:rotate(-45deg)"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export default function MapPick({ value, onChange, height = 260 }: { value: LatLngPoint | null; onChange: (p: LatLngPoint) => void; height?: number }) {
  const arabic = typeof document !== "undefined" && document.documentElement.lang !== "en";
  const labels = arabic ? { streets: "خريطة", satellite: "قمر صناعي" } : { streets: "Map", satellite: "Satellite" };
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const change = useRef(onChange);
  change.current = onChange;

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, scrollWheelZoom: false });
    const streets = L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
    const satellite = L.tileLayer(SATELLITE_URL, { attribution: SATELLITE_ATTRIBUTION, maxZoom: 19 });
    L.control.layers({ [labels.streets]: streets, [labels.satellite]: satellite }, undefined, { collapsed: false, position: "topright" }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => change.current({ lat: round(e.latlng.lat), lng: round(e.latlng.lng) }));
    // zoom with the wheel only after the map was clicked, so scrolling the page is never trapped
    m.on("focus", () => m.scrollWheelZoom.enable());
    m.on("blur", () => m.scrollWheelZoom.disable());
    map.current = m;
    // the box may have been laid out after the map measured it (sheets, tabs)
    const t = setTimeout(() => m.invalidateSize(), 200);
    // keep the tiles right when the box changes size (a sheet opening, the window resized)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => m.invalidateSize()) : null;
    ro?.observe(box.current);
    return () => {
      ro?.disconnect();
      clearTimeout(t);
      m.remove();
      map.current = null;
      marker.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    const at: L.LatLngExpression = [value.lat, value.lng];
    if (!marker.current) {
      const mk = L.marker(at, { icon: PIN, draggable: true }).addTo(m);
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        change.current({ lat: round(p.lat), lng: round(p.lng) });
      });
      marker.current = mk;
    } else marker.current.setLatLng(at);
    if (!m.getBounds().contains(at) || m.getZoom() < 14) m.setView(at, Math.max(m.getZoom(), POINT_ZOOM));
  }, [value]);

  return <div ref={box} data-testid="map-pick" style={{ height, borderRadius: 12, overflow: "hidden", border: "1px solid var(--line, #dfe5df)", direction: "ltr", zIndex: 0, position: "relative" }} />;
}
