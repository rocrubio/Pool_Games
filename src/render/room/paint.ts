import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  type Texture,
} from 'three';
import { createRng } from '../../physics/dmath';

/** Work that hands back control now and then. */
export type Slices<T> = Generator<void, T, void>;

const N = 256;
/** Smooth noise that repeats after 256 steps, in several sizes added up. */
const noise = ((): ((x: number, y: number) => number) => {
  let table: Float32Array | undefined;
  const make = (): Float32Array => {
    const rng = createRng(4);
    const t = new Float32Array(N * N);
    const raw = Array.from({ length: N * N }, () => rng());
    let total = 0;
    for (const [cells, weight] of [
      [8, 0.42],
      [16, 0.27],
      [32, 0.17],
      [64, 0.09],
      [128, 0.05],
    ] as const) {
      const size = N / cells;
      total += weight;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const [gx, gy] = [Math.floor(x / size), Math.floor(y / size)];
          const fx = (x / size - gx) ** 2 * (3 - 2 * (x / size - gx));
          const fy = (y / size - gy) ** 2 * (3 - 2 * (y / size - gy));
          const at = (i: number, j: number) => raw[((gy + j) % cells) * N + ((gx + i) % cells)]!;
          const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
          const low = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
          t[y * N + x]! += (top + (low - top) * fy) * weight;
        }
      }
    }
    for (let i = 0; i < t.length; i++) t[i]! /= total;
    return t;
  };
  return (x, y) => {
    table ??= make();
    return table[((y | 0) & 255) * N + ((x | 0) & 255)]!;
  };
})();

/** The same without steps, for patterns that are stretched. */
const fluid = (x: number, y: number): number => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const top = noise(i, j) + (noise(i + 1, j) - noise(i, j)) * u;
  const low = noise(i, j + 1) + (noise(i + 1, j + 1) - noise(i, j + 1)) * u;
  return top + (low - top) * v;
};
export { noise };

function pixels(data: Uint8Array, w: number, h: number, colour: boolean): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Size in metres of one repeat of the glazed tiles. */
export const TILE = { w: 0.6, h: 0.9 } as const;

export const BRICK_TILE = { w: 2.4, h: 3.12 } as const;

/** Old hand-made bricks: colour, and the way every point faces. */
export function* paintBricks(): Slices<{ map: Texture; relief: Texture }> {
  const [W, H] = [1024, 1344];
  const [cols, rows] = [10, 42];
  const [bw, bh] = [W / cols, H / rows];
  const map = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);
  const height = new Float32Array(W * H);
  const rng = createRng(9);
  const bricks = Array.from({ length: rows * cols }, () => {
    const burnt = rng();
    const base =
      burnt < 0.12
        ? [74, 40, 36]
        : burnt < 0.24
          ? [158, 98, 74]
          : burnt < 0.3
            ? [150, 118, 96]
            : [136, 72, 56];
    const k = 0.74 + rng() * 0.42;
    return {
      c: base.map((v) => v * k * (0.94 + rng() * 0.12)),
      dx: (rng() - 0.5) * 3,
      dy: (rng() - 0.5) * 2.4,
      tiltX: (rng() - 0.5) * 0.05,
      tiltY: (rng() - 0.5) * 0.07,
      out: rng() * 0.8,
      worn: rng(),
    };
  });
  for (let y = 0; y < H; y++) {
    if (y % 96 === 95) yield;
    const row = Math.floor(y / bh);
    const offset = row % 2 ? bw / 2 : 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const u = (x + offset) % W;
      const b = bricks[row * cols + Math.floor(u / bw)]!;
      const rough = noise(x * 1.5, y * 1.5 + row * 31);
      const fine = noise(x * 5 + 90, y * 5);
      const px = (u % bw) - bw / 2 + b.dx;
      const py = (y % bh) - bh / 2 + b.dy;
      // Distance inside the brick's edge, nibbled by the noise.
      const inX = bw / 2 - 5.2 - Math.abs(px);
      const inY = bh / 2 - 4.2 - Math.abs(py);
      const inside =
        Math.min(inX, inY, (inX + inY) * 0.55) + (rough - 0.5) * 7 + (fine - 0.5) * 2.5;
      const k = Math.min(1, Math.max(0, inside / 5));
      const pit = fine > 0.66 ? (fine - 0.66) * 9 : 0;
      height[i] =
        k * (3.4 + b.out + px * b.tiltX + py * b.tiltY) +
        rough * 2.2 * (0.5 + k) +
        fine * 0.9 -
        pit * k;
      const mortar = 88 + fine * 40 + rough * 34;
      const face = 0.72 + rough * 0.5 + (fine - 0.5) * 0.3 - pit * 0.12;
      const lime = Math.max(0, noise(x * 0.7 + 40, y * 0.7) - 0.6) * b.worn * 260;
      const shade = 0.55 + 0.45 * Math.min(1, Math.max(0, (inside + 4) / 7));
      for (let c = 0; c < 3; c++) {
        const m = mortar * [0.94, 0.8, 0.7][c]!;
        const f = b.c[c]! * face + lime * [0.8, 0.7, 0.62][c]!;
        map[i * 4 + c] = Math.min(255, (m + (f - m) * k) * shade);
      }
      map[i * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < H; y++) {
    if (y % 200 === 199) yield;
    const [up, down] = [((y + 1) % H) * W, ((y + H - 1) % H) * W];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = (height[y * W + ((x + 1) % W)]! - height[y * W + ((x + W - 1) % W)]!) * 0.25;
      const gy = (height[up + x]! - height[down + x]!) * 0.25;
      const l = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      bump[i * 4] = 127.5 - gx * l * 127.5;
      bump[i * 4 + 1] = 127.5 - gy * l * 127.5;
      bump[i * 4 + 2] = 127.5 + l * 127.5;
      bump[i * 4 + 3] = 255;
    }
  }
  return { map: pixels(map, W, H, true), relief: pixels(bump, W, H, false) };
}

