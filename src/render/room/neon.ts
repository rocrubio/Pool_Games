import { CatmullRomCurve3, Color, TubeGeometry, Vector3 } from 'three';
import type { Batch } from './batch';
import { canvas, toTexture } from './paint';
import { NAME_Y, NAME_Z, RING_Y } from './light';
import { BAR, FLOOR_Y, ROOM } from './plan';

type P = readonly [number, number];
/** One bent piece of glass; `closed` joins its ends. */
interface Stroke {
  points: readonly P[];
  closed?: boolean;
  /** Corners instead of curves. */
  sharp?: boolean;
}
interface Glyph {
  strokes: readonly Stroke[];
  width: number;
}

// Our own single-line script. The x-height is 1 and capitals reach 2.
const SCRIPT: Record<string, Glyph> = {
  L: {
    width: 1.62,
    strokes: [
      {
        points: [
          [1.02, 1.62],
          [0.9, 1.94],
          [0.66, 1.84],
          [0.62, 1.3],
          [0.54, 0.6],
          [0.34, 0.08],
          [0.08, 0.06],
          [0.16, 0.27],
          [0.55, 0.1],
          [0.95, -0.03],
          [1.36, 0.08],
          [1.58, 0.34],
        ],
      },
    ],
  },
  a: {
    width: 1.12,
    strokes: [
      {
        points: [
          [0.8, 0.86],
          [0.5, 1.0],
          [0.18, 0.76],
          [0.1, 0.34],
          [0.32, 0.03],
          [0.62, 0.24],
          [0.84, 0.92],
          [0.76, 0.3],
          [0.9, 0.02],
          [1.18, 0.26],
        ],
      },
    ],
  },
  s: {
    width: 0.86,
    strokes: [
      {
        points: [
          [0.04, 0.22],
          [0.34, 0.66],
          [0.56, 1.06],
          [0.6, 0.72],
          [0.74, 0.34],
          [0.5, 0.02],
          [0.16, 0.1],
        ],
      },
      {
        points: [
          [0.6, 0.06],
          [0.76, 0.06],
          [0.94, 0.28],
        ],
      },
    ],
  },
  t: {
    width: 0.78,
    strokes: [
      {
        points: [
          [0.5, 1.72],
          [0.36, 1.0],
          [0.26, 0.36],
          [0.4, 0.02],
          [0.66, 0.1],
          [0.82, 0.3],
        ],
      },
      {
        points: [
          [0.06, 1.12],
          [0.42, 1.16],
          [0.8, 1.26],
        ],
      },
    ],
  },
  F: {
    width: 1.34,
    strokes: [
      {
        points: [
          [0.14, 1.56],
          [0.26, 1.9],
          [0.7, 1.84],
          [1.2, 1.94],
          [1.56, 2.14],
        ],
      },
      {
        points: [
          [0.86, 1.84],
          [0.72, 1.2],
          [0.56, 0.4],
          [0.28, 0.0],
          [0.02, 0.18],
        ],
      },
      {
        points: [
          [0.38, 0.98],
          [0.8, 1.06],
          [1.14, 1.14],
        ],
      },
    ],
  },
  r: {
    width: 0.76,
    strokes: [
      {
        points: [
          [0.0, 0.3],
          [0.2, 0.7],
          [0.3, 1.08],
          [0.4, 0.9],
          [0.64, 0.92],
          [0.56, 0.4],
          [0.66, 0.03],
          [0.86, 0.26],
        ],
      },
    ],
  },
  m: {
    width: 1.56,
    strokes: [
      {
        points: [
          [0.0, 0.26],
          [0.18, 0.86],
          [0.3, 0.92],
          [0.24, 0.02],
          [0.36, 0.62],
          [0.6, 0.98],
          [0.72, 0.76],
          [0.66, 0.02],
          [0.8, 0.62],
          [1.04, 0.98],
          [1.18, 0.74],
          [1.12, 0.2],
          [1.28, 0.02],
          [1.6, 0.26],
        ],
      },
    ],
  },
  e: {
    width: 0.9,
    strokes: [
      {
        points: [
          [0.02, 0.3],
          [0.42, 0.46],
          [0.72, 0.78],
          [0.5, 1.0],
          [0.2, 0.74],
          [0.16, 0.3],
          [0.42, 0.0],
          [0.76, 0.12],
          [1.0, 0.4],
        ],
      },
    ],
  },
  ' ': { width: 0.55, strokes: [] },
};

