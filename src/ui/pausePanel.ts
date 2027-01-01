import { h, sure, title } from './dom';

export interface PauseActions {
  resume(): void;
  settings(): void;
  help(): void;
  rules(): void;
  /** Missing when it is not possible now. */
  rerack?: (() => void) | undefined;
  concede?: (() => void) | undefined;
  /** In a room: leaves the table, not the room. */
  aside?: { text: string; do(): void } | undefined;
  leave(): void;
  /** What happens to the match when it is left. */
  leaveText: string;
  /** Asked before leaving, when that has consequences for others. */
  leaveWarning?: string | undefined;
}

export function pausePanel(on: PauseActions): HTMLElement {
  return h(
    'section',
    { class: 'pause', 'aria-label': 'Paused' },
    h(
      'div',
      { class: 'pause-box cab arch' },
      title('Paused'),
      h('button', { click: on.resume, 'data-focus': true }, 'Resume'),
      h('button', { click: on.settings }, 'Settings'),
      h('button', { click: on.help }, 'How to play'),
      h('button', { click: on.rules }, 'Rules'),
      ...(on.rerack ? [h('button', { click: on.rerack }, 'Re-rack')] : []),
      ...(on.concede ? [h('button', { click: on.concede }, 'Concede')] : []),
      ...(on.aside ? [h('button', { click: on.aside.do }, on.aside.text)] : []),
      on.leaveWarning
        ? sure('Leave the room', on.leaveWarning, on.leave)
        : h('button', { click: on.leave }, on.leaveText),
    ),
  );
}
