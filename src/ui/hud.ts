import { CUE } from '../physics/config';
import { safeOffset } from '../physics/strike';
import type { Shot } from '../physics/types';
import { h, keys, svg } from './dom';

export interface Note {
  title: string;
  text?: string;
  warning?: boolean;
}

/** The power ring runs over three quarters of the dial, with the number in the gap below. */
const RING = { radius: 86, sweep: 270 };
const at = (power: number, radius: number): [number, number] => {
  const a = ((power * RING.sweep + 135) * Math.PI) / 180;
  return [100 + radius * Math.cos(a), 100 + radius * Math.sin(a)];
};
const arc = (radius: number): string => {
  const [[x1, y1], [x2, y2]] = [at(0, radius), at(1, radius)];
  return `M${x1} ${y1} A${radius} ${radius} 0 1 1 ${x2} ${y2}`;
};
const tick = (power: number, from: number, to: number): string => {
  const [[x1, y1], [x2, y2]] = [at(power, from), at(power, to)];
  return `M${x1} ${y1} L${x2} ${y2}`;
};

/** One dial: power around the cue ball with the tip on it, and the cue and the chalk beside it. */
export class ShotHud {
  readonly el: HTMLElement;
  /** Shift moves the power by less than one percent, so tenths are shown then. */
  precise = false;
  private readonly dot = h('div', { class: 'dot' });
  private readonly safe = h('div', { class: 'safe' });
  private readonly elevation = h('output', { id: 'elevation' });
  private readonly stick = svg('g', {});
  private readonly power = h('output', { id: 'power' });
  private readonly fill = svg('path', { class: 'fill', d: arc(RING.radius), pathLength: 100 });
  private readonly mark = svg(
    'g',
    { class: 'mark', visibility: 'hidden' },
    svg('title', {}, 'Your last shot'),
    svg('path', { d: 'M-7 -5 L4 0 L-7 5 Z' }),
  );
  private readonly chalk = h('output', { id: 'chalk' });
  private readonly cube: HTMLElement;

  constructor(onTip: (side: number, top: number) => void, onChalk: () => void) {
    this.cube = h(
      'button',
      { class: 'beside chalk', click: onChalk, 'aria-label': 'Chalk' },
      h('i', { class: 'cube' }),
      h('span', {}, h('small', {}, 'Chalk'), this.chalk),
      keys('C'),
    );
    this.el = h(
      'section',
      { class: 'shot', 'aria-label': 'Shot' },
      h(
        'div',
        { class: 'dial' },
        this.ring(),
        this.ball(onTip),
        h('div', { class: 'reading' }, this.power, h('small', {}, 'Power')),
      ),
      h(
        'div',
        { class: 'besides' },
        h('div', { class: 'beside spin' }, h('span', {}, 'Spin'), keys('Alt', 'Drag')),
        h(
          'div',
          { class: 'beside raise' },
          this.side(),
          h('span', {}, h('small', {}, 'Raise'), this.elevation),
          keys('Alt', 'Wheel'),
        ),
        this.cube,
      ),
    );
  }

  private ring(): SVGElement {
    const ticks = Array.from({ length: 11 }, (_, i) =>
      tick(i / 10, i % 5 ? RING.radius - 4 : RING.radius - 7, RING.radius + 7),
    );
    return svg(
      'svg',
      { viewBox: '0 0 200 200', class: 'ring', 'aria-hidden': 'true' },
      svg('path', { class: 'groove', d: arc(RING.radius) }),
      this.fill,
      svg('path', { class: 'ticks', d: ticks.join('') }),
      this.mark,
    );
  }

  private ball(onTip: (side: number, top: number) => void): HTMLElement {
    const tip = h(
      'div',
      { class: 'tip', id: 'tip', title: 'Drag to choose where the tip hits the cue ball' },
      h('div', { class: 'cross' }),
      this.safe,
      this.dot,
    );
    const pick = (e: PointerEvent): void => {
      const r = tip.getBoundingClientRect();
      onTip(
        (e.clientX - r.left - r.width / 2) / (r.width / 2),
        -(e.clientY - r.top - r.height / 2) / (r.height / 2),
      );
    };
    tip.addEventListener('pointerdown', (e) => {
      tip.setPointerCapture(e.pointerId);
      pick(e);
    });
    tip.addEventListener('pointermove', (e) => {
      if (tip.hasPointerCapture(e.pointerId)) pick(e);
    });
    return tip;
  }

  /** The cue and the ball seen from the side. */
  private side(): SVGElement {
    this.stick.append(
      svg('path', { d: 'M2 -1 L40 -2.2 V2.2 L2 1 Z', fill: '#e9cf9c' }),
      svg('path', { d: 'M28 -1.9 L40 -2.2 V2.2 L28 1.9 Z', fill: '#8a5a2c' }),
      svg('path', { d: 'M0 -1 H3 V1 H0 Z', fill: '#5d9bd0' }),
    );
    return svg(
      'svg',
      { viewBox: '2 2 62 40', class: 'side-view', 'aria-hidden': 'true' },
      svg('path', { d: 'M4 38.5 H62', stroke: '#c9974e', 'stroke-width': 1.2 }),
      svg('circle', { cx: 16, cy: 31, r: 7, fill: '#fff3dc' }),
      this.stick,
    );
  }

