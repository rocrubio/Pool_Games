import {
  CanvasTexture,
  ClampToEdgeWrapping,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { createRng } from '../physics/dmath';

export const POOL_COLOURS = [
  '#f6eeda',
  '#f2b40c',
  '#1246ae',
  '#d01a16',
  '#4b1f8c',
  '#ee6410',
  '#0c7340',
  '#7d1119',
  '#121113',
];
const SNOOKER = ['#efc010', '#0c7340', '#6b3515', '#1450bd', '#ee86a6', '#101012'];
export const SNOOKER_RED = '#b80d14';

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

const TITLE = '"Abril Fatface", Georgia, serif';
const BODY = '"Figtree Variable", "Segoe UI", system-ui, sans-serif';

/** Draws now, and once more when the bundled fonts have arrived. */
function lettered(t: CanvasTexture, draw: () => void): CanvasTexture {
  draw();
  const fonts = [`40px ${TITLE}`, `800 40px ${BODY}`];
  if (fonts.every((f) => document.fonts.check(f))) return t;
  const again = (): void => {
    draw();
    t.needsUpdate = true;
  };
  void Promise.all(fonts.map((f) => document.fonts.load(f))).then(again, () => undefined);
  return t;
}

/** One ball unrolled to 2:1. The numbers sit on opposite sides of the equator. */
function paintBall(
  g: CanvasRenderingContext2D,
  W: number,
  kind: 'pool' | 'snooker',
  id: number,
  labels: boolean,
): void {
  const H = W / 2;
  /** Pixels per radian. */
  const rad = W / (2 * Math.PI);
  const disc = (x: number, r: number): void => {
    g.beginPath();
    g.arc(x, H / 2, r, 0, 7);
    g.fill();
  };
  const colour = ballColour(kind, id);
  const striped = kind === 'pool' && id > 8;
  g.fillStyle = striped ? POOL_COLOURS[0]! : colour;
  g.fillRect(0, 0, W, H);
  if (striped) {
    // A band 57% of the diameter wide.
    const half = Math.asin(0.57) * rad;
    g.fillStyle = colour;
    g.fillRect(0, H / 2 - half, W, 2 * half);
  }
  if (id === 0) {
    const r = 0.092 * rad;
    g.fillStyle = '#b81d1a';
    for (let i = 0; i <= 4; i++) disc((i * W) / 4, r);
    g.fillRect(0, 0, W, r);
    g.fillRect(0, H - r, W, r);
    return;
  }
  if (kind === 'snooker' && !labels) return;
  // Snooker balls show what they are worth.
  const text = String(kind === 'pool' ? id : Math.max(1, id - 14));
  const wide = text.length > 1;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (const x of [W / 4, (3 * W) / 4]) {
    g.fillStyle = '#f7f1e3';
    disc(x, 0.36 * rad);
    g.fillStyle = '#131011';
    g.save();
    g.translate(x, H / 2);
    g.scale(wide ? 0.8 : 0.92, 1);
    g.font = `800 ${0.47 * rad}px ${BODY}`;
    g.fillText(text, 0, 0.165 * rad);
    if (text === '6' || text === '9') g.fillRect(-0.12 * rad, 0.205 * rad, 0.24 * rad, 0.034 * rad);
    g.restore();
  }
}

export function ballTexture(kind: 'pool' | 'snooker', id: number, labels = false): CanvasTexture {
  const plain = kind === 'snooker' && !labels && id > 0;
  return shared(`ball-${kind}-${id}-${labels}`, () => {
    const W = plain ? 8 : 1024;
    const [c, g] = canvas(W, W / 2);
    const t = tiled(c, 1, 1);
    return lettered(t, () => paintBall(g, W, kind, id, labels));
  });
}

/** Every ball of a game on one sheet, 4 across and 8 down, for tables that nobody plays on. */
export const ballSheet = (kind: 'pool' | 'snooker'): CanvasTexture =>
  shared(`balls-${kind}`, () => {
    const [c, g] = canvas(1024, 1024);
    const t = tiled(c, 1, 1);
    return lettered(t, () => {
      for (let id = 0; id < (kind === 'pool' ? 16 : 22); id++) {
        g.save();
        g.translate((id % 4) * 256, Math.floor(id / 4) * 128);
        g.beginPath();
        g.rect(0, 0, 256, 128);
        g.clip();
        paintBall(g, 256, kind, id, false);
        g.restore();
      }
    });
  });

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

/** Smooth random values from 0 to 1 that repeat after `px` by `py` cells. */
function noise(px: number, py: number, seed: number): (x: number, y: number) => number {
  const rng = createRng(seed);
  const v = Float32Array.from({ length: px * py }, () => rng());
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const [fx, fy] = [x - x0, y - y0];
    const u = fx * fx * (3 - 2 * fx);
    const w = fy * fy * (3 - 2 * fy);
    const [ax, bx] = [((x0 % px) + px) % px, (((x0 + 1) % px) + px) % px];
    const ay = (((y0 % py) + py) % py) * px;
    const by = ((((y0 + 1) % py) + py) % py) * px;
    const top = v[ay + ax]! + (v[ay + bx]! - v[ay + ax]!) * u;
    const low = v[by + ax]! + (v[by + bx]! - v[by + ax]!) * u;
    return top + (low - top) * w;
  };
}

