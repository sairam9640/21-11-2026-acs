import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapView = 'plain' | 'street' | 'dark' | 'satellite';
export type MapToolMode = 'select' | 'place_olt' | 'place_node' | 'draw_cable' | 'pin_ont' | 'set_home';

export interface MapDisplayOptions {
  showLandmarks: boolean;
  showPaths: boolean;
  showOnus: boolean;
  showSplitters: boolean;
  showOnline: boolean;
  showOffline: boolean;
  showUnknown: boolean;
  showRxPower: boolean;
  showOnuNames: boolean;
  showJbNames: boolean;
  traceFaults: boolean;
}

interface LeafletFiberMapProps {
  viewMode: MapView;
  olts: any[];
  nodes: any[];
  segments: any[];
  onts: any[];
  displayOptions: MapDisplayOptions;
  selectedOltId?: string;
  mapTool?: MapToolMode;
  draftCablePoints?: Array<{ lat: number; lng: number }>;
  focusTarget?: { lat: number; lng: number; zoom?: number; ts: number } | null;
  fitBoundsTrigger?: number;
  clusterEnabled?: boolean;
  isFullscreen?: boolean;
  /** The way from one customer or box up to the OLT, drawn on top */
  routeLine?: Array<{ lat: number; lng: number }>;
  /** Place of a cut, with the distance to search in */
  cutPlace?: { lat: number; lng: number; radius: number } | null;
  /** Routers that lose internet with the chosen item */
  affectedCustomerIds?: string[];
  onMapClick?: (lat: number, lng: number) => void;
  onSelectElement: (el: { type: string; data: any }) => void;
}

const CUSTOM_TILE_URL = (import.meta as any).env?.VITE_MAP_TILE_URL || '';

const TILE_URLS: Record<Exclude<MapView, 'plain'>, { url: string; attribution: string; maxNativeZoom: number }> = {
  street: {
    url: CUSTOM_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; OpenStreetMap contributors',
    maxNativeZoom: 18,
  },
  dark: {
    url: CUSTOM_TILE_URL || 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; CARTO &copy; OpenStreetMap',
    maxNativeZoom: 18,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxNativeZoom: 17,
  },
};

