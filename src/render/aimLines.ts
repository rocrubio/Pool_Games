import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';
import type { AimRay, PredictedPath } from '../physics/predict';
import { v3 } from './space';

/** Just above the paint on the cloth. */
const HEIGHT = 0.0012;
const CREAM = '#fff6e2';

const LINE_VERTEX = `
attribute vec2 way;
attribute float side;
attribute vec4 tint;
attribute vec3 style;
uniform vec2 screen;
uniform float ratio;
varying vec4 vTint;
varying float vSide, vAlong, vDots, vHalf;
void main() {
  // Width is set in pixels but laid out on the cloth, so the line stays flat.
  vec2 across = vec2(-way.y, way.x);
  mat4 m = projectionMatrix * modelViewMatrix;
  vec4 a = m * vec4(position, 1.0);
  vec4 b = m * vec4(position.x + across.x * 0.002, position.y, position.z - across.y * 0.002, 1.0);
  vec4 c = m * vec4(position.x + way.x * 0.002, position.y, position.z - way.y * 0.002, 1.0);
  vec2 pa = a.xy / a.w, s = (b.xy / b.w - pa) * screen * 0.5, t = (c.xy / c.w - pa) * screen * 0.5;
  float reach = abs(s.x * t.y - s.y * t.x) / max(length(t), 1e-5);
  vHalf = style.x * ratio * 0.5 + 1.0;
  float k = a.w > 0.03 ? min(0.03, 0.002 * vHalf / max(reach, 1e-5)) : 0.0;
  vec3 p = position + vec3(across.x, 0.0, -across.y) * side * k;
  gl_Position = m * vec4(p, 1.0);
  vTint = tint; vSide = side * vHalf; vAlong = style.y; vDots = style.z;
}`;

const LINE_FRAGMENT = `
uniform float ratio;
varying vec4 vTint;
varying float vSide, vAlong, vDots, vHalf;
void main() {
  float half_ = vHalf - 1.0;
  float d = abs(vSide);
  if (vDots > 0.0) {
    // Dots keep a readable distance: every second one goes as the line runs away.
    float px = max(length(vec2(dFdx(vAlong), dFdy(vAlong))), 1e-6);
    float gap = vDots * exp2(max(0.0, ceil(log2(px * 5.5 * ratio / vDots))));
    float along = (fract(vAlong / gap + 0.5) - 0.5) * gap / px;
    d = length(vec2(vSide, along));
  }
  float a = clamp(half_ + 0.5 - d, 0.0, 1.0) * vTint.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vTint.rgb, a);
  #include <colorspace_fragment>
}`;

