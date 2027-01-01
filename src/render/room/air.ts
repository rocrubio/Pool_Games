import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import { createRng } from '../../physics/dmath';
import { BULBS, SCONCE_Y, SCONCES, WINDOW, WINDOWS } from './light';
import { canvas, toTexture } from './paint';
import {
  BANQUETTES,
  BAR,
  FLOOR_Y,
  HIGH_TABLES,
  JUKEBOX,
  LAMP_Y,
  LEDGE,
  PHONE,
  READING_LAMP,
  ROOM,
  SLOTS,
  TABLES,
  type Slot,
} from './plan';
import { glowing, shared } from './surface';

interface Halo {
  at: readonly [number, number, number];
  size: number;
  colour: string;
  power: number;
  /** 1 flickers like a candle, 0 is steady. */
  flicker?: number;
}

function lampHalos(slot: Slot): Halo[] {
  const t = TABLES[slot];
  return t.lamps.map((dx) => ({
    at: [t.x + dx, LAMP_Y - 0.04, t.z],
    size: 1.15,
    colour: '#ffc98a',
    power: 0.2,
  }));
}

function halos(): Halo[] {
  const out: Halo[] = [];
  const h = (y: number) => FLOOR_Y + y;
  for (const s of SCONCES) {
    out.push({
      at: [s.x + s.nx * 0.16, SCONCE_Y + 0.02, s.z + s.nz * 0.16],
      size: 0.62,
      colour: '#ff8a3a',
      power: 0.34,
    });
  }
  for (const at of BULBS) out.push({ at, size: 0.24, colour: '#ffb060', power: 0.42 });
  const candle = (x: number, y: number, z: number): void => {
    out.push({ at: [x, y, z], size: 0.34, colour: '#ff8a34', power: 0.5, flicker: 1 });
  };
  // Candles stand 8 cm from the middle of each table, turned like the table is.
  const onTable = (x: number, z: number, y: number, seed: number): void =>
    candle(x - Math.sin(seed * 2) * 0.08, y, z - Math.cos(seed * 2) * 0.08);
  for (const b of BANQUETTES) {
    for (const k of b.length > 2 ? [-0.75, 0.75] : [0])
      onTable(ROOM.east - 0.98, b.z + k, h(0.81), k);
  }
  for (const t of HIGH_TABLES) onTable(t.x, t.z, h(1.15), -0.7);
  out.push({
    at: [READING_LAMP.x, h(1.52), READING_LAMP.z],
    size: 1.1,
    colour: '#ffb868',
    power: 0.3,
  });
  candle(LEDGE.x - 1, h(1.19), ROOM.south - 0.16);
  candle(LEDGE.x + 0.9, h(1.19), ROOM.south - 0.16);
  out.push({ at: [JUKEBOX.x - 0.3, h(1.0), JUKEBOX.z], size: 1.9, colour: '#ff6a3a', power: 0.13 });
  out.push({ at: [PHONE.x, h(2.32), PHONE.z + 0.6], size: 1.0, colour: '#ffc070', power: 0.24 });
  out.push({ at: [PHONE.x, h(1.95), PHONE.z + 0.1], size: 1.3, colour: '#ffb060', power: 0.12 });
  out.push({
    at: [BAR.x + 2.3, h(1.42), BAR.front - 0.33],
    size: 0.75,
    colour: '#ffb060',
    power: 0.32,
  });
  out.push({ at: [BAR.x, h(2.7), ROOM.north + 0.4], size: 2.4, colour: '#ff9a40', power: 0.09 });
  return out;
}

