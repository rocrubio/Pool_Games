import { RECORDS } from '../../audio/records';
import type { CanvasTexture } from 'three';
import { createRng } from '../../physics/dmath';
import { canvas, toTexture, type Slices } from './paint';

const DISPLAY = '"Abril Fatface", Georgia, serif';
const TEXT = '"Figtree Variable", system-ui, sans-serif';
const S = 2048;
const TALL = 1536;

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export type Region = readonly [number, number, number, number];

const BALLS = [
  '#e8b51e',
  '#1d4fa8',
  '#c9281f',
  '#4d2a80',
  '#e06a1a',
  '#16703e',
  '#7a1c22',
  '#151515',
];

const line = (
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  colour: string,
  max?: number,
): void => {
  g.font = font;
  g.fillStyle = colour;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y, max);
};

const disc = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string): void => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};

/** Poster: one big ball half out of the frame. */
const posterBall =
  (n: number, back: string): Draw =>
  (g, w, h) => {
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    const r = w * 0.62;
    disc(g, w * 0.62, h * 0.62, r, BALLS[n]!);
    disc(g, w * 0.44, h * 0.5, r * 0.4, '#f4efe2');
    line(g, String(n + 1), w * 0.44, h * 0.515, `${r * 0.52}px ${DISPLAY}`, '#1a1210');
    disc(g, w * 0.3, h * 0.27, r * 0.05, '#ffffff');
    line(g, 'TUESDAYS', w * 0.5, h * 0.08, `700 ${w * 0.09}px ${TEXT}`, '#f4e6c8');
  };

/** Poster: a set of angled paths, like a shot diagram. */
const posterPaths: Draw = (g, w, h) => {
  g.fillStyle = '#e4d6b4';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1d5f68';
  g.fillRect(w * 0.1, h * 0.1, w * 0.8, h * 0.66);
  g.strokeStyle = '#f7ecd0';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(w * 0.2, h * 0.68);
  g.lineTo(w * 0.52, h * 0.1);
  g.lineTo(w * 0.86, h * 0.72);
  g.stroke();
  disc(g, w * 0.2, h * 0.68, 17, '#f7ecd0');
  disc(g, w * 0.86, h * 0.7, 17, '#c9281f');
  line(g, 'Bank on it', w / 2, h * 0.88, `${w * 0.13}px ${DISPLAY}`, '#33150f');
};

/** Poster: night bus in the rain. */
const posterNight: Draw = (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#141a3a');
  sky.addColorStop(0.6, '#5a2748');
  sky.addColorStop(1, '#d8713a');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const rng = createRng(3);
  g.fillStyle = '#120c18';
  for (let x = 0; x < w; x += w / 9) {
    const top = h * (0.4 + rng() * 0.25);
    g.fillRect(x, top, w / 9 + 1, h);
    g.fillStyle = '#f5c66b';
    for (let k = 0; k < 6; k++) g.fillRect(x + 5 + rng() * 14, top + 10 + rng() * h * 0.3, 5, 7);
    g.fillStyle = '#120c18';
  }
  disc(g, w * 0.7, h * 0.2, w * 0.1, '#f4e6c8');
  line(g, 'Last bus 3:10', w / 2, h * 0.93, `${w * 0.1}px ${DISPLAY}`, '#f4e6c8');
};

/** Portrait of a champion nobody remembers: a trophy cup. */
const posterCup: Draw = (g, w, h) => {
  g.fillStyle = '#3a1016';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#d9a441';
  g.beginPath();
  g.moveTo(w * 0.28, h * 0.22);
  g.lineTo(w * 0.72, h * 0.22);
  g.quadraticCurveTo(w * 0.7, h * 0.52, w * 0.54, h * 0.56);
  g.lineTo(w * 0.54, h * 0.68);
  g.lineTo(w * 0.66, h * 0.74);
  g.lineTo(w * 0.34, h * 0.74);
  g.lineTo(w * 0.46, h * 0.68);
  g.lineTo(w * 0.46, h * 0.56);
  g.quadraticCurveTo(w * 0.3, h * 0.52, w * 0.28, h * 0.22);
  g.fill();
  g.strokeStyle = '#d9a441';
  g.lineWidth = w * 0.035;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(w * (0.5 + s * 0.24), h * 0.32, w * 0.09, 0, 7);
    g.stroke();
  }
  line(g, 'City Final', w / 2, h * 0.86, `${w * 0.13}px ${DISPLAY}`, '#f0dcae');
};

