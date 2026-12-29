import React, { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext.js';
import { animate, attribute, colour, program } from './engine.js';

type P2 = [number, number];
export interface FibrePath { path: [P2, P2, P2, P2]; from: number; to: number; twist: number }

const COMMON = `uniform vec2 a,b,c,d;uniform vec4 shape;uniform vec2 screen;uniform float time;
vec3 at(float t,float an,float rad){float u=1.-t;vec2 m=u*u*u*a+3.*u*u*t*b+3.*u*t*t*c+t*t*t*d;float w=(shape.x+(shape.y-shape.x)*pow(t,2.1)-shape.x*.5*sin(t*3.1416))*rad;
float th=an+t*shape.z+sin(time*.22+an)*.07*t;m+=vec2(cos(th)*w,(cos(th)*.45+sin(th)*.6)*w*1.15);return vec3(m,sin(th)*rad*.5+.5);}`;
const LINE_V = `#version 300 es
precision highp float;in vec4 s;in vec4 k;${COMMON}out vec4 C;out float T,Z;
void main(){float t=s.x*k.w;vec3 p=at(t,s.z,s.w),q=at(t+.004,s.z,s.w);vec2 e=normalize((q.xy-p.xy)*screen);vec2 o=vec2(-e.y,e.x)*s.y*(.35+p.z*.85)/screen;vec2 v=p.xy+o;gl_Position=vec4(v.x*2.-1.,1.-v.y*2.,0.,1.);C=vec4(k.rgb,fract(s.z*7.3));T=t;Z=p.z;}`;
const LINE_F = `#version 300 es
precision highp float;in vec4 C;in float T,Z;uniform float time,strength,dark;out vec4 o;
void main(){float f=fract(T*.9-time*(.10+C.a*.08)+C.a);float wave=smoothstep(.86,1.,f);float a=strength*(.18+.82*Z)*(.5+.5*T)*(1.+wave*2.4);vec3 c=mix(C.rgb,vec3(1.),dark*wave*.5);a=min(a,1.);o=dark>.5?vec4(c*a,a*.0):vec4(c*a,a);}`;
const TIP_V = `#version 300 es
precision highp float;in vec4 s;in vec4 k;${COMMON}uniform float ratio;out vec3 C;out float B;
void main(){vec3 p=at(k.w,s.z,s.w);gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);gl_PointSize=(7.+p.z*17.)*ratio;C=k.rgb;B=.65+.35*sin(time*1.4+s.z*9.);}`;
const TIP_F = `#version 300 es
precision highp float;in vec3 C;in float B;uniform float dark;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),2.)*.55*B+smoothstep(.27,.17,r);a=min(a,1.);vec3 c=dark>.5?mix(C,vec3(1.),smoothstep(.27,.12,r)):C;o=dark>.5?vec4(c*a,0.):vec4(c*a,a);}`;
const COLOURS = {
  light: ['#1f55e0', '#3b82f6', '#06b6d4', '#10b981', '#f97316', '#ec4899', '#7c3aed'],
  dark: ['#19d3c5', '#3aa0ff', '#19d3c5', '#ffb45a', '#ff7a5c', '#5ee6a8'],
};
const STEPS = 56;

/** A bundle of glass fibres that opens into single lit ends, with light running along it. Only decoration. */
export const FibreLight: React.FC<{ bundle: FibrePath; count?: number; strength?: number; className?: string }> = ({ bundle, count = 420, strength, className = '' }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  const key = JSON.stringify(bundle);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!canvas || !gl) return;
    const dark = theme === 'dark', { path, from, to, twist } = JSON.parse(key) as FibrePath;
    const colours = COLOURS[theme].map((c) => colour(c).map((v) => v ** (1 / 2.2)));
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const strands = Array.from({ length: count }, () => {
      const angle = random() * Math.PI * 2, radius = Math.sqrt(random()), end = 0.74 + random() * 0.26;
      return { angle, radius, end, c: colours[Math.floor(((angle / 6.2832) * 0.7 + random() * 0.3) * colours.length) % colours.length] };
    }).sort((p, q) => Math.sin(p.angle) * p.radius - Math.sin(q.angle) * q.radius);
    const lines: number[] = [], tips: number[] = [];
    for (const s of strands) {
      const tail = [s.angle, s.radius, ...s.c, s.end];
      for (let i = 0; i < STEPS; i++) for (const [t, side] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) lines.push(t / STEPS, side, ...tail);
      tips.push(0, 0, ...tail);
    }
    const parts = ([[LINE_V, LINE_F, lines], [TIP_V, TIP_F, tips]] as const).map(([v, f, data]) => {
      const p = program(gl, v, f), shape = gl.createVertexArray()!;
      gl.bindVertexArray(shape);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      attribute(gl, p, 's', 4, 0, 8);
      attribute(gl, p, 'k', 4, 4, 8);
      return { p, shape, n: data.length / 8 };
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    const draw = (time: number) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const ratio = canvas.width / Math.max(1, canvas.clientWidth);
      parts.forEach(({ p, shape, n }, i) => {
        const u = (name: string) => gl.getUniformLocation(p, name);
        gl.useProgram(p);
        gl.bindVertexArray(shape);
        ['a', 'b', 'c', 'd'].forEach((name, j) => gl.uniform2f(u(name), ...path[j]));
        gl.uniform4f(u('shape'), from, to, twist, 0);
        gl.uniform2f(u('screen'), canvas.width / ratio, canvas.height / ratio);
        gl.uniform1f(u('time'), time);
        gl.uniform1f(u('dark'), dark ? 1 : 0);
        gl.uniform1f(u('strength'), strength ?? (dark ? 0.3 : 0.5));
        gl.uniform1f(u('ratio'), ratio);
        gl.drawArrays(i ? gl.POINTS : gl.TRIANGLES, 0, n);
      });
    };
    const run = animate(canvas, draw, () => undefined);
    return () => { run.stop(); parts.forEach(({ p, shape }) => { gl.deleteProgram(p); gl.deleteVertexArray(shape); }); };
  }, [theme, key, count, strength]);
  return <canvas key={theme} ref={ref} aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />;
};
