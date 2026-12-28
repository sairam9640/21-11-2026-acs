import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RotateCcw,
  Wifi,
  Radio,
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  Compass,
  Layers,
  Box,
  Smartphone,
  Laptop,
  Tv,
  Shield,
  Signal,
} from 'lucide-react';
import { aboutMetres } from '../../utils/wifiDistance.js';

export interface WlanClientInput {
  id?: string;
  name?: string;
  hostname?: string;
  mac?: string;
  macAddress?: string;
  ip?: string;
  ipAddress?: string;
  band?: string;
  frequencyBand?: string;
  interfaceType?: string;
  connectionType?: string;
  interface?: string;
  rssiDbm?: number | null;
  signalStrength?: number | null;
  signalDbm?: number | null;
  rssiSupported?: boolean;
  signalRange?: string;
  linkSpeedMbps?: number | null;
  ssid?: string;
  active?: boolean;
  connected?: boolean;
  status?: string;
  isBlocked?: boolean;
}

interface WlanSignalMap3DProps {
  clients: WlanClientInput[];
  routerLabel?: string;
  compact?: boolean;
  className?: string;
}

type DeviceKind = 'phone' | 'laptop' | 'tv' | 'iot';
type ViewPreset = 'iso3d' | 'topdown' | 'elevation';

interface PositionedNode {
  key: string;
  label: string;
  mac: string;
  ip: string;
  kind: DeviceKind;
  band: '5G' | '2.4G' | 'ETH';
  bandLabel: string;
  rssi: number | null;
  metres: number | null;
  rssiSupported: boolean;
  linkSpeedMbps: number | null;
  ssid?: string;
  isActive: boolean;
  isBlocked: boolean;
  x: number;
  y: number;
  z: number;
  radiusNorm: number;
  quality: 'Excellent' | 'Good' | 'Fair' | 'Weak' | 'Wired' | 'Unreported';
  color: string;
}

/** Distance from the middle for a signal; the rings and the devices use the same scale. */
const radiusOf = (dbm: number) => 0.24 + ((-28 - Math.max(-92, Math.min(-28, dbm))) / 64) * 0.68;
const WORLD = 1.15;

const VIEW_PRESETS: Record<ViewPreset, { yaw: number; pitch: number; label: string }> = {
  iso3d: { yaw: 0.42, pitch: 0.56, label: '3D Isometric' },
  topdown: { yaw: 0.0, pitch: 1.38, label: 'Top Radar' },
  elevation: { yaw: 0.0, pitch: 0.18, label: 'Band Layers' },
};

function inferDeviceKind(label: string): DeviceKind {
  const lower = label.toLowerCase();
  if (/iphone|android|galaxy|pixel|oneplus|redmi|poco|vivo|oppo|realme|phone|mobile/.test(lower)) return 'phone';
  if (/tv|bravia|firetv|chromecast|appletv|roku|samsung-tv|lgwebos/.test(lower)) return 'tv';
  if (/macbook|thinkpad|laptop|desktop|pc|win-|ubuntu|ipad/.test(lower)) return 'laptop';
  return 'iot';
}

