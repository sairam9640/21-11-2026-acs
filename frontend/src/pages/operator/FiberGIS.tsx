import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Cable,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  RefreshCw,
  Server,
  ShieldAlert,
  Split,
  Sun,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { LeafletFiberMap, MapDisplayOptions, MapToolMode } from '../../components/maps/LeafletFiberMap.js';
import { api } from '../../services/api.js';
import { subscribeTenantRealtime } from '../../services/socketService.js';
import { useAuth } from '../../context/AuthContext.js';

export const FiberGIS: React.FC = () => {
  const { tenant } = useAuth();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<'map' | 'topology' | 'unplaced'>('map');
  const [viewMode, setViewMode] = useState<'street' | 'dark' | 'satellite'>('street');
  const [selectedOltId, setSelectedOltId] = useState<string>('all');
  const [selectedElement, setSelectedElement] = useState<{ type: string; data: any } | null>(null);
  const [lastSync, setLastSync] = useState<Date>(new Date());
  const [notice, setNotice] = useState<string | null>(null);

  const [mapTool, setMapTool] = useState<MapToolMode>('select');
  const [draftCablePoints, setDraftCablePoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const [pinOntTarget, setPinOntTarget] = useState<any>(null);
  const [mapSearch, setMapSearch] = useState('');
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom?: number; ts: number } | null>(null);
  const [fitBoundsTrigger, setFitBoundsTrigger] = useState(0);
  const [clusterEnabled, setClusterEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [displayOptions, setDisplayOptions] = useState<MapDisplayOptions>({
    showLandmarks: true,
    showPaths: true,
    showOnus: true,
    showSplitters: true,
    showOnline: true,
    showOffline: true,
    showUnknown: true,
    showRxPower: true,
    showOnuNames: true,
    showJbNames: true,
    traceFaults: false,
  });

  // One-time placement modals for physical splitters/JBs, cable routes, or missing OLT GPS
  const [isAddNodeOpen, setIsAddNodeOpen] = useState(false);
  const [nodeForm, setNodeForm] = useState({ nodeCode: '', name: '', type: 'SPLITTER_1X8', totalCapacity: 8, lat: '', lng: '', address: '' });
  const [isAddCableOpen, setIsAddCableOpen] = useState(false);
  const [cableForm, setCableForm] = useState({ cableCode: '', name: '', lengthMeters: 100, coordinatesRaw: '' });
  const [oltGpsTarget, setOltGpsTarget] = useState<any>(null);

  const loadDiscovery = useCallback(async (performSync = true, silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await api.getGisAutoTopology(performSync);
      if (res?.success) {
        setData(res);
        setLastSync(new Date());
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscovery(true, false);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadDiscovery(false, true);
    }, 5000);
    const unsub = subscribeTenantRealtime(tenant?.slug, (evt) => {
      if (evt === 'cwmp:inform' || evt === 'fleet:liveness' || evt === 'snmp:alarm') {
        loadDiscovery(false, true);
      }
    });
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [loadDiscovery, tenant?.slug]);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const res = await api.syncGisDiscovery();
      if (res?.success) {
        setData(res);
        setLastSync(new Date());
        setNotice('Read-only discovery synced from ACS & OLT SNMP');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const computePathLengthMeters = (pts: Array<{ lat: number; lng: number }>): number => {
    if (pts.length < 2) return 100;
    const R = 6371000;
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dLat = ((b.lat - a.lat) * Math.PI) / 180;
      const dLng = ((b.lng - a.lng) * Math.PI) / 180;
      const c =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      total += 2 * R * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
    }
    return Math.max(10, Math.round(total));
  };

  const handleMapClick = async (lat: number, lng: number) => {
    if (mapTool === 'place_node') {
      setNodeForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }));
      setMapTool('select');
      setIsAddNodeOpen(true);
    } else if (mapTool === 'place_olt' && oltGpsTarget) {
      await api.updateOlt(oltGpsTarget.id, { location: { lat, lng } });
      setOltGpsTarget(null);
      setMapTool('select');
      setNotice(`OLT ${oltGpsTarget.code} GPS saved (${lat}, ${lng})`);
      loadDiscovery(false, true);
    } else if (mapTool === 'pin_ont' && pinOntTarget?.customerId) {
      await api.updateCustomer(pinOntTarget.customerId, { address: { coordinates: { lat, lng } } });
      setPinOntTarget(null);
      setMapTool('select');
      setNotice(`ONT ${pinOntTarget.serialNumber} GPS saved (${lat}, ${lng})`);
      loadDiscovery(false, true);
    } else if (mapTool === 'draw_cable') {
      setDraftCablePoints((prev) => [...prev, { lat, lng }]);
    }
  };

  const captureMobileGps = async (target: 'node' | 'map') => {
    const applyCoords = (lat: number, lng: number, sourceLabel: string) => {
      if (target === 'node') {
        setNodeForm((p) => ({ ...p, lat: String(lat), lng: String(lng) }));
      } else {
        setFocusTarget({ lat, lng, zoom: target === 'map' && sourceLabel === 'IP' ? 13 : 17, ts: Date.now() });
      }
      setNotice(`Location centered (${sourceLabel}: ${lat}, ${lng})`);
    };

    const fallbackToIpGeo = async () => {
      try {
        const res = await fetch('https://ipwho.is/');
        const json = await res.json();
        if (json?.success && Number.isFinite(json.latitude) && Number.isFinite(json.longitude)) {
          applyCoords(Number(json.latitude.toFixed(6)), Number(json.longitude.toFixed(6)), 'IP');
          return;
        }
      } catch {}
      setNotice('Browser GPS requires HTTPS; please enter coordinates or click directly on the map.');
    };

    if (!navigator.geolocation || (typeof window !== 'undefined' && !window.isSecureContext)) {
      await fallbackToIpGeo();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyCoords(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)), 'GPS');
      },
      () => {
        fallbackToIpGeo();
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchJump = () => {
    const q = mapSearch.trim().toLowerCase();
    if (!q || !data) return;
    const candidates = [
      ...(data.olts || []).map((o: any) => ({ type: 'OLT', data: o, text: `${o.name} ${o.code} ${o.ipAddress}` })),
      ...(data.nodes || []).map((n: any) => ({ type: 'NODE', data: n, text: `${n.name} ${n.code}` })),
      ...(data.onts || []).map((o: any) => ({ type: 'ONT', data: o, text: `${o.serialNumber} ${o.customerName || ''} ${o.accountNumber || ''}` })),
    ];
    const hit = candidates.find((c) => c.text.toLowerCase().includes(q) && c.data?.lat && c.data?.lng);
    if (hit) {
      setFocusTarget({ lat: Number(hit.data.lat), lng: Number(hit.data.lng), zoom: 17, ts: Date.now() });
      setSelectedElement({ type: hit.type, data: hit.data });
    } else {
      setNotice(`No GPS-placed asset matched "${mapSearch}"`);
    }
  };

  const handleExportGeoJson = () => {
    if (!data) return;
    const features: any[] = [];
    (data.olts || []).forEach((o: any) => o.hasGps && features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lng, o.lat] }, properties: { assetType: 'OLT', code: o.code, name: o.name } }));
    (data.nodes || []).forEach((n: any) => n.hasGps && features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lng, n.lat] }, properties: { assetType: n.type, code: n.code, name: n.name } }));
    (data.onts || []).forEach((o: any) => o.hasGps && features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lng, o.lat] }, properties: { assetType: 'ONT', serialNumber: o.serialNumber, status: o.status, rxPowerDbm: o.rxPowerDbm } }));
    (data.segments || []).forEach((s: any) => s.coordinates?.length >= 2 && features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: s.coordinates.map((c: any) => [c.lng, c.lat]) }, properties: { assetType: 'CABLE', code: s.code, name: s.name, lengthMeters: s.lengthMeters } }));
    const blob = new Blob([JSON.stringify({ type: 'FeatureCollection', features }, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fiber-gis-${new Date().toISOString().slice(0, 10)}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportKml = () => {
    if (!data) return;
    const esc = (v: any) => String(v || '').replace(/[<>&'"]/g, '');
    const pms: string[] = [];
    (data.olts || []).forEach((o: any) => o.hasGps && pms.push(`<Placemark><name>${esc(o.name)}</name><Point><coordinates>${o.lng},${o.lat},0</coordinates></Point></Placemark>`));
    (data.nodes || []).forEach((n: any) => n.hasGps && pms.push(`<Placemark><name>${esc(n.name)}</name><Point><coordinates>${n.lng},${n.lat},0</coordinates></Point></Placemark>`));
    (data.segments || []).forEach((s: any) => s.coordinates?.length >= 2 && pms.push(`<Placemark><name>${esc(s.name)}</name><LineString><coordinates>${s.coordinates.map((c: any) => `${c.lng},${c.lat},0`).join(' ')}</coordinates></LineString></Placemark>`));
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${pms.join('')}</Document></kml>`], { type: 'application/vnd.google-earth.kml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fiber-gis-${new Date().toISOString().slice(0, 10)}.kml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportGis = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let count = 0;
      if (file.name.toLowerCase().endsWith('.kml')) {
        const doc = new DOMParser().parseFromString(text, 'text/xml');
        for (const pm of Array.from(doc.querySelectorAll('Placemark'))) {
          const name = pm.querySelector('name')?.textContent?.trim() || `KML-${Date.now()}`;
          const line = pm.querySelector('LineString coordinates')?.textContent?.trim();
          const pt = pm.querySelector('Point coordinates')?.textContent?.trim();
          if (line) {
            const coords = line.split(/\s+/).map((p) => { const [lng, lat] = p.split(',').map(Number); return { lat, lng }; }).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
            if (coords.length >= 2) { await api.createFiberSegment({ cableCode: `KML-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, category: 'DISTRIBUTION', lengthMeters: computePathLengthMeters(coords), coordinates: coords }); count++; }
          } else if (pt) {
            const [lng, lat] = pt.split(',').map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) { await api.createFiberNode({ nodeCode: `NOD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, type: 'JOINT_BOX', totalCapacity: 16, location: { lat, lng, address: 'Imported KML' } }); count++; }
          }
        }
      } else {
        const json = JSON.parse(text);
        for (const f of json.features || []) {
          const props = f.properties || {};
          const name = props.name || props.code || `Geo-${Date.now()}`;
          if (f.geometry?.type === 'Point') {
            const [lng, lat] = f.geometry.coordinates.map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) { await api.createFiberNode({ nodeCode: props.code || `NOD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, type: 'JOINT_BOX', totalCapacity: 16, location: { lat, lng, address: 'Imported GeoJSON' } }); count++; }
          } else if (f.geometry?.type === 'LineString') {
            const coords = f.geometry.coordinates.map(([lng, lat]: number[]) => ({ lat, lng })).filter((c: any) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
            if (coords.length >= 2) { await api.createFiberSegment({ cableCode: props.code || `GEO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, category: 'DISTRIBUTION', lengthMeters: props.lengthMeters || computePathLengthMeters(coords), coordinates: coords }); count++; }
          }
        }
      }
      setNotice(`Imported ${count} physical GIS feature(s)`);
      loadDiscovery(false, true);
    } catch (err: any) {
      alert(err?.message || 'Invalid GeoJSON/KML file');
    } finally {
      e.target.value = '';
    }
  };

  const summary = data?.summary || {};
  const faultAlerts: any[] = data?.faultAlerts || [];
  const topologyTree: any[] = data?.topologyTree || [];
  const unplacedOnts = (data?.onts || []).filter((o: any) => !o.hasGps && o.customerId);
  const unplacedOlts = (data?.olts || []).filter((o: any) => !o.hasGps);

  return (
    <Shell
      portalType="operator"
      title="Fiber Network GIS & Auto-Discovery"
      subtitle="Read-only automatic discovery of OLTs, PON Ports & ONTs from ACS + OLT SNMP"
      primaryAction={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isSyncing} onClick={handleManualSync}>
            Re-Sync Discovery
          </Button>
          <Button size="sm" variant="primary" onClick={() => setIsAddNodeOpen(true)}>
            + Add Splitter / JB
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Auto-Discovered KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-[11px] text-slate-500">OLTs</p><p className="text-lg font-bold text-slate-900">{summary.totalOlts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-[11px] text-slate-500">PON Ports</p><p className="text-lg font-bold text-slate-900">{summary.totalPonPorts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-[11px] text-slate-500">Discovered ONTs</p><p className="text-lg font-bold text-slate-900">{summary.totalOnts ?? 0}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><p className="text-[11px] text-emerald-700">Online (Green)</p><p className="text-lg font-bold text-emerald-700">{summary.onlineOnts ?? 0}</p></div>
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3"><p className="text-[11px] text-rose-700">Offline / LOS (Red)</p><p className="text-lg font-bold text-rose-700">{summary.offlineOnts ?? 0}</p></div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3"><p className="text-[11px] text-slate-600">Unknown (Grey)</p><p className="text-lg font-bold text-slate-700">{summary.unknownOnts ?? 0}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3"><p className="text-[11px] text-amber-700">Probable Faults</p><p className="text-lg font-bold text-amber-700">{summary.faultAlertsCount ?? 0}</p></div>
        </div>

        {/* Probable Fault Alerts Banner */}
        {faultAlerts.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span className="font-bold">Probable Faults Detected:</span>
              <span>{faultAlerts.map((f) => f.message).join(' • ')}</span>
            </div>
          </div>
        )}

        {/* View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button onClick={() => setActiveTab('map')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${activeTab === 'map' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}>
              Live GIS Map
            </button>
            <button onClick={() => setActiveTab('topology')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${activeTab === 'topology' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}>
              Auto OLT → PON → ONT Tree ({topologyTree.length})
            </button>
            <button onClick={() => setActiveTab('unplaced')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${activeTab === 'unplaced' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}>
              Missing GPS ({unplacedOlts.length + unplacedOnts.length})
            </button>
          </div>

          {activeTab === 'map' && (
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl">
              <button onClick={() => setViewMode('street')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'street' ? 'bg-blue-600 text-white' : 'text-slate-600'}`}><Sun className="w-3 h-3" />OSM Street</button>
              <button onClick={() => setViewMode('dark')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'dark' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}><Moon className="w-3 h-3" />Dark</button>
              <button onClick={() => setViewMode('satellite')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'satellite' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}><Globe className="w-3 h-3" />Satellite</button>
            </div>
          )}
        </div>

        {/* TAB 1: FULL-BLEED OPENSTREETMAP / SELF-HOSTED GIS MAP */}
        {activeTab === 'map' && (
          <div className={isFullscreen ? 'fixed inset-0 z-[9999] bg-slate-950' : 'relative'}>
            <LeafletFiberMap
              viewMode={viewMode}
              olts={data?.olts || []}
              nodes={data?.nodes || []}
              segments={data?.segments || []}
              onts={data?.onts || []}
              displayOptions={displayOptions}
              selectedOltId={selectedOltId}
              mapTool={mapTool}
              draftCablePoints={draftCablePoints}
              focusTarget={focusTarget}
              fitBoundsTrigger={fitBoundsTrigger}
              clusterEnabled={clusterEnabled}
              isFullscreen={isFullscreen}
              onMapClick={handleMapClick}
              onSelectElement={(el) => setSelectedElement(el)}
            />

            {/* Top-Right Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="absolute top-3 right-3 z-[500] bg-white/95 hover:bg-white text-slate-800 border border-slate-200 rounded-xl px-3 py-1.5 shadow-lg flex items-center gap-1.5 text-xs font-bold"
              title={isFullscreen ? 'Exit Fullscreen' : 'Open Fullscreen Map'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            {/* Top-Center Live Status Pill */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[500] bg-white/95 backdrop-blur-md border border-slate-200 rounded-full px-3 py-1 shadow-md flex items-center gap-2 text-[11px] font-mono font-semibold text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>AUTO-DISCOVERY LIVE • {lastSync.toLocaleTimeString('en-GB', { hour12: false })}</span>
            </div>

            {/* Bottom-Center Floating Control Dock */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[500] w-[96%] max-w-5xl bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-4 py-2.5 shadow-2xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={selectedOltId} onChange={(e) => setSelectedOltId(e.target.value)} className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold">
                    <option value="all">All OLTs ({data?.olts?.length || 0})</option>
                    {(data?.olts || []).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <input type="text" placeholder="Search OLT / Node / ONT..." value={mapSearch} onChange={(e) => setMapSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearchJump()} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs w-44" />
                  <Button size="sm" variant="primary" onClick={handleSearchJump}>Find</Button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button onClick={() => { setMapTool('select'); setDraftCablePoints([]); }} className={`px-2 py-1 rounded-lg text-[11px] font-bold ${mapTool === 'select' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>View</button>
                  <button onClick={() => { setMapTool('place_node'); setDraftCablePoints([]); }} className={`px-2 py-1 rounded-lg text-[11px] font-bold ${mapTool === 'place_node' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-700'}`}>+ Splitter/JB</button>
                  <button onClick={() => setMapTool('draw_cable')} className={`px-2 py-1 rounded-lg text-[11px] font-bold ${mapTool === 'draw_cable' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}`}>Draw Cable</button>
                  {mapTool === 'draw_cable' && draftCablePoints.length >= 2 && (
                    <button onClick={() => { setCableForm((p) => ({ ...p, lengthMeters: computePathLengthMeters(draftCablePoints), coordinatesRaw: JSON.stringify(draftCablePoints) })); setDraftCablePoints([]); setMapTool('select'); setIsAddCableOpen(true); }} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">Save ({computePathLengthMeters(draftCablePoints)}m)</button>
                  )}
                  <button onClick={() => captureMobileGps('map')} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">My GPS</button>
                  <button onClick={() => setFitBoundsTrigger((n) => n + 1)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">Fit</button>
                  <button onClick={handleExportGeoJson} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-bold">GeoJSON</button>
                  <button onClick={handleExportKml} className="px-2 py-1 rounded-lg bg-sky-50 text-sky-700 text-[11px] font-bold">KML</button>
                  <label className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-bold cursor-pointer">Import<input type="file" accept=".geojson,.json,.kml" onChange={handleImportGis} className="hidden" /></label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-100 text-[11px] text-slate-700">
                <span className="font-bold text-slate-500">Show:</span>
                {[
                  { key: 'showLandmarks', label: 'JB / Poles' },
                  { key: 'showSplitters', label: 'Splitters' },
                  { key: 'showPaths', label: 'Cables' },
                  { key: 'showOnus', label: 'ONTs' },
                  { key: 'showOnline', label: 'Online (Green)' },
                  { key: 'showOffline', label: 'Offline (Red)' },
                  { key: 'showUnknown', label: 'Unknown (Grey)' },
                  { key: 'showRxPower', label: 'RX Pwr' },
                  { key: 'showOnuNames', label: 'ONT Names' },
                  { key: 'traceFaults', label: 'Trace Faults' },
                ].map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={(displayOptions as any)[opt.key]} onChange={() => setDisplayOptions((p) => ({ ...p, [opt.key]: !(p as any)[opt.key] }))} className="w-3.5 h-3.5 rounded text-blue-600" />
                    <span>{opt.label}</span>
                  </label>
                ))}
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={clusterEnabled} onChange={() => setClusterEnabled((v) => !v)} className="w-3.5 h-3.5 rounded text-emerald-600" />
                  <span>Cluster</span>
                </label>
                {notice && <span className="ml-auto text-emerald-700 font-semibold">{notice}</span>}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AUTOMATIC LOGICAL OLT -> PON -> ONT TOPOLOGY TREE */}
        {activeTab === 'topology' && (
          <div className="space-y-4">
            {isLoading && topologyTree.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">Discovering OLT → PON → ONT topology...</div>
            ) : topologyTree.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">No OLTs or ONTs discovered yet for this tenant.</div>
            ) : (
              topologyTree.map((olt: any) => (
                <div key={olt.oltId} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <Server className="w-5 h-5 text-blue-600" />
                      <div>
                        <p className="text-sm font-bold text-slate-900">{olt.oltName} {olt.ipAddress ? `(${olt.ipAddress})` : ''}</p>
                        <p className="text-xs text-slate-500">{olt.pons.length} PON Port(s) • {olt.totalOnts} ONTs ({olt.onlineOnts} Online, {olt.offlineOnts} Offline)</p>
                      </div>
                    </div>
                    <Badge variant={olt.status === 'online' ? 'success' : 'danger'}>{olt.status}</Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {olt.pons.map((pon: any) => (
                      <div key={pon.ponPort} className={`p-3.5 rounded-xl border ${pon.probableFault ? 'bg-rose-50/70 border-rose-300' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <Split className="w-3.5 h-3.5 text-purple-600" />
                            {pon.ponPort} ({pon.onlineOnts}/{pon.totalOnts} Online)
                          </span>
                          {pon.probableFault && <Badge variant="danger">{pon.probableFault}</Badge>}
                        </div>
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {pon.onts.map((ont: any) => (
                            <div key={ont.id} className="flex items-center justify-between px-2.5 py-1.5 bg-white rounded-lg border border-slate-200 text-[11px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${ont.status === 'online' ? 'bg-emerald-500' : ont.status === 'offline' ? 'bg-rose-500' : 'bg-slate-400'}`} />
                                <span className="font-mono font-semibold text-slate-800 truncate">{ont.serialNumber}</span>
                                {ont.customerName && <span className="text-slate-500 truncate">({ont.customerName})</span>}
                              </div>
                              <div className="flex items-center gap-2 font-mono text-slate-600 shrink-0">
                                <span>{ont.rxPowerDbm !== null ? `${ont.rxPowerDbm} dBm` : '—'}</span>
                                <span>{ont.distanceMeters !== null ? `${ont.distanceMeters}m` : ''}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: ONE-TIME GPS PLACEMENT FOR DISCOVERED ASSETS MISSING GPS */}
        {activeTab === 'unplaced' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-500">Discovered OLTs Missing GPS ({unplacedOlts.length})</h3>
              {unplacedOlts.map((o: any) => (
                <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div><p className="font-bold text-slate-900">{o.name}</p><p className="font-mono text-slate-500">{o.ipAddress}</p></div>
                  <Button size="sm" variant="outline" onClick={() => { setOltGpsTarget(o); setMapTool('place_olt'); setActiveTab('map'); }}>Click Map to Place</Button>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 max-h-[420px] overflow-y-auto">
              <h3 className="text-xs font-bold uppercase text-slate-500">Discovered ONTs Missing GPS ({unplacedOnts.length})</h3>
              {unplacedOnts.map((o: any) => (
                <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div><p className="font-bold text-slate-900">{o.customerName || o.serialNumber}</p><p className="font-mono text-slate-500">{o.serialNumber}</p></div>
                  <Button size="sm" variant="outline" onClick={() => { setPinOntTarget(o); setMapTool('pin_ont'); setActiveTab('map'); }}>Click Map to Pin</Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODAL: ADD SPLITTER / JOINT BOX / POLE */}
        <Modal isOpen={isAddNodeOpen} onClose={() => setIsAddNodeOpen(false)} title="Place Splitter / Joint Box / Pole">
          <form onSubmit={async (e) => {
            e.preventDefault();
            await api.createFiberNode({ nodeCode: nodeForm.nodeCode, name: nodeForm.name, type: nodeForm.type, totalCapacity: Number(nodeForm.totalCapacity), location: { lat: parseFloat(nodeForm.lat) || 0, lng: parseFloat(nodeForm.lng) || 0, address: nodeForm.address || 'Not Configured' } });
            setIsAddNodeOpen(false);
            loadDiscovery(false, true);
          }} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Input placeholder="Code (e.g. SPL-01)" value={nodeForm.nodeCode} onChange={(e) => setNodeForm({ ...nodeForm, nodeCode: e.target.value.toUpperCase() })} required />
              <Input placeholder="Name" value={nodeForm.name} onChange={(e) => setNodeForm({ ...nodeForm, name: e.target.value })} required />
            </div>
            <select value={nodeForm.type} onChange={(e) => setNodeForm({ ...nodeForm, type: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg">
              <option value="SPLITTER_1X8">1:8 Splitter</option>
              <option value="SPLITTER_1X16">1:16 Splitter</option>
              <option value="JOINT_BOX">Joint Box</option>
              <option value="POLE">Pole</option>
              <option value="FAT_NAP_BOX">FAT / NAP Box</option>
            </select>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <button type="button" onClick={() => captureMobileGps('node')} className="text-[11px] font-bold text-blue-600 mb-1">Use My Mobile GPS</button>
                <Input placeholder="Latitude" value={nodeForm.lat} onChange={(e) => setNodeForm({ ...nodeForm, lat: e.target.value })} />
              </div>
              <div className="pt-5"><Input placeholder="Longitude" value={nodeForm.lng} onChange={(e) => setNodeForm({ ...nodeForm, lng: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setIsAddNodeOpen(false)}>Cancel</Button><Button type="submit" variant="primary">Save</Button></div>
          </form>
        </Modal>

        {/* MODAL: SAVE DRAWN CABLE */}
        <Modal isOpen={isAddCableOpen} onClose={() => setIsAddCableOpen(false)} title="Save Fiber Cable Route">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const coords = JSON.parse(cableForm.coordinatesRaw || '[]');
            await api.createFiberSegment({ cableCode: cableForm.cableCode, name: cableForm.name, category: 'DISTRIBUTION', lengthMeters: Number(cableForm.lengthMeters), coordinates: coords });
            setIsAddCableOpen(false);
            loadDiscovery(false, true);
          }} className="space-y-3">
            <Input placeholder="Cable Code (e.g. CAB-01)" value={cableForm.cableCode} onChange={(e) => setCableForm({ ...cableForm, cableCode: e.target.value.toUpperCase() })} required />
            <Input placeholder="Route Name" value={cableForm.name} onChange={(e) => setCableForm({ ...cableForm, name: e.target.value })} required />
            <Input type="number" placeholder="Length (m)" value={cableForm.lengthMeters} onChange={(e) => setCableForm({ ...cableForm, lengthMeters: Number(e.target.value) })} />
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setIsAddCableOpen(false)}>Cancel</Button><Button type="submit" variant="primary">Save Cable</Button></div>
          </form>
        </Modal>
      </div>
    </Shell>
  );
};
