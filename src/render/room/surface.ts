import {
  AdditiveBlending,
  Color,
  DoubleSide,
  FrontSide,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type CubeTexture,
  type IUniform,
  type Texture,
} from 'three';
import { LAMP_Y, ROOM, SLOTS, TABLES } from './plan';

/** Faint warm haze that gives the far end of the room some depth. */
export const HAZE = { colour: new Color(0.034, 0.013, 0.0105), density: 0.055 } as const;

/** Where the reflections were taken from. */
export const CAPTURED = ['-0.6', '0.75', '0.2'];

/** Uniforms shared by everything in the room. */
export const shared = {
  uTime: { value: 0 },
  /** Where the room's origin is in the world. */
  uShift: { value: new Vector3() },
  /** The thing that is pointed at: centre and radius in room coordinates. */
  uHint: { value: new Vector4(0, 0, 0, 1) },
  uHintGlow: { value: 0 },
  uEnv: { value: null as CubeTexture | null },
  uScreen: { value: new Vector2(1, 1) },
};

const LAMPS = SLOTS.flatMap((s) =>
  TABLES[s].lamps.map((dx) => new Vector4(TABLES[s].x + dx, LAMP_Y - 0.03, TABLES[s].z, 0.21)),
);
const TOPS = SLOTS.flatMap((s) => {
  const t = TABLES[s];
  return t.lamps.map(() => new Vector4(t.x, t.z, t.hx, t.hz));
});

