/** Small own 3D drawing on WebGL 2: solid shapes with soft shadows, lit parts and travelling light. No library needed. */
export type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (a: Float32Array, b: Float32Array) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const look = (eye: V3, at: V3) => {
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
};
const perspective = (fov: number, aspect: number) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, 101 / -99, -1, 0, 0, -200 / 99, 0]); };
const ortho = (s: number) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / 79, 0, 0, 0, -81 / 79, 1]);
export const colour = (hex: string): V3 => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as V3;

/** Triangles of a scene; every corner is place, direction, colour and own light */
export class Mesh {
  data: number[] = [];
  /** Lines along which light travels: from, to, colour, size */
  flows: Array<{ from: V3; to: V3; color: V3 }> = [];
  glows: Array<{ at: V3; color: V3; size: number }> = [];

  private face(points: V3[], c: V3, e: number) {
    const n = norm(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    for (const i of [0, 1, 2, 0, 2, 3]) this.data.push(...points[i], ...n, ...c, e);
  }
  /** Box standing on y; bevel cuts its upper edge */
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: string, e = 0, bevel = 0) {
    const c = colour(hex), a = w / 2, b = d / 2, k = Math.min(bevel, h, a, b), t = y + h, m = t - k;
    const p = (u: number, v: number, q: number): V3 => [x + u, v, z + q];
    this.face([p(-a, y, b), p(a, y, b), p(a, m, b), p(-a, m, b)], c, e);
    this.face([p(a, y, -b), p(-a, y, -b), p(-a, m, -b), p(a, m, -b)], c, e);
    this.face([p(a, y, b), p(a, y, -b), p(a, m, -b), p(a, m, b)], c, e);
    this.face([p(-a, y, -b), p(-a, y, b), p(-a, m, b), p(-a, m, -b)], c, e);
    this.face([p(-a + k, t, b - k), p(a - k, t, b - k), p(a - k, t, -b + k), p(-a + k, t, -b + k)], c, e);
    if (!k) return;
    this.face([p(-a, m, b), p(a, m, b), p(a - k, t, b - k), p(-a + k, t, b - k)], c, e);
    this.face([p(a, m, -b), p(-a, m, -b), p(-a + k, t, -b + k), p(a - k, t, -b + k)], c, e);
    this.face([p(a, m, b), p(a, m, -b), p(a - k, t, -b + k), p(a - k, t, b - k)], c, e);
    this.face([p(-a, m, -b), p(-a, m, b), p(-a + k, t, b - k), p(-a + k, t, -b + k)], c, e);
  }
  disc(x: number, y: number, z: number, r: number, h: number, hex: string, e = 0, sides = 24) {
    const c = colour(hex);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / sides) * Math.PI * 2);
      const n = (t: number): V3 => [Math.cos(t), 0, Math.sin(t)];
      const p = (t: number, q: number): V3 => [x + Math.cos(t) * r, y + q, z + Math.sin(t) * r];
      for (const [q, m] of [[p(a, 0), n(a)], [p(b, h), n(b)], [p(b, 0), n(b)], [p(a, 0), n(a)], [p(a, h), n(a)], [p(b, h), n(b)]] as Array<[V3, V3]>) this.data.push(...q, ...m, ...c, e);
      for (const q of [[x, y + h, z] as V3, p(b, h), p(a, h)]) this.data.push(...q, 0, 1, 0, ...c, e);
    }
  }
  line(from: V3, to: V3, r: number, hex: string, e = 0.9, flow = true) {
    const c = colour(hex), t = norm(sub(to, from)), s = norm(cross(t, Math.abs(t[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, t);
    const at = (p: V3, i: number): V3 => { const a = (i / 5) * Math.PI * 2; return [0, 1, 2].map((k) => p[k] + (s[k] * Math.cos(a) + u[k] * Math.sin(a)) * r) as V3; };
    for (let i = 0; i < 5; i++) this.face([at(from, i), at(to, i), at(to, i + 1), at(from, i + 1)], c, e);
    if (flow) this.flows.push({ from, to, color: c });
  }
  glow(at: V3, hex: string, size: number) { this.glows.push({ at, color: colour(hex), size }); }
}

export interface Light { sun: V3; sunColor: V3; sky: V3; ground: V3; glow: number }
export interface View { eye: V3; at: V3; fov: number; shadow: number }

const SOLID_V = `#version 300 es
in vec3 p;in vec3 n;in vec4 c;uniform mat4 M,L;out vec3 N,W;out vec4 C,S;void main(){gl_Position=M*vec4(p,1.);N=n;W=p;C=c;S=L*vec4(p,1.);}`;
const SOLID_F = `#version 300 es
precision highp float;in vec3 N,W;in vec4 C,S;uniform highp sampler2DShadow T;uniform vec3 sun,sunC,sky,gnd,eye;out vec4 o;
void main(){vec3 n=normalize(N),v=normalize(eye-W);if(dot(n,v)<0.)n=-n;vec3 q=S.xyz*.5+.5;float sh=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)sh+=texture(T,vec3(q.xy+vec2(i,j)*1.6/1024.,q.z-.003));sh/=9.;
float d=max(dot(n,sun),0.);vec3 col=C.rgb*(mix(gnd,sky,n.y*.5+.5)+sunC*d*sh)+sunC*pow(max(dot(n,normalize(sun+v)),0.),40.)*.18*sh;col=mix(col,C.rgb*1.5,C.a);o=vec4(pow(col/(1.+col*.18),vec3(1./2.2)),1.);}`;
const DEPTH_V = `#version 300 es
in vec3 p;uniform mat4 L;void main(){gl_Position=L*vec4(p,1.);}`;
const DEPTH_F = `#version 300 es
precision mediump float;void main(){}`;
const GLOW_V = `#version 300 es
in vec2 q;in vec4 g;in vec4 k;uniform mat4 V,P;out vec2 u;out vec4 K;void main(){vec4 e=V*vec4(g.xyz,1.);e.xy+=q*g.w;gl_Position=P*e;u=q;K=k;}`;
const GLOW_F = `#version 300 es
precision highp float;in vec2 u;in vec4 K;uniform float dark;out vec4 o;void main(){float r=length(u);float a=pow(max(0.,1.-r),2.2)*.8+smoothstep(.34,.2,r)*K.a;vec3 c=pow(K.rgb,vec3(1./2.2));o=dark>.5?vec4(c*a,0.):vec4(c*min(a,1.),min(a,1.));}`;

export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
  return p;
}
export function attribute(gl: WebGL2RenderingContext, p: WebGLProgram, name: string, size: number, offset: number, stride: number) {
  const at = gl.getAttribLocation(p, name);
  if (at < 0) return;
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
}

/** Draws one mesh again and again; the shadow is made once because the shapes do not move */
export class Scene {
  private solid: WebGLProgram; private depth: WebGLProgram; private halo: WebGLProgram;
  private buffer: WebGLBuffer; private spots: WebGLBuffer; private texture: WebGLTexture; private frame: WebGLFramebuffer;
  private solidShape: WebGLVertexArrayObject; private depthShape: WebGLVertexArrayObject; private haloShape: WebGLVertexArrayObject;
  private count = 0; private shadowMatrix = new Float32Array(16);
  private mesh = new Mesh();
  matrix = new Float32Array(16);

  constructor(private gl: WebGL2RenderingContext, private light: Light) {
    this.solid = program(gl, SOLID_V, SOLID_F);
    this.depth = program(gl, DEPTH_V, DEPTH_F);
    this.halo = program(gl, GLOW_V, GLOW_F);
    this.buffer = gl.createBuffer()!;
    this.spots = gl.createBuffer()!;
    [this.solidShape, this.depthShape, this.haloShape] = [gl.createVertexArray()!, gl.createVertexArray()!, gl.createVertexArray()!];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bindVertexArray(this.solidShape);
    attribute(gl, this.solid, 'p', 3, 0, 10); attribute(gl, this.solid, 'n', 3, 3, 10); attribute(gl, this.solid, 'c', 4, 6, 10);
    gl.bindVertexArray(this.depthShape);
    attribute(gl, this.depth, 'p', 3, 0, 10);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spots);
    gl.bindVertexArray(this.haloShape);
    attribute(gl, this.halo, 'q', 2, 0, 10); attribute(gl, this.halo, 'g', 4, 2, 10); attribute(gl, this.halo, 'k', 4, 6, 10);
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1024, 1024, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.frame = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
  }

  load(mesh: Mesh, shadow: number) {
    const gl = this.gl;
    this.mesh = mesh;
    this.count = mesh.data.length / 10;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.data), gl.STATIC_DRAW);
    const s = norm(this.light.sun);
    this.shadowMatrix = mul(ortho(shadow), look([s[0] * 35, s[1] * 35, s[2] * 35], [0, 0, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.viewport(0, 0, 1024, 1024);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.bindVertexArray(this.depthShape);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.depth, 'L'), false, this.shadowMatrix);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  draw(view: View, seconds: number) {
    const gl = this.gl, { width, height } = gl.canvas, l = this.light;
    const V = look(view.eye, view.at), P = perspective(view.fov, width / height);
    this.matrix = mul(P, V);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.solid);
    gl.bindVertexArray(this.solidShape);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.solid, 'M'), false, this.matrix);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.solid, 'L'), false, this.shadowMatrix);
    for (const [k, v] of [['sun', norm(l.sun)], ['sunC', l.sunColor], ['sky', l.sky], ['gnd', l.ground], ['eye', view.eye]] as Array<[string, V3]>) gl.uniform3fv(gl.getUniformLocation(this.solid, k), v);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);

    const out: number[] = [];
    const spot = (at: V3, size: number, c: V3, core: number) => { for (const q of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) out.push(q[0], q[1], ...at, size, ...c, core); };
    if (l.glow) this.mesh.glows.forEach((g) => spot(g.at, g.size, g.color.map((v) => v * 0.45) as V3, 0));
    this.mesh.flows.forEach((f, i) => { const t = (seconds * 0.35 + i * 0.37) % 1; spot(f.from.map((v, k) => v + (f.to[k] - v) * t) as V3, l.glow ? 0.26 : 0.17, f.color, 1); });
    gl.useProgram(this.halo);
    gl.bindVertexArray(this.haloShape);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spots);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.halo, 'V'), false, V);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.halo, 'P'), false, P);
    gl.uniform1f(gl.getUniformLocation(this.halo, 'dark'), l.glow);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, l.glow ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, out.length / 10);
    gl.bindVertexArray(null);
  }

  /** Where a point of the scene is, as a part of the picture's width and height */
  place([x, y, z]: V3): [number, number] {
    const m = this.matrix, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5];
  }
}

