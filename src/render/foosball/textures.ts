/* Wood grain and the painted lines of the floor, made on a canvas when first wanted. */
import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { GOAL, TABLE } from '../../foosball/config';
import { createRng } from '../../physics/dmath';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Long wavy grain, knots and scratches, light enough to be tinted. */
function grain(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  strong: number,
): void {
  const rng = createRng(seed);
  g.fillStyle = '#d8cfc4';
  g.fillRect(0, 0, w, h);
  const wave = (x: number, k: number): number =>
    Math.sin((x / w) * Math.PI * 2 * 1 + k) * 7 +
    Math.sin((x / w) * Math.PI * 2 * 3 + k * 2.3) * 2.5;
  for (let i = 0; i < h * 0.55; i++) {
    const y = rng() * h;
    const dark = rng();
    g.strokeStyle =
      dark < 0.72
        ? `rgb(80 52 32 / ${(0.08 + rng() * 0.34) * strong})`
        : `rgb(255 244 224 / ${0.1 + rng() * 0.3})`;
    g.lineWidth = 0.6 + rng() * rng() * 4;
    const k = Math.floor(y / (h / 6)) * 1.7;
    g.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const at = y + wave(x, k);
      if (x === 0) g.moveTo(x, at);
      else g.lineTo(x, at);
    }
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const [x, y] = [rng() * w, rng() * h];
    for (let r = 9; r > 1; r -= 2) {
      g.strokeStyle = `rgb(60 36 20 / ${0.4 * strong})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(x, y, r * 2.6, r, 0, 0, 7);
      g.stroke();
    }
  }
  for (let i = 0; i < 130; i++) {
    const [x, y] = [rng() * w, rng() * h];
    g.strokeStyle = rng() < 0.5 ? 'rgb(255 240 215 / 35%)' : 'rgb(40 24 14 / 35%)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 46, y + (rng() - 0.5) * 20);
    g.stroke();
  }
}

export function woodTexture(): CanvasTexture {
  const [c, g] = canvas(1024, 512);
  grain(g, 1024, 512, 21, 1);
  return texture(c);
}

/** The whole playing floor, x across the picture and the physics' y up it. */
export function floorTexture(): CanvasTexture {
  const k = 1000;
  const [w, h] = [TABLE.length * k, TABLE.width * k];
  const [c, g] = canvas(w, h);
  grain(g, w, h, 5, 0.55);
  // A green stain worn thin where the ball runs.
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#4f8a58';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  const worn = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w / 2);
  worn.addColorStop(0, 'rgb(205 180 120 / 20%)');
  worn.addColorStop(1, 'rgb(205 180 120 / 0%)');
  g.fillStyle = worn;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgb(240 232 205 / 82%)';
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 5;
  g.strokeRect(14, 14, w - 28, h - 28);
  g.beginPath();
  g.moveTo(w / 2, 14);
  g.lineTo(w / 2, h - 14);
  g.moveTo(w / 2 + 90, h / 2);
  g.arc(w / 2, h / 2, 90, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(w / 2, h / 2, 9, 0, 7);
  g.fill();
  const mouth = GOAL.width * k;
  for (const [x, dir] of [
    [14, 1],
    [w - 14, -1],
  ] as const) {
    g.strokeRect(Math.min(x, x + dir * 130), h / 2 - mouth, 130, mouth * 2);
    g.strokeRect(Math.min(x, x + dir * 55), h / 2 - mouth * 0.7, 55, mouth * 1.4);
    g.beginPath();
    g.arc(x + dir * 130, h / 2, 62, -Math.PI / 2, Math.PI / 2, dir < 0);
    g.stroke();
  }
  // Paint rubbed away.
  const rng = createRng(8);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgb(60 90 55 / ${0.1 + rng() * 0.35})`;
    g.fillRect(rng() * w, rng() * h, 1 + rng() * 7, 1 + rng() * 2);
  }
  return texture(c);
}

/**
 * The players' paint: old enamel, half matt, not the gloss of plastic. One material for all
 * of them; the colours are in the vertices.
 */
export function enamelMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.12 });
}
