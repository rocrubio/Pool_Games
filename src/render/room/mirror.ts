import {
  Box3,
  Frustum,
  HalfFloatType,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { FLOOR_Y, MIRROR } from './plan';
import { HAZE } from './surface';

/** Only the mirror sees what is on this layer: the player's own body. */
export const OWN_LAYER = 1;

const X = MIRROR.x + 0.006;
const FAR = 6;
const VIEW = 9.5;

/** The glass in its frame. It looks into the room with a camera of its own, behind the wall. */
export class Mirror {
  readonly mesh: Mesh;
  private readonly eye = new PerspectiveCamera();
  private readonly target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
  private readonly box = new Box3(
    new Vector3(X - 0.01, FLOOR_Y + MIRROR.low, MIRROR.z - MIRROR.w / 2),
    new Vector3(X + 0.01, FLOOR_Y + MIRROR.low + MIRROR.h, MIRROR.z + MIRROR.w / 2),
  );
  private readonly seen = new Frustum();
  private count = 0;
  private every = 1;

  constructor() {
    this.mesh = new Mesh(
      new PlaneGeometry(MIRROR.w, MIRROR.h),
      new ShaderMaterial({
        uniforms: {
          uImage: { value: this.target.texture },
          uHazeColour: { value: HAZE.colour },
          uHaze: { value: HAZE.density },
        },
        vertexShader: /* glsl */ `
varying vec2 vUv;
varying float vFar;
void main() {
  vUv = uv;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vFar = length(view.xyz);
  gl_Position = projectionMatrix * view;
}`,
        fragmentShader: /* glsl */ `
uniform sampler2D uImage;
uniform vec3 uHazeColour;
uniform float uHaze;
varying vec2 vUv;
varying float vFar;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 size = vec2(${MIRROR.w.toFixed(2)}, ${MIRROR.h.toFixed(2)});
  vec2 edge = min(vUv, 1.0 - vUv) * size;
  float near = min(edge.x, edge.y);
  // A cut edge bends the picture; old silver goes brown from the rim inwards.
  float cut = smoothstep(0.026, 0.02, near);
  vec2 bend = cut * 0.018 * sign(vUv - 0.5) * step(edge.yx, edge.xy + 1e-4);
  vec3 c = texture2D(uImage, vec2(1.0 - vUv.x, vUv.y) + vec2(bend.x, -bend.y)).rgb;
  float worn = noise(vUv * size * 26.0) * 0.6 + noise(vUv * size * 70.0) * 0.4;
  float age = smoothstep(0.1, 0.0, near - 0.03 * worn) * smoothstep(0.35, 0.8, worn);
  c = mix(c * vec3(0.95, 0.93, 0.87), vec3(0.03, 0.02, 0.013), age * 0.65);
  c += vec3(0.05, 0.035, 0.018) * cut + vec3(0.006, 0.005, 0.004);
  c = mix(c, uHazeColour, 1.0 - exp(-vFar * vFar * uHaze * uHaze));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.position.set(X, FLOOR_Y + MIRROR.low + MIRROR.h / 2, MIRROR.z);
    this.mesh.rotation.y = Math.PI / 2;
    this.eye.layers.enable(OWN_LAYER);
  }

  /** Width of the picture in the glass, and how many frames it may be old at worst. */
  setQuality(width: number, every: number): void {
    this.target.setSize(width, width * 2);
    this.every = every;
    this.count = 0;
  }

  /** Looks again, if anybody can see it. `shift` is where the room stands in the world. */
  update(r: WebGLRenderer, scene: Scene, camera: Camera, shift: Vector3, always: boolean): void {
    const eye = camera.position.clone().sub(shift);
    const d = eye.x - X;
    if (d < 0.05) return;
    const far = Math.hypot(d, eye.z - MIRROR.z);
    if (far > VIEW) return;
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.seen.setFromProjectionMatrix(view).intersectsBox(this.box.clone().translate(shift)))
      return;
    const every = always ? 1 : this.every * (far > FAR ? 3 : 1);
    if (this.count++ % every) return;

    // Its picture plane is the glass itself, so nothing behind the glass can get in the way.
    const { min, max } = this.box;
    const near = d + 0.004;
    const k = near / d;
    const m = this.eye;
    m.position.set(X - d, eye.y, eye.z).add(shift);
    m.rotation.set(0, -Math.PI / 2, 0);
    m.updateMatrixWorld();
    m.projectionMatrix.makePerspective(
      (min.z - eye.z) * k,
      (max.z - eye.z) * k,
      (max.y - eye.y) * k,
      (min.y - eye.y) * k,
      near,
      near + 18,
      m.coordinateSystem,
    );
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    this.mesh.visible = false;
    r.setRenderTarget(this.target);
    r.render(scene, m);
    r.setRenderTarget(null);
    this.mesh.visible = true;
  }
}
