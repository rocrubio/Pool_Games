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

const RING_FRAGMENT = `
uniform vec3 tint;
uniform float opacity, ratio, corners, width;
varying vec2 vAt;
void main() {
  // One unit is the ball's radius.
  float px = max(length(vec2(length(dFdx(vAt)), length(dFdy(vAt)))) * 0.7071, 1e-5);
  float r = length(vAt);
  float w = width * ratio * 0.5;
  float grade = max(fwidth(r), 1e-5);
  float a = clamp(w + 0.5 - abs(r - 1.0) / grade, 0.0, 1.0);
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
  private readonly marker = this.ring('#ffcf86', 0.95, 2.2, false);

  constructor() {
    this.group.add(this.paths, this.ray, this.ghost, this.marker);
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

  private ring(colour: string, opacity: number, width: number, corners: boolean): Mesh {
    const material = new ShaderMaterial({
      vertexShader: `varying vec2 vAt;
        void main() {
          vAt = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: RING_FRAGMENT,
      uniforms: {
        ratio: this.ratio,
        tint: { value: new Color(colour) },
        opacity: { value: opacity },
        width: { value: width },
        corners: { value: corners ? 1 : 0 },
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
