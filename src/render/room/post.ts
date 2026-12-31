import {
  HalfFloatType,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';

const FULL = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: FULL,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });

/** Glow round bright things, a gentle vignette and the final grade, in one cheap chain. */
export class Post {
  private readonly scene: WebGLRenderTarget;
  private readonly small: WebGLRenderTarget;
  private readonly other: WebGLRenderTarget;
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private readonly bright = pass(
    /* glsl */ `
uniform sampler2D uImage;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0);
    c += min(texture2D(uImage, vUv + o * uStep).rgb, vec3(6.0));
  }
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(1.15, 2.6, l), 1.0);
}`,
    { uImage: { value: null }, uStep: { value: new Vector2() } },
  );
  private readonly blur = pass(
    /* glsl */ `
uniform sampler2D uImage;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uImage, vUv).rgb * 0.196;
  c += (texture2D(uImage, vUv + uStep * 1.41).rgb + texture2D(uImage, vUv - uStep * 1.41).rgb) * 0.297;
  c += (texture2D(uImage, vUv + uStep * 3.29).rgb + texture2D(uImage, vUv - uStep * 3.29).rgb) * 0.094;
  c += (texture2D(uImage, vUv + uStep * 5.2).rgb + texture2D(uImage, vUv - uStep * 5.2).rgb) * 0.011;
  gl_FragColor = vec4(c, 1.0);
}`,
    { uImage: { value: null }, uStep: { value: new Vector2() } },
  );
  private readonly last = pass(
    /* glsl */ `
uniform sampler2D uImage;
uniform sampler2D uGlow;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uImage, vUv).rgb + texture2D(uGlow, vUv).rgb * 0.42;
  // A touch more colour than the tone curve leaves.
  c = max(vec3(0.0), mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.12));
  vec2 d = (vUv - 0.5) * vec2(1.0, 0.9);
  c *= 1.0 - 0.5 * smoothstep(0.12, 0.7, dot(d, d) * 1.35);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    { uImage: { value: null }, uGlow: { value: null } },
  );

  constructor(samples: number) {
    const options = { type: HalfFloatType, depthBuffer: false };
    this.scene = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples });
    this.small = new WebGLRenderTarget(4, 4, options);
    this.other = new WebGLRenderTarget(4, 4, options);
    this.quad.frustumCulled = false;
    // The tone curve belongs to the last step only.
    this.bright.toneMapped = this.blur.toneMapped = false;
  }

  setSize(w: number, h: number): void {
    this.scene.setSize(w, h);
    const [a, b] = [Math.max(1, Math.ceil(w / 4)), Math.max(1, Math.ceil(h / 4))];
    this.small.setSize(a, b);
    this.other.setSize(a, b);
  }

  render(r: WebGLRenderer, scene: Scene, camera: Camera): void {
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const { width: w, height: h } = this.scene;
    const { width: a, height: b } = this.small;
    this.draw(r, this.bright, this.small, this.scene, 1 / w, 1 / h);
    for (const k of [1, 2.4]) {
      this.draw(r, this.blur, this.other, this.small, k / a, 0);
      this.draw(r, this.blur, this.small, this.other, 0, k / b);
    }
    this.last.uniforms.uImage!.value = this.scene.texture;
    this.last.uniforms.uGlow!.value = this.small.texture;
    this.show(r, this.last, null);
  }

  private draw(
    r: WebGLRenderer,
    m: ShaderMaterial,
    to: WebGLRenderTarget,
    from: WebGLRenderTarget,
    x: number,
    y: number,
  ): void {
    m.uniforms.uImage!.value = from.texture;
    (m.uniforms.uStep!.value as Vector2).set(x, y);
    this.show(r, m, to);
  }

  private show(r: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = m;
    r.setRenderTarget(to);
    // Not a new frame: the shadows are already there.
    const { autoUpdate } = r.shadowMap;
    r.shadowMap.autoUpdate = false;
    r.render(this.quad, this.flat);
    r.shadowMap.autoUpdate = autoUpdate;
  }

  dispose(): void {
    this.scene.dispose();
    this.small.dispose();
    this.other.dispose();
  }
}