/** Old photograph: people-less table under a lamp. */
const photo: Draw = (g, w, h) => {
  g.fillStyle = '#d8c7a2';
  g.fillRect(0, 0, w, h);
  const m = w * 0.07;
  const light = g.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.55, w * 0.5);
  light.addColorStop(0, '#c9ad7c');
  light.addColorStop(1, '#2a1a12');
  g.fillStyle = light;
  g.fillRect(m, m, w - 2 * m, h - 2 * m);
  g.fillStyle = '#1c110c';
  g.beginPath();
  g.moveTo(w * 0.42, h * 0.2);
  g.lineTo(w * 0.58, h * 0.2);
  g.lineTo(w * 0.68, h * 0.34);
  g.lineTo(w * 0.32, h * 0.34);
  g.fill();
  g.fillStyle = '#4c3a26';
  g.beginPath();
  g.moveTo(w * 0.3, h * 0.56);
  g.lineTo(w * 0.7, h * 0.56);
  g.lineTo(w * 0.86, h * 0.76);
  g.lineTo(w * 0.14, h * 0.76);
  g.fill();
  for (let i = 0; i < 7; i++)
    disc(g, w * (0.36 + i * 0.047), h * (0.61 + (i % 3) * 0.03), w * 0.014, '#e9d9b4');
};

const barSign: Draw = (g, w, h) => {
  g.fillStyle = '#16080a';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9974e';
  g.lineWidth = 5;
  g.strokeRect(12, 12, w - 24, h - 24);
  g.lineWidth = 2;
  g.strokeRect(22, 22, w - 44, h - 44);
  g.shadowColor = '#ff9d3a';
  g.shadowBlur = 26;
  line(g, 'Side Pocket Bar', w / 2, h * 0.54, `${h * 0.56}px ${DISPLAY}`, '#ffd796', w * 0.8);
  g.shadowBlur = 0;
  for (const x of [0.065, 0.935]) {
    g.save();
    g.translate(w * x, h / 2);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#ffcf86';
    g.fillRect(-13, -13, 26, 26);
    g.restore();
  }
};

const phoneSign: Draw = (g, w, h) => {
  const back = g.createLinearGradient(0, 0, 0, h);
  back.addColorStop(0, '#fff0cf');
  back.addColorStop(1, '#ffcf86');
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7a1c22';
  g.lineWidth = 9;
  g.strokeRect(12, 12, w - 24, h - 24);
  line(g, 'PHONE', w / 2, h * 0.55, `${h * 0.62}px ${DISPLAY}`, '#7a1c22', w * 0.8);
};

/** One title card to a record, in two columns, under the key the jukebox panel shows. */
const recordLabels: Draw = (g, w, h) => {
  const back = g.createLinearGradient(0, 0, 0, h);
  back.addColorStop(0, '#fff3da');
  back.addColorStop(1, '#ffd9a0');
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  // An odd record leaves one place, which takes the card of the house.
  const rows = Math.ceil((RECORDS.length + 1) / 2);
  for (let i = 0; i < rows * 2; i++) {
    const [x, y] = [(i % 2) * (w / 2) + 10, Math.floor(i / 2) * (h / rows) + 7];
    const [cw, ch] = [w / 2 - 20, h / rows - 14];
    g.fillStyle = '#fffaf0';
    g.fillRect(x, y, cw, ch);
    const record = RECORDS[i];
    if (!record) {
      line(g, 'Last Frame', x + cw / 2, y + ch / 2, `28px ${DISPLAY}`, '#a3202a', cw - 20);
      continue;
    }
    g.fillStyle = '#a3202a';
    g.fillRect(x, y, 46, ch);
    line(g, `A${i + 1}`, x + 23, y + ch / 2, `800 24px ${TEXT}`, '#fff3da');
    line(g, record.title, x + cw / 2 + 23, y + ch / 2, `700 24px ${TEXT}`, '#2a1210', cw - 60);
  }
};

