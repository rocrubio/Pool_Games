import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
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
export function ballTexture(kind: 'pool' | 'snooker', id: number, labels = false): CanvasTexture {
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
  } else if (kind === 'pool' || labels) {
    // Snooker balls show what they are worth.
    const text = String(kind === 'pool' ? id : Math.max(1, id - 14));
    for (const x of [128, 384]) {
      g.fillStyle = POOL_COLOURS[0]!;
      g.beginPath();
      g.arc(x, 128, 36, 0, 7);
      g.fill();
      g.fillStyle = '#141414';
      g.font = `700 ${text.length > 1 ? 40 : 46}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x, 131);
      if (text === '6' || text === '9') g.fillRect(x - 12, 151, 24, 4);
    }
  }
  return texture(c);
}

/** Large textures are shared by every table and made only once. */
const made = new Map<string, CanvasTexture>();
function shared(key: string, make: () => CanvasTexture): CanvasTexture {
  let t = made.get(key);
  if (!t) made.set(key, (t = make()));
  return t;
}
function tiled(c: HTMLCanvasElement, x: number, y: number, colour = true): CanvasTexture {
  const t = texture(c);
  if (!colour) t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(x, y);
  t.userData.shared = true;
  return t;
}

/** Fills a square with grey values from 0 to 255. */
function grey(size: number, f: (x: number, y: number, r: number) => number, seed: number) {
  const [c, g] = canvas(size, size);
  const img = g.createImageData(size, size);
  const px = new Uint32Array(img.data.buffer);
  const rng = createRng(seed);
  for (let i = 0; i < px.length; i++) {
    const v = f(i % size, Math.floor(i / size), rng()) & 255;
    px[i] = 0xff000000 | (v << 16) | (v << 8) | v;
  }
  g.putImageData(img, 0, 0);
  return [c, g] as const;
}

/** Woven wool with a brushed nap. */
export const clothTexture = (): CanvasTexture =>
  shared('cloth', () => {
    const [c, g] = grey(
      512,
      (x, y, r) => 222 + ((x + y) % 4 < 2 ? 5 : -5) + ((x - y + 512) % 6 < 3 ? 3 : -3) + r * 26,
      11,
    );
    const rng = createRng(12);
    g.lineWidth = 1;
    for (let i = 0; i < 2600; i++) {
      const [x, y] = [rng() * 512, rng() * 512];
      g.strokeStyle = rng() < 0.5 ? 'rgb(255 255 255 / 9%)' : 'rgb(0 0 0 / 9%)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 5 + rng() * 9, y + (rng() - 0.5) * 5);
      g.stroke();
    }
    return tiled(c, 7, 7);
  });

export const clothBump = (): CanvasTexture =>
  shared('cloth-bump', () => {
    const [c] = grey(
      256,
      (x, y, r) => 128 + ((x + y) % 4 < 2 ? 30 : -30) + ((x - y + 256) % 4 < 2 ? 20 : -20) + r * 50,
      13,
    );
    return tiled(c, 16, 16, false);
  });

/** Grain along x. `planks` cuts the square into floor boards. */
export const woodTexture = (
  base: string,
  dark: string,
  seed: number,
  repeat: [number, number],
  planks = 0,
): CanvasTexture =>
  shared(`wood-${seed}`, () => {
    const S = 1024;
    const [c, g] = canvas(S, S);
    const rng = createRng(seed);
    const row = planks ? S / planks : S;
    for (let k = 0; k < (planks || 1); k++) {
      const top = k * row;
      g.save();
      g.beginPath();
      g.rect(0, top, S, row);
      g.clip();
      g.globalAlpha = 1;
      g.fillStyle = base;
      g.fillRect(0, top, S, row);
      g.fillStyle = rng() < 0.5 ? '#000' : '#fff';
      g.globalAlpha = planks ? rng() * 0.09 : 0;
      g.fillRect(0, top, S, row);
      g.strokeStyle = dark;
      const lines = planks ? 26 : 300;
      for (let i = 0; i < lines; i++) {
        const y = top + rng() * row;
        const amp = 2 + rng() * 9;
        const [a, b] = [rng() * 7, rng() * 7];
        g.globalAlpha = 0.05 + rng() * 0.2;
        g.lineWidth = 0.6 + rng() * 2.6;
        g.beginPath();
        for (let x = 0; x <= S; x += 16) {
          const u = (x / S) * Math.PI * 2;
          g.lineTo(x, y + Math.sin(u + a) * amp + Math.sin(3 * u + b) * amp * 0.25);
        }
        g.stroke();
      }
      // Short dark pores make it read as wood up close.
      g.globalAlpha = 0.16;
      g.lineWidth = 1;
      for (let i = 0; i < (planks ? 60 : 900); i++) {
        const [x, y] = [rng() * S, top + rng() * row];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 6 + rng() * 16, y);
        g.stroke();
      }
      if (planks) {
        g.globalAlpha = 0.85;
        g.fillStyle = '#050201';
        g.fillRect(0, top, S, 2.5);
        g.fillRect(rng() * S, top, 2.5, row);
      }
      g.restore();
    }
    return tiled(c, ...repeat);
  });

/** Dark striped wallpaper with a small repeated figure. */
export const wallTexture = (): CanvasTexture =>
  shared('wall', () => {
    const [c, g] = canvas(256, 256);
    g.fillStyle = '#4c1f1f';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#431919';
    for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 32, 256);
    g.strokeStyle = '#7a4631';
    g.globalAlpha = 0.5;
    g.lineWidth = 2;
    for (const [x, y] of [
      [16, 64],
      [80, 192],
      [144, 64],
      [208, 192],
    ] as const) {
      g.beginPath();
      g.moveTo(x, y - 22);
      g.quadraticCurveTo(x + 13, y, x, y + 22);
      g.quadraticCurveTo(x - 13, y, x, y - 22);
      g.moveTo(x - 9, y + 25);
      g.quadraticCurveTo(x, y + 12, x + 9, y + 25);
      g.stroke();
    }
    return tiled(c, 12, 3);
  });

export const rugTexture = (): CanvasTexture =>
  shared('rug', () => {
    const [c, g] = canvas(1024, 700);
    g.fillStyle = '#3b1013';
    g.fillRect(0, 0, 1024, 700);
    const frame = (inset: number, width: number, colour: string): void => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.strokeRect(inset, inset, 1024 - 2 * inset, 700 - 2 * inset);
    };
    frame(16, 14, '#14202b');
    frame(38, 5, '#9a7a46');
    frame(78, 40, '#2a0b0e');
    frame(112, 4, '#9a7a46');
    g.lineWidth = 3;
    for (let x = 58; x < 1000; x += 41) for (const y of [78, 622]) diamond(g, x, y, 13, '#9a7a46');
    for (let y = 119; y < 600; y += 41) for (const x of [78, 946]) diamond(g, x, y, 13, '#9a7a46');
    for (let x = 180; x < 900; x += 84)
      for (let y = 180; y < 560; y += 84) diamond(g, x, y, 22, '#5d2a24');
    const img = g.getImageData(0, 0, 1024, 700);
    const rng = createRng(31);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rng() - 0.5) * 26;
      for (let k = 0; k < 3; k++) img.data[i + k]! += n;
    }
    g.putImageData(img, 0, 0);
    return tiled(c, 1, 1);
  });

function diamond(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  colour: string,
): void {
  g.strokeStyle = colour;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
  g.stroke();
}

/** Abstract prints for the walls: balls, lines and a triangle. */
export const pictureTexture = (n: number): CanvasTexture =>
  shared(`picture-${n}`, () => {
    const [c, g] = canvas(256, 192);
    const rng = createRng(50 + n);
    g.fillStyle = ['#d9cba8', '#1e2f3a', '#6b2a22', '#26352b'][n % 4]!;
    g.fillRect(0, 0, 256, 192);
    g.strokeStyle = 'rgb(255 244 220 / 45%)';
    g.lineWidth = 2;
    let [x, y] = [20 + rng() * 60, 150];
    for (let i = 0; i < 5; i++) {
      const [a, b] = [20 + rng() * 216, 20 + rng() * 152];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(a, b);
      g.stroke();
      g.fillStyle = POOL_COLOURS[Math.floor(rng() * 9)]!;
      g.beginPath();
      g.arc(a, b, 12 + rng() * 16, 0, 7);
      g.fill();
      [x, y] = [a, b];
    }
    return tiled(c, 1, 1);
  });

/** Soft dark spot under each ball. */
export const contactTexture = (): CanvasTexture =>
  shared('contact', () => {
    const [c, g] = canvas(64, 64);
    const fade = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    fade.addColorStop(0, 'rgb(0 0 0 / 75%)');
    fade.addColorStop(0.45, 'rgb(0 0 0 / 38%)');
    fade.addColorStop(1, 'rgb(0 0 0 / 0%)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    return tiled(c, 1, 1);
  });

/** Bright at the lamp, gone at the table. */
export const beamTexture = (): CanvasTexture =>
  shared('beam', () => {
    const [c, g] = canvas(4, 128);
    const fade = g.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, 'rgb(255 226 178 / 100%)');
    fade.addColorStop(1, 'rgb(255 226 178 / 0%)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 128);
    return tiled(c, 1, 1);
  });

export interface Board {
  title: string;
  rows: { name: string; score: string; turn: boolean }[];
}

/** The scoreboard on the wall. */
export class BoardTexture {
  readonly texture: CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private shown = '';

  constructor() {
    const [c, g] = canvas(768, 448);
    this.g = g;
    this.texture = texture(c);
    this.draw({ title: 'Last Frame', rows: [] });
  }

  draw(b: Board): void {
    const key = JSON.stringify(b);
    if (key === this.shown) return;
    this.shown = key;
    const { g } = this;
    g.fillStyle = '#11231c';
    g.fillRect(0, 0, 768, 448);
    g.strokeStyle = '#b08a4a';
    g.lineWidth = 5;
    g.strokeRect(14, 14, 740, 420);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = '#d9b36a';
    g.font = 'italic 600 54px Georgia, serif';
    g.fillText(b.title, 384, 66, 700);
    const step = Math.min(110, 330 / Math.max(1, b.rows.length));
    b.rows.forEach((r, i) => {
      const y = 116 + step * (i + 0.5);
      g.fillStyle = r.turn ? '#ffc46b' : '#efe6d2';
      g.textAlign = 'left';
      g.font = `600 ${Math.min(48, step * 0.5)}px 'Segoe UI', system-ui, sans-serif`;
      g.fillText((r.turn ? '▸ ' : '   ') + r.name, 40, y, 500);
      g.textAlign = 'right';
      g.font = `700 ${Math.min(70, step * 0.7)}px Georgia, serif`;
      g.fillText(r.score, 724, y, 170);
    });
    this.texture.needsUpdate = true;
  }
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
