import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Wifi, Radio, Eye, EyeOff, ZoomIn, ZoomOut, Play, Pause, Shield } from 'lucide-react';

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

interface PositionedNode {
  key: string;
  label: string;
  mac: string;
  ip: string;
  band: '5G' | '2.4G' | 'ETH';
  bandLabel: string;
  rssi: number | null;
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

function hashMacToAngle(seed: string, index: number): number {
  let h = 2166136261 ^ index;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const norm = ((h >>> 0) % 3600) / 3600;
  return norm * Math.PI * 2;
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
    return { quality: rssi !== null ? (rssi >= -67 ? 'Good' : 'Weak') : 'Unreported', color: '#94A3B8', radiusNorm: 0.9 };
  }
  if (band === 'ETH') {
    return { quality: 'Wired', color: '#38BDF8', radiusNorm: 0.34 };
  }
  if (rssi === null) {
    return { quality: 'Unreported', color: band === '5G' ? '#A78BFA' : '#34D399', radiusNorm: 0.72 };
  }
  // Map -30 dBm -> 0.22 (close), -90 dBm -> 0.92 (far perimeter)
  const clamped = Math.max(-92, Math.min(-28, rssi));
  const radiusNorm = 0.22 + ((-28 - clamped) / 64) * 0.7;

  if (rssi >= -55) return { quality: 'Excellent', color: '#10B981', radiusNorm };
  if (rssi >= -67) return { quality: 'Good', color: '#22D3EE', radiusNorm };
  if (rssi >= -77) return { quality: 'Fair', color: '#F59E0B', radiusNorm };
  return { quality: 'Weak', color: '#F43F5E', radiusNorm };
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
  const [autoOrbit, setAutoOrbit] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1.0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const cameraRef = useRef<{ yaw: number; pitch: number; dragging: boolean; lastX: number; lastY: number }>({
    yaw: 0.58,
    pitch: 0.48,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const screenNodesRef = useRef<Array<{ key: string; sx: number; sy: number; r: number }>>([]);

  const positionedNodes = useMemo<PositionedNode[]>(() => {
    const filtered = (clients || []).filter((c) => {
      const isActive = c.connected !== false && c.active !== false && c.status !== 'Offline';
      if (!showInactive && !isActive) return false;
      const band = resolveClientBand(c);
      if (bandFilter !== 'ALL' && band !== bandFilter) return false;
      return true;
    });

    return filtered.map((c, idx) => {
      const isActive = c.connected !== false && c.active !== false && c.status !== 'Offline';
      const band = resolveClientBand(c);
      const { rssi, supported } = resolveClientRssi(c);
      const { quality, color, radiusNorm } = classifySignal(band, rssi, isActive);
      const mac = String(c.mac || c.macAddress || `00:00:00:00:00:${String(idx).padStart(2, '0')}`);
      const angle = hashMacToAngle(mac, idx);

      // 3D coordinates inside normalized cylinder [-1..1]
      // Z/Y elevation separates Frequency Planes cleanly in 3D space:
      // 5 GHz top plane (+0.48), 2.4 GHz center plane (0), Ethernet base plane (-0.42)
      const planeY = band === '5G' ? 0.48 : band === '2.4G' ? 0.0 : -0.42;
      const worldRadius = radiusNorm * 1.15;
      const x = Math.cos(angle) * worldRadius;
      const z = Math.sin(angle) * worldRadius;

      return {
        key: `${mac}_${idx}`,
        label: String(c.hostname || c.name || c.ip || c.ipAddress || `Client-${idx + 1}`),
        mac,
        ip: String(c.ip || c.ipAddress || 'Pending IP'),
        band,
        bandLabel: band === '5G' ? '5.0 GHz' : band === 'ETH' ? 'Ethernet' : '2.4 GHz',
        rssi,
        rssiSupported: supported,
        linkSpeedMbps: c.linkSpeedMbps != null ? Number(c.linkSpeedMbps) : null,
        ssid: c.ssid,
        isActive,
        isBlocked: Boolean(c.isBlocked),
        x,
        y: planeY,
        z,
        radiusNorm,
        quality,
        color,
      };
    });
  }, [clients, bandFilter, showInactive]);

  const activeNode = useMemo(() => {
    const targetKey = hoveredKey || selectedKey;
    if (!targetKey) return null;
    return positionedNodes.find((n) => n.key === targetKey) || null;
  }, [positionedNodes, hoveredKey, selectedKey]);

  const stats = useMemo(() => {
    const activeClients = (clients || []).filter((c) => c.connected !== false && c.active !== false && c.status !== 'Offline');
    const c5 = activeClients.filter((c) => resolveClientBand(c) === '5G').length;
    const c24 = activeClients.filter((c) => resolveClientBand(c) === '2.4G').length;
    const cEth = activeClients.filter((c) => resolveClientBand(c) === 'ETH').length;
    return { totalActive: activeClients.length, c5, c24, cEth };
  }, [clients]);

  useEffect(() => {
    let rafId = 0;
    let t = 0;

    const project = (px: number, py: number, pz: number, width: number, height: number, yaw: number, pitch: number, zScale: number) => {
      // Rotate Y (yaw)
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = px * cosY - pz * sinY;
      const z1 = px * sinY + pz * cosY;

      // Rotate X (pitch)
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const y2 = py * cosP - z1 * sinP;
      const z2 = py * sinP + z1 * cosP;

      const cameraDist = 3.4;
      const denom = Math.max(0.6, cameraDist + z2);
      const focal = Math.min(width, height) * 0.85 * zScale;
      const sx = width / 2 + (x1 * focal) / denom;
      const sy = height / 2 - (y2 * focal) / denom;
      const scale = focal / denom;
      return { sx, sy, depth: z2, scale };
    };

    const drawRingPlane = (
      ctx: CanvasRenderingContext2D,
      planeY: number,
      ringColor: string,
      label: string,
      width: number,
      height: number,
      yaw: number,
      pitch: number,
      zScale: number
    ) => {
      const radii = [0.35, 0.65, 0.95, 1.15];
      radii.forEach((r, idx) => {
        ctx.beginPath();
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const pt = project(Math.cos(theta) * r, planeY, Math.sin(theta) * r, width, height, yaw, pitch, zScale);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = idx === radii.length - 1 ? 0.32 : 0.14;
        ctx.lineWidth = idx === radii.length - 1 ? 1.4 : 1;
        if (idx < radii.length - 1) ctx.setLineDash([4, 4]);
        else ctx.setLineDash([]);
        ctx.stroke();
      });

      ctx.setLineDash([]);
      // Cross axes on plane
      const axes: Array<[number, number, number, number]> = [
        [-1.15, 0, 1.15, 0],
        [0, -1.15, 0, 1.15],
      ];
      axes.forEach(([x1, z1, x2, z2]) => {
        const p1 = project(x1, planeY, z1, width, height, yaw, pitch, zScale);
        const p2 = project(x2, planeY, z2, width, height, yaw, pitch, zScale);
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = 0.12;
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      const labelPt = project(1.18, planeY, 0, width, height, yaw, pitch, zScale);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = ringColor;
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(label, labelPt.sx + 6, labelPt.sy + 3);
      ctx.globalAlpha = 1;
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.floor(rect.width * dpr));
      const targetH = Math.max(240, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const width = rect.width;
      const height = rect.height;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (autoOrbit && !cameraRef.current.dragging) {
        cameraRef.current.yaw += 0.0032;
      }
      t += 0.03;

      const { yaw, pitch } = cameraRef.current;

      // Deep RF dark backdrop with subtle radial glow
      const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, Math.max(width, height) * 0.72);
      bgGrad.addColorStop(0, '#0F1E3A');
      bgGrad.addColorStop(0.55, '#091124');
      bgGrad.addColorStop(1, '#040814');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Vertical spine connecting frequency strata through router origin
      const spineTop = project(0, 0.58, 0, width, height, yaw, pitch, zoom);
      const spineBot = project(0, -0.52, 0, width, height, yaw, pitch, zoom);
      ctx.beginPath();
      ctx.moveTo(spineTop.sx, spineTop.sy);
      ctx.lineTo(spineBot.sx, spineBot.sy);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw 3 frequency strata ordered back-to-front by pitch orientation
      const planes = [
        { y: -0.42, color: '#38BDF8', label: 'LAN / ETH' },
        { y: 0.0, color: '#34D399', label: '2.4 GHz RF' },
        { y: 0.48, color: '#A78BFA', label: '5.0 GHz RF' },
      ];
      planes.forEach((p) => drawRingPlane(ctx, p.y, p.color, p.label, width, height, yaw, pitch, zoom));

      // Project router origin
      const routerPt = project(0, 0, 0, width, height, yaw, pitch, zoom);

      // Project client nodes & sort back-to-front (painter's algorithm)
      const projectedClients = positionedNodes
        .map((node) => ({
          node,
          proj: project(node.x, node.y, node.z, width, height, yaw, pitch, zoom),
        }))
        .sort((a, b) => b.proj.depth - a.proj.depth);

      const hitList: Array<{ key: string; sx: number; sy: number; r: number }> = [];

      // Draw nodes behind center router, then center router, then nodes in front
      let routerDrawn = false;
      const drawRouter = () => {
        const pulseRadius = 18 + Math.sin(t * 1.8) * 4;
        ctx.beginPath();
        ctx.arc(routerPt.sx, routerPt.sy, pulseRadius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const rGrad = ctx.createRadialGradient(routerPt.sx - 2, routerPt.sy - 2, 2, routerPt.sx, routerPt.sy, 14);
        rGrad.addColorStop(0, '#E0F2FE');
        rGrad.addColorStop(0.5, '#0EA5E9');
        rGrad.addColorStop(1, '#0369A1');
        ctx.beginPath();
        ctx.arc(routerPt.sx, routerPt.sy, 11, 0, Math.PI * 2);
        ctx.fillStyle = rGrad;
        ctx.fill();
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#E0F2FE';
        ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(routerLabel, routerPt.sx, routerPt.sy + 23);
        ctx.textAlign = 'left';
      };

      projectedClients.forEach(({ node, proj }) => {
        if (!routerDrawn && proj.depth < routerPt.depth) {
          drawRouter();
          routerDrawn = true;
        }

        const bandAnchor = project(0, node.y, 0, width, height, yaw, pitch, zoom);
        const isSelected = node.key === selectedKey || node.key === hoveredKey;

        // Vertical drop line to band anchor & signal beam
        ctx.beginPath();
        ctx.moveTo(bandAnchor.sx, bandAnchor.sy);
        ctx.lineTo(proj.sx, proj.sy);
        ctx.strokeStyle = node.color;
        ctx.globalAlpha = node.isActive ? (isSelected ? 0.9 : 0.45) : 0.2;
        ctx.lineWidth = isSelected ? 2 : 1.2;
        if (!node.rssiSupported && node.band !== 'ETH') ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        const baseRadius = Math.max(5.5, Math.min(11, (isSelected ? 10.5 : 7.5) * (proj.scale / 220)));

        // Outer halo for active wireless clients
        if (node.isActive) {
          ctx.beginPath();
          ctx.arc(proj.sx, proj.sy, baseRadius + 4 + (isSelected ? 2 : 0), 0, Math.PI * 2);
          ctx.fillStyle = node.color;
          ctx.globalAlpha = isSelected ? 0.3 : 0.14;
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Device sphere
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, baseRadius, 0, Math.PI * 2);
        ctx.fillStyle = node.isBlocked ? '#EF4444' : node.color;
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.65)';
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.stroke();

        // Compact label pill
        const rssiTag = node.rssi !== null ? `${node.rssi} dBm` : node.band === 'ETH' ? 'Wired' : 'N/A';
        const shortName = node.label.length > 16 ? `${node.label.slice(0, 14)}…` : node.label;
        ctx.font = `${isSelected ? 'bold ' : ''}10px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = node.isActive ? '#F8FAFC' : '#94A3B8';
        ctx.fillText(`${shortName} (${rssiTag})`, proj.sx + baseRadius + 6, proj.sy + 3);

        hitList.push({ key: node.key, sx: proj.sx, sy: proj.sy, r: Math.max(14, baseRadius + 8) });
      });

      if (!routerDrawn) {
        drawRouter();
      }

      // Draw dBm Attenuation Key in top-left of canvas
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(12, 12, 198, 54);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.strokeRect(12, 12, 198, 54);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('3D RF PROXIMITY (dBm → Distance)', 20, 29);
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#10B981';
      ctx.fillText('● -30..-55  ● -56..-67  ● -68..-77  ● <-78', 20, 48);

      screenNodesRef.current = hitList;
      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [positionedNodes, routerLabel, autoOrbit, zoom, selectedKey, hoveredKey]);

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

  return (
    <div className={`bg-[#091124] border border-slate-800 rounded-2xl overflow-hidden shadow-lg text-white ${className}`}>
      {/* Header Toolbar */}
      <div className="px-4 py-3 border-b border-slate-800/90 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <Radio className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center space-x-2">
              <span>3D WLAN Signal Map</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">
                {stats.totalActive} ACTIVE
              </span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Drag to orbit 3D RF strata • Elevation = Frequency Band (5 GHz / 2.4 GHz / LAN) • Distance = RSSI dBm
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', '5G', '2.4G', 'ETH'] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBandFilter(b)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                bandFilter === b
                  ? 'bg-sky-500 text-white border-sky-400'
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
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border inline-flex items-center space-x-1 ${
              showInactive
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            {showInactive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>Inactive</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            title={autoOrbit ? 'Pause 3D Orbit' : 'Resume 3D Orbit'}
          >
            {autoOrbit ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraRef.current.yaw = 0.58;
              cameraRef.current.pitch = 0.48;
              setZoom(1.0);
              setSelectedKey(null);
            }}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            title="Reset 3D Camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Interactive Canvas + Inspector Strip */}
      <div className="relative">
        <canvas
          ref={canvasRef}
          className={`w-full block cursor-grab active:cursor-grabbing select-none ${compact ? 'h-[300px]' : 'h-[400px]'}`}
          onMouseDown={(e) => {
            cameraRef.current.dragging = true;
            cameraRef.current.lastX = e.clientX;
            cameraRef.current.lastY = e.clientY;
            const hit = findHitNode(e.clientX, e.clientY);
            if (hit) setSelectedKey(hit);
          }}
          onMouseMove={(e) => {
            if (cameraRef.current.dragging) {
              const dx = e.clientX - cameraRef.current.lastX;
              const dy = e.clientY - cameraRef.current.lastY;
              cameraRef.current.lastX = e.clientX;
              cameraRef.current.lastY = e.clientY;
              cameraRef.current.yaw += dx * 0.008;
              cameraRef.current.pitch = Math.max(-0.2, Math.min(1.25, cameraRef.current.pitch + dy * 0.008));
            } else {
              setHoveredKey(findHitNode(e.clientX, e.clientY));
            }
          }}
          onMouseUp={() => {
            cameraRef.current.dragging = false;
          }}
          onMouseLeave={() => {
            cameraRef.current.dragging = false;
            setHoveredKey(null);
          }}
        />

        {positionedNodes.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center">
            <div className="px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-700 text-xs text-slate-300">
              No devices match the current frequency / active filter
            </div>
          </div>
        )}

        {/* Selected / Hovered Device Telemetry Overlay */}
        {activeNode && (
          <div className="absolute right-3 top-3 w-64 bg-slate-950/90 backdrop-blur-md border border-slate-700/90 rounded-xl p-3 text-xs shadow-xl">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-white truncate">{activeNode.label}</span>
              <span
                className="text-[10px] font-mono px-1.5 py-0.5 rounded font-bold"
                style={{ backgroundColor: `${activeNode.color}22`, color: activeNode.color }}
              >
                {activeNode.bandLabel}
              </span>
            </div>
            <div className="space-y-1 text-[11px] font-mono text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400">IP:</span>
                <span>{activeNode.ip}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">MAC:</span>
                <span>{activeNode.mac}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">RSSI Signal:</span>
                <span style={{ color: activeNode.color }}>
                  {activeNode.rssi !== null ? `${activeNode.rssi} dBm (${activeNode.quality})` : activeNode.band === 'ETH' ? 'Wired Link' : 'Not Reported'}
                </span>
              </div>
              {activeNode.linkSpeedMbps !== null && activeNode.linkSpeedMbps > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-400">PHY Rate:</span>
                  <span>{activeNode.linkSpeedMbps} Mbps</span>
                </div>
              )}
              {activeNode.ssid && (
                <div className="flex justify-between">
                  <span className="text-slate-400">SSID:</span>
                  <span className="truncate max-w-[130px]">{activeNode.ssid}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Legend Bar */}
      <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-violet-400" />
            <span>Top Plane: 5.0 GHz</span>
          </span>
          <span className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span>Mid Plane: 2.4 GHz</span>
          </span>
          <span className="inline-flex items-center space-x-1.5">
            <Shield className="w-3 h-3 text-sky-400" />
            <span>Base Plane: Ethernet LAN</span>
          </span>
        </div>
        <div className="flex items-center space-x-1.5 font-mono text-[10px]">
          <Wifi className="w-3 h-3 text-emerald-400" />
          <span>Closer to center = stronger dBm</span>
        </div>
      </div>
    </div>
  );
};