const dial: Draw = (g, w, h) => {
  g.fillStyle = '#17100e';
  g.fillRect(0, 0, w, h);
  disc(g, w / 2, h / 2, w * 0.47, '#d8b069');
  disc(g, w / 2, h / 2, w * 0.43, '#efe2c4');
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.3 + (i * Math.PI * 1.62) / 9;
    const [x, y] = [w / 2 + Math.cos(a) * w * 0.31, h / 2 + Math.sin(a) * w * 0.31];
    disc(g, x, y, w * 0.075, '#241512');
    line(g, String((i + 1) % 10), x, y + 2, `700 ${w * 0.085}px ${TEXT}`, '#f7ecd0');
  }
  disc(g, w / 2, h / 2, w * 0.16, '#a3202a');
  line(g, 'LF', w / 2, h * 0.51, `${w * 0.13}px ${DISPLAY}`, '#ffe9c7');
};

const clock: Draw = (g, w, h) => {
  g.fillStyle = '#1b0d0c';
  g.fillRect(0, 0, w, h);
  disc(g, w / 2, h / 2, w * 0.5, '#f3e4c2');
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const [x, y] = [w / 2 + Math.sin(a) * w * 0.38, h / 2 - Math.cos(a) * w * 0.38];
    line(g, String(i || 12), x, y, `${w * 0.13}px ${DISPLAY}`, '#2a0b10');
  }
  g.strokeStyle = '#2a0b10';
  g.lineCap = 'round';
  // A quarter to two.
  for (const [a, l, t] of [
    [((1.75 / 12) * Math.PI * 2) as number, 0.2, 12],
    [Math.PI * 1.5, 0.31, 7],
  ] as const) {
    g.lineWidth = t;
    g.beginPath();
    g.moveTo(w / 2, h / 2);
    g.lineTo(w / 2 + Math.sin(a) * w * l, h / 2 - Math.cos(a) * w * l);
    g.stroke();
  }
  disc(g, w / 2, h / 2, w * 0.035, '#a3202a');
};

const menuBoard: Draw = (g, w, h) => {
  g.fillStyle = '#14191a';
  g.fillRect(0, 0, w, h);
  line(g, 'Tonight', w / 2, h * 0.13, `${w * 0.17}px ${DISPLAY}`, '#ffcf86');
  const rows = ['Porter  4', 'Pale  4', 'Cider  4', 'Ginger fizz  3', 'Toasties  5', 'Chalk  free'];
  rows.forEach((r, i) =>
    line(
      g,
      r,
      w / 2,
      h * (0.29 + i * 0.12),
      `500 ${w * 0.085}px ${TEXT}`,
      i === 5 ? '#8fd6cf' : '#efe2c4',
    ),
  );
};

const plate: Draw = (g, w, h) => {
  g.fillStyle = '#f3e9d2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#7a1c22';
  g.fillRect(0, h * 0.18, w, h * 0.12);
  g.fillRect(0, h * 0.7, w, h * 0.12);
  line(g, 'No. 9', w / 2, h * 0.5, `${h * 0.3}px ${DISPLAY}`, '#2a1210');
};

/** A dart board: twenty wedges, two rings and the numbers round the edge. */
const darts: Draw = (g, w) => {
  const c = w / 2;
  disc(g, c, c, c, '#14110f');
  const ring = (i: number, a: number, b: number, colour: string): void => {
    const at = ((i - 0.5) * Math.PI) / 10 - Math.PI / 2;
    g.fillStyle = colour;
    g.beginPath();
    g.arc(c, c, c * b, at, at + Math.PI / 10);
    g.arc(c, c, c * a, at + Math.PI / 10, at, true);
    g.fill();
  };
  const order = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  order.forEach((n, i) => {
    const even = i % 2 === 0;
    ring(i, 0, 0.76, even ? '#1d1814' : '#e6d6ae');
    for (const [a, b] of [
      [0.42, 0.47],
      [0.7, 0.76],
    ] as const)
      ring(i, a, b, even ? '#b3262a' : '#1f6b48');
    const at = (i * Math.PI) / 10 - Math.PI / 2;
    const [x, y] = [c + Math.cos(at) * c * 0.87, c + Math.sin(at) * c * 0.87];
    line(g, String(n), x, y, `700 ${w * 0.062}px ${TEXT}`, '#e6dcc4');
  });
  disc(g, c, c, c * 0.075, '#1f6b48');
  disc(g, c, c, c * 0.035, '#b3262a');
};

