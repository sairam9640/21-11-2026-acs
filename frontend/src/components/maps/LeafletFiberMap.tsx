import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapToolMode = 'select' | 'place_olt' | 'place_node' | 'draw_cable' | 'pin_customer';

export interface MapDisplayOptions {
  showLandmarks: boolean;
  showPaths: boolean;
  showOnus: boolean;
  showSplitters: boolean;
  showOnline: boolean;
  showOffline: boolean;
  showWireDown: boolean;
  showRxPower: boolean;
  showOnuNames: boolean;
  showJbNames: boolean;
  traceWireDown: boolean;
}

interface LeafletFiberMapProps {
  viewMode: 'satellite' | 'street' | 'dark';
  layers: any;
  displayOptions: MapDisplayOptions;
  selectedOltId?: string;
  fiberOutages: any[];
  mapTool?: MapToolMode;
  draftCablePoints?: Array<{ lat: number; lng: number; label?: string }>;
  draftPathStyle?: { color: string; style: 'solid' | 'dashed'; weight: number };
  focusTarget?: { lat: number; lng: number; zoom?: number; ts: number } | null;
  fitBoundsTrigger?: number;
  clusterEnabled?: boolean;
  onMapClick?: (lat: number, lng: number) => void;
  onSelectElement: (el: { type: string; data: any }) => void;
}

const CUSTOM_TILE_URL = (import.meta as any).env?.VITE_MAP_TILE_URL || '';

