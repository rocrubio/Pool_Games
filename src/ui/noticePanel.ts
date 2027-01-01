import { h, title } from './dom';

export interface NoticeActions {
  settings(): void;
  help(): void;
  /** Only in an online room: the room panel, which is also the way out of it. */
  room?: (() => void) | undefined;
  back(): void;
}

/** The notice board by the way in: everything that belongs to no particular game. */
export function noticePanel(on: NoticeActions): HTMLElement {
  const note = (title: string, text: string, f: () => void): HTMLElement =>
    h('button', { class: 'notice-card', click: f }, h('b', {}, title), ' ', h('small', {}, text));
  return h(
    'section',
    { class: 'sheet right notice scroll cab arch', 'aria-label': 'Notice board' },
    title('Notice board'),
    note('Settings', 'aim, cloth, picture and sound', on.settings),
    note('How to play', 'walking, the keys and the rules', on.help),
    ...(on.room ? [note('Your room', 'who is here, what is next, and the way out', on.room)] : []),
    h('footer', {}, h('button', { click: on.back }, 'Step back')),
  );
}
