import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { createRng } from '../physics/dmath';

export const POOL_COLOURS = [
  '#f4efe2',
  '#e8b51e',
  '#1d4fa8',
  '#c9281f',
  '#4d2a80',
  '#e06a1a',
  '#16703e',
  '#7a1c22',
  '#151515',
];
const SNOOKER = ['#e6c21c', '#1a7a45', '#6e3f1e', '#1f58b5', '#e58aa5', '#141414'];
export const SNOOKER_RED = '#b3161b';

export function ballColour(kind: 'pool' | 'snooker', id: number): string {
  if (id === 0) return POOL_COLOURS[0]!;
  if (kind === 'pool') return POOL_COLOURS[id > 8 ? id - 8 : id]!;
  return id <= 15 ? SNOOKER_RED : SNOOKER[id - 16]!;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Wrapped around the sphere: the numbers sit on opposite sides of the equator. */
export function ballTexture(kind: 'pool' | 'snooker', id: number): CanvasTexture {
  const [c, g] = canvas(512, 256);
  const colour = ballColour(kind, id);
  g.fillStyle = id > 8 && kind === 'pool' ? POOL_COLOURS[0]! : colour;
  g.fillRect(0, 0, 512, 256);
  if (kind === 'pool' && id > 8) {
    g.fillStyle = colour;
    g.fillRect(0, 64, 512, 128);
  }
  if (id === 0) {
    g.fillStyle = '#b3261e';
    for (const x of [0, 128, 256, 384, 512]) {
      g.beginPath();
      g.arc(x, 128, 6, 0, 7);
      g.fill();
    }
  } else if (kind === 'pool') {
    for (const x of [128, 384]) {
      g.fillStyle = POOL_COLOURS[0]!;
      g.beginPath();
      g.arc(x, 128, 36, 0, 7);
      g.fill();
      g.fillStyle = '#141414';
      g.font = `700 ${id > 9 ? 40 : 46}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(id), x, 131);
      if (id === 6 || id === 9) g.fillRect(x - 12, 151, 24, 4);
    }
  }
  return texture(c);
}

export function clothTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  const img = g.createImageData(256, 256);
  const rng = createRng(11);
  for (let i = 0; i < img.data.length; i += 4) {
    const px = (i / 4) % 256;
    const py = Math.floor(i / 1024);
    const weave = (px + py) % 4 < 2 ? 6 : -6;
    const v = 226 + weave + (rng() - 0.5) * 34;
    img.data.set([v, v, v, 255], i);
  }
  g.putImageData(img, 0, 0);
  const t = texture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(9, 9);
  return t;
}

export function woodTexture(base: string, dark: string, seed: number): CanvasTexture {
  const [c, g] = canvas(512, 512);
  const rng = createRng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = dark;
  for (let i = 0; i < 170; i++) {
    const y = rng() * 512;
    const amp = 2 + rng() * 7;
    const phase = rng() * 7;
    g.globalAlpha = 0.05 + rng() * 0.22;
    g.lineWidth = 0.5 + rng() * 2.5;
    g.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      g.lineTo(x, y + Math.sin((x / 512) * Math.PI * 2 + phase) * amp);
    }
    g.stroke();
  }
  const t = texture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export function neonTexture(text: string, colour: string): CanvasTexture {
  const [c, g] = canvas(1024, 256);
  g.font = 'italic 600 150px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = colour;
  for (const [blur, width, stroke] of [
    [50, 7, colour],
    [22, 6, colour],
    [6, 3, '#fff1e4'],
  ] as const) {
    g.shadowBlur = blur;
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.strokeText(text, 512, 130);
  }
  return texture(c);
}
