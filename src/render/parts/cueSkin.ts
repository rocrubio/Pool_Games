import { createRng } from '../../physics/dmath';
import { BUTTS, INLAY_COLOURS, RINGS, SHAFTS, WRAPS, type CueDesign } from '../../game/cueDesign';

/** Colours of one cue, ready to paint. */
export interface CueLook {
  shaft: string;
  butt: string;
  /** Empty for a bare wooden grip. */
  wrap: string;
  rings: string;
  inlay: CueDesign['inlay'];
  inlayColour: string;
}

export const lookOf = (d: CueDesign): CueLook => ({
  shaft: SHAFTS[d.shaft],
  butt: BUTTS[d.butt],
  wrap: WRAPS[d.wrap],
  rings: RINGS[d.rings],
  inlay: d.inlay,
  inlayColour: INLAY_COLOURS[d.inlayColour],
});

export const CUE_LENGTH = 1.47;
export const SKIN_W = 2048;
export const SKIN_H = 256;

/** Parts from the tip down: where each begins in metres, and its first column in the picture. */
const PARTS = [
  ['tip', 0, 0],
  ['ferrule', 0.007, 8],
  ['shaft', 0.028, 56],
  ['joint', 0.725, 612],
  ['forearm', 0.748, 684],
  ['wrap', 1.02, 1324],
  ['sleeve', 1.28, 1640],
  ['bumper', 1.443, 1984],
  ['end', CUE_LENGTH, SKIN_W],
] as const;
type Part = (typeof PARTS)[number][0];

const column = (p: Part): number => PARTS.find(([n]) => n === p)![2];

/** Where along the picture a point `y` metres from the tip is painted, from 0 to 1. */
export function skinAt(y: number): number {
  const i = Math.max(0, PARTS.findIndex(([, from]) => from > y - 1e-9) - 1);
  const [, a, ca] = PARTS[i]!;
  const [, b, cb] = PARTS[i + 1]!;
  return (ca + ((cb - ca) * (y - a)) / (b - a)) / SKIN_W;
}

/** Half the thickness of the cue, metre by metre: slim for a third, then an even cone. */
const TAPER: readonly (readonly [number, number])[] = [
  [0, 0.0046],
  [0.0015, 0.0057],
  [0.004, 0.0062],
  [0.007, 0.00632],
  [0.028, 0.00635],
  [0.33, 0.00665],
  [0.55, 0.0086],
  [0.725, 0.0102],
  [0.748, 0.0105],
  [1.02, 0.0126],
  [1.0205, 0.0129],
  [1.2795, 0.0141],
  [1.28, 0.0139],
  [1.443, 0.0146],
  [1.4435, 0.0138],
  [1.462, 0.0134],
  [1.468, 0.0118],
  [CUE_LENGTH, 0.0085],
];
export const cueRings = TAPER;

export function cueRadius(y: number): number {
  const i = Math.max(
    1,
    TAPER.findIndex(([at]) => at >= y),
  );
  const [a, ra] = TAPER[i - 1]!;
  const [b, rb] = TAPER[i]!;
  return ra + ((rb - ra) * (y - a)) / (b - a);
}

type Pen = CanvasRenderingContext2D;