/** Soft light round every small source, always turned to the camera. */
export function makeHalos(slot?: Slot): Mesh {
  const list = slot ? lampHalos(slot) : halos();
  const g = new InstancedBufferGeometry();
  const plane = new PlaneGeometry(1, 1);
  g.setIndex(plane.index);
  g.setAttribute('position', plane.getAttribute('position'));
  g.setAttribute('uv', plane.getAttribute('uv'));
  const c = new Color();
  g.setAttribute(
    'spot',
    new InstancedBufferAttribute(new Float32Array(list.flatMap((h) => [...h.at, h.size])), 4),
  );
  g.setAttribute(
    'tint',
    new InstancedBufferAttribute(
      new Float32Array(
        list.flatMap((h) => {
          c.set(h.colour).multiplyScalar(h.power);
          return [c.r, c.g, c.b, h.flicker ?? 0];
        }),
      ),
      4,
    ),
  );
  g.instanceCount = list.length;
  const m = glowing(
    /* glsl */ `
attribute vec4 spot;
attribute vec4 tint;
uniform float uTime;
varying vec2 vUv;
varying vec3 vTint;
void main() {
  vUv = uv * 2.0 - 1.0;
  float phase = spot.x * 7.0 + spot.z * 13.0;
  float flame = 0.8 + 0.14 * sin(uTime * 9.0 + phase) + 0.1 * sin(uTime * 23.0 + phase * 2.0);
  vTint = tint.rgb * mix(1.0, flame, tint.w);
  vec4 view = modelViewMatrix * vec4(spot.xyz, 1.0);
  float far = -view.z;
  // Towards the camera, so walls do not cut it; gone when very close.
  view.xyz *= 1.0 - min(0.12, 0.3 * spot.w) / max(far, 0.3);
  vTint *= smoothstep(0.35, 1.1, far);
  view.xy += position.xy * spot.w;
  gl_Position = projectionMatrix * view;
}`,
    /* glsl */ `
varying vec2 vUv;
varying vec3 vTint;
void main() {
  float r = 1.0 - min(1.0, length(vUv));
  gl_FragColor = vec4(vTint * (r * r * 0.55 + r * r * r * r * r * 1.6), 1.0);
}`,
  );
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** Dust drifting in the light under the lamps. */
export function makeDust(count = 420): Points {
  const rng = createRng(61);
  const lamps = SLOTS.flatMap((s) =>
    TABLES[s].lamps.map((dx) => [TABLES[s].x + dx, TABLES[s].z] as const),
  );
  const p: number[] = [];
  const seed: number[] = [];
  for (let i = 0; i < count; i++) {
    const [x, z] = lamps[i % lamps.length]!;
    const t = rng();
    const r = (0.16 + t * 0.75) * Math.sqrt(rng());
    const a = rng() * 6.28;
    p.push(x + Math.cos(a) * r, LAMP_Y - 0.08 - t * 0.95, z + Math.sin(a) * r);
    seed.push(rng() * 6.28);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('seed', new Float32BufferAttribute(seed, 1));
  const m = glowing(
    /* glsl */ `
attribute float seed;
uniform float uTime;
uniform vec2 uScreen;
varying float vGlow;
void main() {
  vec3 p = position + 0.07 * vec3(sin(uTime * 0.17 + seed), sin(uTime * 0.11 + seed * 3.0), cos(uTime * 0.13 + seed * 2.0));
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  vGlow = (0.35 + 0.65 * sin(uTime * 0.6 + seed * 9.0) * sin(uTime * 0.23 + seed * 5.0)) * smoothstep(0.25, 0.8, -view.z);
  gl_PointSize = clamp(uScreen.y * 0.003 / -view.z, 1.0, 4.0);
  gl_Position = projectionMatrix * view;
}`,
    /* glsl */ `
varying float vGlow;
void main() {
  float soft = 1.0 - smoothstep(0.15, 0.5, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(soft * vec3(1.0, 0.72, 0.42) * 0.07 * max(0.0, vGlow), 1.0);
}`,
  );
  const points = new Points(g, m);
  points.renderOrder = 6;
  return points;
}

/** A blurred city street at night, seen from below. */
function paintStreet(): Texture {
  const [c, g] = canvas(512, 256);
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#0a1326');
  sky.addColorStop(0.55, '#152442');
  sky.addColorStop(1, '#0b0f1a');
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 256);
  const rng = createRng(19);
  g.globalCompositeOperation = 'lighter';
  const blob = (x: number, y: number, r: number, colour: string, alpha: number): void => {
    const f = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    f.addColorStop(0, colour);
    f.addColorStop(0.45, colour);
    f.addColorStop(1, 'rgb(0 0 0 / 0%)');
    g.globalAlpha = alpha;
    g.fillStyle = f;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const lights = ['#ff9a3c', '#ffcf86', '#3f8fd8', '#ff4a3a', '#35d0c8', '#ffd9a0', '#5a7cff'];
  for (let i = 0; i < 46; i++) {
    const colour = lights[Math.floor(rng() * lights.length)]!;
    blob(rng() * 512, 60 + rng() * 170, 5 + rng() * 17, colour, 0.12 + rng() * 0.3);
  }
  for (const [x, colour] of [
    [90, '#ff9a3c'],
    [250, '#4aa0e8'],
    [410, '#ff5a3a'],
  ] as const) {
    blob(x, 90, 34, colour, 0.55);
    // Its reflection on the wet street.
    for (let k = 0; k < 6; k++) blob(x + (rng() - 0.5) * 12, 170 + k * 14, 16 - k, colour, 0.16);
  }
  return toTexture(c, true);
}

/** Glass with drops and running water. */
export function makeWindows(): Mesh {
  const p: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  WINDOWS.forEach((w, i) => {
    const right = new Vector3(0, 1, 0).cross(new Vector3(w.nx, 0, w.nz));
    for (const [a, b] of [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ] as const) {
      p.push(
        w.x - w.nx * 0.02 + right.x * a * w.w,
        WINDOW.y + b * WINDOW.h,
        w.z - w.nz * 0.02 + right.z * a * w.w,
      );
      uv.push((a + 0.5) * w.w + i * 1.9, (b + 0.5) * WINDOW.h);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4));
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new ShaderMaterial({
    uniforms: { ...shared, uStreet: { value: paintStreet() } },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uStreet;
uniform float uTime;
varying vec2 vUv;
vec3 hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
// Offset of the view through the drop in this cell, and how wet the glass is.
vec3 drops(vec2 p, float cells) {
  vec2 q = p * cells;
  vec2 id = floor(q);
  vec3 h = hash(id);
  float life = fract(h.z + uTime * (0.03 + 0.05 * h.x));
  vec2 d = fract(q) - 0.5 - (h.xy - 0.5) * 0.55;
  float r = 0.1 + 0.2 * h.x * h.x;
  float in_ = smoothstep(r, r * 0.45, length(d)) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.8, life);
  return vec3(d * in_ / r, in_);
}
vec3 streaks(vec2 p) {
  vec2 q = vec2(p.x * 13.0, p.y * 1.15);
  float col = floor(q.x);
  vec3 h = hash(vec2(col, 7.0));
  q.y += uTime * (0.09 + 0.2 * h.x) + h.y * 5.0;
  vec3 k = hash(vec2(col, floor(q.y)));
  float y = fract(q.y);
  float x = fract(q.x) - 0.5 - (k.x - 0.5) * 0.4 - 0.1 * sin(p.y * 21.0 + k.y * 6.0);
  vec2 d = vec2(x, (y - 0.22) * 7.0);
  float head = smoothstep(0.24, 0.1, length(d)) * step(0.35, k.z);
  float tail = smoothstep(0.09, 0.02, abs(x)) * smoothstep(0.2, 0.3, y) * smoothstep(1.0, 0.4, y) * step(0.35, k.z);
  return vec3(d * head * 3.0 + vec2(x * tail * 5.0, 0.0), max(head, tail * 0.55));
}
void main() {
  vec3 a = drops(vUv, 17.0);
  vec3 b = drops(vUv + 3.7, 34.0);
  vec3 s = streaks(vUv);
  vec2 bend = a.xy * 0.24 + b.xy * 0.13 + s.xy * 0.12;
  float wet = clamp(a.z + b.z * 0.7 + s.z, 0.0, 1.0);
  vec3 street = texture2D(uStreet, vec2(vUv.x * 0.65, vUv.y * 1.3) - bend).rgb;
  // Mist on the glass, wiped clear where water ran.
  vec3 c = street * mix(1.05, 1.9, wet) + vec3(0.012, 0.022, 0.045) * (1.0 - wet);
  c += vec3(0.4, 0.5, 0.65) * pow(max(0.0, dot(normalize(vec3(a.xy + b.xy + s.xy, 0.6)), normalize(vec3(-0.5, 0.7, 0.5)))), 14.0) * wet * 0.3;
  gl_FragColor = vec4(c * 1.15, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  return new Mesh(g, m);
}

/** Glass tubes of the jukebox: a slow procession of warm colours with bubbles. */
export function tubeMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal;
  vV = -view.xyz;
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
vec3 hue(float t) {
  t = fract(t) * 5.0;
  vec3 c[6] = vec3[6](vec3(1.0, 0.16, 0.05), vec3(1.0, 0.5, 0.08), vec3(1.0, 0.82, 0.42), vec3(1.0, 0.24, 0.32), vec3(0.62, 0.12, 0.72), vec3(1.0, 0.16, 0.05));
  int i = int(floor(t));
  return mix(c[i], c[i + 1], smoothstep(0.0, 1.0, fract(t)));
}
void main() {
  float along = abs(vUv.x - 0.5) * 2.0;
  float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  vec3 c = hue(along * 0.55 - uTime * 0.045);
  float bubble = sin(along * 260.0 + uTime * 3.0) * sin(along * 97.0 + uTime * 1.7 + vUv.y * 9.0);
  c = c * c * (0.35 + 0.75 * facing) + vec3(1.0, 0.72, 0.45) * pow(facing, 10.0) * 0.16;
  c += vec3(0.6, 0.45, 0.3) * smoothstep(0.75, 1.0, bubble) * 0.22;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
