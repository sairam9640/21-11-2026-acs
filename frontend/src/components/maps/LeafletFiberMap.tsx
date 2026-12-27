import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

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
  viewMode: 'street' | 'dark' | 'satellite';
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
  onMapClick?: (lat: number, lng: number) => void;
  onSelectElement: (el: { type: string; data: any }) => void;
}

const CUSTOM_TILE_URL = (import.meta as any).env?.VITE_MAP_TILE_URL || '';

const TILE_URLS: Record<'street' | 'dark' | 'satellite', { url: string; attribution: string; maxNativeZoom: number }> = {
  street: {
    url: CUSTOM_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{y}/{x}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; OpenStreetMap contributors',
    maxNativeZoom: 18,
  },
  dark: {
    url: CUSTOM_TILE_URL || 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{y}/{x}{r}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; CARTO &copy; OpenStreetMap',
    maxNativeZoom: 18,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxNativeZoom: 17,
  },
};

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
  onMapClick,
  onSelectElement,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);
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

    const map = L.map(containerRef.current, { center: initialCenter, zoom: initialZoom, zoomControl: true });
    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.street;
    const tile = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
      maxNativeZoom: tileCfg.maxNativeZoom,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    const userGroup = L.layerGroup().addTo(map);
    const draftGroup = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });

    mapRef.current = map;
    tileLayerRef.current = tile;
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
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.street;
    tileLayerRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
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

      // 1. Fiber Cable Routes (real GeoJSON/polyline coordinates only)
      if (displayOptions.showPaths) {
        for (const seg of segments) {
          const isCut = ['CUT', 'FAULTY', 'DAMAGED', 'BREAK'].includes(String(seg.status || '').toUpperCase());
          let coords: L.LatLngTuple[] = [];
          if (Array.isArray(seg.coordinates) && seg.coordinates.length >= 2) {
            coords = seg.coordinates
              .filter((c: any) => Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)))
              .map((c: any) => [Number(c.lat), Number(c.lng)] as L.LatLngTuple);
          } else if (seg.fromNodeId?.location?.lat && seg.toNodeId?.location?.lat) {
            coords = [
              [seg.fromNodeId.location.lat, seg.fromNodeId.location.lng],
              [seg.toNodeId.location.lat, seg.toNodeId.location.lng],
            ];
          }
          if (coords.length >= 2) {
            coords.forEach((p) => bounds.push(p));
            const line = L.polyline(coords, {
              color: isCut ? '#EF4444' : displayOptions.traceFaults ? '#5B6B82' : '#10B981',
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
        const isFaulty = ['FAULTY', 'OFFLINE', 'CUT'].includes(String(node.status || '').toUpperCase());
        const pos: L.LatLngTuple = [Number(node.lat), Number(node.lng)];
        bounds.push(pos);
        const glyph = isSplitter ? 'S' : String(node.type || '').includes('POLE') ? 'P' : 'JB';
        L.marker(pos, {
          icon: createPin(isFaulty ? '#EF4444' : isSplitter ? '#1A52D6' : '#7C3AED', glyph, displayOptions.showJbNames ? node.code : undefined, isFaulty),
        })
          .addTo(group)
          .on('click', () => onSelectElementRef.current({ type: 'NODE', data: node }));
      }

      // 4. Discovered ONTs (Green = Online, Red = Offline, Grey = Unknown) — real GPS only
      if (displayOptions.showOnus) {
        const gpsOnts = onts.filter((o) => {
          if (!o.hasGps || !o.lat || !o.lng) return false;
          if (selectedOltId !== 'all') {
            const matchedOlt = olts.find((x) => String(x.id) === selectedOltId);
            if (matchedOlt && o.oltName !== matchedOlt.name && o.oltName !== matchedOlt.ipAddress) return false;
          }
          if (o.status === 'online' && !displayOptions.showOnline) return false;
          if (o.status === 'offline' && !displayOptions.showOffline) return false;
          if (o.status === 'unknown' && !displayOptions.showUnknown) return false;
          return true;
        });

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
              icon: createPin(off > 0 ? '#EF4444' : '#10B981', String(items.length), off > 0 ? `${off} offline` : `${items.length} ONTs`, off > 0),
            })
              .addTo(group)
              .on('click', () => map.flyTo([avgLat, avgLng], Math.min(17, zoom + 2)));
          }
        } else {
          for (const o of gpsOnts) {
            const bg = o.status === 'online' ? '#10B981' : o.status === 'offline' ? '#EF4444' : '#5B6B82';
            const parts: string[] = [];
            if (displayOptions.showOnuNames) parts.push(o.customerName || o.serialNumber);
            if (displayOptions.showRxPower && o.rxPowerDbm !== null) parts.push(`${o.rxPowerDbm} dBm`);
            bounds.push([o.lat, o.lng]);
            const m = L.marker([o.lat, o.lng], {
              icon: createPin(bg, 'ONT', parts.length > 0 ? parts.join(' • ') : undefined, o.status === 'offline'),
            }).addTo(group);
            m.bindPopup(
              `<div style="min-width:210px;font-family:Inter,sans-serif;font-size:11px;">
                <div style="font-weight:800;font-size:12px;margin-bottom:4px;">${escapeHtml(o.customerName || o.serialNumber)}</div>
                <div><b>Serial:</b> ${escapeHtml(o.serialNumber)}</div>
                <div><b>Status:</b> ${escapeHtml(String(o.status || 'unknown').toUpperCase())}</div>
                <div><b>RX / TX:</b> ${o.rxPowerDbm ?? 'N/A'} / ${o.txPowerDbm ?? 'N/A'} dBm</div>
                <div><b>Distance:</b> ${o.distanceMeters !== null ? `${o.distanceMeters} m` : 'N/A'}</div>
                <div><b>OLT / PON:</b> ${escapeHtml(o.oltName || 'N/A')} / ${escapeHtml(o.ponPort || 'N/A')}</div>
                <a href="https://www.google.com/maps?q=${o.lat},${o.lng}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;color:#1A52D6;font-weight:700;">Open in Google Maps &rarr;</a>
              </div>`
            );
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
  }, [olts, nodes, segments, onts, displayOptions, selectedOltId, clusterEnabled]);

  return (
    <div
      className={`relative w-full overflow-hidden ${
        isFullscreen ? 'h-screen rounded-none border-0' : 'h-[640px] rounded-xl border border-slate-200 shadow-card'
      }`}
    >
      <div ref={containerRef} className={`w-full h-full z-0 ${mapTool !== 'select' ? '!cursor-crosshair' : ''}`} />
      {mapTool !== 'select' && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[500] px-4 py-1.5 rounded-full bg-brand-600 text-white text-xs font-semibold shadow-elevated">
          {mapTool === 'place_olt' && 'Click map to set real GPS for OLT'}
          {mapTool === 'place_node' && 'Click map to place Splitter / Joint Box / Pole'}
          {mapTool === 'pin_ont' && 'Click map to save real GPS for selected ONT/Customer'}
          {mapTool === 'set_home' && 'Click map to set your saved base / town location'}
          {mapTool === 'draw_cable' && `Click along route to draw Fiber Cable (${draftCablePoints.length} pts)`}
        </div>
      )}
    </div>
  );
};