export const BOARD_TILE = { w: 3.6, h: 1.8 } as const;

/** Old oak boards along x: worn, stained, nailed down. */
export function* paintBoards(): Slices<Texture> {
  const [W, H] = [1536, 768];
  const rows = 13;
  const map = new Uint8Array(W * H * 4);
  const rng = createRng(21);
  const rowH = H / rows;
  const boards = Array.from({ length: rows }, () => {
    const joints = [rng() * 0.45, 0.5 + rng() * 0.45].map((v) => v * W);
    const looks = joints.map(() => ({
      k: 0.62 + rng() * 0.62,
      red: 0.92 + rng() * 0.2,
      seed: rng() * 255,
      bow: rng() * 6,
    }));
    return { joints, looks };
  });
  for (let y = 0; y < H; y++) {
    if (y % 64 === 63) yield;
    const row = Math.floor(y / rowH);
    const { joints, looks } = boards[row]!;
    const across = (y % rowH) / rowH;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const n = x >= joints[0]! && x < joints[1]! ? 0 : 1;
      const b = looks[n]!;
      const wave = fluid(x * 0.33 + b.seed, row * 40 + across * 9) * 26;
      const grain = fluid(x * 0.33 + b.seed, y * 3.1 + wave + b.seed * 7);
      const fibre = noise(x * 1.1 + b.seed, y * 6);
      const stain = noise(x / 3, y / 3 + 60);
      const wear = noise(x / 6 + 100, y / 4);
      let v = b.k * (0.5 + grain * 0.72 + (fibre - 0.5) * 0.3);
      v *= 0.62 + stain * 0.5 + Math.max(0, wear - 0.52) * 1.5;
      const gap = Math.min(across, 1 - across) * rowH;
      const end = Math.min(...joints.map((j) => Math.abs(x - j)));
      v *= 0.18 + 0.82 * Math.min(1, gap / 2.6) * Math.min(1, end / 2.2);
      if (end > 7 && end < 11 && Math.abs(Math.abs(across - 0.5) - 0.28) < 0.034) v *= 0.35;
      map[i] = Math.min(255, 128 * v * b.red);
      map[i + 1] = Math.min(255, 78 * v);
      map[i + 2] = Math.min(255, 49 * v);
      map[i + 3] = 255;
    }
  }
  return pixels(map, W, H, true);
}

/** Pale wood grain along u, to be tinted. */
export function* paintGrain(): Slices<Texture> {
  const S = 512;
  const map = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    if (y % 128 === 127) yield;
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const wave = fluid(x * 0.5, y * 0.5) * 60;
      const ring = 0.5 + 0.5 * Math.sin((y + wave) * 0.14);
      const grain = fluid(x * 0.5, y * 3.5 + wave * 0.6);
      const pore = fluid(x * 0.5 + 30, y * 8 + wave) > 0.68 ? 0.62 : 1;
      const v = (0.52 + grain * 0.5 + ring * 0.2) * pore * 205;
      map[i] = Math.min(255, v * 1.05);
      map[i + 1] = Math.min(255, v * 0.96);
      map[i + 2] = Math.min(255, v * 0.88);
      map[i + 3] = 255;
    }
  }
  return pixels(map, S, S, true);
}

/** Uneven old plaster, to be tinted. */
export function* paintPlaster(): Slices<Texture> {
  const S = 512;
  const map = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    if (y % 128 === 127) yield;
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const v =
        150 + noise(x / 2, y / 2) * 70 + noise(x * 2, y * 2) * 34 + noise(x * 7, y * 7) * 18;
      map[i] = map[i + 1] = map[i + 2] = Math.min(255, v * 0.9);
      map[i + 3] = 255;
    }
  }
  return pixels(map, S, S, true);
}

export const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

export function toTexture(c: HTMLCanvasElement, wrap = false): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Glazed tiles in bottle green, each a little different, with pale joints. */
export function paintTiles(): CanvasTexture {
  const [W, H] = [512, 768];
  const [c, g] = canvas(W, H);
  const rng = createRng(23);
  g.fillStyle = '#0b1512';
  g.fillRect(0, 0, W, H);
  const [nx, ny] = [8, 6];
  const [w, h] = [W / nx, H / ny];
  for (let row = 0; row < ny; row++) {
    for (let col = 0; col < nx; col++) {
      const [x, y] = [col * w + 2, row * h + 2];
      const light = 17 + rng() * 9;
      const shine = g.createLinearGradient(x, y, x + w, y + h);
      shine.addColorStop(0, `hsl(${168 + rng() * 14} 34% ${light + 9}%)`);
      shine.addColorStop(0.35, `hsl(${170 + rng() * 12} 38% ${light}%)`);
      shine.addColorStop(1, `hsl(${172 + rng() * 12} 42% ${light - 6}%)`);
      g.fillStyle = shine;
      g.beginPath();
      g.roundRect(x, y, w - 4, h - 4, 5);
      g.fill();
      g.strokeStyle = 'rgb(214 255 232 / 16%)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + 5, y + h - 12);
      g.lineTo(x + 5, y + 5);
      g.lineTo(x + w - 12, y + 5);
      g.stroke();
    }
  }
  return toTexture(c, true);
}
