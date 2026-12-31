import { CUE } from '../physics/config';
import { safeOffset } from '../physics/strike';
import type { Shot } from '../physics/types';
import { h } from './dom';

function meter(label: string, id: string, small = false) {
  const out = h('output', { id });
  const fill = h('i');
  const el = h(
    'div',
    { class: small ? 'meter small' : 'meter' },
    h('div', {}, h('span', {}, label), out),
    h('span', { class: 'bar' }, fill),
  );
  const set = (v: number) => {
    out.textContent = `${Math.round(v * 100)}%`;
    fill.style.transform = `scaleX(${v})`;
  };
  return { el, set };
}

/** Power, tip position, elevation and chalk, plus short messages. */
export class ShotHud {
  readonly el: HTMLElement;
  readonly toast = h('div', { class: 'toast', role: 'status', hidden: true });
  private readonly power = meter('Power', 'power');
  private readonly chalk = meter('Chalk', 'chalk', true);
  private readonly dot = h('div', { class: 'dot' });
  private readonly safe = h('div', { class: 'safe' });
  private readonly elevation = h('output', { id: 'elevation' });
  readonly hintEl = h('div', { class: 'hint', id: 'hint', hidden: true });
  private timer = 0;

  constructor(onTip: (side: number, top: number) => void, onChalk: () => void) {
    const tip = h(
      'div',
      { class: 'tip', id: 'tip', title: 'Drag to choose where the tip hits the cue ball' },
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
    this.el = h(
      'section',
      { class: 'panel shotbar', 'aria-label': 'Shot' },
      this.power.el,
      tip,
      h('div', { class: 'note' }, 'Cue raised', h('br'), this.elevation),
      this.chalk.el,
      h('button', { click: onChalk, title: 'C' }, 'Chalk'),
    );
  }

  update(s: Shot, chalk: number): void {
    this.power.set(s.power);
    this.chalk.set(chalk);
    this.elevation.textContent = `${Math.round((s.elevation * 180) / Math.PI)}°`;
    this.dot.style.left = `${50 + s.side * 50}%`;
    this.dot.style.top = `${50 - s.top * 50}%`;
    const size = `${Math.min(safeOffset(chalk), CUE.maxOffset) * 100}%`;
    this.safe.style.width = this.safe.style.height = size;
  }

  /** A line that stays until it no longer applies. */
  hint(text: string | undefined, warning = false): void {
    this.hintEl.hidden = !text;
    this.hintEl.textContent = text ?? '';
    this.hintEl.classList.toggle('warning', warning);
  }

  say(text: string, ms = 2600, why?: () => void): void {
    this.toast.replaceChildren(
      h('span', {}, text),
      ...(why ? [h('button', { class: 'link', click: why }, 'Why?')] : []),
    );
    this.toast.hidden = false;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.toast.hidden = true), ms);
  }
}