const ROUTER_ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="14" width="18" height="7" rx="1.5" fill="#fff" stroke="none"/><path d="M6 14V8M18 14V8"/><path d="M9.8 10.4a3.2 3.2 0 0 1 4.4 0M8 7.8a5.8 5.8 0 0 1 8 0"/></svg>';
const CUT_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#991B1B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>';
const POWER_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#78350F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>';
/** Signs of a router on the map; the map page shows the same list */
export const ROUTER_STATES = {
  online: { colour: '#77CC33', icon: ROUTER_ICON },
  power: { colour: '#FCD34D', icon: POWER_ICON },
  fibre: { colour: '#FCA5A5', icon: CUT_ICON },
  offline: { colour: '#EF4444', icon: ROUTER_ICON },
  unknown: { colour: '#5B6B82', icon: ROUTER_ICON },
} as const;
const stateOf = (o: any): keyof typeof ROUTER_STATES => (o.status === 'offline' ? o.why || 'offline' : o.status === 'online' ? 'online' : 'unknown');
export const timeSince = (at: any, te = false): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60_000));
  const [n, en, tel] = minutes < 120 ? [minutes, 'minutes', 'నిమిషాలు'] : minutes < 2880 ? [Math.round(minutes / 60), 'hours', 'గంటలు'] : [Math.round(minutes / 1440), 'days', 'రోజులు'];
  return `${n} ${te ? tel : en}`;
};
const POLE_ICON = '<svg width="24" height="30" viewBox="0 0 24 30" fill="none" stroke="#5b4636" stroke-width="2" stroke-linecap="round" style="filter:drop-shadow(0 0 1.5px #fff)"><path d="M12 2v27M3 6h18M5 11h14"/><path d="M4 3v3M8 3v3M16 3v3M20 3v3M6 9v2M18 9v2M12 11 5 6M12 11l7-5" stroke-width="1.4"/></svg>';
/** What each cable colour means; the map page shows the same list */
export const CABLE_COLOURS = { FEEDER: '#7C3AED', DISTRIBUTION: '#F59E0B', DROP: '#2563EB' } as const;

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const LeafletFiberMap: React.FC<LeafletFiberMapProps> = ({
  viewMode,
  olts,
  nodes,
  segments,
  onts,
  displayOptions,
  selectedOltId = 'all',
  mapTool = 'select',
  draftCablePoints = [],
  focusTarget,
  fitBoundsTrigger = 0,
  clusterEnabled = true,
  isFullscreen = false,
  routeLine = [],
  cutPlace = null,
  affectedCustomerIds = [],
  onMapClick,
  onSelectElement,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);
  const resultGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedBoundsRef = useRef(false);
  const allBoundsRef = useRef<L.LatLngTuple[]>([]);
  const filteredBoundsRef = useRef<L.LatLngTuple[]>([]);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const onSelectElementRef = useRef(onSelectElement);
  onSelectElementRef.current = onSelectElement;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let initialCenter: L.LatLngTuple = [17.385, 78.4867];
    let initialZoom = 12;
    try {
      const savedHome = localStorage.getItem('acs_gis_home_center');
      if (savedHome) {
        const parsed = JSON.parse(savedHome);
        if (Number.isFinite(Number(parsed?.lat)) && Number.isFinite(Number(parsed?.lng))) {
          initialCenter = [Number(parsed.lat), Number(parsed.lng)];
          initialZoom = Number(parsed?.zoom) || 14;
        }
      }
    } catch {}

    const map = L.map(containerRef.current, { center: initialCenter, zoom: initialZoom, maxZoom: 20, zoomControl: true });
    const group = L.layerGroup().addTo(map);
    const userGroup = L.layerGroup().addTo(map);
    const draftGroup = L.layerGroup().addTo(map);
    resultGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });

    mapRef.current = map;
    overlayGroupRef.current = group;
    userLocationLayerRef.current = userGroup;
    draftGroupRef.current = draftGroup;

    // Auto-center only on real browser GPS when on HTTPS; never jump automatically to approximate IP-PoP locations on HTTP
    if (typeof navigator !== 'undefined' && navigator.geolocation && window.isSecureContext) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (!mapRef.current || !userLocationLayerRef.current) return;
          userLocationLayerRef.current.clearLayers();
          L.circleMarker([lat, lng], {
            radius: 7,
            color: '#FFFFFF',
            weight: 2.5,
            fillColor: '#1A52D6',
            fillOpacity: 1,
          })
            .bindTooltip('Your Current GPS Location')
            .addTo(userLocationLayerRef.current);
          if (!hasFittedBoundsRef.current) {
            mapRef.current.setView([lat, lng], 15);
          }
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      userLocationLayerRef.current = null;
      draftGroupRef.current = null;
      resultGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    tileLayerRef.current = null;
    if (viewMode === 'plain') return; // only the network on a grey sheet
    const tileCfg = TILE_URLS[viewMode];
    tileLayerRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 20,
      maxNativeZoom: tileCfg.maxNativeZoom,
    }).addTo(map);
  }, [viewMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(Number(focusTarget?.lat)) || !Number.isFinite(Number(focusTarget?.lng))) return;
    const lat = Number(focusTarget!.lat);
    const lng = Number(focusTarget!.lng);
    if (lat === 0 && lng === 0) return;
    hasFittedBoundsRef.current = true;
    map.stop();
    map.setView([lat, lng], focusTarget!.zoom || 16, { animate: true });
    if (userLocationLayerRef.current) {
      userLocationLayerRef.current.clearLayers();
      L.circleMarker([lat, lng], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#1A52D6',
        fillOpacity: 1,
      })
        .bindTooltip('Selected Location')
        .addTo(userLocationLayerRef.current);
    }
  }, [focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      try {
        map.invalidateSize({ animate: false });
      } catch {}
    }, 120);
    return () => clearTimeout(t);
  }, [isFullscreen]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsTrigger === 0) return;
    const targetBounds = selectedOltId !== 'all' && filteredBoundsRef.current.length > 0
      ? filteredBoundsRef.current
      : allBoundsRef.current;
    if (targetBounds.length > 0) {
      map.stop();
      map.fitBounds(targetBounds, { padding: [50, 50], maxZoom: 17 });
    }
  }, [fitBoundsTrigger, selectedOltId]);

  useEffect(() => {
    const group = resultGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (routeLine.length > 1) L.polyline(routeLine.map((p) => [p.lat, p.lng] as L.LatLngTuple), { color: '#F59E0B', weight: 7, opacity: 0.75, interactive: false }).addTo(group);
    if (cutPlace) {
      L.circle([cutPlace.lat, cutPlace.lng], { radius: cutPlace.radius, color: '#DC2626', weight: 2, fillOpacity: 0.15 }).addTo(group);
      L.circleMarker([cutPlace.lat, cutPlace.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#DC2626', fillOpacity: 1 }).bindTooltip('Cut', { permanent: true }).addTo(group);
    }
  }, [routeLine, cutPlace]);

  useEffect(() => {
    const draftGroup = draftGroupRef.current;
    if (!draftGroup) return;
    draftGroup.clearLayers();
    if (draftCablePoints.length > 0) {
      const latLngs = draftCablePoints.map((p) => [p.lat, p.lng] as L.LatLngTuple);
      if (latLngs.length >= 2) {
        L.polyline(latLngs, { color: '#F59E0B', weight: 4, dashArray: '8, 6' }).addTo(draftGroup);
      }
      latLngs.forEach((pt, idx) => {
        L.circleMarker(pt, { radius: 6, color: '#fff', weight: 2, fillColor: idx === 0 ? '#10B981' : '#F59E0B', fillOpacity: 1 })
          .bindTooltip(`Pt ${idx + 1}`)
          .addTo(draftGroup);
      });
    }
  }, [draftCablePoints]);

  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    const render = () => {
      group.clearLayers();
      const bounds: L.LatLngTuple[] = [];
      const zoom = map.getZoom();

      // Round sign with a dark label above it and a small pointer, as linemen know it from other maps
      const sign = (fill: string, inside: string, o: { ring?: string; above?: string; aboveColour?: string; below?: string; pulse?: boolean; size?: number } = {}) => {
        const size = o.size || 28;
        return L.divIcon({
          className: 'gis-pin',
          html: `<div style="position:absolute;left:${-size / 2}px;top:${-size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${fill};border:2px solid ${o.ring || '#fff'};box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:700 10px Inter,sans-serif;color:#0f172a;${o.pulse ? 'animation:fiberCutPulse 1.2s ease-in-out infinite;' : ''}">${inside}</div>${
            o.above
              ? `<div style="position:absolute;bottom:${size / 2 + 6}px;transform:translateX(-50%);padding:3px 8px;border-radius:7px;background:${o.aboveColour || '#1f2433'};color:#fff;font:700 12px Inter,sans-serif;white-space:nowrap;">${escapeHtml(o.above)}<span style="position:absolute;left:50%;bottom:-4px;width:8px;height:8px;margin-left:-4px;transform:rotate(45deg);background:inherit"></span></div>`
              : ''
          }${
            o.below ? `<div style="position:absolute;top:${size / 2 + 3}px;transform:translateX(-50%);padding:0 5px;border-radius:5px;background:rgba(255,255,255,.92);color:#0f172a;font:600 10px/15px Inter,sans-serif;white-space:nowrap;">${escapeHtml(o.below)}</div>` : ''
          }`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
      };
      const createPin = (bg: string, glyph: string, label?: string, pulse = false) =>
        L.divIcon({
          className: 'gis-pin',
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="width:26px;height:26px;border-radius:9999px;background:${bg};color:#fff;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.45);${
              pulse ? 'animation:fiberCutPulse 1.2s ease-in-out infinite;' : ''
            }">${glyph}</div>
            ${
              label
                ? `<div style="margin-top:2px;padding:1px 6px;border-radius:9999px;background:rgba(15,23,42,0.88);color:#fff;font-size:10px;font-weight:700;white-space:nowrap;">${escapeHtml(
                    label
                  )}</div>`
                : ''
            }
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

      const visibleOnt = (o: any) => {
        if (!o.hasGps || !o.lat || !o.lng) return false;
        if (selectedOltId !== 'all') {
          const matchedOlt = olts.find((x) => String(x.id) === selectedOltId);
          if (matchedOlt && o.oltName !== matchedOlt.name && o.oltName !== matchedOlt.ipAddress) return false;
        }
        if (o.status === 'online' && !displayOptions.showOnline) return false;
        if (o.status === 'offline' && !displayOptions.showOffline) return false;
        if (o.status === 'unknown' && !displayOptions.showUnknown) return false;
        return true;
      };

      // 1. Fiber Cable Routes (real GeoJSON/polyline coordinates only)
      if (displayOptions.showPaths) {
        for (const seg of segments) {
          const isCut = seg.status === 'cut';
          let coords: L.LatLngTuple[] = [];
          if (Array.isArray(seg.coordinates) && seg.coordinates.length >= 2) {
            coords = seg.coordinates
              .filter((c: any) => Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)))
              .map((c: any) => [Number(c.lat), Number(c.lng)] as L.LatLngTuple);
          } else {
            const idOf = (v: any) => String(v?._id ?? v ?? '');
            const ends = [nodes.find((n) => n.id === idOf(seg.fromNodeId)) || olts.find((o) => o.id === seg.fromOltId), nodes.find((n) => n.id === idOf(seg.toNodeId))];
            if (ends.every((e) => e?.lat && e?.lng)) coords = ends.map((e) => [Number(e.lat), Number(e.lng)] as L.LatLngTuple);
          }
          if (coords.length >= 2) {
            coords.forEach((p) => bounds.push(p));
            const line = L.polyline(coords, {
              color: isCut ? '#EF4444' : ['attenuated', 'maintenance'].includes(seg.status) ? '#F59E0B' : displayOptions.traceFaults ? '#94A3B8' : CABLE_COLOURS[seg.category as keyof typeof CABLE_COLOURS] || CABLE_COLOURS.DISTRIBUTION,
              weight: isCut ? 5 : 4,
              dashArray: isCut ? '10, 6' : undefined,
              opacity: 0.9,
            }).addTo(group);
            line.on('click', () => onSelectElementRef.current({ type: 'SEGMENT', data: seg }));
            if (isCut) {
              const mid = coords[Math.floor(coords.length / 2)];
              L.marker(mid, { icon: createPin('#DC2626', '✂', `CUT: ${seg.code}`, true) })
                .addTo(group)
                .on('click', () => onSelectElementRef.current({ type: 'SEGMENT', data: seg }));
            }
          }
        }
      }

      // The drop from each house to its box
      if (displayOptions.showPaths && displayOptions.showOnus && !(clusterEnabled && zoom < 15 && onts.filter((o) => o.hasGps).length > 15)) {
        const boxes = new Map(nodes.filter((x) => x.lat && x.lng).map((x) => [String(x.id), x]));
        for (const o of onts) {
          const box = o.hasGps && o.fatBoxId && boxes.get(String(o.fatBoxId));
          if (!box || (selectedOltId !== 'all' && !visibleOnt(o))) continue;
          L.polyline([[Number(box.lat), Number(box.lng)], [o.lat, o.lng]], { color: o.status === 'offline' ? '#EF4444' : CABLE_COLOURS.DROP, weight: 2.5, dashArray: '6, 6', opacity: 0.9, interactive: false }).addTo(group);
        }
      }

      // 2. OLTs (only OLTs with real GPS)
      for (const olt of olts) {
        if (selectedOltId !== 'all' && String(olt.id) !== selectedOltId) continue;
        if (!olt.lat || !olt.lng) continue;
        const pos: L.LatLngTuple = [Number(olt.lat), Number(olt.lng)];
        bounds.push(pos);
        const bg = olt.status === 'online' ? '#1A52D6' : olt.status === 'offline' ? '#EF4444' : '#5B6B82';
        L.marker(pos, { icon: createPin(bg, 'OLT', olt.code) })
          .addTo(group)
          .on('click', () => onSelectElementRef.current({ type: 'OLT', data: olt }));
      }

      // 3. Splitters, Joint Boxes & Poles
      for (const node of nodes) {
        if (!node.lat || !node.lng) continue;
        const isSplitter = String(node.type || '').includes('SPLITTER');
        if (isSplitter && !displayOptions.showSplitters) continue;
        if (!isSplitter && !displayOptions.showLandmarks) continue;
        const isFaulty = node.status === 'fault';
        const pos: L.LatLngTuple = [Number(node.lat), Number(node.lng)];
        bounds.push(pos);
        const glyph = isSplitter ? (node.splitterRatio ? `1:${node.splitterRatio}` : 'SPL') : node.type === 'FAT_NAP_BOX' ? 'FAT' : node.type === 'MANHOLE' ? 'MH' : node.type === 'CENTRAL_OFFICE' ? 'CO' : 'JB';
        const fill = isFaulty ? '#F87171' : node.status === 'planned' ? '#CBD5E1' : node.status === 'maintenance' ? '#FBBF24' : isSplitter ? '#A78BFA' : '#4DA3F5';
        const below = displayOptions.showJbNames && zoom >= 15 ? node.name : undefined;
        const icon = node.type === 'POLE' && !isFaulty
          ? L.divIcon({ className: 'gis-pin', html: `<div style="position:absolute;transform:translate(-50%,-85%)">${POLE_ICON}</div>${below ? `<div style="position:absolute;top:6px;transform:translateX(-50%);font:600 10px Inter,sans-serif;white-space:nowrap;background:rgba(255,255,255,.92);padding:0 5px;border-radius:5px">${escapeHtml(below)}</div>` : ''}`, iconSize: [0, 0], iconAnchor: [0, 0] })
          : sign(fill, node.type === 'POLE' ? 'P' : glyph, { ring: '#0f172a', below, pulse: isFaulty });
        L.marker(pos, { icon })
          .bindTooltip(`${escapeHtml(node.name)} (${escapeHtml(node.code)})`)
          .addTo(group)
          .on('click', () => onSelectElementRef.current({ type: 'NODE', data: node }));
      }

      // 4. Discovered ONTs (Green = Online, Red = Offline, Grey = Unknown) — real GPS only
      if (displayOptions.showOnus) {
        const gpsOnts = onts.filter(visibleOnt);

        const shouldCluster = clusterEnabled && zoom < 15 && gpsOnts.length > 15;
        if (shouldCluster) {
          const cell = zoom <= 11 ? 0.03 : zoom <= 13 ? 0.01 : 0.004;
          const buckets = new Map<string, any[]>();
          for (const o of gpsOnts) {
            const key = `${Math.floor(o.lat / cell)}:${Math.floor(o.lng / cell)}`;
            const arr = buckets.get(key) || [];
            arr.push(o);
            buckets.set(key, arr);
            bounds.push([o.lat, o.lng]);
          }
          for (const items of buckets.values()) {
            const avgLat = items.reduce((s, x) => s + x.lat, 0) / items.length;
            const avgLng = items.reduce((s, x) => s + x.lng, 0) / items.length;
            const off = items.filter((x) => x.status === 'offline').length;
            L.marker([avgLat, avgLng], {
              icon: createPin(off > 0 ? '#EF4444' : '#10B981', String(items.length), off > 0 ? `${off} offline` : `${items.length} routers`, off > 0),
            })
              .addTo(group)
              .on('click', () => map.flyTo([avgLat, avgLng], Math.min(17, zoom + 2)));
          }
        } else {
          for (const o of gpsOnts) {
            const bg = o.customerId && affectedCustomerIds.includes(o.customerId) ? '#F59E0B' : ROUTER_STATES[stateOf(o)].colour;
            bounds.push([o.lat, o.lng]);
            const m = L.marker([o.lat, o.lng], {
              icon: sign(bg, ROUTER_STATES[stateOf(o)].icon, {
                above: displayOptions.showRxPower && o.rxPowerDbm != null ? Number(o.rxPowerDbm).toFixed(2) : undefined,
                aboveColour: o.signal === 'critical' ? '#B91C1C' : o.signal === 'warning' ? '#B45309' : undefined,
                below: displayOptions.showOnuNames && zoom >= 15 ? o.customerName || o.serialNumber : undefined,
                pulse: o.status === 'offline',
              }),
              zIndexOffset: 500,
            })
              .bindTooltip(escapeHtml(o.customerName || o.serialNumber))
              .addTo(group);
            m.on('click', () => onSelectElementRef.current({ type: 'ONT', data: o }));
          }
        }
      }

      allBoundsRef.current = bounds;
      filteredBoundsRef.current = bounds;
      if (bounds.length > 0 && !hasFittedBoundsRef.current) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
        hasFittedBoundsRef.current = true;
      }
    };

    render();
    map.on('zoomend', render);
    return () => {
      map.off('zoomend', render);
    };
  }, [olts, nodes, segments, onts, displayOptions, selectedOltId, clusterEnabled, affectedCustomerIds]);

  return (
    <div
      className={`relative w-full overflow-hidden ${
        viewMode === 'plain' ? 'gis-plain ' : ''
      }${
        isFullscreen ? 'h-screen rounded-none border-0' : 'h-[640px] rounded-xl border border-slate-200 shadow-card'
      }`}
    >
      <div ref={containerRef} className={`w-full h-full z-0 ${mapTool !== 'select' ? '!cursor-crosshair' : ''}`} />
      {mapTool !== 'select' && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[500] px-4 py-1.5 rounded-full bg-brand-600 text-white text-xs font-semibold shadow-elevated">
          {mapTool === 'place_olt' && 'Click where the OLT is'}
          {mapTool === 'place_node' && 'Click where the box or splitter is'}
          {mapTool === 'pin_ont' && 'Click the house of this customer'}
          {mapTool === 'set_home' && 'Click your town or office'}
          {mapTool === 'draw_cable' && `Click the starting box, then along the road, then the end box (${draftCablePoints.length} points)`}
        </div>
      )}
    </div>
  );
};