const FLAT_VERTEX = `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RING_FRAGMENT = `
uniform vec3 tint;
uniform float opacity, ratio, corners, width, parts;
varying vec2 vAt;
void main() {
  // One unit is the ball's radius.
  float px = max(length(vec2(length(dFdx(vAt)), length(dFdy(vAt)))) * 0.7071, 1e-5);
  float r = length(vAt);
  float w = width * ratio * 0.5;
  float grade = max(fwidth(r), 1e-5);
  float a = clamp(w + 0.5 - abs(r - 1.0) / grade, 0.0, 1.0);
  // Gaps between the parts of a broken ring.
  if (parts > 0.0) {
    float along = abs(fract(atan(vAt.y, vAt.x) / 6.2832 * parts) - 0.5);
    a *= 1.0 - smoothstep(0.37, 0.4, along);
  }
  a = max(a, 0.09 * (1.0 - smoothstep(0.9, 1.0, r)));
  if (corners > 0.0) {
    vec2 q = abs(vAt);
    vec2 g = max(fwidth(vAt), vec2(1e-5));
    float reach = 1.34, leg = 0.42;
    float up = clamp(w + 0.5 - abs(q.x - reach) / g.x, 0.0, 1.0) * step(reach - leg, q.y) * step(q.y, reach + px * w);
    float flat_ = clamp(w + 0.5 - abs(q.y - reach) / g.y, 0.0, 1.0) * step(reach - leg, q.x) * step(q.x, reach + px * w);
    a = max(a, max(up, flat_));
  }
  a *= opacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(tint, a);
  #include <colorspace_fragment>
}`;

/** The ball that has to be hit: a solid gold band on the cloth with a slow glow around it. */
const HALO_FRAGMENT = `
uniform float strength, beat, ratio;
varying vec2 vAt;
void main() {
  // One unit is the ball's radius; the band runs just outside the ball.
  float r = length(vAt);
  float px = max(fwidth(r), 1e-5);
  float half_ = max(0.13, 1.3 * ratio * px);
  float band = clamp((half_ - abs(r - 1.5)) / px + 0.5, 0.0, 1.0);
  float glow = exp(-5.0 * abs(r - 1.5)) * (0.3 + 0.35 * beat);
  float wave = exp(-pow((r - 1.62 - 0.85 * beat) / 0.09, 2.0)) * (1.0 - beat) * beat * 1.9;
  float edge = 1.0 - smoothstep(2.5, 2.95, r);
  float a = max(band, (glow + wave) * edge) * strength;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.48, 0.07), band), a);
  #include <colorspace_fragment>
}`;

/** A small drop of brass that hangs over that ball on the screen, whatever stands in front. */
const DROP_VERTEX = `
uniform vec2 screen;
uniform float ratio, radius, lift;
varying vec2 vAt;
varying float vPixel;
void main() {
  vec4 c = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float ball = radius * projectionMatrix[1][1] * screen.y * 0.5 / c.w;
  float size = clamp(ball * 0.66, 11.0 * ratio, 19.0 * ratio);
  vec2 at = position.xy * size * 1.3 + vec2(0.0, ball * 1.12 + size * (1.15 + 0.3 * lift));
  // At the edge of the screen it still tells which way to turn.
  // Out at the side it stays above the dial and the notes.
  float low = abs(c.x) > 0.97 * c.w ? -0.2 : -0.9;
  vec2 middle = c.w > 0.0 ? clamp(c.xy / c.w, vec2(-0.97, low), vec2(0.97, 0.7)) : vec2(9.0);
  gl_Position = vec4(middle + at / screen * 2.0, 0.0, 1.0);
  vAt = position.xy * 1.3;
  vPixel = 1.0 / size;
}`;

const DROP_FRAGMENT = `
uniform float strength;
varying vec2 vAt;
varying float vPixel;
void main() {
  // A round head that runs to a point below.
  vec2 p = vec2(abs(vAt.x), vAt.y + 0.92);
  float head = 0.56, tall = 1.36, b = head / tall, c = sqrt(1.0 - b * b);
  float k = dot(p, vec2(b, c));
  float d = k < 0.0 ? length(p)
    : k > c * tall ? length(p - vec2(0.0, tall)) - head
    : dot(p, vec2(c, -b));
  float body = clamp(0.5 - (d + 0.12) / vPixel, 0.0, 1.0);
  float rim = clamp(0.5 - d / vPixel, 0.0, 1.0);
  // Lit from the upper left, like everything of brass in the room.
  vec3 gold = mix(vec3(0.55, 0.16, 0.01), vec3(1.0, 0.47, 0.06), smoothstep(-0.9, 0.7, vAt.y - vAt.x * 0.5));
  gold += vec3(0.5, 0.36, 0.2) * (1.0 - smoothstep(0.05, 0.3, length(vAt - vec2(-0.17, 0.6))));
  vec3 dark = vec3(0.012, 0.03, 0.027);
  float a = rim * strength;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(dark, gold, body), a);
  #include <colorspace_fragment>
}`;

export interface OnMark {
  x: number;
  y: number;
  /** Someone else is at the table: fainter and slower. */
  calm: boolean;
  /** No pulse at all. */
  still: boolean;
}

interface Stroke {
  /** Flat x, y list. */
  points: readonly number[];
  colour: string;
  /** Opacity at the start and at the end. */
  from: number;
  to: number;
  /** Pixels. */
  width: number;
  /** Metres between dots, 0 for a solid line. */
  dots?: number;
}

function strokes(list: readonly Stroke[]): BufferGeometry {
  const pos: number[] = [];
  const way: number[] = [];
  const side: number[] = [];
  const tint: number[] = [];
  const style: number[] = [];
  const index: number[] = [];
  for (const s of list) {
    const c = new Color(s.colour);
    const n = s.points.length / 2;
    const x = (i: number) => s.points[i * 2]!;
    const y = (i: number) => s.points[i * 2 + 1]!;
    let total = 0;
    for (let i = 1; i < n; i++) total += Math.hypot(x(i) - x(i - 1), y(i) - y(i - 1));
    let along = 0;
    // Every piece has its own four corners: paths may turn sharply at a cushion.
    for (let i = 1; i < n; i++) {
      const [dx, dy] = [x(i) - x(i - 1), y(i) - y(i - 1)];
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const v = pos.length / 3;
      for (const [k, at] of [
        [i - 1, along],
        [i, along + l],
      ] as const) {
        const fade = s.from + ((s.to - s.from) * at) / (total || 1);
        for (const e of [-1, 1]) {
          pos.push(x(k), HEIGHT, -y(k));
          way.push(dx / l, dy / l);
          side.push(e);
          tint.push(c.r, c.g, c.b, fade);
          style.push(s.width, at, s.dots ?? 0);
        }
      }
      index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      along += l;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('way', new Float32BufferAttribute(way, 2));
  g.setAttribute('side', new Float32BufferAttribute(side, 1));
  g.setAttribute('tint', new Float32BufferAttribute(tint, 4));
  g.setAttribute('style', new Float32BufferAttribute(style, 3));
  g.setIndex(index);
  return g;
}

/** Thin guides on the cloth. Widths are in pixels, whatever the distance. */
export class AimLines {
  readonly group = new Group();
  private readonly screen = { value: new Vector2(1280, 720) };
  private readonly ratio = { value: 1 };
  private readonly measure = (r: WebGLRenderer): void => {
    r.getDrawingBufferSize(this.screen.value);
    this.ratio.value = Math.max(1, this.screen.value.y / 800);
  };
  private readonly line = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { screen: this.screen, ratio: this.ratio },
    transparent: true,
    depthWrite: false,
    side: 2,
  });
  private readonly ray = this.lines();
  private readonly paths = this.lines();
  private readonly ghost = this.ring(CREAM, 0.85, 1.5, true);
  private readonly marker = this.ring(CREAM, 0.95, 2.6, false, 4);
  private readonly pulse = {
    strength: { value: 1 },
    beat: { value: 0 },
    lift: { value: 0 },
    radius: { value: 0.03 },
  };
  private readonly halo = this.makeHalo();
  private readonly drop = this.makeDrop();
  private on: OnMark | undefined;

  constructor() {
    this.group.add(this.halo, this.paths, this.ray, this.ghost, this.marker, this.drop);
  }

  /** Marks the one ball that has to be hit. */
  showOn(at: OnMark | undefined, R: number): void {
    this.on = at;
    this.halo.visible = this.drop.visible = !!at;
    if (!at) return;
    this.halo.position.copy(v3(at.x, at.y, HEIGHT * 0.8));
    this.halo.scale.setScalar(R);
    this.drop.position.copy(v3(at.x, at.y, R));
    this.pulse.radius.value = R;
    this.pulse.strength.value = at.calm ? 0.55 : 1;
  }

  /** Breathes by itself while it is drawn. */
  private beat(): void {
    const { on, pulse } = this;
    if (!on || on.still) {
      pulse.beat.value = 0.35;
      pulse.lift.value = 0;
      return;
    }
    const t = (performance.now() / 1000) * (on.calm ? 0.32 : 0.55);
    pulse.beat.value = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
    pulse.lift.value = on.calm ? 0 : Math.sin(2 * Math.PI * t);
  }

  private makeHalo(): Mesh {
    const { strength, beat } = this.pulse;
    const material = new ShaderMaterial({
      vertexShader: FLAT_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      uniforms: { strength, beat, ratio: this.ratio },
      transparent: true,
      depthWrite: false,
    });
    return this.overlay(new Mesh(new PlaneGeometry(6, 6).rotateX(-Math.PI / 2), material));
  }

  private makeDrop(): Mesh {
    const { strength, lift, radius } = this.pulse;
    const material = new ShaderMaterial({
      vertexShader: DROP_VERTEX,
      fragmentShader: DROP_FRAGMENT,
      uniforms: { strength, lift, radius, ratio: this.ratio, screen: this.screen },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const m = this.overlay(new Mesh(new PlaneGeometry(2, 2), material));
    m.renderOrder = 5;
    m.onBeforeRender = (r) => {
      this.measure(r);
      this.beat();
    };
    return m;
  }

  /** `stubs` adds the short direction marks of level 3. */
  showRay(ray: AimRay | undefined, stubs: boolean, R: number): void {
    this.ghost.visible = !!ray;
    if (!ray) {
      this.set(this.ray, []);
      return;
    }
    const { from, ghost } = ray;
    const [dx, dy] = [ghost.x - from.x, ghost.y - from.y];
    const far = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / far, dy / far];
    this.ghost.position.copy(v3(ghost.x, ghost.y, HEIGHT));
    this.ghost.rotation.y = Math.atan2(uy, ux);
    this.ghost.scale.setScalar(R);
    const list: Stroke[] = [];
    if (far > R) {
      const end = Math.max(0, far - R);
      const points = [from.x, from.y, from.x + ux * end, from.y + uy * end];
      list.push({ points, colour: CREAM, from: 0.95, to: 0.42, width: 2.2 });
    }
    const stub = (d: { x: number; y: number }, start: number, length: number, strong: number) => {
      const [x, y] = [ghost.x + d.x * start, ghost.y + d.y * start];
      const points = [x, y, x + d.x * length, y + d.y * length];
      list.push({ points, colour: CREAM, from: strong, to: strong * 0.25, width: 3, dots: 0.011 });
    };
    if (stubs && ray.objectDir) stub(ray.objectDir, 3.2 * R, 0.24, 0.95);
    if (stubs && ray.cueDir) stub(ray.cueDir, 1.5 * R, 0.13, 0.6);
    this.set(this.ray, list);
  }

  showPaths(paths: readonly PredictedPath[], colour: (ball: number) => string): void {
    this.set(
      this.paths,
      paths.map((p) => ({
        points: p.points,
        colour: lighter(colour(p.ball)),
        from: 1,
        to: 0.4,
        width: 3.2,
        dots: 0.01,
      })),
    );
  }

  /** Ring around the called ball. */
  mark(ball: { x: number; y: number } | undefined, R: number): void {
    this.marker.visible = !!ball;
    if (!ball) return;
    this.marker.position.copy(v3(ball.x, ball.y, HEIGHT));
    this.marker.scale.setScalar(R * 1.4);
  }

  clear(): void {
    this.marker.visible = this.ghost.visible = false;
    this.set(this.ray, []);
    this.set(this.paths, []);
  }

  private set(m: Mesh, list: readonly Stroke[]): void {
    m.visible = list.length > 0;
    m.geometry.dispose();
    m.geometry = strokes(list);
  }

  private lines(): Mesh {
    return this.overlay(new Mesh(new BufferGeometry(), this.line));
  }

  private ring(colour: string, opacity: number, width: number, corners: boolean, parts = 0): Mesh {
    const material = new ShaderMaterial({
      vertexShader: FLAT_VERTEX,
      fragmentShader: RING_FRAGMENT,
      uniforms: {
        ratio: this.ratio,
        tint: { value: new Color(colour) },
        opacity: { value: opacity },
        width: { value: width },
        corners: { value: corners ? 1 : 0 },
        parts: { value: parts },
      },
      transparent: true,
      depthWrite: false,
    });
    const g = new PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2);
    return this.overlay(new Mesh(g, material));
  }

  private overlay(m: Mesh): Mesh {
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 1;
    m.onBeforeRender = this.measure;
    return m;
  }
}

/** Dark balls would leave dots nobody can see on the cloth. */
function lighter(colour: string): string {
  const c = new Color(colour);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 });
  return `#${c.setHSL(h, s, Math.max(l, 0.62)).getHexString()}`;
}
