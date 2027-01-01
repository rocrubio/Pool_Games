import { h, sure } from './dom';

export interface PauseActions {
  resume(): void;
  settings(): void;
  help(): void;
  rules(): void;
  /** Missing when it is not possible now. */
  rerack?: (() => void) | undefined;
  concede?: (() => void) | undefined;
  /** Puts the match aside so that it can go on later. Missing when it cannot be kept. */
  keep?: (() => void) | undefined;
  leave(): void;
  /** Asked before leaving, when that has consequences for others. */
  leaveWarning?: string | undefined;
}

export function pausePanel(on: PauseActions): HTMLElement {
  return h(
    'section',
    { class: 'pause', 'aria-label': 'Paused' },
    h('h2', {}, 'Paused'),
    h('button', { click: on.resume, 'data-focus': true }, 'Resume'),
    h('button', { click: on.settings }, 'Settings'),
    h('button', { click: on.help }, 'How to play'),
    h('button', { click: on.rules }, 'Rules'),
    ...(on.rerack ? [h('button', { click: on.rerack }, 'Re-rack')] : []),
    ...(on.concede ? [h('button', { click: on.concede }, 'Concede')] : []),
    ...(on.keep ? [h('button', { click: on.keep }, 'Leave the table, keep the game')] : []),
    on.leaveWarning
      ? sure('Leave the room', on.leaveWarning, on.leave)
      : h('button', { click: on.leave }, 'Leave the table'),
  );
}