/** Fine worsted wool with a brushed nap, about 20 cm square. */
export const clothTexture = (): CanvasTexture =>
  shared('cloth', () => {
    const nap = noise(32, 256, 14);
    const [c, g] = grey(
      512,
      (x, y, r) =>
        226 +
        ((x + y) % 4 < 2 ? 4 : -4) +
        ((x - y + 512) % 6 < 3 ? 2 : -2) +
        (nap(x / 16, y / 2) - 0.5) * 10 +
        (r - 0.5) * 20,
      11,
    );
    const rng = createRng(12);
    g.lineWidth = 1;
    for (let i = 0; i < 2200; i++) {
      const [x, y] = [rng() * 512, rng() * 512];
      g.strokeStyle = rng() < 0.5 ? 'rgb(255 255 255 / 7%)' : 'rgb(0 0 0 / 5%)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 6 + rng() * 12, y + (rng() - 0.5) * 4);
      g.stroke();
    }
    return tiled(c, 5, 5);
  });

/** How much brighter than stored a value of `clothShade` is meant to be. */
export const SHADE_SCALE = 1.25;

export interface ShadePlan {
  key: string;
  /** Half the size of the picture and of the playing surface, in metres. */
  size: readonly [number, number];
  play: readonly [number, number];
  /** Where the cue ball is struck from and where the rack stands, along the table. */
  head: number;
  foot: number;
  /** Balls that stand still, for tables nobody plays on. */
  balls?: readonly { x: number; y: number; r: number }[];
}

