import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { LeafletFiberMap, MapDisplayOptions, MapToolMode, CABLE_COLOURS, MapView, ROUTER_STATES, timeSince } from '../../components/maps/LeafletFiberMap.js';
import { BOX_KINDS, BoxForm, BoxInside, CableDraft, CableForm, FindCutForm, LinkCustomerForm, MissingList, SpliceForm, useText } from '../../components/maps/FiberPanels.js';
import { FallingSignal, LightTree } from '../../components/maps/LightTree.js';
import { SignalTrend } from '../../components/device/SignalTrend.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { api, must } from '../../services/api.js';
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
  const tt = useText();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<'map' | 'topology' | 'light' | 'falling' | 'unplaced'>('map');
  const [viewMode, setViewMode] = useState<MapView>('street');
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
    showOnuNames: false,
    showJbNames: false,
    traceFaults: false,
  });

  // One-time placement modals for physical splitters/JBs, cable routes, or missing OLT GPS
  const [isAddNodeOpen, setIsAddNodeOpen] = useState(false);
  const [nodePlace, setNodePlace] = useState<{ lat: number; lng: number } | null>(null);
  const [editBox, setEditBox] = useState<any>(null);
  const [moveBox, setMoveBox] = useState<any>(null);
  const [cableDraft, setCableDraft] = useState<CableDraft | null>(null);
  const [editCable, setEditCable] = useState<any>(null);
  const [linkTarget, setLinkTarget] = useState<{ boxId?: string; customer?: any } | null>(null);
  const [spliceBox, setSpliceBox] = useState<any>(null);
  const [isFindCutOpen, setIsFindCutOpen] = useState(false);
  const [cableEnds, setCableEnds] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [routeLine, setRouteLine] = useState<Array<{ lat: number; lng: number }>>([]);
  const [route, setRoute] = useState<any>(null);
  const [impact, setImpact] = useState<any>(null);
  const [budget, setBudget] = useState<any>(null);
  const [cutPlace, setCutPlace] = useState<{ lat: number; lng: number; radius: number } | null>(null);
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
        // Unchanged parts keep their identity, so the map is not drawn again for nothing
        setData((old: any) => {
          const next: any = { ...res };
          for (const key of ['olts', 'nodes', 'segments', 'onts', 'pons']) {
            if (old?.[key] && JSON.stringify(old[key]) === JSON.stringify(next[key])) next[key] = old[key];
          }
          return next;
        });
        setSelectedElement((el) => {
          const list = el && ({ NODE: 'nodes', SEGMENT: 'segments', OLT: 'olts', ONT: 'onts' } as any)[el.type];
          const fresh = list && res[list]?.find((x: any) => x.id === el!.data.id);
          return el && fresh ? { ...el, data: fresh } : el;
        });
        setLastSync(new Date());
      } else if (!silent) setNotice(res?.error || 'The map could not be loaded.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscovery(true, false);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadDiscovery(false, true);
    }, 30000);
    let soon: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeTenantRealtime(tenant?.slug, (evt) => {
      if (evt === 'cwmp:inform' || evt === 'fleet:liveness' || evt === 'snmp:alarm') {
        // Many routers report in the same moment; one refresh covers them all
        soon ||= setTimeout(() => { soon = null; if (document.visibilityState !== 'hidden') loadDiscovery(false, true); }, 10000);
      }
    });
    return () => {
      clearInterval(timer);
      if (soon) clearTimeout(soon);
      unsub();
    };
  }, [loadDiscovery, tenant?.slug]);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const res = must(await api.syncGisDiscovery());
      if (res?.success) {
        setData(res);
        setLastSync(new Date());
        setNotice('Read again from the OLTs and routers');
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const computePathLengthMeters = (pts: Array<{ lat: number; lng: number }>): number => {
    if (pts.length < 2) return 0;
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
    return Math.round(total);
  };

  const saveHomeCenter = (lat: number, lng: number, zoom = 15) => {
    try {
      localStorage.setItem('acs_gis_home_center', JSON.stringify({ lat, lng, zoom }));
    } catch {}
  };

  const handleMapClick = async (lat: number, lng: number) => {
    try {
      if (mapTool === 'place_node') {
        setMapTool('select');
        setNodePlace({ lat, lng });
        if (moveBox) {
          const res = await api.updateFiberNode(moveBox.id, { location: { lat, lng } });
          setMoveBox(null);
          setNodePlace(null);
          if (!res?.success) throw new Error(res?.error || 'The box could not be moved');
          setNotice('Box moved');
          loadDiscovery(false, true);
        } else setIsAddNodeOpen(true);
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

  /** A click on the map while drawing joins the cable to that box or OLT. */
  const handleSelectElement = (el: { type: string; data: any }) => {
    if (mapTool === 'draw_cable' && ['NODE', 'OLT'].includes(el.type)) {
      const key = `${el.type === 'OLT' ? 'o' : 'n'}:${el.data.id}`;
      setCableEnds((ends) => (draftCablePoints.length === 0 ? { from: key, to: '' } : { ...ends, to: el.type === 'NODE' ? el.data.id : ends.to }));
      setDraftCablePoints((prev) => [...prev, { lat: Number(el.data.lat), lng: Number(el.data.lng) }]);
      return;
    }
    if (mapTool !== 'select') return;
    setSelectedElement(el);
  };

  // Results belong to the item they were asked for
  useEffect(() => {
    setRouteLine([]);
    setRoute(null);
    setImpact(null);
    setBudget(null);
  }, [selectedElement?.type, selectedElement?.data?.id]);

  const saved = (message: string) => {
    setIsAddNodeOpen(false);
    setNodePlace(null);
    setEditBox(null);
    setCableDraft(null);
    setEditCable(null);
    setLinkTarget(null);
    setSpliceBox(null);
    setCableEnds({ from: '', to: '' });
    toast.success(message);
    loadDiscovery(false, true);
  };

  const openRouter = (routerId: string) => {
    const router = (data?.onts || []).find((o: any) => o.id === routerId);
    if (!router) return;
    if (!router.hasGps) return navigate(router.customerId ? `/operator/customers/${router.customerId}` : `/operator/devices/${routerId}`);
    setSelectedElement({ type: 'ONT', data: router });
    setFocusTarget({ lat: router.lat, lng: router.lng, zoom: 18, ts: Date.now() });
    setActiveTab('map');
  };

  const showRoute = async () => {
    const el = selectedElement!;
    const query = el.type === 'ONT' ? el.data.serialNumber : el.data.id;
    const res: any = await api.universalTrace(query, el.type === 'ONT' ? 'ont' : 'fat');
    if (!res?.success) return toast.error(res?.error || 'The route could not be read');
    setRoute(res.trace);
    setRouteLine(res.trace.polylineCoordinates || []);
    if (el.data.customerId) {
      const b: any = await api.getCustomerFiberBudget(el.data.customerId);
      if (b?.success) setBudget(b.budget);
    }
  };

  const showImpact = async () => {
    const el = selectedElement!;
    const kind = ({ NODE: 'FIBER_NODE', SEGMENT: 'FIBER_SEGMENT', OLT: 'OLT' } as any)[el.type];
    const res: any = await api.calculateFaultImpact(kind, el.data.id);
    if (!res?.success) return toast.error(res?.error || 'Could not be worked out');
    setImpact(res.impact);
  };

  const setCondition = async (status: string) => {
    const el = selectedElement!;
    const res: any = await (el.type === 'NODE' ? api.updateFiberNode(el.data.id, { status }) : api.updateFiberSegment(el.data.id, { status }));
    if (!res?.success) return toast.error(res?.error || 'Could not save');
    saved(status === 'healthy' ? tt('Marked as working', 'పనిచేస్తోందని గుర్తించాం') : tt('Marked as broken', 'పాడైందని గుర్తించాం'));
  };

  const openMissing = (type: string, id: string) => {
    if (type === 'NODE') setEditBox((data?.nodes || []).find((n: any) => n.id === id) || null);
    else if (type === 'SEGMENT') setEditCable((data?.segments || []).find((x: any) => x.id === id) || null);
    else {
      const ont = (data?.onts || []).find((o: any) => o.customerId === id);
      api.get(`/operator/customers/${id}`).then((res: any) => {
        const c = res?.customer?.customer || res?.customer || {};
        setLinkTarget({ customer: { id, name: ont?.customerName || c.fullName || c.name || 'Customer', fatBoxId: ont?.fatBoxId, fatPortNumber: ont?.fatPortNumber, dropCableLengthMeters: ont?.dropCableLengthMeters } });
      });
    }
  };

  const captureMobileGps = async (target: 'map') => {
    const applyCoords = (lat: number, lng: number, sourceLabel: string) => {
      saveHomeCenter(lat, lng, sourceLabel === 'IP' ? 13 : 16);
      setFocusTarget({ lat, lng, zoom: sourceLabel === 'IP' ? 13 : 16, ts: Date.now() });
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
        const res = await api.deleteFiberNode(selectedElement.data.id);
        if (!res?.success) throw new Error(res?.error || 'Could not delete');
        setNotice(`Deleted node ${selectedElement.data.code}`);
      } else if (selectedElement.type === 'SEGMENT') {
        if (!(await confirmDialog({ title: 'Please confirm', message: `Delete fiber cable ${selectedElement.data.name || selectedElement.data.code}?`, danger: true }))) return;
        const res = await api.deleteFiberSegment(selectedElement.data.id);
        if (!res?.success) throw new Error(res?.error || 'Could not delete');
        setNotice(`Deleted cable ${selectedElement.data.code}`);
      } else if (selectedElement.type === 'OLT') {
        if (!(await confirmDialog({ title: 'Please confirm', message: `Delete OLT ${selectedElement.data.name}?`, danger: true }))) return;
        const res = await api.deleteOlt(selectedElement.data.id);
        if (!res?.success) throw new Error(res?.error || 'Could not delete');
        if (selectedOltId === String(selectedElement.data.id)) setSelectedOltId('all');
        setNotice(`Deleted OLT ${selectedElement.data.name}`);
      }
      setSelectedElement(null);
      await loadDiscovery(false, true);
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed');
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
      const refused: string[] = [];
      const keep = (res: any) => (res?.success ? count++ : refused.push(res?.error || 'not saved'));
      if (file.name.toLowerCase().endsWith('.kml')) {
        const doc = new DOMParser().parseFromString(text, 'text/xml');
        for (const pm of Array.from(doc.querySelectorAll('Placemark'))) {
          const name = pm.querySelector('name')?.textContent?.trim() || `KML-${Date.now()}`;
          const line = pm.querySelector('LineString coordinates')?.textContent?.trim();
          const pt = pm.querySelector('Point coordinates')?.textContent?.trim();
          if (line) {
            const coords = line.split(/\s+/).map((p) => { const [lng, lat] = p.split(',').map(Number); return { lat, lng }; }).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
            if (coords.length >= 2) { keep(await api.createFiberSegment({ cableCode: `KML-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, category: 'DISTRIBUTION', lengthMeters: computePathLengthMeters(coords), coordinates: coords })); }
          } else if (pt) {
            const [lng, lat] = pt.split(',').map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) { keep(await api.createFiberNode({ nodeCode: `NOD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, type: 'JOINT_BOX', totalCapacity: 16, location: { lat, lng, address: 'Imported KML' } })); }
          }
        }
      } else {
        const json = JSON.parse(text);
        for (const f of json.features || []) {
          const props = f.properties || {};
          const name = props.name || props.code || `Geo-${Date.now()}`;
          if (f.geometry?.type === 'Point') {
            const [lng, lat] = f.geometry.coordinates.map(Number);
            // OLTs and routers in our own export already exist here
            if (!['OLT', 'ONT'].includes(props.assetType) && Number.isFinite(lat) && Number.isFinite(lng)) { keep(await api.createFiberNode({ nodeCode: props.code || `NOD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, type: ['PRIMARY_SPLITTER', 'SECONDARY_SPLITTER', 'FAT_NAP_BOX', 'MANHOLE', 'POLE', 'CENTRAL_OFFICE'].includes(props.assetType) ? props.assetType : 'JOINT_BOX', totalCapacity: 16, location: { lat, lng, address: 'Imported GeoJSON' } })); }
          } else if (f.geometry?.type === 'LineString') {
            const coords = f.geometry.coordinates.map(([lng, lat]: number[]) => ({ lat, lng })).filter((c: any) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
            if (coords.length >= 2) { keep(await api.createFiberSegment({ cableCode: props.code || `GEO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, name, category: 'DISTRIBUTION', lengthMeters: props.lengthMeters || computePathLengthMeters(coords), coordinates: coords })); }
          }
        }
      }
      if (refused.length) toast.error(`${refused.length} items were not saved: ${[...new Set(refused)].slice(0, 3).join(' ')}`);
      setNotice(`${count} items added to the map`);
      loadDiscovery(false, true);
    } catch (err: any) {
      toast.error(err?.message || 'Invalid GeoJSON/KML file');
    } finally {
      e.target.value = '';
    }
  };

  const affectedIds = useMemo<string[]>(() => (impact?.impactedCustomers || []).map((c: any) => c.customerId), [impact]);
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
      subtitle="What was found on the OLTs. Nothing is changed there."
      primaryAction={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isSyncing} onClick={handleManualSync}>
            {tt('Read again', 'మళ్లీ చదువు')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => { setNodePlace(null); setIsAddNodeOpen(true); }}>
            {tt('Add box or splitter', 'బాక్స్ / స్ప్లిటర్ పెట్టు')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Auto-Discovered KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">OLTs</p><p className="text-lg font-semibold text-slate-900">{summary.totalOlts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">PON Ports</p><p className="text-lg font-semibold text-slate-900">{summary.totalPonPorts ?? 0}</p></div>
          <div className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-500">Routers</p><p className="text-lg font-semibold text-slate-900">{summary.totalOnts ?? 0}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><p className="text-xs text-emerald-700">Online</p><p className="text-lg font-semibold text-emerald-700">{summary.onlineOnts ?? 0}</p></div>
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3"><p className="text-xs text-rose-700">Offline</p><p className="text-lg font-semibold text-rose-700">{summary.offlineOnts ?? 0}</p></div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3"><p className="text-xs text-slate-600">Not known</p><p className="text-lg font-semibold text-slate-700">{summary.unknownOnts ?? 0}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3"><p className="text-xs text-amber-700">Suspected faults</p><p className="text-lg font-semibold text-amber-700">{summary.faultAlertsCount ?? 0}</p></div>
        </div>

        {/* Probable Fault Alerts Banner */}
        {faultAlerts.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span className="font-semibold">Check these places:</span>
              <span className="flex flex-wrap gap-1.5">
                {faultAlerts.map((f, i) => (
                  <button key={i} type="button" disabled={!f.place} onClick={() => { setActiveTab('map'); setFocusTarget({ ...f.place, zoom: 17, ts: Date.now() }); const node = (data?.nodes || []).find((n: any) => n.id === f.nodeId); if (node) setSelectedElement({ type: 'NODE', data: node }); }} className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-left">
                    {f.message}
                  </button>
                ))}
              </span>
            </div>
          </div>
        )}

        {/* View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto whitespace-nowrap bg-slate-100 p-1 rounded-xl">
            <button onClick={() => setActiveTab('map')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'map' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              {tt('Map', 'మ్యాప్')}
            </button>
            <button onClick={() => setActiveTab('topology')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'topology' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              {tt('OLTs and routers', 'OLTలు, రూటర్లు')} ({topologyTree.length})
            </button>
            <button onClick={() => setActiveTab('light')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'light' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              {tt('Light at every step', 'ప్రతి చోట సిగ్నల్')}
            </button>
            <button onClick={() => setActiveTab('falling')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'falling' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              {tt('Signal falling', 'తగ్గుతున్న సిగ్నల్')}
            </button>
            <button onClick={() => setActiveTab('unplaced')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${activeTab === 'unplaced' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-600'}`}>
              {tt('Not on the map', 'మ్యాప్‌లో లేనివి')} ({unplacedOlts.length + unplacedOnts.length})
            </button>
          </div>

          {activeTab === 'map' && (
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl">
              <button onClick={() => setViewMode('plain')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${viewMode === 'plain' ? 'bg-slate-600 text-white' : 'text-slate-600'}`}>Plain</button>
              <button onClick={() => setViewMode('street')} className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${viewMode === 'street' ? 'bg-brand-600 text-white' : 'text-slate-600'}`}><Sun className="w-3 h-3" />Street</button>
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
                routeLine={routeLine}
                cutPlace={cutPlace}
                affectedCustomerIds={affectedIds}
                onSelectElement={handleSelectElement}
              />
            </MapErrorBoundary>

            {/* Always-Visible Top-Left Location Search Box + GPS Button (works in Normal & Fullscreen) */}
            <div className="absolute top-3 left-14 z-[600] w-80 max-w-[56vw] sm:max-w-[68vw] space-y-1.5">
              <div className="flex items-center gap-1 bg-white/95 border border-slate-200 rounded-xl p-1 shadow-card">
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
                <div className="bg-white/95 border border-slate-200 rounded-xl shadow-card max-h-48 overflow-y-auto p-1 space-y-1">
                  <div className="flex items-center justify-between px-2 py-0.5 text-2xs font-semibold text-slate-400 ">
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
              className="absolute top-3 right-3 z-[600] bg-white/95 hover:bg-white text-slate-800 border border-slate-200 rounded-xl px-3 py-1.5 shadow-elevated flex items-center gap-1.5 text-xs font-semibold"
              title={isFullscreen ? 'Exit Fullscreen' : 'Open Fullscreen Map'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Open Fullscreen Map'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            {/* Top-Center Live Status Pill */}
            <div className="hidden lg:flex absolute top-3 left-1/2 -translate-x-1/2 z-[500] bg-white/95 border border-slate-200 rounded-full px-3 py-1 shadow-elevated items-center gap-2 text-xs font-mono font-semibold text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>Updated {lastSync.toLocaleTimeString('en-GB', { hour12: false })}</span>
            </div>

            {/* OLT-Wise Mapping & Quick ONT Tagging Drawer when an OLT is selected */}
            {activeSelectedOlt && isOltPanelOpen && (
              <div className="absolute top-16 left-3 z-[550] w-72 max-w-[85vw] max-h-[58vh] overflow-y-auto bg-white/95 border border-slate-200 rounded-xl p-3 shadow-elevated text-xs space-y-2">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <div className="min-w-0">
                    <p className="text-2xs font-semibold text-brand-600">Routers on this OLT</p>
                    <p className="font-semibold text-slate-900 truncate">{activeSelectedOlt.name}</p>
                    <p className="text-2xs text-slate-500">
                      {activeOltTaggedOnts.length} on the map • {activeOltUnplacedOnts.length} not placed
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
                    <p className="text-2xs font-semibold text-amber-700">Place these on the map ({activeOltUnplacedOnts.length})</p>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {activeOltUnplacedOnts.map((ont: any) => (
                        <div key={ont.id} className="flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-amber-50/70 border border-amber-200">
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-slate-900 truncate">{ont.customerName || ont.serialNumber}</p>
                            <p className="font-mono text-2xs text-slate-500 truncate">{ont.serialNumber} • {ont.ponPort || ''}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPinOntTarget(ont);
                              setMapTool('pin_ont');
                              setNotice(`Click map to tag ONT ${ont.serialNumber}`);
                            }}
                            className="px-2 py-1 rounded bg-brand-600 text-white text-2xs font-semibold shrink-0"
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
                    <p className="text-2xs font-semibold text-emerald-700">On the map ({activeOltTaggedOnts.length})</p>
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
                            <p className="font-mono text-2xs text-slate-500 truncate">{ont.serialNumber}</p>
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
              <div className="absolute top-14 right-3 z-[600] w-80 max-w-[92vw] bg-white/95 border border-slate-200 rounded-xl p-3.5 shadow-elevated text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-2xs font-semibold text-slate-700 mb-1">
                      {selectedElement.type === 'NODE' ? tt(...((BOX_KINDS.find(([k]) => k === selectedElement.data.type)?.slice(1) || ['Box', 'బాక్స్']) as [string, string])) : ({ SEGMENT: tt('Cable', 'కేబుల్'), ONT: tt('Router', 'రూటర్') } as any)[selectedElement.type] || 'OLT'}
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
                      <span className="font-semibold text-slate-900">
                        {selectedElement.data.why === 'power' ? tt('Power off', 'కరెంట్ లేదు') : selectedElement.data.why === 'fibre' ? tt('Fibre cut (no light)', 'ఫైబర్ తెగింది (లైట్ లేదు)') : selectedElement.data.status === 'online' ? tt('Online', 'ఆన్‌లైన్') : selectedElement.data.status === 'offline' ? tt('Offline', 'ఆఫ్‌లైన్') : tt('Not known', 'తెలియదు')}
                      </span>
                    </div>
                    {selectedElement.data.since && (
                      <div className="flex justify-between">
                        <span>{tt('Since', 'ఎప్పటి నుంచి')}:</span>
                        <span className="text-slate-800">{new Date(selectedElement.data.since).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} ({timeSince(selectedElement.data.since, tt('en', 'te') === 'te')})</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>OLT / PON:</span>
                      <span className="font-mono text-slate-800">{selectedElement.data.oltName || 'not known'} / {selectedElement.data.ponPort || 'not known'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Signal received / sent:</span>
                      <span className="font-mono text-slate-800">{selectedElement.data.rxPowerDbm ?? 'not known'} / {selectedElement.data.txPowerDbm ?? 'not known'} dBm</span>
                    </div>
                    {selectedElement.data.lat && selectedElement.data.lng && (
                      <div className="flex justify-between">
                        <span>GPS:</span>
                        <a className="font-semibold text-brand-700 hover:underline" href={`https://www.google.com/maps?q=${selectedElement.data.lat},${selectedElement.data.lng}`} target="_blank" rel="noreferrer">{tt('Open in Google Maps', 'Google Maps లో తెరువు')}</a>
                      </div>
                    )}
                    {selectedElement.data.distanceMeters != null && <div className="flex justify-between"><span>{tt('Distance from OLT', 'OLT నుంచి దూరం')}:</span><span className="text-slate-800">{selectedElement.data.distanceMeters} m</span></div>}
                    {!String(selectedElement.data.id).startsWith('olt_') && <div className="border-t border-slate-100 pt-2"><SignalTrend narrow deviceId={selectedElement.data.id} back={30} /></div>}
                    {selectedElement.data.customerId && (
                      <div className="pt-2 grid grid-cols-2 gap-1.5">
                        <Button size="sm" variant="secondary" onClick={showRoute}>{tt('Show route', 'ఫైబర్ దారి')}</Button>
                        <Button size="sm" variant="secondary" onClick={() => setLinkTarget({ customer: { id: selectedElement.data.customerId, name: selectedElement.data.customerName, fatBoxId: selectedElement.data.fatBoxId, fatPortNumber: selectedElement.data.fatPortNumber, dropCableLengthMeters: selectedElement.data.dropCableLengthMeters } })}>
                          {selectedElement.data.fatBoxId ? tt('Change box', 'బాక్స్ మార్చు') : tt('Connect to box', 'బాక్స్‌కు కలుపు')}
                        </Button>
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
                            <MapPin className="w-3.5 h-3.5" /> Move
                          </button>
                          {selectedElement.data.hasGps && (
                            <button
                              type="button"
                              disabled={isMutatingAsset}
                              onClick={() => handleUntagOnt(selectedElement.data)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center justify-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove from map
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isMutatingAsset}
                            onClick={() => handleDeleteOntDevice(selectedElement.data)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete router
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {selectedElement.type === 'OLT' && (
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between"><span>IP:</span><span className="font-mono text-slate-800">{selectedElement.data.ipAddress || 'not known'}</span></div>
                    <div className="flex justify-between"><span>Status:</span><span className="font-semibold text-slate-900">{selectedElement.data.status}</span></div>
                    {selectedElement.data.hasGps && (
                      <div className="flex justify-between"><span>GPS:</span><span className="font-mono text-slate-800">{Number(selectedElement.data.lat).toFixed(5)}, {Number(selectedElement.data.lng).toFixed(5)}</span></div>
                    )}
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      <Button size="sm" variant="secondary" className="w-full" onClick={showImpact}>{tt('Who loses internet if this fails?', 'ఇది ఆగితే ఎవరికి నెట్ పోతుంది?')}</Button>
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
                          <Trash2 className="w-3.5 h-3.5" /> Remove from map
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
                    {selectedElement.type === 'NODE' && <BoxInside boxId={selectedElement.data.id} stamp={lastSync} onLink={() => setLinkTarget({ boxId: selectedElement.data.id })} />}
                    {selectedElement.type === 'SEGMENT' && <div className="flex justify-between"><span>{tt('Cores in use', 'వాడుతున్న కోర్లు')}:</span><span className="text-slate-800">{selectedElement.data.liveCores ?? 0} / {selectedElement.data.totalCores}</span></div>}
                    <div className="pt-1 grid grid-cols-2 gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => (selectedElement.type === 'NODE' ? setEditBox(selectedElement.data) : setEditCable(selectedElement.data))}>{tt('Edit', 'మార్చు')}</Button>
                      {selectedElement.type === 'NODE' && <Button size="sm" variant="secondary" onClick={() => { setMoveBox(selectedElement.data); setMapTool('place_node'); }}>{tt('Move', 'జరుపు')}</Button>}
                      {selectedElement.type === 'NODE' && <Button size="sm" variant="secondary" onClick={showRoute}>{tt('Show route', 'ఫైబర్ దారి')}</Button>}
                      {selectedElement.type === 'NODE' && <Button size="sm" variant="secondary" onClick={() => setSpliceBox(selectedElement.data)}>{tt('Joined cores', 'కలిపిన కోర్లు')}</Button>}
                      {['cut', 'fault'].includes(selectedElement.data.status) ? (
                        <Button size="sm" variant="success" onClick={() => setCondition('healthy')}>{tt('Repaired', 'రిపేర్ అయింది')}</Button>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => setCondition(selectedElement.type === 'NODE' ? 'fault' : 'cut')}>{selectedElement.type === 'NODE' ? tt('Mark as faulty', 'పాడైందని గుర్తించు') : tt('Mark as cut', 'కట్ అయిందని గుర్తించు')}</Button>
                      )}
                      <Button size="sm" variant="secondary" className="col-span-2" onClick={showImpact}>{tt('Who loses internet if this fails?', 'ఇది ఆగితే ఎవరికి నెట్ పోతుంది?')}</Button>
                    </div>
                    <div className="pt-1">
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

            {selectedElement && (route || impact) && (
              <div className="absolute top-14 left-3 z-[590] w-80 max-w-[85vw] max-h-[60vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-3 shadow-elevated text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-slate-900">{impact ? `${impact.totalImpactedCustomers} ${tt('customers lose internet', 'కస్టమర్లకు నెట్ పోతుంది')}` : tt('Fibre route', 'ఫైబర్ దారి')}</p>
                  <button type="button" aria-label="Close" onClick={() => { setRoute(null); setRouteLine([]); setImpact(null); }} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
                </div>
                {impact && impact.impactedCustomers.map((c: any) => <p key={c.customerId} className="flex justify-between gap-2 border-b border-slate-100 py-1"><span>{c.name}</span><span className="text-slate-500">{c.phone}</span></p>)}
                {!impact && route && (
                  <>
                    {!route.isFullyLinked && <p className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">{route.unlinkedReason}</p>}
                    {route.pathNodes.map((n: any) => (
                      <p key={n.step} className={`flex justify-between gap-2 border-b border-slate-100 py-1 ${n.isConfigured ? 'text-slate-800' : 'text-slate-400'}`}>
                        <span>{n.name}{n.notes ? <span className="block text-slate-500">{n.notes}</span> : null}</span>
                        <span className="text-right text-slate-500 whitespace-nowrap">{n.segmentLengthMeters ? `${n.segmentLengthMeters} m` : ''}{n.segmentLossDb ? <span className="block">{n.segmentLossDb} dB</span> : null}</span>
                      </p>
                    ))}
                    {budget && (
                      <div className={`p-2 rounded-lg border ${budget.verdict === 'EXTRA_LOSS' ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
                        {budget.expectedRxPowerDbm != null && <p>{tt('Signal should be', 'రావాల్సిన సిగ్నల్')}: {budget.expectedRxPowerDbm} dBm · {tt('now', 'ఇప్పుడు')}: {budget.observedRxPowerDbm != null ? `${budget.observedRxPowerDbm} dBm` : tt('not reported', 'రాలేదు')}</p>}
                        <p className="font-semibold">{budget.advice}</p>
                        {[...budget.missing, ...budget.assumed].map((m: string) => <p key={m} className="text-slate-500">{m}</p>)}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Quick Town / Coordinate Picker Popover (works in Normal & Fullscreen) */}
            {isLocationPickerOpen && (
              <div className="absolute top-14 left-3 z-[600] w-80 max-w-[92vw] bg-white/95 border border-slate-200 rounded-xl p-3.5 shadow-elevated text-xs space-y-2.5">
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
                    Guess my town
                  </button>
                </div>
              </div>
            )}

            {/* Bottom-Center Floating Control Dock */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[500] w-[96%] max-w-5xl bg-white/95 border border-slate-200 rounded-xl px-4 py-2.5 shadow-elevated space-y-2">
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
                      Routers
                    </button>
                  )}
                  <input type="text" placeholder="Search OLT, box or router" value={mapSearch} onChange={(e) => setMapSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearchJump()} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs w-44" />
                  <Button size="sm" variant="primary" onClick={handleSearchJump}>Find</Button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button onClick={() => { setMapTool('select'); setDraftCablePoints([]); setCableEnds({ from: '', to: '' }); setMoveBox(null); }} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'select' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>View</button>
                  <button onClick={() => { setMapTool('place_node'); setDraftCablePoints([]); setMoveBox(null); }} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'place_node' ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-700'}`}>+ Box</button>
                  <button onClick={() => { setSelectedElement(null); setCableEnds({ from: '', to: '' }); setDraftCablePoints([]); setMapTool('draw_cable'); }} className={`px-2 py-1 rounded-lg text-xs font-semibold ${mapTool === 'draw_cable' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}`}>Draw Cable</button>
                  {mapTool === 'draw_cable' && draftCablePoints.length >= 2 && (
                    <button onClick={() => { setCableDraft({ points: draftCablePoints, ...cableEnds, length: computePathLengthMeters(draftCablePoints) }); setDraftCablePoints([]); setMapTool('select'); }} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold">Save ({computePathLengthMeters(draftCablePoints)} m)</button>
                  )}
                  {mapTool === 'draw_cable' && draftCablePoints.length > 0 && (
                    <button onClick={() => setDraftCablePoints((p) => p.slice(0, -1))} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">{tt('Undo', 'వెనక్కి')}</button>
                  )}
                  <button onClick={() => setIsFindCutOpen(true)} className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">{tt('Find cut', 'కట్ కనుక్కో')}</button>
                  {cutPlace && <button onClick={() => setCutPlace(null)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">{tt('Clear cut', 'కట్ గుర్తు తీసేయి')}</button>}
                  <button onClick={() => captureMobileGps('map')} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">My GPS</button>
                  <button onClick={() => setIsLocationPickerOpen((v) => !v)} className="px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold">Town</button>
                  <button onClick={() => setFitBoundsTrigger((n) => n + 1)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">Fit</button>
                  <button onClick={handleExportGeoJson} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">Export GeoJSON</button>
                  <button onClick={handleExportKml} className="px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold">Export KML</button>
                  <label className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold cursor-pointer">Import<input type="file" accept=".geojson,.json,.kml" onChange={handleImportGis} className="hidden" /></label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-100 text-xs text-slate-700">
                <span className="font-semibold text-slate-500">Show:</span>
                {[
                  { key: 'showLandmarks', label: 'Boxes' },
                  { key: 'showSplitters', label: 'Splitters' },
                  { key: 'showPaths', label: 'Cables' },
                  { key: 'showOnus', label: 'Routers' },
                  { key: 'showOnline', label: 'Online' },
                  { key: 'showOffline', label: 'Offline' },
                  { key: 'showUnknown', label: 'Not known' },
                  { key: 'showRxPower', label: 'Signal' },
                  { key: 'showOnuNames', label: 'Customer names' },
                  { key: 'showJbNames', label: 'Box names' },
                  { key: 'traceFaults', label: 'Only faults in colour' },
                ].map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={(displayOptions as any)[opt.key]} onChange={() => setDisplayOptions((p) => ({ ...p, [opt.key]: !(p as any)[opt.key] }))} className="w-3.5 h-3.5 rounded text-brand-600" />
                    <span>{opt.label}</span>
                  </label>
                ))}
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={clusterEnabled} onChange={() => setClusterEnabled((v) => !v)} className="w-3.5 h-3.5 rounded text-emerald-600" />
                  <span>Group</span>
                </label>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                  {([['Main cable', CABLE_COLOURS.FEEDER], ['Area cable', CABLE_COLOURS.DISTRIBUTION], ['House cable', CABLE_COLOURS.DROP], ['Cut or off', '#EF4444']] as const).map(([name, colour]) => (
                    <span key={name} className="inline-flex items-center gap-1.5"><span className="h-1 w-5 rounded" style={{ background: colour }} />{name}</span>
                  ))}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                  {([['online', tt('On', 'ఆన్')], ['power', tt('Power off', 'కరెంట్ లేదు')], ['fibre', tt('Fibre cut', 'ఫైబర్ తెగింది')], ['offline', tt('Off, reason not known', 'ఆఫ్, కారణం తెలియదు')]] as const).map(([key, name]) => (
                    <span key={key} className="inline-flex items-center gap-1.5"><span className="inline-flex h-5 w-5 items-center justify-center rounded-full [&>svg]:h-3 [&>svg]:w-3" style={{ background: ROUTER_STATES[key].colour }} dangerouslySetInnerHTML={{ __html: ROUTER_STATES[key].icon }} />{name}</span>
                  ))}
                </span>
                {notice && <span className="ml-auto text-emerald-700 font-semibold">{notice}</span>}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AUTOMATIC LOGICAL OLT -> PON -> ONT TOPOLOGY TREE */}
        {activeTab === 'topology' && (
          <div className="space-y-4">
            {isLoading && topologyTree.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">Reading the OLTs…</div>
            ) : topologyTree.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">No OLT or router found yet.</div>
            ) : (
              topologyTree.map((olt: any) => (
                <div key={olt.oltId} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <Server className="w-5 h-5 text-brand-600" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{olt.oltName} {olt.ipAddress ? `(${olt.ipAddress})` : ''}</p>
                        <p className="text-xs text-slate-500">{olt.pons.length} PON ports • {olt.totalOnts} routers ({olt.onlineOnts} Online, {olt.offlineOnts} Offline)</p>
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
                          {pon.probableFault && <Badge variant="danger">All off</Badge>}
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

        {activeTab === 'light' && <LightTree ports={data?.lightTree || []} onOpen={openRouter} />}
        {activeTab === 'falling' && <FallingSignal stamp={lastSync} onOpen={openRouter} />}

        {/* TAB 3: GPS PLACEMENT & TAGGED ONT MANAGEMENT */}
        {activeTab === 'unplaced' && (
          <div className="space-y-4">
            <MissingList stamp={lastSync} onOpen={openMissing} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">OLTs not on the map ({unplacedOlts.length})</h3>
                {unplacedOlts.map((o: any) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div><p className="font-semibold text-slate-900">{o.name}</p><p className="font-mono text-slate-500">{o.ipAddress}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setOltGpsTarget(o); setMapTool('place_olt'); setActiveTab('map'); }}>Place on map</Button>
                  </div>
                ))}
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 max-h-[420px] overflow-y-auto">
                <h3 className="text-xs font-semibold text-slate-500">Routers not on the map ({unplacedOnts.length})</h3>
                {unplacedOnts.map((o: any) => (
                  <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div><p className="font-semibold text-slate-900">{o.customerName || o.serialNumber}</p><p className="font-mono text-slate-500">{o.serialNumber}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setPinOntTarget(o); setMapTool('pin_ont'); setActiveTab('map'); }}>Place on map</Button>
                  </div>
                ))}
              </div>
            </div>

            {taggedOnts.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 max-h-[360px] overflow-y-auto">
                <h3 className="text-xs font-semibold text-slate-500">Routers on the map ({taggedOnts.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {taggedOnts.map((o: any) => (
                    <div key={o.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{o.customerName || o.serialNumber}</p>
                        <p className="font-mono text-xs text-slate-500 truncate">{o.serialNumber} • {Number(o.lat).toFixed(5)}, {Number(o.lng).toFixed(5)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => { setPinOntTarget(o); setMapTool('pin_ont'); setActiveTab('map'); setFocusTarget({ lat: Number(o.lat), lng: Number(o.lng), zoom: 17, ts: Date.now() }); }}>Move</Button>
                        <Button size="sm" variant="danger" onClick={() => handleUntagOnt(o)}>Remove</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(isAddNodeOpen || editBox) && <BoxForm key={editBox?.id || 'new'} box={editBox} place={editBox ? null : nodePlace} data={data} onClose={() => { setIsAddNodeOpen(false); setEditBox(null); setNodePlace(null); }} onSaved={saved} />}
        {(cableDraft || editCable) && <CableForm cable={editCable} draft={cableDraft || undefined} data={data} onClose={() => { setCableDraft(null); setEditCable(null); setCableEnds({ from: '', to: '' }); }} onSaved={saved} />}
        {linkTarget && <LinkCustomerForm {...linkTarget} data={data} onClose={() => setLinkTarget(null)} onSaved={saved} />}
        {spliceBox && <SpliceForm box={spliceBox} data={data} onClose={() => setSpliceBox(null)} onSaved={saved} />}
        {isFindCutOpen && (
          <FindCutForm
            data={data}
            onClose={() => setIsFindCutOpen(false)}
            onFound={(cut) => {
              setIsFindCutOpen(false);
              setActiveTab('map');
              setCutPlace({ ...cut.projectedCoordinates, radius: cut.uncertaintyRadiusMeters });
              setFocusTarget({ ...cut.projectedCoordinates, zoom: 17, ts: Date.now() });
            }}
          />
        )}
      </div>
    </Shell>
  );
};