function grain(g: Pen, from: number, to: number, seed: number, dark: string, amount: number): void {
  const rng = createRng(seed);
  g.strokeStyle = dark;
  for (let i = 0; i < 90; i++) {
    const y = rng() * SKIN_H;
    const x = from + rng() * (to - from) * 0.8 - 40;
    g.globalAlpha = amount * (0.25 + rng() * 0.75);
    g.lineWidth = 0.6 + rng() * 1.8;
    g.beginPath();
    g.moveTo(Math.max(from, x), y);
    g.bezierCurveTo(x + 120, y + rng() * 5, x + 260, y - rng() * 5, Math.min(to, x + 520), y);
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** A stack of thin rings: metal, black, colour, black, metal. */
function ringStack(g: Pen, x: number, metal: string, inner: string): void {
  for (const [at, width, colour] of [
    [0, 26, '#0c0908'],
    [2, 6, metal],
    [10, 6, inner],
    [18, 6, metal],
  ] as const) {
    g.fillStyle = colour;
    g.fillRect(x + at - 13, 0, width, SKIN_H);
  }
}

/** Long spears that grow out of the grip, each edged with thin veneers. */
function points(g: Pen, base: number, dir: number, long: number, colour: string, edge: string) {
  const spear = (y: number, length: number, half: number, fill: string) => {
    g.fillStyle = fill;
    for (const o of [-SKIN_H, 0, SKIN_H]) {
      g.beginPath();
      g.moveTo(base, y + o - half);
      g.lineTo(base + dir * length, y + o);
      g.lineTo(base, y + o + half);
      g.fill();
    }
  };
  for (let i = 0; i < 4; i++) {
    const y = (i + 0.5) * 64;
    const low = i * 64;
    spear(low, long * 0.62, 25, edge);
    spear(low, long * 0.56, 20, '#100c0b');
    spear(low, long * 0.52, 17, colour);
    spear(y, long, 27, colour);
    spear(y, long * 0.93, 23, '#100c0b');
    spear(y, long * 0.89, 20, edge);
    spear(y, long * 0.83, 16, colour);
  }
}

function rhomb(g: Pen, x: number, y: number, w: number, h: number): void {
  for (const o of [-SKIN_H, 0, SKIN_H]) {
    g.beginPath();
    g.moveTo(x - w, y + o);
    g.lineTo(x, y + o - h);
    g.lineTo(x + w, y + o);
    g.lineTo(x, y + o + h);
    g.fill();
  }
}

/** Fills one stretch of the butt with the chosen pattern. */
function inlay(g: Pen, look: CueLook, a: number, b: number, up: boolean): void {
  const c = look.inlayColour;
  const [mid, w] = [(a + b) / 2, b - a];
  g.fillStyle = c;
  switch (look.inlay) {
    case 'plain':
      return;
    case 'points':
      points(g, up ? b : a, up ? -1 : 1, w * (up ? 0.86 : 0.7), c, look.rings);
      return;
    case 'bands':
      for (const k of up ? [0.12, 0.5, 0.88] : [0.25, 0.75]) {
        const x = a + w * k;
        g.fillStyle = '#0c0908';
        g.fillRect(x - 24, 0, 48, SKIN_H);
        g.fillStyle = look.rings;
        g.fillRect(x - 24, 0, 4, SKIN_H);
        g.fillRect(x + 20, 0, 4, SKIN_H);
        g.fillStyle = c;
        for (let i = 0; i < 8; i++) g.fillRect(x - 16, i * 32 + 3, 32, 26);
      }
      return;
    case 'diamonds': {
      const n = Math.round(w / 104);
      for (let i = 0; i < n; i++) {
        const x = a + ((i + 0.5) * w) / n;
        for (let k = 0; k < 4; k++) {
          const y = k * 64 + (i % 2 ? 32 : 0);
          g.fillStyle = '#0c0908';
          rhomb(g, x, y, 47, 27);
          g.fillStyle = c;
          rhomb(g, x, y, 40, 23);
          g.fillStyle = look.butt;
          rhomb(g, x, y, 17, 10);
        }
      }
      return;
    }
    case 'chevrons':
      g.lineJoin = 'miter';
      for (const k of up ? [0.13, 0.3, 0.7, 0.87] : [0.3, 0.7]) {
        for (const [shift, width, colour] of [
          [0, 15, c],
          [17, 5, look.rings],
        ] as const) {
          g.strokeStyle = colour;
          g.lineWidth = width;
          g.beginPath();
          for (let i = -1; i <= 9; i++) {
            g.lineTo(a + w * k + shift + (i % 2 ? 24 : -24), i * 32);
          }
          g.stroke();
        }
      }
      return;
    case 'waves':
      for (const [i, width, colour] of [
        [0, 12, c],
        [1, 5, look.rings],
        [2, 12, c],
      ] as const) {
        g.strokeStyle = colour;
        g.lineWidth = width;
        for (let line = 0; line < 2; line++) {
          for (const o of [-SKIN_H, 0, SKIN_H]) {
            g.beginPath();
            for (let x = a; x <= b; x += 6) {
              const y =
                line * 128 + i * 20 + 24 + Math.sin(((x - a) / w) * Math.PI * (up ? 6 : 4)) * 26;
              g.lineTo(x, y + o);
            }
            g.stroke();
          }
        }
      }
      return;
    case 'checks': {
      const n = up ? 6 : 4;
      const s = 32;
      const from = mid - (n * s) / 2;
      const blocks = up ? [from - w * 0.27, from + w * 0.27] : [from];
      for (const x of blocks) {
        g.fillStyle = '#0c0908';
        g.fillRect(x - 5, 0, n * s + 10, SKIN_H);
        g.fillStyle = look.rings;
        g.fillRect(x - 10, 0, 5, SKIN_H);
        g.fillRect(x + n * s + 5, 0, 5, SKIN_H);
        g.fillStyle = c;
        for (let i = 0; i < n; i++)
          for (let k = 0; k < 8; k++) if ((i + k) % 2) g.fillRect(x + i * s, k * s, s, s);
      }
    }
  }
}

function wrapping(g: Pen, look: CueLook, from: number, to: number): void {
  if (!look.wrap) {
    grain(g, from, to, 7, '#000', 0.3);
    return;
  }
  g.fillStyle = look.wrap;
  g.fillRect(from, 0, to - from, SKIN_H);
  const rng = createRng(8);
  // Wound thread: fine turns with light flecks.
  for (let x = from; x < to; x += 4) {
    g.fillStyle = 'rgb(0 0 0 / 38%)';
    g.fillRect(x, 0, 1.4, SKIN_H);
    g.fillStyle = 'rgb(255 255 255 / 11%)';
    g.fillRect(x + 2, 0, 1, SKIN_H);
  }
  for (let i = 0; i < 1100; i++) {
    g.fillStyle = rng() < 0.62 ? 'rgb(255 245 225 / 24%)' : 'rgb(0 0 0 / 30%)';
    g.fillRect(
      from + Math.floor((rng() * (to - from)) / 4) * 4 + 1,
      rng() * SKIN_H,
      2,
      3 + rng() * 9,
    );
  }
}

/** The whole cue unrolled: tip on the left, once round from top to bottom. */
export function paintSkin(g: Pen, look: CueLook): void {
  const [ferrule, shaft, joint, forearm, wrap, sleeve, bumper] = (
    ['ferrule', 'shaft', 'joint', 'forearm', 'wrap', 'sleeve', 'bumper'] as const
  ).map(column) as [number, number, number, number, number, number, number];
  const band = (from: number, to: number, colour: string) => {
    g.fillStyle = colour;
    g.fillRect(from, 0, to - from, SKIN_H);
  };
  g.globalAlpha = 1;
  band(0, shaft, '#efe7d3');
  band(shaft - 3, shaft, '#6d5a42');
  band(shaft, joint, look.shaft);
  grain(g, shaft, joint, 3, '#6b3d14', 0.2);
  grain(g, shaft, joint, 4, '#fff3d6', 0.14);
  // Chalk and hands leave the first few centimetres a little blue and dull.
  const used = g.createLinearGradient(shaft - 48, 0, shaft + 110, 0);
  used.addColorStop(0, 'rgb(84 122 158 / 26%)');
  used.addColorStop(1, 'rgb(84 122 158 / 0%)');
  g.fillStyle = used;
  g.fillRect(ferrule, 0, 160, SKIN_H);

  band(joint, forearm, '#120e0d');
  band(joint, joint + 7, look.rings);
  band(joint + 12, joint + 16, look.rings);
  band(joint + 24, forearm - 16, look.rings);
  band(forearm - 7, forearm, look.rings);

  band(forearm, SKIN_W, look.butt);
  grain(g, forearm, wrap, 5, '#000', 0.42);
  grain(g, forearm, wrap, 6, '#ffd9a0', 0.12);
  inlay(g, look, forearm + 14, wrap - 16, true);
  wrapping(g, look, wrap, sleeve);
  grain(g, sleeve, bumper, 9, '#000', 0.42);
  inlay(g, look, sleeve + 22, bumper - 22, false);
  ringStack(g, wrap - 6, look.rings, look.inlayColour);
  ringStack(g, sleeve + 6, look.rings, look.inlayColour);
  ringStack(g, bumper - 13, look.rings, look.inlayColour);
  band(bumper, SKIN_W, '#17120f');
}

/** Green is how rough, blue how metallic, in the same places as the colours. */
export function paintFinish(g: Pen, look: CueLook): void {
  const [ferrule, shaft, joint, forearm, wrap, sleeve, bumper] = (
    ['ferrule', 'shaft', 'joint', 'forearm', 'wrap', 'sleeve', 'bumper'] as const
  ).map(column) as [number, number, number, number, number, number, number];
  const band = (from: number, to: number, rough: number, metal = 0) => {
    g.fillStyle = `rgb(0 ${rough} ${metal})`;
    g.fillRect(from, 0, to - from, SKIN_H);
  };
  band(0, SKIN_W, 62);
  band(ferrule, shaft, 90);
  band(shaft, joint, 104);
  band(joint, forearm, 60, 215);
  if (look.wrap) band(wrap, sleeve, 225);
  for (const x of [wrap - 6, sleeve + 6, bumper - 13]) band(x - 13, x + 13, 60, 200);
  band(bumper, SKIN_W, 215);
}

const thumbs = new Map<string, string>();

let sheet: { key: string; data: Uint8ClampedArray } | undefined;
/** Pixels of the unrolled cue. The last one is kept: a list asks for several sizes in a row. */
function unrolled(design: CueDesign): Uint8ClampedArray {
  const key = JSON.stringify(design);
  if (sheet?.key !== key) {
    const c = document.createElement('canvas');
    c.width = SKIN_W;
    c.height = SKIN_H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    paintSkin(g, lookOf(design));
    sheet = { key, data: g.getImageData(0, 0, SKIN_W, SKIN_H).data };
  }
  return sheet.data;
}

/** Side view of a cue, tip on the left, as a picture for the designer. */
export function cueThumbnail(design: CueDesign, width: number, height: number): string {
  const [w, h] = [Math.max(8, Math.round(width)), Math.max(4, Math.round(height))];
  const key = JSON.stringify([design, w, h]);
  const known = thumbs.get(key);
  if (known) return known;
  const from = unrolled(design);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const pen = out.getContext('2d')!;
  const img = pen.createImageData(w, h);
  // Thicker than life when there is room, or the pattern would not be visible.
  const scale = Math.max(w / CUE_LENGTH, (h * 0.46) / 0.0146);
  const S = h > 24 ? 2 : 3;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const sum = [0, 0, 0, 0];
      for (let n = 0; n < S * S; n++) {
        const along = ((x + ((n % S) + 0.5) / S) / w) * CUE_LENGTH;
        const off = (y + (Math.floor(n / S) + 0.5) / S - h / 2) / (cueRadius(along) * scale);
        if (Math.abs(off) >= 1) continue;
        const v = Math.floor((0.5 + Math.asin(off) / (2 * Math.PI)) * SKIN_H);
        const u = Math.min(SKIN_W - 1, Math.floor(skinAt(along) * SKIN_W));
        const o = (v * SKIN_W + u) * 4;
        const light = 0.3 + 0.85 * Math.sqrt(1 - Math.min(1, (off + 0.35) ** 2 * 0.62));
        const shine = 90 * Math.exp(-(((off + 0.42) / 0.13) ** 2));
        const tip = along < 0.007;
        for (let c = 0; c < 3; c++) {
          const base = tip ? [79, 134, 184][c]! : from[o + c]!;
          sum[c]! += Math.min(255, base * light + shine);
        }
        sum[3]!++;
      }
      const hits = sum[3]!;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) img.data[o + c] = hits ? sum[c]! / hits : 0;
      img.data[o + 3] = (hits / (S * S)) * 255;
    }
  }
  pen.putImageData(img, 0, 0);
  const url = out.toDataURL();
  thumbs.set(key, url);
  return url;
}