/** What hangs on the notice board by the way in: a title strip and papers held by pins. */
const notices: Draw = (g, w, h) => {
  g.fillStyle = '#a9773f';
  g.fillRect(0, 0, w, h);
  const rng = createRng(21);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = i % 2 ? 'rgb(90 52 20 / 35%)' : 'rgb(240 200 140 / 25%)';
    g.fillRect(rng() * w, rng() * h, 3, 3);
  }
  g.fillStyle = '#8f1f24';
  g.fillRect(w * 0.14, h * 0.05, w * 0.72, h * 0.17);
  line(g, 'NOTICES', w / 2, h * 0.14, `${h * 0.12}px ${DISPLAY}`, '#f6e8c8');
  const papers = [
    [0.07, 0.29, 0.4, 0.3, -0.04, '#f4e9cd', 'House rules'],
    [0.52, 0.27, 0.4, 0.36, 0.05, '#cfe3dc', 'How to play'],
    [0.1, 0.64, 0.34, 0.29, 0.03, '#f1d9a2', 'Settings'],
    [0.5, 0.68, 0.43, 0.26, -0.03, '#f4e9cd', 'Friday night'],
  ] as const;
  for (const [x, y, pw, ph, turn, paper, title] of papers) {
    g.save();
    g.translate(w * (x + pw / 2), h * (y + ph / 2));
    g.rotate(turn);
    g.fillStyle = 'rgb(40 20 8 / 35%)';
    g.fillRect((-w * pw) / 2 + 5, (-h * ph) / 2 + 6, w * pw, h * ph);
    g.fillStyle = paper;
    g.fillRect((-w * pw) / 2, (-h * ph) / 2, w * pw, h * ph);
    line(g, title, 0, (-h * ph) / 2 + h * 0.075, `${h * 0.065}px ${DISPLAY}`, '#33150f', w * pw);
    g.fillStyle = 'rgb(60 35 20 / 45%)';
    for (let i = 0; i < 4 && h * (0.14 + i * 0.04) < h * ph - 10; i++) {
      g.fillRect(
        -w * pw * 0.4,
        (-h * ph) / 2 + h * (0.14 + i * 0.04),
        w * pw * (0.8 - (i % 3) * 0.15),
        4,
      );
    }
    disc(g, 0, (-h * ph) / 2 + 9, 7, '#b3262a');
    g.restore();
  }
};

const PRINTS = {
  barSign: [1200, 200, barSign],
  labels: [620, 330, recordLabels],
  phone: [512, 128, phoneSign],
  dial: [256, 256, dial],
  clock: [256, 256, clock],
  menu: [300, 400, menuBoard],
  three: [300, 400, posterBall(2, '#1d2f3a')],
  one: [300, 400, posterBall(0, '#5a1420')],
  paths: [300, 400, posterPaths],
  night: [300, 400, posterNight],
  cup: [300, 400, posterCup],
  photo: [360, 270, photo],
  bottle: [128, 96, plate],
  darts: [256, 256, darts],
  notices: [420, 360, notices],
} as const satisfies Record<string, readonly [number, number, Draw]>;
export type Print = keyof typeof PRINTS;

/** Everything printed or painted in the room, on one sheet. */
export function* paintPrints(): Slices<{ map: CanvasTexture; at: Record<Print, Region> }> {
  const [c, g] = canvas(S, TALL);
  const at = {} as Record<Print, Region>;
  let [x, y, row] = [0, 0, 0];
  for (const [name, [w, h, draw]] of Object.entries(PRINTS) as [
    Print,
    readonly [number, number, Draw],
  ][]) {
    if (x + w > S) [x, y, row] = [0, y + row + 4, 0];
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw(g, w, h);
    g.restore();
    at[name] = [(x + 1) / S, 1 - (y + h - 1) / TALL, (w - 2) / S, (h - 2) / TALL];
    x += w + 4;
    row = Math.max(row, h);
    yield;
  }
  return { map: toTexture(c), at };
}

