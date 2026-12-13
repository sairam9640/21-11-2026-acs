import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LeafletFiberMapProps {
  viewMode: 'satellite' | 'street' | 'dark';
  layers: any;
  activeFilters: {
    olts: boolean;
    splitters: boolean;
    fats: boolean;
    cables: boolean;
    customers: boolean;
  };
  fiberOutages: any[];
  onSelectElement: (el: { type: string; data: any }) => void;
}

const TILE_URLS: Record<'satellite' | 'street' | 'dark', { url: string; attribution: string }> = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{y}/{x}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{y}/{x}{r}.png',
    attribution: '&copy; CARTO &copy; OpenStreetMap',
  },
};

export const LeafletFiberMap: React.FC<LeafletFiberMapProps> = ({
  viewMode,
  layers,
  activeFilters,
  fiberOutages,
  onSelectElement,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [17.385, 78.4867],
      zoom: 12,
      zoomControl: true,
    });

    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.dark;
    const tile = L.tileLayer(tileCfg.url, { attribution: tileCfg.attribution, maxZoom: 19 }).addTo(map);
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tile;
    overlayGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  // Switch tile layer on viewMode change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.dark;
    tileLayerRef.current = L.tileLayer(tileCfg.url, { attribution: tileCfg.attribution, maxZoom: 19 }).addTo(map);
  }, [viewMode]);

  // Render GPS markers, cables, and pulsing fiber cut pins
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    const createBadgeIcon = (bg: string, label: string, pulse = false) =>
      L.divIcon({
        className: 'custom-gis-marker',
        html: `<div style="display:flex;align-items:center;gap:4px;padding:3px 7px;border-radius:9999px;background:${bg};color:#fff;font-size:10px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.45);white-space:nowrap;${
          pulse ? 'animation:fiberCutPulse 1.2s ease-in-out infinite;' : ''
        }">${label}</div>`,
        iconSize: [0, 0],
        iconAnchor: [16, 12],
      });

    // 1. Fiber Cable Polylines
    if (activeFilters.cables && Array.isArray(layers?.segments)) {
      for (const seg of layers.segments) {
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
          coords.forEach((pt) => bounds.push(pt));
          const line = L.polyline(coords, {
            color: isCut ? '#F43F5E' : '#38BDF8',
            weight: isCut ? 4 : 3,
            dashArray: isCut ? '8, 6' : undefined,
            opacity: 0.9,
          }).addTo(group);

          line.bindTooltip(`${seg.code} • ${seg.lengthMeters || 0}m${isCut ? ' • FIBER CUT' : ''}`);
          line.on('click', () => onSelectElement({ type: 'SEGMENT', data: seg }));

          if (isCut) {
            const mid = coords[Math.floor(coords.length / 2)];
            const cutMarker = L.marker(mid, {
              icon: createBadgeIcon('#E11D48', `CUT: ${seg.code}`, true),
            }).addTo(group);
            cutMarker.on('click', () => onSelectElement({ type: 'SEGMENT', data: seg }));
          }
        }
      }
    }

    // 2. OLTs
    if (activeFilters.olts && Array.isArray(layers?.olts)) {
      for (const olt of layers.olts) {
        if (!olt.lat || !olt.lng) continue;
        const pos: L.LatLngTuple = [Number(olt.lat), Number(olt.lng)];
        bounds.push(pos);
        const hasOutage = fiberOutages.some(
          (o: any) => String(o.oltName || '').toLowerCase() === String(olt.name || '').toLowerCase()
        );
        const marker = L.marker(pos, {
          icon: createBadgeIcon(hasOutage ? '#E11D48' : '#2563EB', `OLT: ${olt.code}`, hasOutage),
        }).addTo(group);
        marker.bindTooltip(`${olt.name} (${olt.ipAddress})`);
        marker.on('click', () => onSelectElement({ type: 'OLT', data: olt }));
      }
    }

    // 3. Splitters & FAT Boxes
    if (Array.isArray(layers?.nodes)) {
      for (const node of layers.nodes) {
        if (!node.lat || !node.lng) continue;
        const isSplitter = String(node.type || '').includes('SPLITTER');
        if (isSplitter && !activeFilters.splitters) continue;
        if (!isSplitter && !activeFilters.fats) continue;

        const isFaulty = ['FAULTY', 'OFFLINE', 'CUT'].includes(String(node.status || '').toUpperCase());
        const pos: L.LatLngTuple = [Number(node.lat), Number(node.lng)];
        bounds.push(pos);
        const marker = L.marker(pos, {
          icon: createBadgeIcon(
            isFaulty ? '#E11D48' : isSplitter ? '#059669' : '#7C3AED',
            `${isFaulty ? 'CUT: ' : ''}${node.code}`,
            isFaulty
          ),
        }).addTo(group);
        marker.bindTooltip(`${node.name} (${node.usedCapacity}/${node.totalCapacity})`);
        marker.on('click', () => onSelectElement({ type: 'NODE', data: node }));
      }
    }

    // 4. Customer Drop ONTs
    if (activeFilters.customers && Array.isArray(layers?.customers)) {
      for (const c of layers.customers) {
        if (!c.lat || !c.lng) continue;
        const isLos = c.opticalStatus === 'loss_of_signal' || c.offlineReason === 'OPTICAL_LOS';
        const isOffline = c.ontStatus === 'offline';
        const pos: L.LatLngTuple = [Number(c.lat), Number(c.lng)];
        bounds.push(pos);

        const circle = L.circleMarker(pos, {
          radius: isLos ? 8 : 6,
          color: '#FFFFFF',
          weight: 2,
          fillColor: isLos ? '#F43F5E' : isOffline ? '#F59E0B' : '#10B981',
          fillOpacity: 0.95,
        }).addTo(group);
        circle.bindTooltip(`${c.name} (${c.ontSerial || 'No ONT'})${isLos ? ' • FIBER CUT (LOS)' : ''}`);
        circle.on('click', () => onSelectElement({ type: 'CUSTOMER', data: c }));
      }
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
  }, [layers, activeFilters, fiberOutages, onSelectElement]);

  const hasAnyGps = Boolean(
    layers?.olts?.some((o: any) => o.lat && o.lng) ||
      layers?.nodes?.some((n: any) => n.lat && n.lng) ||
      layers?.customers?.some((c: any) => c.lat && c.lng)
  );

  return (
    <div className="relative w-full h-[480px] rounded-xl overflow-hidden border border-slate-700/60">
      <div ref={containerRef} className="w-full h-full z-0" />
      {!hasAnyGps && (
        <div className="absolute bottom-3 left-3 z-[500] px-3 py-1.5 rounded-lg bg-slate-900/90 border border-amber-500/40 text-[11px] text-amber-200 shadow-lg">
          No GPS coordinates configured on OLTs/Nodes yet — add lat/lng or switch to Topology Mode.
        </div>
      )}
    </div>
  );
};
