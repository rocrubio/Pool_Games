import { ballColour } from '../render/textures';
import type { DiagramId } from './rulesContent';

const NS = 'http://www.w3.org/2000/svg';

function s(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text) el.textContent = text;
  return el;
}

const label = (x: number, y: number, text: string, anchor = 'middle'): SVGElement =>
  s('text', { x, y, 'text-anchor': anchor, fill: '#f3e9d8', 'font-size': 9 }, text);

function ball(x: number, y: number, id: number, r = 8): SVGElement {
  const g = s('g', {});
  const c = ballColour('pool', id);
  const stripe = id > 8;
  g.append(s('circle', { cx: x, cy: y, r, fill: stripe ? '#f4efe2' : c, stroke: '#0008' }));
  if (stripe) {
    const [h, w] = [r * 0.55, Math.sqrt(1 - 0.55 ** 2) * r];
    const arc = `M${x - w} ${y - h}L${x + w} ${y - h}A${r} ${r} 0 0 1 ${x + w} ${y + h}L${x - w} ${y + h}A${r} ${r} 0 0 1 ${x - w} ${y - h}Z`;
    g.append(s('path', { d: arc, fill: c }));
  }
  if (id > 0) {
    g.append(
      s('circle', { cx: x, cy: y, r: r * 0.52, fill: '#f4efe2' }),
      s(
        'text',
        { x, y: y + r * 0.27, 'text-anchor': 'middle', 'font-size': r * 0.75, 'font-weight': 700 },
        String(id),
      ),
    );
  }
  return g;
}

/** Table seen from above, 240 × 120, head end on the left. */
function table(): SVGElement[] {
  const out = [
    s('rect', { x: 0, y: 0, width: 260, height: 140, rx: 8, fill: '#57291a' }),
    s('rect', { x: 10, y: 10, width: 240, height: 120, fill: '#2f8a5d' }),
    s('path', { d: 'M70 10V130', stroke: '#f3e9d8', 'stroke-opacity': 0.6 }),
    s('circle', { cx: 190, cy: 70, r: 1.8, fill: '#f3e9d8' }),
  ];
  for (const x of [10, 130, 250]) {
    for (const y of [10, 130]) out.push(s('circle', { cx: x, cy: y, r: 7, fill: '#0b0706' }));
  }
  return out;
}

/** Snooker table from above, baulk end on the left, in the same frame. */
function snookerTable(): SVGElement[] {
  const line = { stroke: '#f3e9d8', 'stroke-opacity': 0.6, fill: 'none' };
  const out = [
    s('rect', { x: 0, y: 0, width: 260, height: 140, rx: 8, fill: '#57291a' }),
    s('rect', { x: 10, y: 10, width: 240, height: 120, fill: '#2f8a5d' }),
    s('path', { d: `M${BAULK} 10V130`, ...line }),
    s('path', { d: `M${BAULK} ${70 - D}A${D} ${D} 0 0 0 ${BAULK} ${70 + D}`, ...line }),
  ];
  for (const x of [10, 130, 250]) {
    for (const y of [10, 130]) out.push(s('circle', { cx: x, cy: y, r: 5, fill: '#0b0706' }));
  }
  return out;
}
const BAULK = 60;
const D = 20;

/** `value` 0 is the cue ball, 1 a red and 2 to 7 the colours. */
const snookerBall = (x: number, y: number, value: number, r = 5): SVGElement =>
  s('circle', {
    cx: x,
    cy: y,
    r,
    fill: value ? ballColour('snooker', value === 1 ? 1 : value + 14) : '#f4efe2',
    stroke: '#0008',
  });
const COLOURS: [number, number, number][] = [
  [BAULK, 70 + D, 2],
  [BAULK, 70 - D, 3],
  [BAULK, 70, 4],
  [130, 70, 5],
  [190, 70, 6],
  [228, 70, 7],
];
const colours = (...values: number[]): SVGElement[] =>
  COLOURS.filter(([, , v]) => values.includes(v)).map(([x, y, v]) => snookerBall(x, y, v));

const sight = (d: string): SVGElement =>
  s('path', {
    d,
    stroke: '#f3e9d8',
    'stroke-opacity': 0.8,
    'stroke-dasharray': '3 3',
    fill: 'none',
  });

const arrow = (d: string): SVGElement =>
  s('path', { d, stroke: '#ffb648', 'stroke-width': 2, fill: 'none', 'stroke-dasharray': '5 3' });

function rack(rows: number[][], x0: number): SVGElement[] {
  return rows.flatMap((row, i) =>
    row.map((id, k) => ball(x0 + i * 10.6, 70 + (k - (row.length - 1) / 2) * 12.2, id, 6)),
  );
}