  update(s: Shot, chalk: number): void {
    const percent = (v: number): string => `${Math.round(v * 100)}%`;
    this.power.textContent = this.precise
      ? `${Math.round(s.power * 1000) / 10}%`
      : percent(s.power);
    this.fill.style.strokeDashoffset = String(100 - s.power * 100);
    this.el.style.setProperty('--power', String(s.power));
    this.chalk.textContent = percent(chalk);
    this.cube.style.setProperty('--level', String(chalk));
    this.cube.classList.toggle('low', chalk < 0.4);
    const degrees = Math.round((s.elevation * 180) / Math.PI);
    this.elevation.textContent = degrees ? `Raised ${degrees}°` : 'Level';
    // The tip touches the ball where the dot is, seen from the side.
    const [x, y] = [16 + 7 * Math.cos(Math.asin(s.top)), 31 - 7 * s.top];
    this.stick.setAttribute('transform', `translate(${x} ${y}) rotate(${-Math.max(2, degrees)})`);
    this.dot.style.left = `${50 + s.side * 50}%`;
    this.dot.style.top = `${50 - s.top * 50}%`;
    const size = `${Math.min(safeOffset(chalk), CUE.maxOffset) * 100}%`;
    this.safe.style.width = this.safe.style.height = size;
  }

  /** Leaves a small pointer where the last shot was. */
  remember(power: number): void {
    const [x, y] = at(power, RING.radius + 7);
    const turn = power * RING.sweep + 135 + 180;
    this.mark.setAttribute('transform', `translate(${x} ${y}) rotate(${turn})`);
    this.mark.setAttribute('visibility', 'visible');
  }
}

/** What the referee and the game have to say. */
export class Messages {
  /** Stays as long as it applies. */
  private readonly standing = h('div', { class: 'message', id: 'hint', hidden: true });
  /** Passes by, over the standing one. */
  private readonly toast = h('div', { class: 'message toast', role: 'status', hidden: true });
  readonly el = h('div', { class: 'messages' }, this.standing, this.toast);
  /** Fouls get a line of their own across the table. */
  readonly banner = h('div', { class: 'banner', role: 'alert', hidden: true });
  private key = '';
  private timer = 0;
  private bannerTimer = 0;

  stand(n: Note | undefined): void {
    const key = JSON.stringify(n ?? '');
    if (key === this.key) return;
    this.key = key;
    this.standing.hidden = !n;
    this.standing.classList.toggle('warning', !!n?.warning);
    this.standing.replaceChildren(
      ...(n ? [h('b', {}, n.title), ...(n.text ? [' ', h('span', {}, n.text)] : [])] : []),
    );
  }

  say(title: string, text = '', ms = 2600): void {
    this.toast.replaceChildren(h('b', {}, title), ...(text ? [' ', h('span', {}, text)] : []));
    this.toast.hidden = false;
    this.el.classList.add('passing');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hush(), ms);
  }

  foul(title: string, text: string, why: () => void, ms = 5200): void {
    this.banner.replaceChildren(
      h('b', {}, title),
      h('p', {}, text, ' ', h('button', { class: 'link', click: why }, 'Why?')),
    );
    this.banner.hidden = true;
    // Starts the entrance again if another foul was still on show.
    void this.banner.offsetWidth;
    this.banner.hidden = false;
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => (this.banner.hidden = true), ms);
  }

  clear(): void {
    this.hush();
    this.stand(undefined);
    window.clearTimeout(this.bannerTimer);
    this.banner.hidden = true;
  }

  private hush(): void {
    window.clearTimeout(this.timer);
    this.toast.hidden = true;
    this.el.classList.remove('passing');
  }
}

export interface HintState {
  /** Our shot, waiting for someone else, or watching the balls. */
  now: 'shot' | 'wait' | 'roll';
  spun: boolean;
  inHand: boolean;
  online: boolean;
}

/** The few keys that matter right now. */
export class KeyHints {
  readonly el = h('div', { class: 'hints', 'aria-label': 'Keys' });
  private key = '';

  update(s: HintState, shown: boolean): void {
    const key = JSON.stringify(s) + shown;
    if (key === this.key) return;
    this.key = key;
    const all: [string[], string][] = [];
    if (s.now === 'shot') {
      all.push(
        [['A', 'D'], 'Aim'],
        [['W', 'S'], 'Power'],
        [['Shift'], 'Finer'],
        [['Space'], 'Shoot'],
      );
      if (s.inHand) all.push([['Drag'], 'Move the cue ball']);
      if (s.spun) all.push([['R'], 'Clear spin']);
    }
    all.push([['V'], 'View']);
    if (s.now !== 'shot') all.push([['Drag'], 'Look around']);
    if (s.online) all.push([['Enter'], 'Chat']);
    // With the chat the row is long enough.
    if (s.now === 'shot' && !s.online) all.push([['H'], 'Hide keys']);
    this.el.hidden = !shown;
    this.el.replaceChildren(...all.map(([k, text]) => h('span', {}, keys(...k), text)));
  }
}