/** The results board, in chalk. */
export function paintChalkboard(): CanvasTexture {
  const [c, g] = canvas(768, 600);
  const rng = createRng(12);
  g.fillStyle = '#17231f';
  g.fillRect(0, 0, 768, 600);
  // Wiped many times.
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgb(190 205 195 / ${1 + rng() * 2.4}%)`;
    g.lineWidth = 20 + rng() * 60;
    g.beginPath();
    const [x, y] = [rng() * 768, rng() * 600];
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 120, y - 60 + rng() * 90, x + 260, y + (rng() - 0.5) * 120);
    g.stroke();
  }
  line(g, 'House book', 384, 72, `68px ${DISPLAY}`, '#f2e6cc');
  g.strokeStyle = 'rgb(242 230 204 / 70%)';
  g.lineWidth = 3;
  const rule = (x0: number, y0: number, x1: number, y1: number): void => {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  rule(60, 122, 708, 119);
  rule(430, 140, 433, 560);
  const names = ['Tilly', 'Gus', 'Noor', 'Baptiste', 'Vesper'];
  names.forEach((n, i) => {
    const y = 172 + i * 84;
    g.textAlign = 'left';
    g.font = `600 44px ${TEXT}`;
    g.fillStyle = ['#ffd3b0', '#f2e6cc', '#f5d98a', '#bfe3dc', '#f2e6cc'][i]!;
    g.fillText(n, 84, y);
    // Tally marks in fives.
    let x = 470;
    for (let k = 1; k <= [4, 7, 9, 12, 14][i]!; k++) {
      if (k % 5 === 0) {
        rule(x - 62, y + 20, x - 4, y - 20);
        x += 22;
      } else {
        rule(x, y - 22 + rng() * 4, x + (rng() - 0.5) * 4, y + 20);
        x += 14;
      }
    }
  });
  // Chalk skips over the grain of the board.
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgb(20 32 28 / ${20 + rng() * 40}%)`;
    g.fillRect(rng() * 768, rng() * 600, 1 + rng() * 3, 1);
  }
  g.globalCompositeOperation = 'source-over';
  return toTexture(c);
}

/** Long rug for the aisle. */
export function paintRunner(): CanvasTexture {
  const [W, H] = [256, 1536];
  const [c, g] = canvas(W, H);
  g.fillStyle = '#12322b';
  g.fillRect(0, 0, W, H);
  const frame = (inset: number, width: number, colour: string): void => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
  };
  frame(5, 10, '#141c26');
  frame(16, 4, '#a8834a');
  frame(31, 20, '#241016');
  frame(46, 3, '#a8834a');
  const rhomb = (x: number, y: number, rx: number, ry: number, colour: string): void => {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x, y - ry);
    g.lineTo(x + rx, y);
    g.lineTo(x, y + ry);
    g.lineTo(x - rx, y);
    g.fill();
  };
  for (let y = 31; y < H; y += 20) for (const x of [31, W - 31]) rhomb(x, y, 6, 7, '#8c6a3c');
  for (let y = 118; y < H - 60; y += 130) {
    rhomb(W / 2, y, 66, 62, '#a8834a');
    rhomb(W / 2, y, 61, 57, '#1c2c3a');
    rhomb(W / 2, y, 42, 39, '#7a1c22');
    rhomb(W / 2, y, 22, 20, '#c9a05e');
    rhomb(W / 2, y, 12, 11, '#1c2c3a');
    for (const x of [66, W - 66]) rhomb(x, y + 65, 12, 16, '#b0683a');
  }
  const img = g.getImageData(0, 0, W, H);
  const rng = createRng(31);
  for (let i = 0; i < img.data.length; i += 4) {
    const row = Math.floor(i / 4 / W);
    const n = (rng() - 0.5) * 30 + (row % 3 ? 4 : -12);
    for (let k = 0; k < 3; k++) img.data[i + k]! += n;
  }
  g.putImageData(img, 0, 0);
  return toTexture(c);
}