/** Light and shade over the whole bed: dark by the cushions, worn where most shots pass. */
export const clothShade = (plan: ShadePlan): CanvasTexture =>
  shared(`shade-${plan.key}`, () => {
    const [W, H] = [1024, 512];
    const [c, g] = canvas(W, H);
    const img = g.createImageData(W, H);
    const px = new Uint32Array(img.data.buffer);
    const rng = createRng(41);
    const cloud = noise(16, 8, 42);
    const streak = noise(12, 128, 43);
    const [sx, sy] = plan.size;
    const [px0, py0] = plan.play;
    for (let j = 0; j < H; j++) {
      const y = sy - ((j + 0.5) / H) * 2 * sy;
      const wearY = Math.exp(-((y / 0.05) ** 2)) * 0.035 + Math.exp(-((y / 0.2) ** 2)) * 0.03;
      for (let i = 0; i < W; i++) {
        const x = ((i + 0.5) / W) * 2 * sx - sx;
        const d = Math.min(px0 - Math.abs(x), py0 - Math.abs(y));
        // Hidden under the cushion; the far corner stays plain for everything that is not the bed.
        let v = d > -0.03 ? 0.26 : 1;
        if (d > -0.001) {
          const e = Math.max(0, d);
          v = 1 - 0.5 * Math.exp(-e / 0.01) - 0.2 * Math.exp(-e / 0.07);
          v += (cloud(i / 64, j / 64) - 0.5) * 0.05 + (streak(i / 86, j / 4) - 0.5) * 0.035;
          if (x > plan.head && x < plan.foot) v += wearY;
          v += 0.07 * Math.exp(-(((x - plan.foot) / 0.05) ** 2 + (y / 0.045) ** 2));
        }
        const s = Math.min(255, Math.max(0, (v / SHADE_SCALE) * 255 + rng() - 0.5)) & 255;
        px[j * W + i] = 0xff000000 | (s << 16) | (s << 8) | s;
      }
    }
    g.putImageData(img, 0, 0);
    const at = (x: number, y: number) =>
      [((x + sx) / 2 / sx) * W, ((sy - y) / 2 / sy) * H] as const;
    // Chalk that fell off the tip, mostly where people break from.
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 18; i++) {
      const near = i < 10;
      spots.push([
        near ? plan.head + (rng() - 0.5) * 0.5 : (rng() - 0.5) * 1.8 * px0,
        (rng() - 0.5) * (near ? 0.7 : 1.7 * py0),
        0.002 + rng() * 0.007,
      ]);
    }
    for (const [x, y, r] of spots) {
      const [u, w] = at(x, y);
      const k = (r / sx / 2) * W * 1.6;
      const fade = g.createRadialGradient(u, w, 0, u, w, k);
      fade.addColorStop(0, 'rgb(225 240 255 / 24%)');
      fade.addColorStop(1, 'rgb(225 240 255 / 0%)');
      g.fillStyle = fade;
      g.fillRect(u - k, w - k, 2 * k, 2 * k);
    }
    for (const b of plan.balls ?? []) {
      const [u, w] = at(b.x, b.y);
      const k = ((b.r * 1.9) / sx / 2) * W;
      const fade = g.createRadialGradient(u, w, 0, u, w, k);
      fade.addColorStop(0.2, 'rgb(0 0 0 / 80%)');
      fade.addColorStop(1, 'rgb(0 0 0 / 0%)');
      g.fillStyle = fade;
      g.fillRect(u - k, w - k, 2 * k, 2 * k);
    }
    const t = tiled(c, 1, 1, false);
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    return t;
  });

/** Oiled walnut with the grain along x: long streaks, arches and open pores. One metre by half. */
export const railTexture = (): CanvasTexture =>
  shared('rail', () => {
    const [W, H] = [1024, 512];
    const [c, g] = canvas(W, H);
    const img = g.createImageData(W, H);
    const px = new Uint32Array(img.data.buffer);
    const rng = createRng(61);
    const bend = noise(4, 5, 62);
    const wave = noise(8, 16, 63);
    const streak = noise(6, 96, 64);
    const fibre = noise(24, 512, 65);
    const dark = [38, 15, 7];
    const pale = [122, 62, 33];
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const warp = bend(i / 256, (j * 5) / H) * 3.4 + wave(i / 128, j / 32) * 0.35;
        // Growth rings: a slow rise and a sharp dark line.
        const ring = ((j / H) * 14 + warp) % 1;
        const line = ring > 0.8 ? 1 - Math.abs(ring - 0.9) * 10 : 0;
        const v =
          0.34 +
          0.4 * streak((i * 6) / W, (j * 96) / H) +
          0.16 * ring -
          0.3 * line +
          0.36 * (fibre((i * 24) / W, j) - 0.5) +
          0.04 * (rng() - 0.5);
        const k = Math.min(1, Math.max(0, v));
        const [r, gr, b] = dark.map((d, n) => d + (pale[n]! - d) * k);
        px[j * W + i] = 0xff000000 | (b! << 16) | (gr! << 8) | r!;
      }
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = '#120502';
    g.lineWidth = 1;
    for (let i = 0; i < 2600; i++) {
      const [x, y] = [rng() * W, rng() * H];
      g.globalAlpha = 0.12 + rng() * 0.3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 4 + rng() * 16, y + (rng() - 0.5));
      g.stroke();
    }
    return tiled(c, 1, 2);
  });

