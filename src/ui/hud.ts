import { CUE } from '../physics/config';
import { safeOffset } from '../physics/strike';
import type { Shot } from '../physics/types';
import { h, keys, svg } from './dom';

export interface Note {
  title: string;
  text?: string;
  warning?: boolean;
}

/** Tip position, elevation and chalk at the bottom left; power on the right. */
export class ShotHud {
  readonly el: HTMLElement;
  readonly powerEl: HTMLElement;
  private readonly dot = h('div', { class: 'dot' });
  private readonly safe = h('div', { class: 'safe' });
  private readonly elevation = h('output', { id: 'elevation' });
  private readonly stick = svg('g', {});
  private readonly power = h('output', { id: 'power' });
  private readonly fill = h('i', { class: 'fill' });
  private readonly mark = h('i', { class: 'mark', title: 'Your last shot', hidden: true });
  private readonly chalk = h('output', { id: 'chalk' });
  private readonly cube: HTMLElement;

  constructor(onTip: (side: number, top: number) => void, onChalk: () => void) {
    const tip = h(
      'div',
      { class: 'tip', id: 'tip', title: 'Drag to choose where the tip hits the cue ball' },
      h('div', { class: 'cross' }),
      this.safe,
      this.dot,
    );
    const pick = (e: PointerEvent) => {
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
    this.stick.append(
      svg('path', { d: 'M2 -1 L64 -2.6 V2.6 L2 1 Z', fill: '#e9cf9c' }),
      svg('path', { d: 'M44 -2.1 L64 -2.6 V2.6 L44 2.1 Z', fill: '#7a2f22' }),
      svg('path', { d: 'M0 -1 H3 V1 H0 Z', fill: '#5d9bd0' }),
    );
    const side = svg(
      'svg',
      { viewBox: '0 0 92 44', class: 'side-view', 'aria-hidden': 'true' },
      svg('path', { d: 'M4 38.5 H90', stroke: '#c9974e', 'stroke-width': 1 }),
      svg('circle', { cx: 18, cy: 31, r: 7, fill: '#fff3dc' }),
      this.stick,
    );
    this.cube = h(
      'button',
      { class: 'chalk', click: onChalk, 'aria-label': 'Chalk' },
      h('i', { class: 'cube' }),
      this.chalk,
    );
    this.el = h(
      'section',
      { class: 'shot', 'aria-label': 'Shot' },
      h('div', { class: 'part' }, h('span', { class: 'cap' }, keys('Alt', 'Drag'), 'Spin'), tip),
      h(
        'div',
        { class: 'part' },
        h('span', { class: 'cap' }, keys('Alt', 'Wheel'), 'Raise'),
        h('div', { class: 'raise' }, side, this.elevation),
      ),
      h('div', { class: 'part' }, h('span', { class: 'cap' }, keys('C'), 'Chalk'), this.cube),
    );
    this.powerEl = h(
      'section',
      { class: 'power', 'aria-label': 'Power' },
      h('div', { class: 'gauge' }, this.fill, this.mark),
      this.power,
      keys('Wheel'),
      h('small', {}, 'up is harder'),
    );
  }

  update(s: Shot, chalk: number): void {
    const percent = (v: number): string => `${Math.round(v * 100)}%`;
    this.power.textContent = percent(s.power);
    this.fill.style.setProperty('--power', String(s.power));
    this.chalk.textContent = percent(chalk);
    this.cube.style.setProperty('--level', String(chalk));
    this.cube.classList.toggle('low', chalk < 0.4);
    const degrees = Math.round((s.elevation * 180) / Math.PI);
    this.elevation.textContent = degrees ? `Raised ${degrees}°` : 'Level';
    // The tip touches the ball where the dot is, seen from the side.
    const [x, y] = [18 + 7 * Math.cos(Math.asin(s.top)), 31 - 7 * s.top];
    this.stick.setAttribute('transform', `translate(${x} ${y}) rotate(${-Math.max(2, degrees)})`);
    this.dot.style.left = `${50 + s.side * 50}%`;
    this.dot.style.top = `${50 - s.top * 50}%`;
    const size = `${Math.min(safeOffset(chalk), CUE.maxOffset) * 100}%`;
    this.safe.style.width = this.safe.style.height = size;
  }

  /** Leaves a line where the last shot was. */
  remember(power: number): void {
    this.mark.hidden = false;
    this.mark.style.setProperty('--power', String(power));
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
      if (s.inHand) all.push([['Drag'], 'Move the cue ball']);
      all.push([['Space'], 'Shoot'], [['Shift'], 'Fine aim']);
      if (s.spun) all.push([['R'], 'Clear spin']);
    }
    all.push([['V'], 'View']);
    if (s.now !== 'shot') all.push([['Right-drag'], 'Look around']);
    if (s.online) all.push([['Enter'], 'Chat']);
    // With the chat the row is long enough.
    if (s.now === 'shot' && !s.online) all.push([['H'], 'Hide keys']);
    this.el.hidden = !shown;
    this.el.replaceChildren(...all.map(([k, text]) => h('span', {}, keys(...k), text)));
  }
}