const TILE_URLS: Record<'satellite' | 'street' | 'dark', { url: string; attribution: string }> = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
  street: {
    url: CUSTOM_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{y}/{x}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; OpenStreetMap contributors',
  },
  dark: {
    url: CUSTOM_TILE_URL || 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{y}/{x}{r}.png',
    attribution: CUSTOM_TILE_URL ? 'Self-Hosted Map Tiles' : '&copy; CARTO &copy; OpenStreetMap',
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
  layers,
  displayOptions,
  selectedOltId = 'all',
  fiberOutages,
  mapTool = 'select',
  draftCablePoints = [],
  draftPathStyle = { color: '#10B981', style: 'solid', weight: 4 },
  focusTarget,
  fitBoundsTrigger = 0,
  clusterEnabled = true,
  onMapClick,
  onSelectElement,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedBoundsRef = useRef(false);
  const allBoundsRef = useRef<L.LatLngTuple[]>([]);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [17.385, 78.4867],
      zoom: 13,
      zoomControl: true,
    });

    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.satellite;
    const tile = L.tileLayer(tileCfg.url, { attribution: tileCfg.attribution, maxZoom: 19 }).addTo(map);
    const group = L.layerGroup().addTo(map);
    const draftGroup = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });

    mapRef.current = map;
    tileLayerRef.current = tile;
    overlayGroupRef.current = group;
    draftGroupRef.current = draftGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      draftGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    const tileCfg = TILE_URLS[viewMode] || TILE_URLS.satellite;
    tileLayerRef.current = L.tileLayer(tileCfg.url, { attribution: tileCfg.attribution, maxZoom: 19 }).addTo(map);
  }, [viewMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget || !focusTarget.lat || !focusTarget.lng) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom || 17, { duration: 0.7 });
  }, [focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsTrigger === 0 || allBoundsRef.current.length === 0) return;
    map.fitBounds(allBoundsRef.current, { padding: [50, 50], maxZoom: 17 });
  }, [fitBoundsTrigger]);

  // Render live draft fiber path with ISP Saviour styling
  useEffect(() => {
    const draftGroup = draftGroupRef.current;
    if (!draftGroup) return;
    draftGroup.clearLayers();

    if (draftCablePoints.length > 0) {
      const latLngs = draftCablePoints.map((p) => [p.lat, p.lng] as L.LatLngTuple);
      if (latLngs.length >= 2) {
        L.polyline(latLngs, {
          color: draftPathStyle.color || '#10B981',
          weight: draftPathStyle.weight || 4,
          dashArray: draftPathStyle.style === 'dashed' ? '10, 6' : undefined,
          opacity: 0.95,
        }).addTo(draftGroup);
      }
      latLngs.forEach((pt, idx) => {
        L.circleMarker(pt, {
          radius: 6,
          color: '#FFFFFF',
          weight: 2,
          fillColor: idx === 0 ? '#2563EB' : draftPathStyle.color || '#10B981',
          fillOpacity: 1,
        })
          .bindTooltip(draftCablePoints[idx].label || `Point ${idx + 1}`)
          .addTo(draftGroup);
      });
    }
  }, [draftCablePoints, draftPathStyle]);

  // Render ISP Saviour-style pins, dark floating pills, fiber paths & rich popups
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    const renderLayers = () => {
      group.clearLayers();
      const bounds: L.LatLngTuple[] = [];
      const currentZoom = map.getZoom();

      const createCircularPin = (bg: string, glyph: string, labelText?: string, pulse = false) =>
        L.divIcon({
          className: 'ispsaviour-pin',
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);pointer-events:auto;">
            <div style="width:26px;height:26px;border-radius:9999px;background:${bg};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.45);${
              pulse ? 'animation:fiberCutPulse 1.2s ease-in-out infinite;' : ''
            }">${glyph}</div>
            ${
              labelText
                ? `<div style="margin-top:3px;padding:1px 7px;border-radius:9999px;background:rgba(15,23,42,0.88);color:#fff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.18);">${escapeHtml(
                    labelText
                  )}</div>`
                : ''
            }
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

      const buildGoogleMapsLink = (lat: number, lng: number) =>
        `<a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:8px;font-size:11px;font-weight:700;color:#2563EB;text-decoration:none;">Open in Google Maps &rarr;</a>`;

      // 1. Fiber Paths
      if (displayOptions.showPaths && Array.isArray(layers?.segments)) {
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
            const lineColor = isCut
              ? '#EF4444'
              : displayOptions.traceWireDown
              ? '#64748B'
              : '#10B981';
            const line = L.polyline(coords, {
              color: lineColor,
              weight: isCut ? 5 : 4,
              dashArray: isCut ? '10, 6' : undefined,
              opacity: 0.92,
            }).addTo(group);

            line.bindPopup(
              `<div style="min-width:190px;font-family:Inter,sans-serif;">
                <div style="background:${isCut ? '#FEE2E2' : '#ECFDF5'};color:${
                  isCut ? '#991B1B' : '#065F46'
                };padding:6px 10px;border-radius:8px;font-weight:700;font-size:12px;margin-bottom:6px;">
                  ${escapeHtml(seg.name)} (${escapeHtml(seg.code)})
                </div>
                <div style="font-size:11px;color:#334155;line-height:1.5;">
                  <div><b>Length:</b> ${seg.lengthMeters || 0} m</div>
                  <div><b>Cores:</b> ${seg.liveCores || 0}/${seg.totalCores || 24}</div>
                  <div><b>Status:</b> ${isCut ? '<span style="color:#DC2626;font-weight:700;">FIBER CUT</span>' : 'ACTIVE'}</div>
                </div>
              </div>`
            );
            line.on('click', () => onSelectElement({ type: 'SEGMENT', data: seg }));

            if (isCut) {
              const mid = coords[Math.floor(coords.length / 2)];
              const cutMarker = L.marker(mid, {
                icon: createCircularPin('#DC2626', '✂', `CUT: ${seg.code}`, true),
              }).addTo(group);
              cutMarker.on('click', () => onSelectElement({ type: 'SEGMENT', data: seg }));
            }
          }
        }
      }

      // 2. OLTs
      if (Array.isArray(layers?.olts)) {
        for (const olt of layers.olts) {
          if (selectedOltId !== 'all' && String(olt.id) !== selectedOltId) continue;
          if (!olt.lat || !olt.lng) continue;
          const pos: L.LatLngTuple = [Number(olt.lat), Number(olt.lng)];
          bounds.push(pos);
          const hasOutage = fiberOutages.some(
            (o: any) => String(o.oltName || '').toLowerCase() === String(olt.name || '').toLowerCase()
          );
          const marker = L.marker(pos, {
            icon: createCircularPin(hasOutage ? '#DC2626' : '#1D4ED8', 'OLT', olt.code, hasOutage),
          }).addTo(group);
          marker.bindPopup(
            `<div style="min-width:200px;font-family:Inter,sans-serif;">
              <div style="background:#EFF6FF;color:#1E40AF;padding:6px 10px;border-radius:8px;font-weight:700;font-size:12px;margin-bottom:6px;">
                ${escapeHtml(olt.name)} (${escapeHtml(olt.code)})
              </div>
              <div style="font-size:11px;color:#334155;line-height:1.5;">
                <div><b>IP:</b> ${escapeHtml(olt.ipAddress)}</div>
                <div><b>Vendor:</b> ${escapeHtml(olt.vendor)} ${escapeHtml(olt.modelName)}</div>
                <div><b>PON Ports:</b> ${olt.totalPonPorts || 0}</div>
              </div>
              ${buildGoogleMapsLink(pos[0], pos[1])}
            </div>`
          );
          marker.on('click', () => onSelectElement({ type: 'OLT', data: olt }));
        }
      }

      // 3. Landmarks (Joint Box, Pole, Loop) & Splitters (C/S)
      if (Array.isArray(layers?.nodes)) {
        for (const node of layers.nodes) {
          if (selectedOltId !== 'all' && node.oltId && String(node.oltId) !== selectedOltId) continue;
          if (!node.lat || !node.lng) continue;
          const isSplitter = String(node.type || '').includes('SPLITTER');
          if (isSplitter && !displayOptions.showSplitters) continue;
          if (!isSplitter && !displayOptions.showLandmarks) continue;

          const isFaulty = ['FAULTY', 'OFFLINE', 'CUT'].includes(String(node.status || '').toUpperCase());
          const pos: L.LatLngTuple = [Number(node.lat), Number(node.lng)];
          bounds.push(pos);
          const glyph = isSplitter ? 'S' : String(node.type || '').includes('POLE') ? 'P' : 'JB';
          const bg = isFaulty ? '#DC2626' : isSplitter ? '#0284C7' : '#7C3AED';
          const label = displayOptions.showJbNames ? node.code : undefined;

          const marker = L.marker(pos, {
            icon: createCircularPin(bg, glyph, label, isFaulty),
          }).addTo(group);
          marker.bindPopup(
            `<div style="min-width:200px;font-family:Inter,sans-serif;">
              <div style="background:${isFaulty ? '#FEE2E2' : '#F5F3FF'};color:${
                isFaulty ? '#991B1B' : '#5B21B6'
              };padding:6px 10px;border-radius:8px;font-weight:700;font-size:12px;margin-bottom:6px;">
                ${escapeHtml(node.name)} (${escapeHtml(node.code)})
              </div>
              <div style="font-size:11px;color:#334155;line-height:1.5;">
                <div><b>Type:</b> ${escapeHtml(node.type)}</div>
                <div><b>Capacity:</b> ${node.usedCapacity || 0} / ${node.totalCapacity || 0}</div>
                <div><b>Address:</b> ${escapeHtml(node.address)}</div>
              </div>
              ${buildGoogleMapsLink(pos[0], pos[1])}
            </div>`
          );
          marker.on('click', () => onSelectElement({ type: 'NODE', data: node }));
        }
      }

      // 4. Customer ONUs (Green=Online, Red=Offline/Wire-Down, Grey=Unknown) + Dark Floating Labels
      if (displayOptions.showOnus && Array.isArray(layers?.customers)) {
        const gpsCustomers = layers.customers.filter((c: any) => {
          if (!c.lat || !c.lng) return false;
          if (selectedOltId !== 'all' && c.oltId && String(c.oltId) !== selectedOltId) return false;
          const isOnline = c.ontStatus === 'online' && c.opticalStatus !== 'loss_of_signal' && c.offlineReason !== 'OPTICAL_LOS';
          const isWireDown = c.opticalStatus === 'loss_of_signal' || c.offlineReason === 'OPTICAL_LOS';
          const isOffline = !isOnline && (c.ontStatus === 'offline' || isWireDown);
          if (isOnline && !displayOptions.showOnline) return false;
          if (isOffline && !isWireDown && !displayOptions.showOffline) return false;
          if (isWireDown && !displayOptions.showWireDown && !displayOptions.showOffline) return false;
          return true;
        });

        const shouldCluster = clusterEnabled && currentZoom < 15 && gpsCustomers.length > 15;
        if (shouldCluster) {
          const cellSize = currentZoom <= 11 ? 0.03 : currentZoom <= 13 ? 0.01 : 0.004;
          const buckets = new Map<string, any[]>();
          for (const c of gpsCustomers) {
            const key = `${Math.floor(Number(c.lat) / cellSize)}:${Math.floor(Number(c.lng) / cellSize)}`;
            const arr = buckets.get(key) || [];
            arr.push(c);
            buckets.set(key, arr);
            bounds.push([Number(c.lat), Number(c.lng)]);
          }

          for (const items of buckets.values()) {
            const avgLat = items.reduce((s, x) => s + Number(x.lat), 0) / items.length;
            const avgLng = items.reduce((s, x) => s + Number(x.lng), 0) / items.length;
            const offlineCount = items.filter(
              (x) => x.ontStatus === 'offline' || x.opticalStatus === 'loss_of_signal' || x.offlineReason === 'OPTICAL_LOS'
            ).length;
            const bg = offlineCount > 0 ? '#EF4444' : '#10B981';
            const clusterMarker = L.marker([avgLat, avgLng], {
              icon: createCircularPin(
                bg,
                String(items.length),
                offlineCount > 0 ? `${offlineCount} down` : `${items.length} ONUs`,
                offlineCount > 0
              ),
            }).addTo(group);
            clusterMarker.on('click', () => map.flyTo([avgLat, avgLng], Math.min(17, currentZoom + 2)));
          }
        } else {
          for (const c of gpsCustomers) {
            const isOnline = c.ontStatus === 'online' && c.opticalStatus !== 'loss_of_signal' && c.offlineReason !== 'OPTICAL_LOS';
            const isWireDown = c.opticalStatus === 'loss_of_signal' || c.offlineReason === 'OPTICAL_LOS';
            const isOffline = !isOnline && (c.ontStatus === 'offline' || isWireDown);
            const bg = isOnline ? '#10B981' : isOffline ? '#EF4444' : '#64748B';
            const pos: L.LatLngTuple = [Number(c.lat), Number(c.lng)];
            bounds.push(pos);

            const parts: string[] = [];
            if (displayOptions.showOnuNames) parts.push(c.name || c.accountNumber);
            if (displayOptions.showRxPower && c.rxPowerDbm !== undefined && c.rxPowerDbm !== null) {
              parts.push(`${c.rxPowerDbm} dBm`);
            }
            const pillLabel = parts.length > 0 ? parts.join(' • ') : undefined;

            const marker = L.marker(pos, {
              icon: createCircularPin(bg, 'ONT', pillLabel, isWireDown),
            }).addTo(group);

            const statusBadge = isOnline
              ? '<span style="background:#DCFCE7;color:#166534;padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:700;">Online</span>'
              : isWireDown
              ? '<span style="background:#FEE2E2;color:#991B1B;padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:700;">Wire Down</span>'
              : isOffline
              ? '<span style="background:#FEE2E2;color:#991B1B;padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:700;">Offline</span>'
              : '<span style="background:#F1F5F9;color:#475569;padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:700;">Unknown</span>';

            marker.bindPopup(
              `<div style="min-width:215px;font-family:Inter,sans-serif;">
                <div style="background:${isOffline ? '#FFF1F2' : '#ECFDF5'};padding:7px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <span style="font-weight:800;font-size:12px;color:#0F172A;">${escapeHtml(c.name)}</span>
                  ${statusBadge}
                </div>
                <div style="font-size:11px;color:#334155;line-height:1.6;">
                  <div><b>Account:</b> ${escapeHtml(c.accountNumber)}</div>
                  <div><b>Serial:</b> <span style="font-family:monospace;">${escapeHtml(c.ontSerial || 'Unbound')}</span></div>
                  <div><b>RX Power:</b> ${c.rxPowerDbm !== undefined && c.rxPowerDbm !== null ? `${c.rxPowerDbm} dBm` : 'N/A'}</div>
                  <div><b>TX Power:</b> ${c.txPowerDbm !== undefined && c.txPowerDbm !== null ? `${c.txPowerDbm} dBm` : 'N/A'}</div>
                  <div><b>Drop:</b> ${c.dropCableLengthMeters ? `${c.dropCableLengthMeters} m` : 'N/A'}</div>
                </div>
                ${buildGoogleMapsLink(pos[0], pos[1])}
              </div>`
            );
            marker.on('click', () => onSelectElement({ type: 'CUSTOMER', data: c }));
          }
        }
      }

      allBoundsRef.current = bounds;
      if (bounds.length > 0 && !hasFittedBoundsRef.current) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
        hasFittedBoundsRef.current = true;
      }
    };

    renderLayers();
    map.on('zoomend', renderLayers);
    return () => {
      map.off('zoomend', renderLayers);
    };
  }, [layers, displayOptions, selectedOltId, fiberOutages, clusterEnabled, onSelectElement]);

  return (
    <div className="relative w-full h-[680px] rounded-2xl overflow-hidden border border-slate-300/80 shadow-xl">
      <div
        ref={containerRef}
        className={`w-full h-full z-0 ${mapTool !== 'select' ? '!cursor-crosshair' : ''}`}
      />
      {mapTool !== 'select' && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[500] px-4 py-1.5 rounded-full bg-blue-600/95 text-white text-xs font-bold shadow-lg flex items-center gap-2 backdrop-blur-sm">
          <span className="w-2 h-2 rounded-full bg-white animate-ping" />
          <span>
            {mapTool === 'place_olt' && 'Add Mode — Click anywhere on the map to place an OLT'}
            {mapTool === 'place_node' && 'Add Mode — Click anywhere on the map to place a Splitter / Joint Box / Pole'}
            {mapTool === 'pin_customer' && 'Pin Mode — Click anywhere on the map to set Subscriber ONT GPS'}
            {mapTool === 'draw_cable' && `Easy Path Mode — Click poles/nodes along the route (${draftCablePoints.length} pts)`}
          </span>
        </div>
      )}
    </div>
  );
};
