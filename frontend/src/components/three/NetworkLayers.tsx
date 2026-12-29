import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext.js';
import { Mesh, Scene, animate, eyeFor, type Light, type V3 } from './engine.js';

export interface LayerPort { id: string; olt: string; name: string; total: number; online: number; powerOff?: number; down?: boolean }
export interface LayerData { olts: Array<{ id: string; name: string; down?: boolean }>; ports: LayerPort[] }

const LOOKS: Record<'light' | 'dark', Light & Record<'slab' | 'edge' | 'box' | 'on' | 'port' | 'bad' | 'warn' | 'line', any>> = {
  light: { sun: [0.35, 1, 0.3], sunColor: [0.95, 0.93, 0.9], sky: [0.62, 0.68, 0.8], ground: [0.5, 0.54, 0.62], glow: 0, slab: ['#ffffff', '#ffffff', '#ffffff'], edge: '#c3d1e8', box: '#0f2350', on: '#2563eb', port: '#0ea5a4', bad: '#f0384f', warn: '#f59e0b', line: '#7ba2f0' },
  dark: { sun: [-0.4, 1, 0.5], sunColor: [0.75, 0.85, 1], sky: [0.35, 0.45, 0.55], ground: [0.1, 0.14, 0.2], glow: 1, slab: ['#123244', '#143a4e', '#174459'], edge: '#1e5a72', box: '#0c2230', on: '#19d3c5', port: '#4aa8ff', bad: '#f0384f', warn: '#f59e0b', line: '#2fb9c9' },
};
const MOST_DOTS = 96;
const HEIGHT = [0, 2.5, 4.7];
export const isDown = (p: LayerPort) => Boolean(p.down) || (p.total > 0 && p.online === 0);
/** How many routers one dot stands for, so that a big port still fits on its square */
export const routersPerDot = (data: LayerData) => Math.max(1, Math.ceil(Math.max(0, ...data.ports.map((p) => p.total)) / MOST_DOTS));

