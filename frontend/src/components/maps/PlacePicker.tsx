import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Point = { lat: number; lng: number };
const HYDERABAD: L.LatLngTuple = [17.385, 78.4867];

/** A small street map; a tap puts the pin. */
export const PlacePicker: React.FC<{ value: Point | null; near?: Point | null; onPick: (p: Point) => void }> = ({ value, near, onPick }) => {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const pin = useRef<L.CircleMarker | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (!box.current) return;
    const start = value || near;
    const m = L.map(box.current, { center: start ? [start.lat, start.lng] : HYDERABAD, zoom: start ? 16 : 11, maxZoom: 20 });
    const own = (import.meta as any).env?.VITE_MAP_TILE_URL;
    L.tileLayer(own || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 18, attribution: own ? '' : '&copy; OpenStreetMap contributors' }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => {
      const at = e.latlng.wrap();
      pick.current({ lat: Number(at.lat.toFixed(6)), lng: Number(at.lng.toFixed(6)) });
    });
    map.current = m;
    // The window grows while it opens; the map must measure itself after that
    const timer = window.setTimeout(() => m.invalidateSize(), 250);
    return () => {
      clearTimeout(timer);
      m.remove();
      map.current = null;
      pin.current = null;
    };
    // The map is made once; later places only move the pin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    pin.current?.remove();
    pin.current = value ? L.circleMarker([value.lat, value.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#1A52D6', fillOpacity: 1 }).addTo(m) : null;
    if (value && !m.getBounds().contains([value.lat, value.lng])) m.setView([value.lat, value.lng], Math.max(16, m.getZoom()));
  }, [value?.lat, value?.lng]);

  return <div ref={box} className="h-72 w-full overflow-hidden rounded-lg border border-slate-300" style={{ zIndex: 0, position: 'relative' }} />;
};