const PRINT: Record<string, Glyph> = {
  O: {
    width: 1,
    strokes: [
      {
        closed: true,
        points: [
          [0.4, 1],
          [0.68, 0.86],
          [0.76, 0.5],
          [0.68, 0.14],
          [0.4, 0],
          [0.12, 0.14],
          [0.04, 0.5],
          [0.12, 0.86],
        ],
      },
    ],
  },
  P: {
    width: 0.86,
    strokes: [
      {
        points: [
          [0.08, 0],
          [0.08, 0.5],
          [0.08, 1],
          [0.45, 1],
          [0.66, 0.76],
          [0.45, 0.48],
          [0.12, 0.47],
        ],
      },
    ],
  },
  E: {
    width: 0.82,
    strokes: [
      {
        sharp: true,
        points: [
          [0.62, 1],
          [0.08, 1],
          [0.08, 0],
          [0.62, 0],
        ],
      },
      {
        sharp: true,
        points: [
          [0.1, 0.52],
          [0.52, 0.52],
        ],
      },
    ],
  },
  N: {
    width: 0.94,
    strokes: [
      {
        sharp: true,
        points: [
          [0.08, 0],
          [0.08, 1],
          [0.68, 0],
          [0.68, 1],
        ],
      },
    ],
  },
  L: {
    width: 0.76,
    strokes: [
      {
        sharp: true,
        points: [
          [0.08, 1],
          [0.08, 0],
          [0.6, 0],
        ],
      },
    ],
  },
  A: {
    width: 0.9,
    strokes: [
      {
        sharp: true,
        points: [
          [0.04, 0],
          [0.38, 1],
          [0.72, 0],
        ],
      },
      {
        sharp: true,
        points: [
          [0.18, 0.34],
          [0.58, 0.34],
        ],
      },
    ],
  },
  T: {
    width: 0.86,
    strokes: [
      {
        sharp: true,
        points: [
          [0.04, 1],
          [0.7, 1],
        ],
      },
      {
        sharp: true,
        points: [
          [0.37, 1],
          [0.37, 0],
        ],
      },
    ],
  },
  ' ': { width: 0.5, strokes: [] },
};

function write(text: string, font: Record<string, Glyph>, size: number, slant = 0): Stroke[] {
  const total = [...text].reduce((s, c) => s + font[c]!.width, 0);
  const out: Stroke[] = [];
  let x = -total / 2;
  for (const c of text) {
    const { strokes, width } = font[c]!;
    for (const s of strokes) {
      out.push({
        ...s,
        points: s.points.map(([a, b]) => [(x + a + b * slant) * size, b * size] as const),
      });
    }
    x += width;
  }
  return out;
}

const arc = (x: number, y: number, r: number, from = 0, to = Math.PI * 2, n = 20): P[] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + ((to - from) * i) / (Math.abs(to - from) > 6.2 ? n : n - 1);
    return [x + Math.cos(a) * r, y + Math.sin(a) * r] as const;
  });

interface Sign {
  strokes: Stroke[];
  colour: string;
  /** Room position, and the turn that makes +z of the sign face the room. */
  at: readonly [number, number, number];
  turn: number;
  tube: number;
}

/** Over the menu, past the last shelf. */
const BAR_END = BAR.x + BAR.width / 2 + 0.42;

const RED = '#ff2f22';
const AMBER = '#ffa02e';
const TEAL = '#22e0d2';
const ROSE = '#ff5a7a';

/** Three shallow waves along the lower edge of an umbrella. */
const scallops = (): P[] =>
  [-1, 0, 1].flatMap((k) =>
    arc(k * 0.227, 0, 0.113, Math.PI, 0, 6).map(([x, y]) => [x, y * 0.5] as const),
  );
const drop = (x: number, y: number): Stroke => ({
  points: [
    [x, y + 0.075],
    [x - 0.012, y],
    [x - 0.022, y - 0.075],
  ],
});
const UMBRELLA = {
  at: [ROOM.east - 0.07, RING_Y - 0.06, 1.5] as const,
  turn: -Math.PI / 2,
  tube: 0.0105,
};
const COUPE = {
  at: [BAR_END, FLOOR_Y + 2.34, ROOM.north + 0.07] as const,
  turn: 0,
  tube: 0.0085,
};