function build(data: LayerData, look: (typeof LOOKS)['light']) {
  const m = new Mesh();
  const n = data.ports.length, rows = n <= 5 ? 1 : n <= 16 ? 2 : n <= 36 ? 3 : 4, cols = Math.max(1, Math.ceil(n / rows));
  const cell = Math.min(4.6, 15 / cols), deep = Math.min(4.2, 8.4 / rows);
  const half = [Math.max(3.2, (cols * cell) / 2), Math.max(1.7, (rows * deep) / 2)];
  const size: Array<[number, number]> = [[half[0] * 2, half[1] * 2], [half[0] * 1.34, half[1] * 1.34], [Math.max(2.4, Math.min(half[0] * 1.2, data.olts.length * 1.7 + 0.6)), 2.2]];
  const layers = data.olts.length ? 3 : 2;
  for (let i = 0; i < layers; i++) {
    m.box(0, HEIGHT[i] - 0.22, 0, size[i][0] + 0.12, 0.07, size[i][1] + 0.12, look.edge);
    m.box(0, HEIGHT[i] - 0.15, 0, size[i][0], 0.15, size[i][1], look.slab[i], 0, 0.05);
  }
  const step = Math.min(1.7, (size[2][0] - 0.4) / Math.max(1, data.olts.length));
  const olts = new Map(data.olts.map((o, i) => {
    const x = (i - (data.olts.length - 1) / 2) * step, w = step * 0.66;
    m.box(x, HEIGHT[2], 0, w, 0.42, 1.3, look.box, 0, 0.04);
    for (let k = 0; k < 6; k++) m.box(x + (k - 2.5) * w * 0.14, HEIGHT[2] + 0.18, 0.655, w * 0.08, 0.09, 0.02, o.down ? look.bad : look.on, 1);
    return [o.id, [x, HEIGHT[2] - 0.22, 0] as V3];
  }));
  const perDot = routersPerDot(data);
  const dots = Math.max(1, Math.min(MOST_DOTS, Math.ceil(Math.max(0, ...data.ports.map((p) => p.total)) / perDot)));
  const [wide, long] = [cell - 0.45, deep - 0.55];
  const pitch = Math.min(0.4, Math.sqrt((wide * long) / dots) * 0.94), across = Math.max(1, Math.floor(wide / pitch));
  const places = data.ports.map((p, i) => {
    const col = i % cols, row = Math.floor(i / cols), down = isDown(p);
    const x = (col - (cols - 1) / 2) * cell, z = (row - (rows - 1) / 2) * deep;
    const at: V3 = [x * 0.64, HEIGHT[1], z * 0.64], r = Math.min(0.27, cell * 0.16);
    m.disc(...at, r, 0.2, down ? look.bad : look.port, 0.55);
    if (look.glow) m.glow([at[0], at[1] + 0.2, at[2]], down ? look.bad : look.port, 0.7);
    const top = olts.get(p.olt);
    if (top) m.line(top, [at[0], at[1] + 0.2, at[2]], 0.017, down ? look.bad : look.line, 0.9, !down);
    m.line([at[0], at[1] - 0.22, at[2]], [x, 0.12, z], 0.017, down ? look.bad : look.line, 0.9, !down);
    const all = Math.ceil(p.total / perDot), dark = Math.min(all, Math.ceil((p.total - p.online) / perDot)), power = Math.min(dark, Math.ceil((p.powerOff || 0) / perDot));
    const lines = Math.ceil(all / across);
    for (let k = 0; k < all; k++) {
      const u = x + ((k % across) - (Math.min(across, all) - 1) / 2) * pitch, v = z + (Math.floor(k / across) - (lines - 1) / 2) * pitch;
      const off = k >= all - dark, hex = !off ? look.on : k >= all - power ? look.warn : look.bad;
      m.box(u, 0, v, pitch * 0.52, pitch * (off ? 0.85 : 0.36 + ((k * 7) % 5) * 0.05), pitch * 0.52, hex, off ? 0.8 : 0.45, pitch * 0.08);
      if (look.glow && (k * 5 + i) % 9 === 0) m.glow([u, 0.2, v], hex, 0.36);
    }
    return { port: p, at };
  });
  return { m, places, layers, size };
}

