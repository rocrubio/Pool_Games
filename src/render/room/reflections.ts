import {
  BoxGeometry,
  Color,
  CubeCamera,
  CylinderGeometry,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  WebGLCubeRenderTarget,
  type CubeTexture,
  type Texture,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import { CAPTURED } from './surface';

/** What the balls and the varnish on the table reflect: lamps above, brick and bar around. */
export function environment(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  s.background = new Color('#0b0605');
  const put = (
    g: BoxGeometry | CylinderGeometry,
    x: number,
    y: number,
    z: number,
    c: Color,
  ): void => {
    const m = new Mesh(g, new MeshBasicMaterial({ color: c, side: 2 }));
    m.position.set(x, y, z);
    s.add(m);
  };
  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  for (const x of [-2.3, 0, 2.3]) {
    put(new CylinderGeometry(0.72, 0.72, 0.04, 28), x, 3.6, 0, new Color(17, 13, 8.6));
  }
  put(box(0.1, 0.5, 4.5), 7, 2.6, 0, new Color(2.4, 0.24, 0.16));
  put(box(0.1, 3, 14), 7.4, 0.6, 0, new Color(0.16, 0.045, 0.03));
  put(box(7, 1.1, 0.1), -2, 1.6, -7, new Color(0.85, 0.42, 0.16));
  put(box(2.4, 0.9, 0.1), 2, 2.8, 7, new Color(0.14, 0.24, 0.42));
  put(box(20, 0.1, 20), 0, -3, 0, new Color(0.05, 0.03, 0.02));
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(s, 0.012);
  pmrem.dispose();
  return texture;
}

/** The finished room as brass, leather and glass see it. */
export function capture(renderer: WebGLRenderer, scene: Scene, shift: Vector3): CubeTexture {
  const target = new WebGLCubeRenderTarget(128, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  const eye = new CubeCamera(0.1, 30, target);
  const [x, y, z] = CAPTURED.map(Number) as [number, number, number];
  eye.position.set(x, y, z).add(shift);
  eye.updateMatrixWorld(true);
  eye.update(renderer, scene);
  return target.texture as CubeTexture;
}
