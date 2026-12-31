import {
  Color,
  DirectionalLight,
  HemisphereLight,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { LEVELS, type Level } from '../bots/level';
import { makeModel, REST } from './model';
import { ROSTER } from './roster';

const RAD = Math.PI / 180;
export const CARD = { width: 384, height: 512 };

/** Paints the regulars in their portrait pose, one small job at a time. */
export async function paintPortraits(
  levels: readonly Level[] = LEVELS,
  width = CARD.width,
  height = CARD.height,
  quality = 2.6,
): Promise<Map<Level, string>> {
  const out = new Map<Level, string>();
  const sharp = width > 600 ? 1 : 2;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width * sharp, height * sharp, false);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  try {
    for (const level of levels) {
      out.set(level, paint(renderer, level, width, height, quality));
      await new Promise((next) => setTimeout(next));
    }
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return out;
}

function paint(
  renderer: WebGLRenderer,
  level: Level,
  width: number,
  height: number,
  quality: number,
): string {
  const tint = ROSTER.find((c) => c.level === level)!.tint;
  const model = makeModel(level, quality);
  const { card, headAt } = model.person;
  model.mesh.castShadow = true;
  model.mesh.receiveShadow = true;
  model.group.rotation.y = (card.turn - card.yaw) * 0.5 * RAD;
  model.pose({
    ...REST,
    yaw: card.yaw * RAD,
    pitch: card.pitch * RAD,
    roll: card.roll * RAD,
    eyeYaw: card.gaze[0] * RAD,
    eyePitch: card.gaze[1] * RAD,
    smile: card.smile,
    lids: card.lids,
    brows: card.brows,
  });
  const scene = new Scene();
  scene.add(model.group);
  lights(scene, tint, headAt[1]);
  const camera = new PerspectiveCamera(20, width / height, 0.1, 10);
  const far = card.span / (2 * Math.tan(10 * RAD));
  const y = headAt[1] + card.aim;
  camera.position.set(0, y + 0.03, far);
  camera.lookAt(0, y, 0);
  renderer.render(scene, camera);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  backdrop(g, tint, width, height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(renderer.domElement, 0, 0, width, height);
  const fade = g.createLinearGradient(0, height * 0.74, 0, height);
  fade.addColorStop(0, 'rgba(18,7,10,0)');
  fade.addColorStop(1, 'rgba(18,7,10,0.72)');
  g.fillStyle = fade;
  g.fillRect(0, 0, width, height);
  model.dispose();
  scene.traverse((o) => {
    if (o instanceof DirectionalLight) o.dispose();
  });
  return canvas.toDataURL('image/webp', 0.92);
}

function lights(scene: Scene, tint: string, y: number): void {
  const own = new Color(tint);
  scene.add(
    new HemisphereLight(
      new Color('#fff0e4').lerp(own, 0.25),
      new Color('#5a3a38').lerp(own, 0.4),
      1.15,
    ),
  );
  const key = new DirectionalLight('#fff1e2', 3.2);
  key.position.set(0.75, y + 0.85, 1.35);
  key.target.position.set(0, y - 0.03, 0);
  const fill = new DirectionalLight(new Color('#ffd8c4').lerp(own, 0.25), 0.7);
  fill.position.set(-1.4, y + 0.1, 1.2);
  fill.target.position.set(0, y, 0);
  const warm = new DirectionalLight('#ffb27a', 2.6);
  warm.position.set(-1.15, y + 0.6, -1.5);
  warm.target.position.set(0, y, 0);
  const cool = new DirectionalLight(own.clone().lerp(new Color('#9fd8ff'), 0.6), 2.6);
  cool.position.set(1.2, y + 0.45, -1.5);
  cool.target.position.set(0, y, 0);
  for (const l of [key, warm, cool]) {
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.radius = 5;
    l.shadow.normalBias = 0.004;
    l.shadow.bias = -0.0006;
    Object.assign(l.shadow.camera, {
      left: -0.36,
      right: 0.36,
      top: 0.36,
      bottom: -0.36,
      near: 0.4,
      far: 3,
    });
  }
  for (const l of [key, fill, warm, cool]) scene.add(l, l.target);
}

function backdrop(g: CanvasRenderingContext2D, tint: string, w: number, h: number): void {
  g.fillStyle = '#12070a';
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.45, h * 0.62);
  glow.addColorStop(0, tint);
  glow.addColorStop(0.45, `${tint}b0`);
  glow.addColorStop(1, `${tint}18`);
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
}

let pictures: Promise<Map<Level, string>> | undefined;

/** Head-and-shoulders picture for a card. All five are painted in one go and kept. */
export function portrait(level: Level): Promise<string> {
  pictures ??= paintPortraits().catch((e: unknown) => {
    pictures = undefined;
    throw e;
  });
  return pictures.then((all) => all.get(level)!);
}