function resolveClientBand(c: WlanClientInput): '5G' | '2.4G' | 'ETH' {
  const raw = String(c.frequencyBand || c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
  if (raw.includes('eth') || raw.includes('lan') || raw.includes('wired')) return 'ETH';
  if (raw.includes('5g') || raw.includes('5.0') || raw.includes('5 ghz') || raw === '5') return '5G';
  return '2.4G';
}

function resolveClientRssi(c: WlanClientInput): { rssi: number | null; supported: boolean } {
  const raw = c.rssiDbm ?? c.signalDbm ?? c.signalStrength;
  if (raw === null || raw === undefined || Number.isNaN(Number(raw))) {
    return { rssi: null, supported: Boolean(c.rssiSupported) };
  }
  const val = Number(raw);
  if (val >= 0 || val < -120) {
    return { rssi: null, supported: false };
  }
  return { rssi: val, supported: true };
}

function classifySignal(band: '5G' | '2.4G' | 'ETH', rssi: number | null, isActive: boolean): {
  quality: PositionedNode['quality'];
  color: string;
  radiusNorm: number;
} {
  if (!isActive) {
    return { quality: rssi !== null ? (rssi >= -67 ? 'Good' : 'Weak') : 'Unreported', color: '#94A3B8', radiusNorm: 0.94 };
  }
  if (band === 'ETH') {
    return { quality: 'Wired', color: '#38BDF8', radiusNorm: 0.34 };
  }
  if (rssi === null) {
    return { quality: 'Unreported', color: band === '5G' ? '#A78BFA' : '#34D399', radiusNorm: 0.72 };
  }
  const radiusNorm = radiusOf(rssi);

  if (rssi >= -55) return { quality: 'Excellent', color: '#22C55E', radiusNorm };
  if (rssi >= -67) return { quality: 'Good', color: '#4ADE80', radiusNorm };
  if (rssi >= -77) return { quality: 'Fair', color: '#F59E0B', radiusNorm };
  return { quality: 'Weak', color: '#F43F5E', radiusNorm };
}

function calculateSignalDiagnostics(node: PositionedNode): {
  estimatedMbps: string;
  efficiencyPct: number;
  verdict: string;
} {
  if (node.band === 'ETH') {
    return {
      estimatedMbps: node.linkSpeedMbps && node.linkSpeedMbps > 0 ? `${Math.round(node.linkSpeedMbps * 0.94)} Mbps` : '—',
      efficiencyPct: 98,
      verdict: 'Connected with a cable',
    };
  }
  if (node.rssi === null) {
    return {
      estimatedMbps: node.linkSpeedMbps ? `~${Math.round(node.linkSpeedMbps * 0.65)} Mbps` : '—',
      efficiencyPct: 0,
      verdict: 'The router does not report the signal of this device',
    };
  }

  const rssi = node.rssi;
  const maxBandPhy = node.linkSpeedMbps && node.linkSpeedMbps > 0
    ? node.linkSpeedMbps
    : node.band === '5G'
    ? 866
    : 144;

  if (rssi >= -55) {
    return {
      estimatedMbps: `~${Math.round(maxBandPhy * 0.72)} Mbps`,
      efficiencyPct: 95,
      verdict: 'Strong signal',
    };
  }
  if (rssi >= -67) {
    return {
      estimatedMbps: `~${Math.round(maxBandPhy * 0.55)} Mbps`,
      efficiencyPct: 78,
      verdict: 'Good signal',
    };
  }
  if (rssi >= -77) {
    return {
      estimatedMbps: `~${Math.round(maxBandPhy * 0.32)} Mbps`,
      efficiencyPct: 48,
      verdict: node.band === '5G' ? 'Fair signal. 2.4 GHz reaches further' : 'Fair signal. A wall may be in between',
    };
  }
  return {
    estimatedMbps: `~${Math.round(maxBandPhy * 0.14)} Mbps`,
    efficiencyPct: 20,
    verdict: 'Weak signal. Move closer or add a Wi-Fi extender',
  };
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawDeviceGlyph(
  ctx: CanvasRenderingContext2D,
  kind: DeviceKind,
  cx: number,
  cy: number,
  color: string,
  glyphScale = 1
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(glyphScale, glyphScale);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'phone') {
    ctx.strokeRect(-3.5, -5.5, 7, 11);
    ctx.beginPath();
    ctx.arc(0, 3.6, 0.75, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'laptop') {
    ctx.strokeRect(-5, -4, 10, 6.5);
    ctx.beginPath();
    ctx.moveTo(-7, 4);
    ctx.lineTo(7, 4);
    ctx.stroke();
  } else if (kind === 'tv') {
    ctx.strokeRect(-6, -4.5, 12, 7.5);
    ctx.beginPath();
    ctx.moveTo(-3, 5);
    ctx.lineTo(3, 5);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 2, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 2, 4.5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 2, 7.2, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  }
  ctx.restore();
}

export const WlanSignalMap3D: React.FC<WlanSignalMap3DProps> = ({
  clients,
  routerLabel = 'ONT / CPE Gateway',
  compact = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bandFilter, setBandFilter] = useState<'ALL' | '5G' | '2.4G' | 'ETH'>('ALL');
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [preset, setPreset] = useState<ViewPreset>('iso3d');
  const [zoom, setZoom] = useState<number>(1.05);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  // Smooth static camera state (only moves when user drags, zooms, pans, or switches preset)
  const cameraRef = useRef<{
    yaw: number;
    pitch: number;
    targetYaw: number;
    targetPitch: number;
    currentZoom: number;
    targetZoom: number;
    panX: number;
    panY: number;
    targetPanX: number;
    targetPanY: number;
    dragging: boolean;
    dragMode: 'rotate' | 'pan';
    lastX: number;
    lastY: number;
  }>({
    yaw: VIEW_PRESETS.iso3d.yaw,
    pitch: VIEW_PRESETS.iso3d.pitch,
    targetYaw: VIEW_PRESETS.iso3d.yaw,
    targetPitch: VIEW_PRESETS.iso3d.pitch,
    currentZoom: 1.05,
    targetZoom: 1.05,
    panX: 0,
    panY: 0,
    targetPanX: 0,
    targetPanY: 0,
    dragging: false,
    dragMode: 'rotate',
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    cameraRef.current.targetZoom = zoom;
  }, [zoom]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.18 : -0.18;
      setZoom((prev) => {
        const next = Math.max(0.6, Math.min(3.5, Number((prev + step).toFixed(2))));
        cameraRef.current.targetZoom = next;
        return next;
      });
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, []);

  const screenNodesRef = useRef<Array<{ key: string; sx: number; sy: number; r: number }>>([]);

  const applyPreset = (p: ViewPreset) => {
    setPreset(p);
    cameraRef.current.targetYaw = VIEW_PRESETS[p].yaw;
    cameraRef.current.targetPitch = VIEW_PRESETS[p].pitch;
  };

  // Evenly distribute devices around their frequency band ring sorted by dBm so nodes NEVER collide or stack!
  const positionedNodes = useMemo<PositionedNode[]>(() => {
    const filtered = (clients || []).filter((c) => {
      const isActive = c.connected !== false && c.active !== false && c.status !== 'Offline';
      if (!showInactive && !isActive) return false;
      const band = resolveClientBand(c);
      if (bandFilter !== 'ALL' && band !== bandFilter) return false;
      return true;
    });

    const grouped: Record<'5G' | '2.4G' | 'ETH', WlanClientInput[]> = { '5G': [], '2.4G': [], ETH: [] };
    filtered.forEach((c) => grouped[resolveClientBand(c)].push(c));

    const nodes: PositionedNode[] = [];
    (['5G', '2.4G', 'ETH'] as const).forEach((band, bandIdx) => {
      const list = [...grouped[band]].sort((a, b) => {
        const ra = resolveClientRssi(a).rssi ?? -95;
        const rb = resolveClientRssi(b).rssi ?? -95;
        return rb - ra;
      });
      const count = list.length;
      const bandPhase = bandIdx * 0.65;

      list.forEach((c, idx) => {
        const isActive = c.connected !== false && c.active !== false && c.status !== 'Offline';
        const { rssi, supported } = resolveClientRssi(c);
        const { quality, color, radiusNorm } = classifySignal(band, rssi, isActive);
        const mac = String(c.mac || c.macAddress || `00:00:00:00:00:${String(idx).padStart(2, '0')}`);
        const label = String(c.hostname || c.name || c.ip || c.ipAddress || `Client-${idx + 1}`);
        const kind = inferDeviceKind(label);

        // Clean uniform angular distribution across the 360-degree pie sectors
        const angle = bandPhase + (idx / Math.max(1, count)) * Math.PI * 2;
        const planeY = band === '5G' ? 0.44 : band === '2.4G' ? 0.0 : -0.36;
        const worldRadius = radiusNorm * WORLD;

        nodes.push({
          key: `${mac}_${band}_${idx}`,
          label,
          mac,
          ip: String(c.ip || c.ipAddress || 'Pending IP'),
          kind,
          band,
          bandLabel: band === '5G' ? '5.0 GHz' : band === 'ETH' ? 'Ethernet' : '2.4 GHz',
          rssi: band === 'ETH' ? null : rssi,
          metres: band === 'ETH' ? null : aboutMetres(rssi, band),
          rssiSupported: supported,
          linkSpeedMbps: c.linkSpeedMbps != null ? Number(c.linkSpeedMbps) : null,
          ssid: c.ssid,
          isActive,
          isBlocked: Boolean(c.isBlocked),
          x: Math.cos(angle) * worldRadius,
          y: planeY,
          z: Math.sin(angle) * worldRadius,
          radiusNorm,
          quality,
          color,
        });
      });
    });

    return nodes;
  }, [clients, bandFilter, showInactive]);

  // Auto-select strongest/first active device initially if none selected so inspector is helpful right away
  useEffect(() => {
    if (positionedNodes.length > 0 && (!selectedKey || !positionedNodes.some((n) => n.key === selectedKey))) {
      setSelectedKey(positionedNodes[0].key);
    } else if (positionedNodes.length === 0) {
      setSelectedKey(null);
    }
  }, [positionedNodes, selectedKey]);

  const activeNode = useMemo(() => {
    const targetKey = hoveredKey || selectedKey;
    if (!targetKey) return null;
    return positionedNodes.find((n) => n.key === targetKey) || null;
  }, [positionedNodes, hoveredKey, selectedKey]);

  const stats = useMemo(() => {
    const activeClients = (clients || []).filter((c) => c.connected !== false && c.active !== false && c.status !== 'Offline');
    return {
      totalActive: activeClients.length,
      c5: activeClients.filter((c) => resolveClientBand(c) === '5G').length,
      c24: activeClients.filter((c) => resolveClientBand(c) === '2.4G').length,
      cEth: activeClients.filter((c) => resolveClientBand(c) === 'ETH').length,
    };
  }, [clients]);

  useEffect(() => {
    let rafId = 0;

    const project = (
      px: number,
      py: number,
      pz: number,
      width: number,
      height: number,
      yaw: number,
      pitch: number,
      zScale: number,
      panX: number,
      panY: number
    ) => {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = px * cosY - pz * sinY;
      const z1 = px * sinY + pz * cosY;

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const y2 = py * cosP - z1 * sinP;
      const z2 = py * sinP + z1 * cosP;

      const cameraDist = 3.5;
      const denom = Math.max(0.7, cameraDist + z2);
      const focal = Math.min(width, height) * 0.88 * zScale;
      const sx = width / 2 + panX + (x1 * focal) / denom;
      const sy = height / 2 + panY - (y2 * focal) / denom;
      return { sx, sy, depth: z2, scale: focal / denom };
    };

    const drawRadarZonesPlane = (
      ctx: CanvasRenderingContext2D,
      planeY: number,
      ringAccent: string,
      bandTag: string,
      showSignalFills: boolean,
      width: number,
      height: number,
      yaw: number,
      pitch: number,
      zScale: number,
      panX: number,
      panY: number
    ) => {
      // Concentric dBm zones from outer to inner so green core sits cleanly inside
      const zones = [
        { r: radiusOf(-90) * WORLD, dbm: -90, fill: 'rgba(244, 63, 94, 0.08)', stroke: showSignalFills ? 'rgba(244, 63, 94, 0.42)' : ringAccent },
        { r: radiusOf(-77) * WORLD, dbm: -77, fill: 'rgba(245, 158, 11, 0.09)', stroke: showSignalFills ? 'rgba(245, 158, 11, 0.45)' : ringAccent },
        { r: radiusOf(-67) * WORLD, dbm: -67, fill: 'rgba(34, 197, 94, 0.16)', stroke: showSignalFills ? 'rgba(34, 197, 94, 0.65)' : ringAccent },
        { r: radiusOf(-55) * WORLD, dbm: -55, fill: 'rgba(34, 197, 94, 0.28)', stroke: showSignalFills ? 'rgba(74, 222, 128, 0.90)' : ringAccent },
      ];

      zones.forEach((zone, zIdx) => {
        ctx.beginPath();
        // High angular tessellation so zoomed-in arcs stay smooth without polygon faceting
        const steps = zScale > 1.8 ? 144 : 96;
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const pt = project(Math.cos(theta) * zone.r, planeY, Math.sin(theta) * zone.r, width, height, yaw, pitch, zScale, panX, panY);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();
        if (showSignalFills) {
          ctx.fillStyle = zone.fill;
          ctx.fill();
        }
        ctx.strokeStyle = zone.stroke;
        ctx.globalAlpha = showSignalFills ? 0.9 : zIdx === 0 ? 0.36 : 0.14;
        ctx.lineWidth = zIdx === 0 || showSignalFills ? 1.35 : 0.85;
        if (!showSignalFills && zIdx > 0) ctx.setLineDash([4, 4]);
        else ctx.setLineDash([]);
        ctx.stroke();
      });

      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      // 8 pie-sector spokes on primary floor radar for spatial clarity
      if (showSignalFills) {
        for (let s = 0; s < 8; s++) {
          const theta = (s / 8) * Math.PI * 2;
          const p0 = project(0, planeY, 0, width, height, yaw, pitch, zScale, panX, panY);
          const p1 = project(Math.cos(theta) * 1.15, planeY, Math.sin(theta) * 1.15, width, height, yaw, pitch, zScale, panX, panY);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Static dBm ring markers along right front spoke
        zones.forEach((z) => {
          const markerPt = project(z.r * 0.72, planeY, z.r * 0.69, width, height, yaw, pitch, zScale, panX, panY);
          ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(`${z.dbm} dBm · ~${aboutMetres(z.dbm, '2.4')} m`, Math.round(markerPt.sx + 4), Math.round(markerPt.sy + 3));
        });
      }

      // Layer badge
      const tagPt = project(-1.22, planeY, 0, width, height, yaw, pitch, zScale, panX, panY);
      ctx.fillStyle = ringAccent;
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(bandTag, Math.round(tagPt.sx - 66), Math.round(tagPt.sy + 3));
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Always render at >=2x HiDPI backing scale (capped at 3x) so vectors & text never blur at deep zoom
      const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(640, Math.round(rect.width * dpr));
      const targetH = Math.max(520, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const width = rect.width;
      const height = rect.height;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Smooth damping toward target camera / zoom / pan (never auto-spins)
      if (!cameraRef.current.dragging) {
        cameraRef.current.yaw += (cameraRef.current.targetYaw - cameraRef.current.yaw) * 0.16;
        cameraRef.current.pitch += (cameraRef.current.targetPitch - cameraRef.current.pitch) * 0.16;
      }
      cameraRef.current.currentZoom += (cameraRef.current.targetZoom - cameraRef.current.currentZoom) * 0.22;
      cameraRef.current.panX += (cameraRef.current.targetPanX - cameraRef.current.panX) * 0.22;
      cameraRef.current.panY += (cameraRef.current.targetPanY - cameraRef.current.panY) * 0.22;

      const { yaw, pitch, currentZoom: zScale, panX, panY } = cameraRef.current;
      const detailScale = Math.min(1.42, Math.max(0.88, 0.8 + zScale * 0.22));

      // Crisp midnight slate architectural backdrop
      const bgGrad = ctx.createRadialGradient(
        width / 2 + panX * 0.3,
        height / 2 + panY * 0.3,
        16,
        width / 2 + panX * 0.3,
        height / 2 + panY * 0.3,
        Math.max(width, height) * 0.8
      );
      bgGrad.addColorStop(0, '#0F1C36');
      bgGrad.addColorStop(0.65, '#091122');
      bgGrad.addColorStop(1, '#040814');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Draw central vertical axis pillar connecting frequency layers
      const topAxis = project(0, 0.54, 0, width, height, yaw, pitch, zScale, panX, panY);
      const botAxis = project(0, -0.44, 0, width, height, yaw, pitch, zScale, panX, panY);
      ctx.beginPath();
      ctx.moveTo(topAxis.sx, topAxis.sy);
      ctx.lineTo(botAxis.sx, botAxis.sy);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw Ethernet base, 2.4 GHz primary green-zoned radar floor, and 5.0 GHz upper stratum
      drawRadarZonesPlane(ctx, -0.36, 'rgba(56, 189, 248, 0.65)', 'LAN WIRED', false, width, height, yaw, pitch, zScale, panX, panY);
      drawRadarZonesPlane(ctx, 0.0, 'rgba(34, 197, 94, 0.90)', '2.4 GHz', true, width, height, yaw, pitch, zScale, panX, panY);
      drawRadarZonesPlane(ctx, 0.44, 'rgba(167, 139, 250, 0.85)', '5.0 GHz', false, width, height, yaw, pitch, zScale, panX, panY);

      const routerPt = project(0, 0, 0, width, height, yaw, pitch, zScale, panX, panY);

      // Painter's sort back-to-front
      const projected = positionedNodes
        .map((node) => ({
          node,
          proj: project(node.x, node.y, node.z, width, height, yaw, pitch, zScale, panX, panY),
          floorPt: project(node.x, 0, node.z, width, height, yaw, pitch, zScale, panX, panY),
        }))
        .sort((a, b) => b.proj.depth - a.proj.depth);

      const hitList: Array<{ key: string; sx: number; sy: number; r: number }> = [];
      let routerDrawn = false;

      const drawRouter = () => {
        const routerR = 13 * detailScale;
        ctx.beginPath();
        ctx.arc(routerPt.sx, routerPt.sy, 22 * detailScale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(routerPt.sx, routerPt.sy, routerR, 0, Math.PI * 2);
        ctx.fillStyle = '#0284C7';
        ctx.fill();
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Wi-Fi AP glyph inside center
        drawDeviceGlyph(ctx, 'iot', routerPt.sx, routerPt.sy, '#FFFFFF', detailScale);

        // Set font BEFORE measuring so pill width stays exact at every zoom level
        ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
        const textW = ctx.measureText(routerLabel).width + 18;
        const pillY = Math.round(routerPt.sy + routerR + 6);
        drawRoundedRect(ctx, Math.round(routerPt.sx - textW / 2), pillY, Math.round(textW), 19, 9);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#E0F2FE';
        ctx.textAlign = 'center';
        ctx.fillText(routerLabel, Math.round(routerPt.sx), pillY + 13);
        ctx.textAlign = 'left';
      };

      // Track placed label boxes to prevent label overlaps
      const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];

      projected.forEach(({ node, proj, floorPt }) => {
        if (!routerDrawn && proj.depth < routerPt.depth) {
          drawRouter();
          routerDrawn = true;
        }

        const isSelected = node.key === selectedKey || node.key === hoveredKey;
        const bandCenter = project(0, node.y, 0, width, height, yaw, pitch, zScale, panX, panY);

        // Vertical drop pin to main radar plane so 3D height is crystal clear!
        if (Math.abs(node.y) > 0.05) {
          ctx.beginPath();
          ctx.moveTo(proj.sx, proj.sy);
          ctx.lineTo(floorPt.sx, floorPt.sy);
          ctx.strokeStyle = node.color;
          ctx.globalAlpha = 0.3;
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(floorPt.sx, floorPt.sy, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = node.color;
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Direct signal link line from band center to device node
        ctx.beginPath();
        ctx.moveTo(bandCenter.sx, bandCenter.sy);
        ctx.lineTo(proj.sx, proj.sy);
        ctx.strokeStyle = node.color;
        ctx.globalAlpha = isSelected ? 0.92 : 0.48;
        ctx.lineWidth = isSelected ? 2 : 1.25;
        ctx.stroke();
        ctx.globalAlpha = 1;

        const rNode = (isSelected ? 16 : 13) * detailScale;

        // Outer green/status ring halo
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, rNode + 4, 0, Math.PI * 2);
        ctx.fillStyle = node.isBlocked ? '#EF4444' : node.color;
        ctx.globalAlpha = isSelected ? 0.28 : 0.14;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Device badge circle with crisp scaled vector silhouette inside
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, rNode, 0, Math.PI * 2);
        ctx.fillStyle = '#0F172A';
        ctx.fill();
        ctx.strokeStyle = node.isBlocked ? '#EF4444' : isSelected ? '#FFFFFF' : node.color;
        ctx.lineWidth = isSelected ? 2.5 : 2;
        ctx.stroke();

        drawDeviceGlyph(ctx, node.kind, proj.sx, proj.sy, node.isBlocked ? '#FCA5A5' : node.color, detailScale);

        // Collision-checked dark pill label with device name + dBm (integer-snapped for crisp typography)
        const shortName = zScale > 1.8 ? node.label : (node.label.length > 14 ? `${node.label.slice(0, 12)}…` : node.label);
        const rssiText = node.rssi !== null ? `${node.rssi} dBm · ~${node.metres} m` : node.band === 'ETH' ? 'LAN' : 'no signal reading';
        const pillText = `${shortName} • ${rssiText}`;
        ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
        const pillW = Math.round(ctx.measureText(pillText).width + 14);
        const pillH = 20;

        let lx = Math.round(proj.sx + rNode + 6);
        let ly = Math.round(proj.sy - pillH / 2);
        if (lx + pillW > width - 12) {
          lx = Math.round(proj.sx - rNode - pillW - 6);
        }
        for (const box of placedLabels) {
          if (lx < box.x + box.w && lx + pillW > box.x && ly < box.y + box.h && ly + pillH > box.y) {
            ly = box.y + box.h + 4;
          }
        }
        placedLabels.push({ x: lx, y: ly, w: pillW, h: pillH });

        drawRoundedRect(ctx, lx, ly, pillW, pillH, 6);
        ctx.fillStyle = isSelected ? 'rgba(15, 23, 42, 0.96)' : 'rgba(2, 6, 23, 0.86)';
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#FFFFFF' : node.color;
        ctx.lineWidth = isSelected ? 1.4 : 0.9;
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(pillText, lx + 7, ly + 13.5);

        hitList.push({ key: node.key, sx: proj.sx, sy: proj.sy, r: rNode + 8 });
      });

      if (!routerDrawn) {
        drawRouter();
      }

      screenNodesRef.current = hitList;
      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [positionedNodes, routerLabel, selectedKey, hoveredKey]);

  const findHitNode = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = screenNodesRef.current.length - 1; i >= 0; i--) {
      const item = screenNodesRef.current[i];
      const dx = x - item.sx;
      const dy = y - item.sy;
      if (dx * dx + dy * dy <= item.r * item.r) {
        return item.key;
      }
    }
    return null;
  };

  const renderDeviceIcon = (kind: DeviceKind) => {
    if (kind === 'phone') return <Smartphone className="w-4 h-4" />;
    if (kind === 'tv') return <Tv className="w-4 h-4" />;
    if (kind === 'laptop') return <Laptop className="w-4 h-4" />;
    return <Wifi className="w-4 h-4" />;
  };

  return (
    <div className={`bg-[#091122] border border-slate-800 rounded-2xl overflow-hidden shadow-lg text-white ${className}`}>
      {/* Header Toolbar */}
      <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/75 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Radio className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center space-x-2">
              <span>3D signal map</span>
              <span className="text-2xs font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {stats.totalActive} ONLINE
              </span>
            </h3>
            <p className="text-2xs text-slate-400">
              Closer to the middle means a stronger signal. Metres are worked out from the signal and are only approximate.
            </p>
          </div>
        </div>

        {/* Controls: View Presets + Band Filters + Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Presets */}
          <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg p-0.5 mr-1">
            {([
              { id: 'iso3d', label: '3D View', icon: Box },
              { id: 'topdown', label: 'Top Radar', icon: Compass },
              { id: 'elevation', label: 'Band Layers', icon: Layers },
            ] as const).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`inline-flex items-center space-x-1 px-2 py-1 rounded-md text-2xs font-semibold transition ${
                    preset === item.id ? 'bg-sky-500 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {(['ALL', '5G', '2.4G', 'ETH'] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBandFilter(b)}
              className={`px-2.5 py-1 rounded-lg text-2xs font-semibold transition border ${
                bandFilter === b
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {b === 'ALL'
                ? `All (${stats.totalActive})`
                : b === '5G'
                ? `5 GHz (${stats.c5})`
                : b === '2.4G'
                ? `2.4 GHz (${stats.c24})`
                : `LAN (${stats.cEth})`}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowInactive((v) => !v)}
            className={`px-2 py-1 rounded-lg text-2xs font-semibold transition border inline-flex items-center space-x-1 ${
              showInactive
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            {showInactive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>History</span>
          </button>

          <div className="inline-flex items-center bg-slate-900 border border-slate-700 rounded-lg p-0.5 space-x-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
              className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-2xs font-mono font-semibold text-sky-300 min-w-[42px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))}
              className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Zoom In (up to 350% HiDPI)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              applyPreset('iso3d');
              setZoom(1.05);
              cameraRef.current.targetPanX = 0;
              cameraRef.current.targetPanY = 0;
            }}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            title="Reset Camera, Zoom & Pan"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: Interactive 3D Map + Fixed Right Device Inspector Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative">
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => e.preventDefault()}
            className={`w-full block touch-pan-y cursor-grab active:cursor-grabbing select-none ${compact ? 'h-[320px]' : 'h-[420px]'}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              cameraRef.current.dragging = true;
              cameraRef.current.dragMode = e.shiftKey || e.button === 1 || e.button === 2 ? 'pan' : 'rotate';
              cameraRef.current.lastX = e.clientX;
              cameraRef.current.lastY = e.clientY;
              const hit = findHitNode(e.clientX, e.clientY);
              if (hit) setSelectedKey(hit);
            }}
            onPointerMove={(e) => {
              if (cameraRef.current.dragging) {
                const dx = e.clientX - cameraRef.current.lastX;
                const dy = e.clientY - cameraRef.current.lastY;
                cameraRef.current.lastX = e.clientX;
                cameraRef.current.lastY = e.clientY;
                if (cameraRef.current.dragMode === 'pan') {
                  cameraRef.current.targetPanX = Math.max(-280, Math.min(280, cameraRef.current.targetPanX + dx));
                  cameraRef.current.targetPanY = Math.max(-220, Math.min(220, cameraRef.current.targetPanY + dy));
                } else {
                  cameraRef.current.yaw += dx * 0.007;
                  cameraRef.current.targetYaw = cameraRef.current.yaw;
                  cameraRef.current.pitch = Math.max(0.05, Math.min(1.45, cameraRef.current.pitch + dy * 0.007));
                  cameraRef.current.targetPitch = cameraRef.current.pitch;
                }
              } else {
                setHoveredKey(findHitNode(e.clientX, e.clientY));
              }
            }}
            onPointerCancel={() => {
              cameraRef.current.dragging = false;
            }}
            onPointerUp={() => {
              cameraRef.current.dragging = false;
            }}
            onPointerLeave={() => {
              cameraRef.current.dragging = false;
              setHoveredKey(null);
            }}
          />

          <div className="pointer-events-none absolute left-3 bottom-3 px-2.5 py-1 rounded-lg bg-slate-950/75 border border-slate-800 text-2xs font-mono text-slate-400">
            Drag to rotate • Scroll to zoom ({Math.round(zoom * 100)}%) • Shift+Drag to pan
          </div>

          {positionedNodes.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-12 flex justify-center">
              <div className="px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-slate-700 text-xs text-slate-300">
                No connected device here
              </div>
            </div>
          )}
        </div>

        {/* Fixed Side Device Details & dBm List Panel */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950/70 p-4 flex flex-col justify-between space-y-4">
          {activeNode ? (
            <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${activeNode.color}22`, color: activeNode.color }}
                  >
                    {renderDeviceIcon(activeNode.kind)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{activeNode.label}</p>
                    <p className="text-2xs font-mono text-slate-400 truncate">{activeNode.ip}</p>
                  </div>
                </div>
                <span
                  className="text-2xs font-mono px-2 py-0.5 rounded-md font-bold shrink-0"
                  style={{ backgroundColor: `${activeNode.color}22`, color: activeNode.color }}
                >
                  {activeNode.bandLabel}
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Signal className="w-3.5 h-3.5" />
                    <span>Signal (RSSI):</span>
                  </span>
                  <span className="font-mono font-bold" style={{ color: activeNode.color }}>
                    {activeNode.rssi !== null
                      ? `${activeNode.rssi} dBm (${activeNode.quality})`
                      : activeNode.band === 'ETH'
                      ? 'Ethernet Wired'
                      : 'Not Reported'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-2xs font-mono text-slate-300">
                  <span className="text-slate-400">MAC Address:</span>
                  <span>{activeNode.mac}</span>
                </div>
                {activeNode.linkSpeedMbps !== null && activeNode.linkSpeedMbps > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">PHY Rate:</span>
                    <span>{activeNode.linkSpeedMbps} Mbps</span>
                  </div>
                )}
              </div>

              {(() => {
                const diag = calculateSignalDiagnostics(activeNode);
                return (
                  <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1.5 text-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Likely speed:</span>
                      <span className="font-mono font-bold text-emerald-400">{diag.estimatedMbps}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Distance from the router:</span>
                      <span className="font-mono text-slate-200">{activeNode.metres !== null ? `about ${activeNode.metres} m` : '—'}</span>
                    </div>
                    {diag.efficiencyPct > 0 && (
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${diag.efficiencyPct}%`, backgroundColor: activeNode.color }}
                        />
                      </div>
                    )}
                    <p className="text-2xs font-medium pt-0.5" style={{ color: activeNode.color }}>
                      {diag.verdict}
                    </p>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 text-center">
              Press a device to see its signal and distance.
            </div>
          )}

          {/* Quick Select List */}
          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-slate-400">
              Devices on the map ({positionedNodes.length})
            </p>
            {positionedNodes.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setSelectedKey(n.key)}
                className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between transition border ${
                  n.key === (hoveredKey || selectedKey)
                    ? 'bg-slate-800 border-sky-500/60'
                    : 'bg-slate-900/60 border-slate-800/80 hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-center space-x-2 min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: n.color }} />
                  <span className="text-xs font-medium text-slate-200 truncate">{n.label}</span>
                </div>
                <span className="text-2xs font-mono shrink-0 ml-2" style={{ color: n.color }}>
                  {n.bandLabel} • {n.rssi !== null ? `${n.rssi} dBm · ~${n.metres} m` : n.band === 'ETH' ? 'LAN' : 'N/A'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Signal Ring Legend */}
      <div className="px-4 py-2.5 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-2xs text-slate-400">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>-30 to -55 dBm (Strong)</span>
          </span>
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
            <span>-56 to -67 dBm (Good)</span>
          </span>
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>-68 to -77 dBm (Fair)</span>
          </span>
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <span>&lt;-78 dBm (Weak)</span>
          </span>
        </div>
        <div className="flex items-center space-x-1.5 font-mono text-2xs">
          <Shield className="w-3 h-3 text-violet-400" />
          <span>Top: 5 GHz • Mid: 2.4 GHz • Base: LAN</span>
        </div>
      </div>
    </div>
  );
};