const DRAW: Record<DiagramId, () => [string, SVGElement[]]> = {
  'rack-8': () => [
    '8-ball rack: tip on the foot spot, 8 in the middle, a solid and a stripe in the back corners',
    [
      ...table(),
      ...rack([[1], [9, 2], [3, 8, 10], [11, 7, 14, 4], [5, 13, 15, 6, 12]], 190),
      label(190, 122, 'tip on the foot spot'),
    ],
  ],
  'rack-cutthroat': () => [
    'Cutthroat rack: 6, 1 and 11 in the three corners',
    [
      ...table(),
      ...rack([[6], [9, 2], [3, 8, 10], [5, 7, 14, 4], [1, 13, 15, 12, 11]], 190),
      label(190, 122, '1, 6 and 11 in the corners'),
    ],
  ],
  'rack-snooker': () => [
    'Snooker table at the start: colours on their spots and 15 reds behind the pink',
    [
      ...snookerTable(),
      ...[0, 1, 2, 3, 4].flatMap((i) =>
        Array.from({ length: i + 1 }, (_, k) =>
          snookerBall(198 + i * 4.8, 70 + (k - i / 2) * 5.6, 1, 2.8),
        ),
      ),
      ...COLOURS.map(([x, y, v]) => snookerBall(v === 7 ? 236 : x, y, v, v === 6 ? 4 : 5)),
      label(BAULK + 8, 48, 'green 3', 'start'),
      label(BAULK + 8, 73, 'brown 4', 'start'),
      label(BAULK + 8, 98, 'yellow 2', 'start'),
      label(130, 58, 'blue 5'),
      label(180, 60, 'pink 6'),
      label(232, 104, 'black 7'),
      label(33, 73, 'D'),
    ],
  ],
  'colour-spots': () => [
    'The pink stands on the black spot, so the potted black goes to the pink spot',
    [
      ...snookerTable(),
      ...colours(2, 3, 4, 5),
      snookerBall(228, 70, 6),
      snookerBall(190, 70, 7),
      arrow('M243 18Q196 20 191 60'),
      label(224, 52, 'spot taken'),
      label(178, 92, 'highest free spot'),
    ],
  ],
  snookered: () => [
    'The brown covers one edge of the red, so the red cannot be hit on both sides',
    [
      ...snookerTable(),
      sight('M70 90L196 53'),
      sight('M70 90L132 78'),
      snookerBall(70, 90, 0),
      snookerBall(136, 80, 4, 6),
      snookerBall(200, 60, 1, 6),
      label(170, 46, 'this edge is free'),
      label(150, 104, 'this edge is blocked'),
      label(70, 107, 'cue ball'),
    ],
  ],
  'free-ball': () => [
    'After a foul the green hides the only red. The player names the green and may pot it',
    [
      ...snookerTable(),
      sight('M60 100L100 85'),
      snookerBall(60, 100, 0),
      snookerBall(106, 83, 3, 6),
      snookerBall(178, 57, 1, 6),
      arrow('M112 78L129 20'),
      label(178, 45, 'red is on but hidden'),
      label(150, 104, 'green is the free ball'),
    ],
  ],
  miss: () => [
    'The cue ball goes round the blue off a cushion but passes the red. It can be put back',
    [
      ...snookerTable(),
      snookerBall(66, 70, 0),
      snookerBall(120, 70, 5, 6),
      snookerBall(190, 70, 1, 6),
      arrow('M70 75L110 126L166 54'),
      label(186, 46, 'missed the red'),
      label(66, 58, 'back to here'),
    ],
  ],
  'rack-9': () => [
    '9-ball rack: 1 at the front, 9 on the foot spot',
    [
      ...table(),
      ...rack([[1], [2, 5], [7, 9, 4], [6, 3], [8]], 190 - 21.2),
      label(190, 122, '9 on the foot spot'),
    ],
  ],
  spotting: () => [
    'The 3 is on the foot spot, so the 8 is spotted right behind it towards the foot rail',
    [
      ...table(),
      ball(190, 70, 3),
      ball(206.5, 70, 8),
      arrow('M214 50V46H190V56'),
      label(190, 100, 'spot taken: next place is'),
      label(190, 111, 'towards the foot rail'),
    ],
  ],
  'three-ball': () => [
    'One ball pocketed and two past the head string make three, so the break is good',
    [
      ...table(),
      ball(250, 10, 5, 7),
      ball(40, 40, 2),
      ball(52, 96, 7),
      ...[1, 3, 4, 6, 8, 9].map((id, i) =>
        ball(105 + (i % 3) * 42, 42 + Math.floor(i / 3) * 50, id),
      ),
      label(40, 60, '2 past the line'),
      label(214, 26, '1 pocketed'),
    ],
  ],
  'push-out': () => [
    'The 1 is hidden behind the 6. The shooter pushes the cue ball to another place',
    [
      ...table(),
      ball(90, 70, 0),
      ball(130, 70, 6),
      ball(200, 70, 1),
      arrow('M97 76L160 116'),
      ball(165, 119, 0),
      label(130, 52, 'blocked'),
      label(100, 112, 'push-out'),
    ],
  ],
  'head-string': () => [
    'The area behind the head string, on the left, is where the cue ball may be placed',
    [
      ...table(),
      s('rect', { x: 10, y: 10, width: 60, height: 120, fill: '#ffb648', 'fill-opacity': 0.28 }),
      ball(42, 70, 0),
      label(40, 100, 'place it here'),
      label(76, 26, 'head string', 'start'),
    ],
  ],
};

export function diagram(id: DiagramId): SVGElement {
  const [title, parts] = DRAW[id]();
  const svg = s('svg', {
    viewBox: '0 0 260 140',
    role: 'img',
    'aria-label': title,
    class: 'diagram',
  });
  svg.append(...parts);
  return svg;
}