/** The network as three floors: OLTs, their PON ports, and one dot for every router. Drag turns it. */
export const NetworkLayers: React.FC<{
  data: LayerData;
  label: string;
  names: { olts: string; ports: string; routers: string };
  describe: (port: LayerPort) => string;
  onPort?: (port: LayerPort) => void;
  onFail?: () => void;
  className?: string;
}> = ({ data, label, names, describe, onPort, onFail, className = '' }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<Array<HTMLSpanElement | null>>([]);
  const turn = useRef({ yaw: 0, held: false, x: 0, moved: 0 });
  const scene = useRef<{ load: (d: LayerData) => void; places: ReturnType<typeof build>['places']; spot: (p: V3) => [number, number]; redraw: () => void } | null>(null);
  const [over, setOver] = useState<LayerPort | null>(null);
  const { theme } = useTheme();
  const shape = JSON.stringify(data);
  const worst = useMemo(() => data.ports.filter(isDown).sort((a, b) => b.total - a.total)[0], [shape]);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    const el = canvas.current;
    const gl = el?.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!el || !gl) { fail.current?.(); return; }
    const look = LOOKS[theme], stage = new Scene(gl, look);
    let made = build({ olts: [], ports: [] }, look);
    let ready = false;
    const placeTags = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      const { size, layers, places } = made;
      const bad = places.find((p) => p.port.id === el.dataset.worst);
      const spots: Array<V3 | null> = [layers === 3 ? [0, HEIGHT[2] + 0.95, 0] : null, [size[1][0] / 2, HEIGHT[1] + 0.1, -size[1][1] / 2], [-size[0][0] / 2, 0.1, size[0][1] / 2], bad ? [bad.at[0], bad.at[1] + 0.7, bad.at[2]] : null];
      spots.forEach((p, i) => {
        const tag = tags.current[i];
        if (!tag) return;
        tag.style.visibility = p ? 'visible' : 'hidden';
        if (!p) return;
        const [u, v] = stage.place(p), room = tag.offsetWidth / 2 + 4;
        tag.style.transform = `translate(${Math.round(Math.min(w - room, Math.max(room, u * w)))}px,${Math.round(Math.min(h - 16, Math.max(16, v * h)))}px) translate(-50%,-50%)`;
      });
    };
    const draw = (seconds: number) => {
      if (!ready) return;
      const angle = 0.4 + turn.current.yaw + Math.sin(seconds * 0.25) * 0.1;
      const { size, layers } = made, middle: V3 = [0, layers === 3 ? 1.5 : 0.7, 0];
      const corners = size.slice(0, layers).flatMap(([w, d], i) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [(u * w) / 2, HEIGHT[i] + (i === 2 ? 1 : 0), (v * d) / 2] as V3));
      stage.draw({ eye: eyeFor(corners, middle, angle, 0.46, 0.44, el.width / Math.max(1, el.height)), at: middle, fov: 0.44, shadow: 11 }, seconds);
      placeTags();
    };
    const loop = animate(el, draw, placeTags);
    scene.current = {
      load: (d) => { made = build(d, look); stage.load(made.m, 11); ready = true; if (scene.current) scene.current.places = made.places; loop.redraw(); },
      places: [], spot: (p) => stage.place(p), redraw: loop.redraw,
    };
    scene.current.load(JSON.parse(shape));
    const lost = (e: Event) => { e.preventDefault(); fail.current?.(); };
    el.addEventListener('webglcontextlost', lost);
    return () => { el.removeEventListener('webglcontextlost', lost); loop.stop(); scene.current = null; };
  }, [theme]);
  useEffect(() => { scene.current?.load(JSON.parse(shape)); }, [shape]);

  const near = (e: React.PointerEvent) => {
    const el = canvas.current!, box = el.getBoundingClientRect();
    let best: LayerPort | null = null, distance = 24;
    scene.current?.places.forEach(({ port, at }) => {
      const [u, v] = scene.current!.spot([at[0], at[1] + 0.1, at[2]]);
      const d = Math.hypot(u * box.width - (e.clientX - box.left), v * box.height - (e.clientY - box.top));
      if (d < distance) { distance = d; best = port; }
    });
    return best;
  };
  const move = (e: React.PointerEvent) => {
    const t = turn.current;
    if (t.held) {
      t.yaw += (e.clientX - t.x) * 0.006;
      t.moved += Math.abs(e.clientX - t.x);
      t.x = e.clientX;
      scene.current?.redraw();
    } else if (e.pointerType === 'mouse') setOver(near(e));
  };
  const up = (e: React.PointerEvent) => {
    const t = turn.current, port = t.held && t.moved < 6 ? near(e) : null;
    t.held = false;
    if (!port) return;
    if (e.pointerType === 'mouse' || port === over) onPort?.(port);
    else setOver(port);
  };
  const tag = 'absolute left-0 top-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium shadow-card';
  return (
    <div className={`relative select-none overflow-hidden ${className}`}>
      <canvas
        key={theme}
        ref={canvas}
        role="img"
        aria-label={label}
        data-worst={worst?.id || ''}
        className={`absolute inset-0 h-full w-full touch-pan-y ${over && onPort ? 'cursor-pointer' : 'cursor-grab'}`}
        onPointerDown={(e) => { turn.current = { ...turn.current, held: true, x: e.clientX, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { turn.current.held = false; }}
        onPointerLeave={() => setOver(null)}
      />
      <div aria-hidden="true" className="pointer-events-none">
        {[names.olts, names.ports, names.routers].map((name, i) => (
          <span key={i} ref={(el) => { tags.current[i] = el; }} className={`${tag} border-slate-200 bg-white text-slate-900`}>{name}</span>
        ))}
        <span ref={(el) => { tags.current[3] = el; }} className={`${tag} border-rose-300 bg-rose-50 text-rose-700`}>{worst ? describe(worst) : ''}</span>
      </div>
      {over && <p role="status" className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-card">{describe(over)}</p>}
    </div>
  );
};
