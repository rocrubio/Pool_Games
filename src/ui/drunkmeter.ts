import { drinkOf, feeling, SIPS, type Held } from '../game/drinks';
import { h, svg } from './dom';

/** Degrees the needle stands left of upright when sober, and right of it when drunk. */
const SWING = 62;

const at = (degrees: number, r: number): string => {
  const a = (degrees * Math.PI) / 180;
  return `${(60 + r * Math.sin(a)).toFixed(1)} ${(58 - r * Math.cos(a)).toFixed(1)}`;
};

/** A small bar gauge: a needle from sober to drunk, and lamps for the sips left. */
export class Drunkmeter {
  private readonly needle = svg('path', { class: 'needle', d: 'M58.6 58L60 17L61.4 58Z' });
  private readonly lamps = h('span', { class: 'sips', 'aria-hidden': 'true' });
  private readonly words = h('span', { class: 'spoken' });
  readonly el = h('div', { class: 'drunkmeter', role: 'meter', hidden: true });
  private drawn = '';

  constructor() {
    const dial = svg(
      'svg',
      { viewBox: '0 0 120 74', 'aria-hidden': 'true' },
      svg('path', { class: 'dial', d: `M4 68V58A56 56 0 0 1 116 58V68Z` }),
      svg('path', { class: 'zone calm-zone', d: `M${at(-SWING, 44)}A44 44 0 0 1 ${at(8, 44)}` }),
      svg('path', { class: 'zone warm-zone', d: `M${at(8, 44)}A44 44 0 0 1 ${at(36, 44)}` }),
      svg('path', { class: 'zone red-zone', d: `M${at(36, 44)}A44 44 0 0 1 ${at(SWING, 44)}` }),
      ...Array.from({ length: 9 }, (_, i) => {
        const d = -SWING + (i * SWING) / 4;
        return svg('path', { class: 'tick', d: `M${at(d, 39)}L${at(d, 48)}` });
      }),
    );
    const label = (text: string, x: number): SVGElement =>
      svg('text', { x, y: 66, 'text-anchor': 'middle' }, text);
    dial.append(label('SOBER', 24), label('DRUNK', 96), this.needle);
    dial.append(svg('circle', { class: 'hub-cap', cx: 60, cy: 58, r: 5 }));
    this.el.append(dial, this.lamps, this.words);
    this.el.setAttribute('aria-label', 'Drunkmeter');
    this.el.setAttribute('aria-valuemin', '0');
    this.el.setAttribute('aria-valuemax', '100');
  }

  /** Shown whenever there is something to say: a head that is not clear, or a glass. */
  update(level: number, hand: Held | undefined, allowed: boolean): void {
    this.el.hidden = !allowed || (level < 0.005 && !hand);
    const percent = Math.round(level * 100);
    const now = [percent, hand?.id, hand?.sips].join();
    if (now === this.drawn) return;
    this.drawn = now;
    this.needle.style.rotate = `${-SWING + 2 * SWING * level}deg`;
    const glass = hand
      ? `${drinkOf(hand.id).name}: ${hand.sips} of ${SIPS} sips left`
      : 'Nothing in your hand';
    const text = `${feeling(level)}. ${glass}`;
    this.el.setAttribute('aria-valuenow', String(percent));
    this.el.setAttribute('aria-valuetext', text);
    this.words.textContent = text;
    this.lamps.replaceChildren(
      ...(hand
        ? Array.from({ length: SIPS }, (_, i) => h('i', { class: i < hand.sips ? 'on' : '' }))
        : []),
    );
  }
}