const VERTEX = /* glsl */ `
attribute vec3 tint;
attribute vec2 finish;
attribute vec2 lit;
uniform vec3 uShift;
varying vec3 vTint;
varying vec2 vFinish;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLit;
void main() {
  vTint = tint;
  vFinish = finish;
  vUv = uv;
  vLit = lit;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xyz - uShift;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uShift;
uniform vec4 uHint;
uniform float uHintGlow;
uniform vec3 uHazeColour;
uniform float uHaze;
varying vec3 vTint;
varying vec2 vFinish;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLit;
#ifdef MAP
uniform sampler2D uMap;
#endif
#ifdef LIGHTMAP
uniform sampler2D uLight;
#endif
#ifdef RELIEF
uniform sampler2D uRelief;
uniform sampler2D uFrom;
#endif
#ifdef SHINE
uniform samplerCube uEnv;
const vec3 CAPTURED = vec3(${CAPTURED.join(', ')});
const vec3 BOX_MIN = vec3(${ROOM.west.toFixed(1)}, -0.82, ${ROOM.north.toFixed(1)});
const vec3 BOX_MAX = vec3(${ROOM.east.toFixed(1)}, ${(ROOM.height - 0.82).toFixed(2)}, ${ROOM.south.toFixed(1)});
#endif
#ifdef FLOOR
uniform vec4 uLamps[${LAMPS.length}];
uniform vec4 uTops[${LAMPS.length}];
#endif
void main() {
  vec3 colour = vTint;
  vec3 eye = cameraPosition - uShift - vPos;
  float far = length(eye);
  vec3 V = eye / far;
  #ifdef MAP
    vec4 texel = texture2D(uMap, vUv);
    #ifdef CUTOUT
      if (texel.a < 0.5) discard;
    #endif
    colour *= texel.rgb;
  #endif
  #ifdef LIGHTMAP
    vec3 light = texture2D(uLight, vLit).rgb;
    #ifdef RELIEF
      vec3 bump = texture2D(uRelief, vUv).xyz * 2.0 - 1.0;
      vec3 from = texture2D(uFrom, vLit).xyz * 2.0 - 1.0;
      light *= clamp(dot(bump, from) / max(from.z, 0.24), 0.0, 2.6);
    #endif
    colour *= light;
  #endif
  #ifdef SHINE
    vec3 N = normalize(vNormal);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    #ifdef GLASS
      // Lit from behind: bright in the middle, dark where the glass is seen edge on.
      colour *= mix(1.0, 0.18 + 1.35 * facing * facing, vFinish.x);
    #endif
    float edge = pow(1.0 - facing, 5.0);
    vec3 R = reflect(-V, N);
    vec3 far3 = (mix(BOX_MIN, BOX_MAX, step(0.0, R)) - vPos) / (R + vec3(1e-5) * sign(R));
    vec3 hit = vPos + R * min(min(far3.x, far3.y), far3.z);
    vec3 env = textureLod(uEnv, hit - CAPTURED, (1.0 - vFinish.x) * 5.0).rgb;
    float metal = vFinish.y;
    float mirror = vFinish.x * mix(0.05 + 0.75 * edge, 1.0, metal);
    colour = colour * (1.0 - metal * 0.75) + env * mirror * mix(vec3(1.0), vTint * 3.2 + 0.25, metal);
  #endif
  #ifdef FLOOR
    // Lamps mirrored in the varnish, worn away along the grain.
    float gloss = smoothstep(0.1, 0.5, texel.g * 2.2) * 0.75 + 0.25;
    float graze = 0.045 + 0.55 * pow(1.0 - V.y, 4.0);
    vec3 R = vec3(-V.x, V.y, -V.z);
    R.xz += (texel.rg - 0.12) * vec2(0.05, 0.22) - vec2(0.0, 0.012);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${LAMPS.length}; i++) {
      vec4 l = uLamps[i];
      vec2 q = vPos.xz + R.xz * ((l.y - vPos.y) / max(R.y, 0.02));
      vec2 d = (q - l.xz) * vec2(0.8, 1.0);
      float blur = 0.1 + 0.22 * length(q - vPos.xz);
      float wide = l.w * l.w + blur * blur;
      float s = max(0.0, 1.0 - dot(d, d) / (wide * 3.2));
      if (s <= 0.0) continue;
      s *= s * s;
      vec4 top = uTops[i];
      vec2 through = vPos.xz + R.xz * ((0.0 - vPos.y) / max(R.y, 0.02));
      vec2 o = abs(through - top.xy) - top.zw;
      s *= smoothstep(-0.05, 0.12, max(o.x, o.y)) * (l.w * l.w * 3.0 / (l.w * l.w * 3.0 + blur * blur));
      sum += s;
    }
    colour += sum * vec3(1.0, 0.6, 0.3) * 5.5 * graze * gloss;
  #endif
  float near = 1.0 - smoothstep(uHint.w * 0.6, uHint.w, distance(vPos, uHint.xyz));
  colour *= 1.0 + uHintGlow * near * 0.9;
  float haze = 1.0 - exp(-far * far * uHaze * uHaze);
  gl_FragColor = vec4(mix(colour, uHazeColour, haze), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface SurfaceOptions {
  map?: Texture;
  light?: Texture;
  from?: Texture;
  relief?: Texture;
  shine?: boolean;
  glass?: boolean;
  floor?: boolean;
  cutout?: boolean;
}

/** Remembered so that Low can switch the costly parts off. */
const made = new Set<ShaderMaterial>();
let simple = false;

function defines(o: SurfaceOptions): Record<string, string> {
  const d: Record<string, string> = {};
  if (o.map) d.MAP = '';
  if (o.cutout) d.CUTOUT = '';
  if (o.light) d.LIGHTMAP = '';
  if (o.relief && !simple) d.RELIEF = '';
  if ((o.shine || o.glass) && !simple) d.SHINE = '';
  if (o.glass && !simple) d.GLASS = '';
  if (o.floor && !simple) d.FLOOR = '';
  return d;
}

/** Shows baked light: no light sources are looked at while drawing. */
export function surface(o: SurfaceOptions = {}): ShaderMaterial {
  const uniforms: Record<string, IUniform> = {
    ...shared,
    uHazeColour: { value: HAZE.colour },
    uHaze: { value: HAZE.density },
    uMap: { value: o.map ?? null },
    uLight: { value: o.light ?? null },
    uFrom: { value: o.from ?? null },
    uRelief: { value: o.relief ?? null },
    uLamps: { value: LAMPS },
    uTops: { value: TOPS },
  };
  const m = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: defines(o),
    side: o.cutout ? DoubleSide : FrontSide,
  });
  m.userData.options = o;
  made.add(m);
  return m;
}

export function setSimple(on: boolean): void {
  if (on === simple) return;
  simple = on;
  for (const m of made) {
    m.defines = defines(m.userData.options as SurfaceOptions);
    m.needsUpdate = true;
  }
}

/** Additive light drawn over the scene. `body` sets `gl_FragColor` from `vUv`, `vTint`, `uTime`. */
export function glowing(vertex: string, fragment: string, extra: Record<string, IUniform> = {}) {
  return new ShaderMaterial({
    uniforms: { ...shared, ...extra },
    vertexShader: vertex,
    fragmentShader: `${fragment.trim().replace(/}$/, '')}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
