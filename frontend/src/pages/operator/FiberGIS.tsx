import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Cable,
  Crosshair,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  RefreshCw,
  Server,
  ShieldAlert,
  Split,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { LeafletFiberMap, MapDisplayOptions, MapToolMode } from '../../components/maps/LeafletFiberMap.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { subscribeTenantRealtime } from '../../services/socketService.js';
import { useAuth } from '../../context/AuthContext.js';

class MapErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Map rendering error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="h-[640px] rounded-xl border border-rose-200 bg-rose-50 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-800">Map view encountered an issue: {this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
          >
            Reload Map
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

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
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<any[]>([]);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [manualLatLng, setManualLatLng] = useState('');
  const [isMutatingAsset, setIsMutatingAsset] = useState(false);
  const [isOltPanelOpen, setIsOltPanelOpen] = useState(true);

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

  const saveHomeCenter = (lat: number, lng: number, zoom = 15) => {
    try {
      localStorage.setItem('acs_gis_home_center', JSON.stringify({ lat, lng, zoom }));
    } catch {}
  };

  const handleMapClick = async (lat: number, lng: number) => {
    try {
      if (mapTool === 'place_node') {
        setNodeForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }));
        setMapTool('select');
        setIsAddNodeOpen(true);
      } else if (mapTool === 'place_olt' && oltGpsTarget) {
        const res = await api.updateOlt(oltGpsTarget.id, { location: { lat, lng } });
        if (!res?.success) throw new Error(res?.error || 'Failed to save OLT location');
        if (!localStorage.getItem('acs_gis_home_center')) saveHomeCenter(lat, lng, 15);
        setFocusTarget({ lat, lng, zoom: 16, ts: Date.now() });
        setOltGpsTarget(null);
        setMapTool('select');
        setNotice(`OLT ${oltGpsTarget.code || oltGpsTarget.name} GPS saved (${lat}, ${lng})`);
        loadDiscovery(false, true);
      } else if (mapTool === 'pin_ont' && pinOntTarget) {
        const res = await api.updateGisOntLocation(pinOntTarget.id, lat, lng);
        if (!res?.success) throw new Error(res?.error || 'Failed to save ONT location');
        if (!localStorage.getItem('acs_gis_home_center')) saveHomeCenter(lat, lng, 16);
        setFocusTarget({ lat, lng, zoom: 17, ts: Date.now() });
        setPinOntTarget(null);
        setMapTool('select');
        setSelectedElement(null);
        setNotice(`ONT ${pinOntTarget.serialNumber} GPS saved (${lat}, ${lng})`);
        loadDiscovery(false, true);
      } else if (mapTool === 'set_home') {
        saveHomeCenter(lat, lng, 15);
        setFocusTarget({ lat, lng, zoom: 15, ts: Date.now() });
        setMapTool('select');
        setNotice(`Saved base map location (${lat}, ${lng})`);
      } else if (mapTool === 'draw_cable') {
        setDraftCablePoints((prev) => [...prev, { lat, lng }]);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Map action failed');
    }
  };

  const captureMobileGps = async (target: 'node' | 'map') => {
    const applyCoords = (lat: number, lng: number, sourceLabel: string) => {
      if (target === 'node') {
        setNodeForm((p) => ({ ...p, lat: String(lat), lng: String(lng) }));
      } else {
        saveHomeCenter(lat, lng, sourceLabel === 'IP' ? 13 : 16);
        setFocusTarget({ lat, lng, zoom: sourceLabel === 'IP' ? 13 : 16, ts: Date.now() });
      }
      setNotice(`Location centered (${sourceLabel}: ${lat}, ${lng})`);
    };

    if (!navigator.geolocation || (typeof window !== 'undefined' && !window.isSecureContext)) {
      if (target === 'map') {
        setIsLocationPickerOpen(true);
        setNotice('Browser GPS is blocked on HTTP; search your town, paste lat/lng, or click Set on Map.');
      } else {
        setNotice('Browser GPS requires HTTPS; please enter coordinates or click directly on the map.');
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyCoords(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)), 'GPS');
      },
      () => {
        if (target === 'map') {
          setIsLocationPickerOpen(true);
          setNotice('GPS permission denied/unavailable; search your town or click directly on the map.');
        } else {
          setNotice('GPS unavailable; please click directly on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchTownLocation = async (rawInput?: string) => {
    const q = (rawInput ?? locationQuery).trim();
    if (!q) return;

    // Support direct "lat, lng" coordinates right in the map location search box
    const coordMatch = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        applySelectedLocation(lat, lng, `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        setLocationResults([]);
        return;
      }
    }

    setIsSearchingLocation(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(q)}`);
      const json = await res.json();
      const hits = Array.isArray(json) ? json : [];
      setLocationResults(hits);
      if (hits.length === 0) {
        setNotice(`No place found for "${q}". Try city/town name or paste lat, lng.`);
      }
    } catch {
      setLocationResults([]);
      setNotice('Unable to reach geocoder; click "Pick on Map" or enter lat, lng manually.');
    } finally {
      setIsSearchingLocation(false);
    }
  };

  const tryIpFallbackCenter = async () => {
    try {
      const res = await fetch('https://ipwho.is/');
      const json = await res.json();
      if (json?.success && Number.isFinite(json.latitude) && Number.isFinite(json.longitude)) {
        applySelectedLocation(Number(json.latitude), Number(json.longitude), `${json.city || 'Approx IP'}`);
        return;
      }
    } catch {}
    setNotice('IP lookup unavailable; search your town or click directly on the map.');
  };

  const applySelectedLocation = (lat: number, lng: number, label?: string) => {
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));
    saveHomeCenter(cleanLat, cleanLng, 15);
    setFocusTarget({ lat: cleanLat, lng: cleanLng, zoom: 15, ts: Date.now() });
    setIsLocationPickerOpen(false);
    setNotice(`Map centered on ${label || `${cleanLat}, ${cleanLng}`}`);
  };

  const handleApplyManualCoords = () => {
    const parts = manualLatLng.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n));
    if (parts.length < 2 || parts[0] < -90 || parts[0] > 90 || parts[1] < -180 || parts[1] > 180) {
      setNotice('Enter valid coordinates like: 17.3850, 78.4867');
      return;
    }
    applySelectedLocation(parts[0], parts[1], `${parts[0].toFixed(5)}, ${parts[1].toFixed(5)}`);
  };

  const handleSelectOltChange = (nextOltId: string) => {
    setSelectedOltId(nextOltId);
    if (nextOltId === 'all') {
      setSelectedElement(null);
      setFitBoundsTrigger((n) => n + 1);
      return;
    }
    setIsOltPanelOpen(true);
    const olt = (data?.olts || []).find((o: any) => String(o.id) === nextOltId);
    if (olt) {
      setSelectedElement({ type: 'OLT', data: olt });
      const oltLat = Number(olt.lat);
      const oltLng = Number(olt.lng);
      if (olt.hasGps && Number.isFinite(oltLat) && Number.isFinite(oltLng) && (oltLat !== 0 || oltLng !== 0)) {
        setFocusTarget({ lat: oltLat, lng: oltLng, zoom: 15, ts: Date.now() });
      } else {
        const oltOntWithGps = (data?.onts || []).find(
          (ont: any) => ont.hasGps && Number.isFinite(Number(ont.lat)) && Number.isFinite(Number(ont.lng)) && (ont.oltName === olt.name || ont.oltName === olt.ipAddress)
        );
        if (oltOntWithGps) {
          setFocusTarget({ lat: Number(oltOntWithGps.lat), lng: Number(oltOntWithGps.lng), zoom: 15, ts: Date.now() });
        } else {
          setNotice(`OLT "${olt.name}" has no GPS yet — search your area above & click "Set OLT GPS".`);
        }
      }
    }
  };

  const handleUntagOnt = async (ont: any) => {
    if (!ont?.id || String(ont.id).startsWith('olt_')) {
      setNotice('Only ACS-discovered ONTs have saved GPS tags.');
      return;
    }
    setIsMutatingAsset(true);
    try {
      const res = await api.clearGisOntLocation(ont.id);
      if (!res?.success) throw new Error(res?.error || 'Failed to remove ONT location tag');
      setSelectedElement(null);
      setNotice(`Removed map tag for ONT ${ont.serialNumber}`);
      await loadDiscovery(false, true);
    } catch (err: any) {
      setNotice(err?.message || 'Failed to remove ONT location tag');
    } finally {
      setIsMutatingAsset(false);
    }
  };

  const handleDeleteOntDevice = async (ont: any) => {
    if (!ont?.id || String(ont.id).startsWith('olt_')) return;
    if (!(await confirmDialog({ title: 'Please confirm', message: `Delete ONT "${ont.serialNumber}" completely from ACS?`, danger: true }))) return;
    setIsMutatingAsset(true);
    try {
      const res = await api.deleteDevice(ont.id);
      if (!res?.success) throw new Error(res?.error || 'Failed to delete ONT device');
      setSelectedElement(null);
      setNotice(`Deleted ONT ${ont.serialNumber}`);
      await loadDiscovery(false, true);
    } catch (err: any) {
      setNotice(err?.message || 'Failed to delete ONT device');
    } finally {
      setIsMutatingAsset(false);
    }
  };

  const handleClearOltGps = async (olt: any) => {
    setIsMutatingAsset(true);
    try {
      const res = await api.updateOlt(olt.id, { location: { lat: 0, lng: 0 } });
      if (!res?.success) throw new Error(res?.error || 'Failed to clear OLT GPS');
      setSelectedElement(null);
      setNotice(`Cleared GPS tag for OLT ${olt.name}`);
      await loadDiscovery(false, true);
    } catch (err: any) {
      setNotice(err?.message || 'Failed to clear OLT GPS');
    } finally {
      setIsMutatingAsset(false);
    }
  };

  const handleDeleteSelectedAsset = async () => {
    if (!selectedElement) return;
    setIsMutatingAsset(true);
    try {
      if (selectedElement.type === 'NODE') {
        if (!(await confirmDialog({ title: 'Please confirm', message: `Delete ${selectedElement.data.name || selectedElement.data.code}?`, danger: true }))) return;
        await api.deleteFiberNode(selectedElement.data.id);
        setNotice(`Deleted node ${selectedElement.data.code}`);
      } else if (selectedElement.type === 'SEGMENT') {
        if (!(await confirmDialog({ title: 'Please confirm', message: `Delete fiber cable ${selectedElement.data.name || selectedElement.data.code}?`, danger: true }))) return;
        await api.deleteFiberSegment(selectedElement.data.id);
        setNotice(`Deleted cable ${selectedElement.data.code}`);
      } else if (selectedElement.type === 'OLT') {
        if (!(await confirmDialog({ title: 'Please confirm', message: `Delete OLT ${selectedElement.data.name}?`, danger: true }))) return;
        await api.deleteOlt(selectedElement.data.id);
        if (selectedOltId === String(selectedElement.data.id)) setSelectedOltId('all');
        setNotice(`Deleted OLT ${selectedElement.data.name}`);
      }
      setSelectedElement(null);
      await loadDiscovery(false, true);
    } catch (err: any) {
      setNotice(err?.message || 'Delete failed');
    } finally {
      setIsMutatingAsset(false);
    }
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
      toast.error(err?.message || 'Invalid GeoJSON/KML file');
    } finally {
      e.target.value = '';
    }
  };

  const summary = data?.summary || {};
  const faultAlerts: any[] = data?.faultAlerts || [];
  const topologyTree: any[] = data?.topologyTree || [];
  const unplacedOnts = (data?.onts || []).filter((o: any) => !o.hasGps && !String(o.id).startsWith('olt_'));
  const taggedOnts = (data?.onts || []).filter((o: any) => o.hasGps && !String(o.id).startsWith('olt_'));
  const unplacedOlts = (data?.olts || []).filter((o: any) => !o.hasGps);
  const activeSelectedOlt = selectedOltId !== 'all' ? (data?.olts || []).find((o: any) => String(o.id) === selectedOltId) : null;
  const activeOltOnts = activeSelectedOlt
    ? (data?.onts || []).filter((o: any) => o.oltName === activeSelectedOlt.name || o.oltName === activeSelectedOlt.ipAddress)
    : [];
  const activeOltUnplacedOnts = activeOltOnts.filter((o: any) => !o.hasGps && !String(o.id).startsWith('olt_'));
  const activeOltTaggedOnts = activeOltOnts.filter((o: any) => o.hasGps);

  return (
    <Shell
      portalType="operator"
      title="Fiber map"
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
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">OLTs</p><p className="text-lg font-semibold text-slate-900">{summary.totalOlts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">PON Ports</p><p className="text-lg font-semibold text-slate-900">{summary.totalPonPorts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">Discovered ONTs</p><p className="text-lg font-semibold text-slate-900">{summary.totalOnts ?? 0}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><p className="text-xs text-emerald-700">Online (Green)</p><p className="text-lg font-semibold text-emerald-700">{summary.onlineOnts ?? 0}</p></div>
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3"><p className="text-xs text-rose-700">Offline / LOS (Red)</p><p className="text-lg font-semibold text-rose-700">{summary.offlineOnts ?? 0}</p></div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-600">Unknown (Grey)</p><p className="text-lg font-semibold text-slate-700">{summary.unknownOnts ?? 0}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3"><p className="text-xs text-amber-700">Probable Faults</p><p className="text-lg font-semibold text-amber-700">{summary.faultAlertsCount ?? 0}</p></div>
        </div>

        {/* Probable Fault Alerts Banner */}
        {faultAlerts.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span className="font-semibold">Probable Faults Detected:</span>
              <span>{faultAlerts.map((f) => f.message).join(' • ')}</span>
            </div>
          </div>
        )}

        {/* View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button onClick={() => setActiveTab('map')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'map' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              Live GIS Map
            </button>
            <button onClick={() => setActiveTab('topology')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'topology' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              Auto OLT → PON → ONT Tree ({topologyTree.length})
            </button>
            <button onClick={() => setActiveTab('unplaced')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'unplaced' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              Missing GPS ({unplacedOlts.length + unplacedOnts.length})
            </button>
          </div>

          {activeTab === 'map' && (
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl">
              <button onClick={() => setViewMode('street')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'street' ? 'bg-brand-600 text-white' : 'text-slate-600'}`}><Sun className="w-3 h-3" />OSM Street</button>
              <button onClick={() => setViewMode('dark')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'dark' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}><Moon className="w-3 h-3" />Dark</button>
              <button onClick={() => setViewMode('satellite')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'satellite' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}><Globe className="w-3 h-3" />Satellite</button>
            </div>
          )}
        </div>

        {/* TAB 1: FULL-BLEED OPENSTREETMAP / SELF-HOSTED GIS MAP */}
        {activeTab === 'map' && (
          <div className={isFullscreen ? 'fixed inset-0 z-[9999] bg-slate-950' : 'relative'}>
            <MapErrorBoundary>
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
            </MapErrorBoundary>

            {/* Always-Visible Top-Left Location Search Box + GPS Button (works in Normal & Fullscreen) */}
            <div className="absolute top-3 left-14 z-[600] w-80 max-w-[68vw] space-y-1.5">
              <div className="flex items-center gap-1 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-1 shadow-card">
                <input
                  type="text"
                  placeholder="Search city / area / lat,lng..."
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearchTownLocation()}
                  className="flex-1 min-w-0 px-2 py-1 bg-transparent text-xs text-slate-800 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleSearchTownLocation()}
                  disabled={isSearchingLocation}
                  className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shrink-0"
                >
                  {isSearchingLocation ? '...' : 'Go'}
                </button>
                <button
                  type="button"
                  onClick={() => captureMobileGps('map')}
                  title="Use Device GPS / Pick Location"
                  className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>GPS</span>
                </button>
              </div>
              {locationResults.length > 0 && (
                <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-card max-h-48 overflow-y-auto p-1 space-y-1">
                  <div className="flex items-center justify-between px-2 py-0.5 text-[11px] font-semibold text-slate-400 uppercase">
                    <span>Select Location</span>
                    <button type="button" onClick={() => setLocationResults([])} className="text-slate-500 hover:text-slate-800">Close</button>
                  </div>
                  {locationResults.map((r: any, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        applySelectedLocation(Number(r.lat), Number(r.lon), r.display_name?.split(',')[0]);
                        setLocationResults([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-brand-50 text-xs text-slate-800 border border-slate-100"
                    >
                      {r.display_name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Top-Right Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="absolute top-3 right-3 z-[600] bg-white/95 hover:bg-white text-slate-800 border border-slate-200 rounded-xl px-3 py-1.5 shadow-lg flex items-center gap-1.5 text-xs font-semibold"
              title={isFullscreen ? 'Exit Fullscreen' : 'Open Fullscreen Map'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            {/* Top-Center Live Status Pill */}
            <div className="hidden lg:flex absolute top-3 left-1/2 -translate-x-1/2 z-[500] bg-white/95 backdrop-blur-md border border-slate-200 rounded-full px-3 py-1 shadow-md items-center gap-2 text-xs font-mono font-semibold text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>AUTO-DISCOVERY LIVE • {lastSync.toLocaleTimeString('en-GB', { hour12: false })}</span>
            </div>

            {/* OLT-Wise Mapping & Quick ONT Tagging Drawer when an OLT is selected */}
            {activeSelectedOlt && isOltPanelOpen && (
              <div className="absolute top-16 left-3 z-[550] w-72 max-w-[85vw] max-h-[58vh] overflow-y-auto bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-3 shadow-2xl text-xs space-y-2">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase text-brand-600">OLT-Wise Mapping</p>
                    <p className="font-semibold text-slate-900 truncate">{activeSelectedOlt.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {activeOltTaggedOnts.length} Tagged • {activeOltUnplacedOnts.length} Unplaced
                    </p>
                  </div>
                  <button type="button" onClick={() => setIsOltPanelOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOltGpsTarget(activeSelectedOlt);
                      setMapTool('place_olt');
                      setNotice(`Click map to place GPS for OLT "${activeSelectedOlt.name}"`);
                    }}
                    className="flex-1 px-2 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                  >
                    {activeSelectedOlt.hasGps ? 'Move OLT Pin' : 'Place OLT on Map'}
                  </button>
                  {activeSelectedOlt.hasGps && (
                    <button
                      type="button"
                      onClick={() => setFocusTarget({ lat: Number(activeSelectedOlt.lat), lng: Number(activeSelectedOlt.lng), zoom: 16, ts: Date.now() })}
                      className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                    >
                      Center
                    </button>
                  )}
                </div>

                {activeOltUnplacedOnts.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-slate-100">
                    <p className="text-[11px] font-semibold uppercase text-amber-700">Tag ONTs for this OLT ({activeOltUnplacedOnts.length})</p>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {activeOltUnplacedOnts.map((ont: any) => (
                        <div key={ont.id} className="flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-amber-50/70 border border-amber-200">
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-slate-900 truncate">{ont.customerName || ont.serialNumber}</p>
                            <p className="font-mono text-[11px] text-slate-500 truncate">{ont.serialNumber} • {ont.ponPort || ''}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPinOntTarget(ont);
                              setMapTool('pin_ont');
                              setNotice(`Click map to tag ONT ${ont.serialNumber}`);
                            }}
                            className="px-2 py-1 rounded bg-brand-600 text-white text-[11px] font-semibold shrink-0"
                          >
                            Tag
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeOltTaggedOnts.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-slate-100">
                    <p className="text-[11px] font-semibold uppercase text-emerald-700">Tagged ONTs ({activeOltTaggedOnts.length})</p>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {activeOltTaggedOnts.map((ont: any) => (
                        <div key={ont.id} className="flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              setFocusTarget({ lat: Number(ont.lat), lng: Number(ont.lng), zoom: 17, ts: Date.now() });
                              setSelectedElement({ type: 'ONT', data: ont });
                            }}
                            className="min-w-0 text-left flex-1"
                          >
                            <p className="font-semibold text-xs text-slate-900 truncate">{ont.customerName || ont.serialNumber}</p>
                            <p className="font-mono text-[11px] text-slate-500 truncate">{ont.serialNumber}</p>
                          </button>
                          {!String(ont.id).startsWith('olt_') && (
                            <button
                              type="button"
                              onClick={() => handleUntagOnt(ont)}
                              title="Remove Tag"
                              className="p-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Selected Asset Inspector & Delete / Re-Pin Actions (works in Normal & Fullscreen) */}
            {selectedElement && (
              <div className="absolute top-14 right-3 z-[600] w-80 max-w-[92vw] bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-3.5 shadow-2xl text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      {selectedElement.type}
                    </span>
                    <p className="font-semibold text-slate-900 truncate">
                      {selectedElement.data.customerName || selectedElement.data.name || selectedElement.data.serialNumber || selectedElement.data.code}
                    </p>
                    {selectedElement.data.serialNumber && (
                      <p className="font-mono text-xs text-slate-500">{selectedElement.data.serialNumber}</p>
                    )}
                  </div>
                  <button type="button" onClick={() => setSelectedElement(null)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedElement.type === 'ONT' && (
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Status:</span>
                      <span className="font-semibold uppercase text-slate-900">{selectedElement.data.status}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>OLT / PON:</span>
                      <span className="font-mono text-slate-800">{selectedElement.data.oltName || 'N/A'} / {selectedElement.data.ponPort || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>RX / TX Power:</span>
                      <span className="font-mono text-slate-800">{selectedElement.data.rxPowerDbm ?? 'N/A'} / {selectedElement.data.txPowerDbm ?? 'N/A'} dBm</span>
                    </div>
                    {selectedElement.data.lat && selectedElement.data.lng && (
                      <div className="flex justify-between">
                        <span>GPS:</span>
                        <span className="font-mono text-slate-800">{Number(selectedElement.data.lat).toFixed(5)}, {Number(selectedElement.data.lng).toFixed(5)}</span>
                      </div>
                    )}
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {!String(selectedElement.data.id).startsWith('olt_') && (
                        <>
                          <button
                            type="button"
                            disabled={isMutatingAsset}
                            onClick={() => {
                              setPinOntTarget(selectedElement.data);
                              setMapTool('pin_ont');
                              setNotice(`Click map to move/re-pin ONT ${selectedElement.data.serialNumber}`);
                            }}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold flex items-center justify-center gap-1"
                          >
                            <MapPin className="w-3.5 h-3.5" /> Re-Pin
                          </button>
                          {selectedElement.data.hasGps && (
                            <button
                              type="button"
                              disabled={isMutatingAsset}
                              onClick={() => handleUntagOnt(selectedElement.data)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center justify-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove Tag
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isMutatingAsset}
                            onClick={() => handleDeleteOntDevice(selectedElement.data)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete ONT Device
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {selectedElement.type === 'OLT' && (
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between"><span>IP:</span><span className="font-mono text-slate-800">{selectedElement.data.ipAddress || 'N/A'}</span></div>
                    <div className="flex justify-between"><span>Status:</span><span className="font-semibold uppercase text-slate-900">{selectedElement.data.status}</span></div>
                    {selectedElement.data.hasGps && (
                      <div className="flex justify-between"><span>GPS:</span><span className="font-mono text-slate-800">{Number(selectedElement.data.lat).toFixed(5)}, {Number(selectedElement.data.lng).toFixed(5)}</span></div>
                    )}
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isMutatingAsset}
                        onClick={() => {
                          setOltGpsTarget(selectedElement.data);
                          setMapTool('place_olt');
                          setNotice(`Click map to set GPS for OLT ${selectedElement.data.name}`);
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold flex items-center justify-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" /> Move OLT
                      </button>
                      {selectedElement.data.hasGps && (
                        <button
                          type="button"
                          disabled={isMutatingAsset}
                          onClick={() => handleClearOltGps(selectedElement.data)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center justify-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Clear GPS
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(selectedElement.type === 'NODE' || selectedElement.type === 'SEGMENT') && (
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between"><span>Code:</span><span className="font-mono text-slate-800">{selectedElement.data.code}</span></div>
                    {selectedElement.data.lengthMeters != null && (
                      <div className="flex justify-between"><span>Length:</span><span className="font-mono text-slate-800">{selectedElement.data.lengthMeters} m</span></div>
                    )}
                    <div className="pt-2">
                      <button
                        type="button"
                        disabled={isMutatingAsset}
                        onClick={handleDeleteSelectedAsset}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete {selectedElement.type === 'NODE' ? 'Node' : 'Cable'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Town / Coordinate Picker Popover (works in Normal & Fullscreen) */}
            {isLocationPickerOpen && (
              <div className="absolute top-14 left-3 z-[600] w-80 max-w-[92vw] bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-3.5 shadow-2xl text-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5"><Crosshair className="w-3.5 h-3.5 text-brand-600" /> Set Your Map Location</span>
                  <button type="button" onClick={() => setIsLocationPickerOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"><X className="w-4 h-4" /></button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Search city / town / area..."
                    value={locationQuery}
                    onChange={(e) => setLocationQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchTownLocation()}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button type="button" onClick={() => handleSearchTownLocation()} disabled={isSearchingLocation} className="px-2.5 py-1.5 rounded-lg bg-brand-600 text-white font-semibold">
                    {isSearchingLocation ? '...' : 'Go'}
                  </button>
                </div>
                {locationResults.length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1 border-t border-slate-100 pt-1.5">
                    {locationResults.map((r: any, idx: number) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => applySelectedLocation(Number(r.lat), Number(r.lon), r.display_name?.split(',')[0])}
                        className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-brand-50 text-xs text-slate-700 border border-slate-100"
                      >
                        {r.display_name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5 pt-1 border-t border-slate-100">
                  <input
                    type="text"
                    placeholder="Or paste lat, lng (e.g. 17.44, 78.39)"
                    value={manualLatLng}
                    onChange={(e) => setManualLatLng(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleApplyManualCoords()}
                    className="flex-1 px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                  <button type="button" onClick={handleApplyManualCoords} className="px-2 py-1 rounded-lg bg-slate-800 text-white text-xs font-semibold">Pin</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setIsLocationPickerOpen(false); setMapTool('set_home'); setNotice('Click your town/office on the map to save it.'); }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold flex items-center justify-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Pick on Map
                  </button>
                  <button
                    type="button"
                    onClick={tryIpFallbackCenter}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >
                    Approx IP
                  </button>
                </div>
              </div>
            )}

            {/* Bottom-Center Floating Control Dock */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[500] w-[96%] max-w-5xl bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={selectedOltId} onChange={(e) => handleSelectOltChange(e.target.value)} className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold">
                    <option value="all">All OLTs ({data?.olts?.length || 0})</option>
                    {(data?.olts || []).map((o: any) => <option key={o.id} value={o.id}>{o.name}{o.hasGps ? '' : ' (No GPS)'}</option>)}
                  </select>
                  {activeSelectedOlt && (
                    <button
                      type="button"
                      onClick={() => {
                        setOltGpsTarget(activeSelectedOlt);
                        setMapTool('place_olt');
                        setNotice(`Click map to place GPS for OLT "${activeSelectedOlt.name}"`);
                      }}
                      className={`px-2 py-1 rounded-lg text-xs font-semibold ${
                        activeSelectedOlt.hasGps ? 'bg-brand-50 text-brand-700 border border-brand-200' : 'bg-amber-500 text-white'
                      }`}
                    >
                      {activeSelectedOlt.hasGps ? 'Move OLT' : 'Set OLT GPS'}
                    </button>
                  )}
                  {activeSelectedOlt && !isOltPanelOpen && (
                    <button
                      type="button"
                      onClick={() => setIsOltPanelOpen(true)}
                      className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      OLT ONTs
                    </button>
                  )}
                  <input type="text" placeholder="Search OLT / Node / ONT..." value={mapSearch} onChange={(e) => setMapSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearchJump()} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs w-44" />
                  <Button size="sm" variant="primary" onClick={handleSearchJump}>Find</Button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button onClick={() => { setMapTool('select'); setDraftCablePoints([]); }} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'select' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>View</button>
                  <button onClick={() => { setMapTool('place_node'); setDraftCablePoints([]); }} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'place_node' ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-700'}`}>+ Splitter/JB</button>
                  <button onClick={() => setMapTool('draw_cable')} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'draw_cable' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}`}>Draw Cable</button>
                  {mapTool === 'draw_cable' && draftCablePoints.length >= 2 && (
                    <button onClick={() => { setCableForm((p) => ({ ...p, lengthMeters: computePathLengthMeters(draftCablePoints), coordinatesRaw: JSON.stringify(draftCablePoints) })); setDraftCablePoints([]); setMapTool('select'); setIsAddCableOpen(true); }} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold">Save ({computePathLengthMeters(draftCablePoints)}m)</button>
                  )}
                  <button onClick={() => captureMobileGps('map')} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">My GPS</button>
                  <button onClick={() => setIsLocationPickerOpen((v) => !v)} className="px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold">Set Area</button>
                  <button onClick={() => setFitBoundsTrigger((n) => n + 1)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">Fit</button>
                  <button onClick={handleExportGeoJson} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">GeoJSON</button>
                  <button onClick={handleExportKml} className="px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold">KML</button>
                  <label className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold cursor-pointer">Import<input type="file" accept=".geojson,.json,.kml" onChange={handleImportGis} className="hidden" /></label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-100 text-xs text-slate-700">
                <span className="font-semibold text-slate-500">Show:</span>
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
                    <input type="checkbox" checked={(displayOptions as any)[opt.key]} onChange={() => setDisplayOptions((p) => ({ ...p, [opt.key]: !(p as any)[opt.key] }))} className="w-3.5 h-3.5 rounded text-brand-600" />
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
                <div key={olt.oltId} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <Server className="w-5 h-5 text-brand-600" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{olt.oltName} {olt.ipAddress ? `(${olt.ipAddress})` : ''}</p>
                        <p className="text-xs text-slate-500">{olt.pons.length} PON Port(s) • {olt.totalOnts} ONTs ({olt.onlineOnts} Online, {olt.offlineOnts} Offline)</p>
                      </div>
                    </div>
                    <Badge variant={olt.status === 'online' ? 'success' : 'danger'}>{olt.status}</Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {olt.pons.map((pon: any) => (
                      <div key={pon.ponPort} className={`p-3.5 rounded-xl border ${pon.probableFault ? 'bg-rose-50/70 border-rose-300' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                            <Split className="w-3.5 h-3.5 text-violet-600" />
                            {pon.ponPort} ({pon.onlineOnts}/{pon.totalOnts} Online)
                          </span>
                          {pon.probableFault && <Badge variant="danger">{pon.probableFault}</Badge>}
                        </div>
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {pon.onts.map((ont: any) => (
                            <div key={ont.id} className="flex items-center justify-between px-2.5 py-1.5 bg-white rounded-lg border border-slate-200 text-xs">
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

        {/* TAB 3: GPS PLACEMENT & TAGGED ONT MANAGEMENT */}
        {activeTab === 'unplaced' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase text-slate-500">Discovered OLTs Missing GPS ({unplacedOlts.length})</h3>
                {unplacedOlts.map((o: any) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div><p className="font-semibold text-slate-900">{o.name}</p><p className="font-mono text-slate-500">{o.ipAddress}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setOltGpsTarget(o); setMapTool('place_olt'); setActiveTab('map'); }}>Click Map to Place</Button>
                  </div>
                ))}
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 max-h-[420px] overflow-y-auto">
                <h3 className="text-xs font-semibold uppercase text-slate-500">Discovered ONTs Missing GPS ({unplacedOnts.length})</h3>
                {unplacedOnts.map((o: any) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div><p className="font-semibold text-slate-900">{o.customerName || o.serialNumber}</p><p className="font-mono text-slate-500">{o.serialNumber}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setPinOntTarget(o); setMapTool('pin_ont'); setActiveTab('map'); }}>Click Map to Pin</Button>
                  </div>
                ))}
              </div>
            </div>

            {taggedOnts.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 max-h-[360px] overflow-y-auto">
                <h3 className="text-xs font-semibold uppercase text-slate-500">Tagged ONTs on Map ({taggedOnts.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {taggedOnts.map((o: any) => (
                    <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{o.customerName || o.serialNumber}</p>
                        <p className="font-mono text-xs text-slate-500 truncate">{o.serialNumber} • {Number(o.lat).toFixed(5)}, {Number(o.lng).toFixed(5)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => { setPinOntTarget(o); setMapTool('pin_ont'); setActiveTab('map'); setFocusTarget({ lat: Number(o.lat), lng: Number(o.lng), zoom: 17, ts: Date.now() }); }}>Re-Pin</Button>
                        <Button size="sm" variant="danger" onClick={() => handleUntagOnt(o)}>Delete Tag</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
                <button type="button" onClick={() => captureMobileGps('node')} className="text-xs font-semibold text-brand-600 mb-1">Use My Mobile GPS</button>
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
