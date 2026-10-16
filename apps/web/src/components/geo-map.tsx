"use client";

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import s from "./geo-map.module.css";

export interface MapFence { id: string; name: string; lat: number; lng: number; radiusM: number; inactive?: boolean }
export interface MapPoint { id: string; lat: number; lng: number; label: string; tone: "inside" | "outside" | "you" }

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
/** Where an empty map opens: India, whole. */
const DEFAULT_VIEW: [number, number, number] = [21.5, 78.9, 5];

/**
 * A map of geo-fences. Read-only, it shows every fence as a circle (and,
 * optionally, people as dots). With `onMove`, the first fence is editable:
 * a click on the map or a dragged pin moves its centre. Leaflet needs
 * `window`, so it is imported in the browser only; the coordinate fields
 * beside the map remain the accessible way to set a location.
 */
export function GeoMap({ fences, points = [], onMove, height = 360, label }: {
  fences: MapFence[];
  points?: MapPoint[];
  onMove?: (lat: number, lng: number) => void;
  height?: number;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  // Fit the view when the set of fences changes, not on every radius keystroke.
  const fitKey = fences.map((f) => f.id).join("|") + `#${points.length}`;
  const fitted = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current || map.current) return;
      lib.current = L;
      const m = L.map(box.current, { scrollWheelZoom: !!moveRef.current, attributionControl: true });
      m.setView([DEFAULT_VIEW[0], DEFAULT_VIEW[1]], DEFAULT_VIEW[2]);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
      m.on("click", (e: Leaflet.LeafletMouseEvent) => moveRef.current?.(round(e.latlng.lat), round(e.latlng.lng)));
      layer.current = L.layerGroup().addTo(m);
      map.current = m;
      draw();
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // The map is created once; draw() below keeps it current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const L = lib.current, m = map.current, group = layer.current;
    if (!L || !m || !group) return;
    group.clearLayers();
    const bounds: Leaflet.LatLngBounds[] = [];
    fences.forEach((f, i) => {
      if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng)) return;
      const circle = L.circle([f.lat, f.lng], { radius: f.radiusM, className: f.inactive ? `${s.fence} ${s.inactive}` : s.fence, weight: 2 })
        .bindTooltip(`${f.name} · ${f.radiusM} m`, { direction: "top" })
        .addTo(group);
      bounds.push(circle.getBounds());
      const editable = i === 0 && !!moveRef.current;
      const pin = L.marker([f.lat, f.lng], {
        draggable: editable, keyboard: editable, title: f.name,
        icon: L.divIcon({ className: s.pinWrap, html: `<span class="${s.pin}"></span>`, iconSize: [24, 24], iconAnchor: [12, 24] }),
      }).addTo(group);
      if (editable) pin.on("dragend", () => { const p = pin.getLatLng(); moveRef.current?.(round(p.lat), round(p.lng)); });
    });
    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      L.circleMarker([p.lat, p.lng], { radius: 6, className: s[p.tone], weight: 2 }).bindTooltip(p.label).addTo(group);
      bounds.push(L.latLngBounds([p.lat, p.lng], [p.lat, p.lng]));
    }
    if (fitted.current !== fitKey && bounds.length > 0) {
      const all = bounds.reduce((acc, b) => acc.extend(b), L.latLngBounds(bounds[0].getSouthWest(), bounds[0].getNorthEast()));
      m.fitBounds(all, { padding: [24, 24], maxZoom: 17 });
      fitted.current = fitKey;
    }
  }

  // Redraw whenever what is shown changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { draw(); }, [fences, points, fitKey]);

  return <div ref={box} className={s.map} style={{ height }} role="region" aria-label={label} />;
}

/** Seven decimals is ~1 cm — the precision the database keeps. */
const round = (n: number) => Math.round(n * 1e7) / 1e7;