/** The signs, in the units of the room. */
const SIGNS: readonly Sign[] = [
  {
    strokes: write('Last Frame', SCRIPT, 0.225, 0.05),
    colour: RED,
    at: [ROOM.west + 0.07, NAME_Y, NAME_Z],
    turn: Math.PI / 2,
    tube: 0.0105,
  },
  // An umbrella in the rain: what it does outside all night.
  {
    ...UMBRELLA,
    colour: AMBER,
    strokes: [
      { points: arc(0, 0, 0.34, 0, Math.PI, 14) },
      { points: scallops() },
      {
        points: [
          [0, 0.34],
          [0, 0.42],
        ],
      },
    ],
  },
  {
    ...UMBRELLA,
    colour: '#ffd9a0',
    strokes: [
      {
        points: [
          [0, 0.03],
          [0, -0.15],
          [0, -0.3],
          [0.035, -0.36],
          [0.09, -0.35],
          [0.105, -0.29],
        ],
      },
    ],
  },
  {
    ...UMBRELLA,
    colour: TEAL,
    strokes: [
      drop(-0.46, 0.2),
      drop(-0.36, -0.14),
      drop(-0.17, -0.27),
      drop(0.27, -0.2),
      drop(0.45, 0.02),
      drop(0.42, 0.34),
      drop(-0.33, 0.43),
    ],
  },
  // A coupe at the end of the bar.
  {
    ...COUPE,
    colour: TEAL,
    strokes: [
      {
        points: [
          [-0.2, 0.2],
          [-0.17, 0.09],
          [-0.07, 0.02],
          [0, 0.005],
          [0.07, 0.02],
          [0.17, 0.09],
          [0.2, 0.2],
        ],
      },
      {
        sharp: true,
        points: [
          [0, 0],
          [0, -0.2],
        ],
      },
      {
        sharp: true,
        points: [
          [-0.11, -0.205],
          [0.11, -0.205],
        ],
      },
    ],
  },
  {
    ...COUPE,
    colour: ROSE,
    strokes: [
      {
        points: [
          [-0.16, 0.135],
          [-0.05, 0.15],
          [0.05, 0.125],
          [0.16, 0.14],
        ],
      },
      { closed: true, points: arc(0.06, 0.25, 0.032, 0, Math.PI * 2, 8) },
      { closed: true, points: arc(-0.05, 0.31, 0.022, 0, Math.PI * 2, 8) },
    ],
  },
  {
    strokes: write('OPEN LATE', PRINT, 0.165),
    colour: TEAL,
    at: [-3, FLOOR_Y + 2.42, ROOM.south - 0.07],
    turn: Math.PI,
    tube: 0.0085,
  },
];

const sample = (s: Stroke): Vector3[] => {
  const pts = s.points.map(([x, y]) => new Vector3(x, y, 0));
  if (s.sharp) return pts;
  return new CatmullRomCurve3(pts, s.closed, 'centripetal').getPoints(pts.length * 5);
};

/** Glass tubes, their holders and the board of halos behind them. */
export function addNeon(b: Batch): { halo: ReturnType<typeof toTexture> } {
  const W = 1024;
  const [c, g] = canvas(W, 768);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, 768);
  g.lineCap = g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  // Which part of the sheet each group of signs uses: top, height, metres across.
  const sheet = [
    { signs: SIGNS.slice(0, 1), y: 0, h: 384, w: 3.2, left: 0, px: 1024, up: 0.2 },
    { signs: SIGNS.slice(1, 4), y: 384, h: 384, w: 1.45, left: 0, px: 384, up: 0.03 },
    { signs: SIGNS.slice(4, 6), y: 384, h: 384, w: 0.85, left: 386, px: 254, up: 0.05 },
    { signs: SIGNS.slice(6), y: 384, h: 384, w: 1.95, left: 642, px: 382, up: 0.08 },
  ];
  for (const { signs, y, h, w, left, px, up } of sheet) {
    const k = px / w;
    for (const s of signs) {
      const dy = s.at[1] - signs[0]!.at[1];
      g.save();
      g.beginPath();
      g.rect(left, y, px, h);
      g.clip();
      g.translate(left + px / 2, y + h / 2 + (up - dy) * k);
      for (const [blur, width, alpha] of [
        [60, 0.05, 0.5],
        [26, 0.035, 0.55],
        [9, 0.022, 0.8],
      ] as const) {
        g.strokeStyle = g.shadowColor = s.colour;
        g.shadowBlur = blur * (k / 400) * 1.6;
        g.globalAlpha = alpha * 0.5;
        g.lineWidth = width * k;
        for (const stroke of s.strokes) {
          g.beginPath();
          for (const p of sample(stroke)) g.lineTo(p.x * k, -p.y * k);
          if (stroke.closed) g.closePath();
          g.stroke();
        }
      }
      g.restore();
    }
    const at = signs[0]!;
    const off = 0.03;
    b.at(at.at[0] + Math.sin(at.turn) * off, at.at[2] + Math.cos(at.turn) * off, at.turn).card(
      'halo',
      w,
      h / k,
      { colour: '#ffffff', emit: 1, region: [left / W, 1 - (y + h) / 768, px / W, h / 768] },
      0,
      at.at[1] - FLOOR_Y + up,
      0,
    );
  }
  for (const s of SIGNS) {
    const core = new Color(s.colour).lerp(new Color('#fff'), 0.42);
    b.at(s.at[0], s.at[2], s.turn, s.at[1] - FLOOR_Y);
    for (const stroke of s.strokes) {
      const pts = sample(stroke);
      // Straight pieces keep their corners.
      const curve = stroke.sharp
        ? new CatmullRomCurve3(pts, false, 'catmullrom', 0.02)
        : new CatmullRomCurve3(pts, stroke.closed, 'centripetal');
      const n = stroke.sharp ? pts.length * 8 : pts.length;
      b.add('neon', new TubeGeometry(curve, n, s.tube, 6, stroke.closed), {
        colour: core,
        emit: 2.6,
      });
      const first = pts[0]!;
      b.rod(
        'plain',
        [0.006, 0.006],
        0.06,
        { colour: '#20201f' },
        first.x,
        first.y,
        -0.035,
        [Math.PI / 2, 0, 0],
        6,
      );
    }
  }
  return { halo: toTexture(c) };
}