/** The place of the eye, in the given direction, from which every point is just inside the picture */
export function eyeFor(points: V3[], at: V3, yaw: number, pitch: number, fov: number, aspect: number): V3 {
  const z: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const x = norm(cross([0, 1, 0], z)), y = cross(z, x), t = Math.tan(fov / 2) * 0.9;
  const far = Math.max(...points.map((p) => { const q = sub(p, at); return dot(q, z) + Math.max(Math.abs(dot(q, x)) / (t * aspect), Math.abs(dot(q, y)) / t); }));
  return at.map((v, i) => v + z[i] * far) as V3;
}

/**
 * Calls draw at up to 40 pictures a second while the canvas is on the screen and its tab is open.
 * With "less motion" chosen in the system it draws once, and again only when asked.
 */
export function animate(canvas: HTMLCanvasElement, draw: (seconds: number) => void, resized: () => void) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, last = 0, seen = true, time = 2;
  const size = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w; canvas.height = h;
    draw(time);
    resized();
  };
  const step = (now: number) => {
    frame = 0;
    if (!seen || document.hidden || still.matches) return;
    if (now - last >= 24) { time += Math.min(now - last, 100) / 1000; last = now; draw(time); }
    frame = requestAnimationFrame(step);
  };
  const run = () => { if (!frame) frame = requestAnimationFrame(step); };
  const onScreen = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
  const onSize = new ResizeObserver(size);
  onScreen.observe(canvas);
  onSize.observe(canvas);
  document.addEventListener('visibilitychange', run);
  still.addEventListener('change', run);
  size();
  run();
  return {
    redraw: () => draw(time),
    stop: () => { cancelAnimationFrame(frame); onScreen.disconnect(); onSize.disconnect(); document.removeEventListener('visibilitychange', run); still.removeEventListener('change', run); },
  };
}