/** Knotted string for the snooker pockets, see-through between the strands. */
export const netTexture = (): CanvasTexture =>
  shared('net', () => {
    const [c, g] = canvas(128, 128);
    g.strokeStyle = '#d9c9a4';
    g.fillStyle = '#efe2c2';
    g.lineWidth = 11;
    for (const s of [-1, 1]) {
      for (const o of [-128, 0, 128]) {
        g.beginPath();
        g.moveTo(o, s > 0 ? 0 : 128);
        g.lineTo(o + 128, s > 0 ? 128 : 0);
        g.stroke();
      }
    }
    for (const [x, y] of [
      [64, 64],
      [0, 0],
      [128, 0],
      [0, 128],
      [128, 128],
    ] as const) {
      g.beginPath();
      g.arc(x, y, 12, 0, 7);
      g.fill();
    }
    return tiled(c, 12, 5);
  });

/** Engraved brass plate on the head rail. */
export const plateTexture = (): CanvasTexture =>
  shared('plate', () => {
    const [W, H] = [768, 144];
    const [c, g] = canvas(W, H);
    const t = tiled(c, 1, 1);
    return lettered(t, () => {
      const rng = createRng(71);
      const shine = g.createLinearGradient(0, 0, W, H);
      shine.addColorStop(0, '#b98743');
      shine.addColorStop(0.45, '#f0ce8a');
      shine.addColorStop(1, '#a87636');
      g.fillStyle = shine;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = rng() < 0.5 ? 'rgb(255 240 200 / 10%)' : 'rgb(60 30 0 / 10%)';
        g.fillRect(0, rng() * H, W, 1);
      }
      g.strokeStyle = 'rgb(58 30 8 / 75%)';
      g.lineWidth = 4;
      g.strokeRect(12, 12, W - 24, H - 24);
      g.fillStyle = '#5b3a16';
      for (const x of [40, W - 40]) {
        g.beginPath();
        g.arc(x, H / 2, 10, 0, 7);
        g.fill();
      }
      g.font = `92px ${TITLE}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgb(255 236 190 / 80%)';
      g.fillText('Last Frame', W / 2, H / 2 + 7);
      g.fillStyle = '#2c1405';
      g.fillText('Last Frame', W / 2, H / 2 + 4);
    });
  });

/** Blue dust around the chalk on the rail. */
export const dustTexture = (): CanvasTexture =>
  shared('dust', () => {
    const [c, g] = canvas(128, 128);
    const rng = createRng(73);
    for (let i = 0; i < 420; i++) {
      const a = rng() * 7;
      const d = rng() ** 1.6 * 60;
      g.fillStyle = `rgb(120 175 225 / ${8 + rng() * 24}%)`;
      g.beginPath();
      g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d * 0.7, 0.6 + rng() * 2.2, 0, 7);
      g.fill();
    }
    return tiled(c, 1, 1);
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
    const [c, g] = canvas(128, 128);
    const fade = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    fade.addColorStop(0, 'rgb(0 0 0 / 92%)');
    fade.addColorStop(0.2, 'rgb(0 0 0 / 80%)');
    fade.addColorStop(0.42, 'rgb(0 0 0 / 42%)');
    fade.addColorStop(0.7, 'rgb(0 0 0 / 14%)');
    fade.addColorStop(1, 'rgb(0 0 0 / 0%)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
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

/** The scoreboard on the wall: a walnut board with cream lettering. */
export class BoardTexture {
  readonly texture: CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private shown = '';
  private last: Board = { title: 'Last Frame', rows: [] };

  constructor() {
    const [c, g] = canvas(1024, 598);
    this.g = g;
    this.texture = lettered(texture(c), () => this.paint(this.last));
  }

  draw(b: Board): void {
    const key = JSON.stringify(b);
    if (key === this.shown) return;
    this.shown = key;
    this.last = b;
    this.paint(b);
    this.texture.needsUpdate = true;
  }

  private paint(b: Board): void {
    const { g } = this;
    const [W, H] = [1024, 598];
    this.panel(0, 0, W, H, '#4a2412', 3);
    this.panel(30, 30, W - 60, H - 60, '#2a120a', 9);
    g.strokeStyle = '#c9974e';
    g.lineWidth = 4;
    g.strokeRect(30, 30, W - 60, H - 60);
    g.lineWidth = 1.5;
    g.strokeRect(42, 42, W - 84, H - 84);
    g.textBaseline = 'middle';
    this.write(b.title, W / 2, 100, 74, 'center', '#ffcf86', 820);
    g.fillStyle = '#c9974e';
    g.fillRect(90, 154, W - 180, 2);
    diamondFill(g, W / 2, 155, 9);
    const step = Math.min(136, 380 / Math.max(1, b.rows.length));
    b.rows.forEach((r, i) => {
      const y = 176 + step * (i + 0.5);
      const h = step * 0.82;
      this.panel(70, y - h / 2, W - 340, h, r.turn ? '#5a2018' : '#35180d', 20 + i);
      this.panel(W - 256, y - h / 2, 186, h, '#170807', 30 + i);
      g.lineWidth = 2;
      g.strokeStyle = r.turn ? '#ffcf86' : 'rgb(201 151 78 / 45%)';
      g.strokeRect(70, y - h / 2, W - 340, h);
      g.strokeRect(W - 256, y - h / 2, 186, h);
      if (r.turn) {
        g.fillStyle = '#ffcf86';
        diamondFill(g, 104, y, 11);
      }
      const colour = r.turn ? '#fff3dc' : '#ffe9c7';
      this.write(r.name, 132, y + 3, Math.min(58, step * 0.5), 'left', colour, W - 440);
      this.write(r.score, W - 163, y + 3, Math.min(78, step * 0.62), 'center', '#ffe9c7', 160);
    });
  }

  private write(
    text: string,
    x: number,
    y: number,
    size: number,
    align: CanvasTextAlign,
    colour: string,
    room: number,
  ): void {
    const { g } = this;
    g.font = `${size}px ${TITLE}`;
    g.textAlign = align;
    g.fillStyle = 'rgb(0 0 0 / 60%)';
    g.fillText(text, x + 2, y + 3, room);
    g.fillStyle = colour;
    g.fillText(text, x, y, room);
  }

  private panel(x: number, y: number, w: number, h: number, colour: string, seed: number): void {
    const { g } = this;
    const rng = createRng(seed);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
    for (let i = 0; i < h * 0.9; i++) {
      const at = y + rng() * h;
      const bend = (rng() - 0.5) * 14;
      g.strokeStyle = rng() < 0.6 ? 'rgb(0 0 0 / 16%)' : 'rgb(255 190 120 / 6%)';
      g.lineWidth = 0.6 + rng() * 1.8;
      g.beginPath();
      g.moveTo(x, at);
      g.bezierCurveTo(x + w * 0.3, at + bend, x + w * 0.7, at - bend, x + w, at);
      g.stroke();
    }
    g.restore();
  }
}

function diamondFill(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.fill();
}

export function neonTexture(text: string, colour: string): CanvasTexture {
  const [c, g] = canvas(1024, 256);
  return lettered(texture(c), () => {
    g.clearRect(0, 0, 1024, 256);
    g.font = `150px ${TITLE}`;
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
  });
}
