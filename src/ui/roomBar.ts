import type { RoomView } from '../net/protocol';
import { sidesFor } from '../net/side';
import { h } from './dom';
import { gameName } from './matchSetup';
import { changeText, lineUp, missing, waitingFor } from './roomWords';

export interface RoomBarActions {
  open(): void;
  ready(yes: boolean): void;
  watch(): void;
}

/** A small plate for people who walk about: which room this is, and what is being decided. */
export class RoomBar {
  readonly el = h('aside', { class: 'room-bar cab', 'aria-label': 'Room', hidden: true });

  constructor(private readonly on: RoomBarActions) {
    // Keys belong to walking again as soon as a button has done its work.
    this.el.addEventListener('click', () => (document.activeElement as HTMLElement | null)?.blur());
  }

  update(room: RoomView, you: string, status: string): void {
    const { on } = this;
    const button = (text: string, click: () => void, cls = ''): HTMLElement =>
      h('button', { class: cls, click }, text);
    const me = room.people.find((p) => p.id === you)?.name;
    const ready = room.ready.includes(you);
    const line = (big: string, small = ''): HTMLElement =>
      h('p', { role: 'status' }, h('b', {}, big), ...(small ? [h('span', {}, small)] : []));
    let content: HTMLElement[];
    if (status) content = [line(status)];
    else if (room.players) {
      content = [line(nowPlaying(room)), button('Watch', on.watch)];
    } else {
      const need = missing(room);
      const others = waitingFor(room, you);
      const seated = room.seats.includes(you);
      const game = gameName(room.setup.game);
      const next = room.resuming ? `Going on with ${game}` : `Next: ${game}`;
      const state =
        need ??
        (ready
          ? `You are ready. Waiting for ${others.join(', ')}`
          : others.length
            ? `Not ready yet: ${others.join(', ')}`
            : seated && room.ready.length
              ? 'Everyone else is ready'
              : '');
      const news = room.change ? changeText(room.change, me) : 'Nothing decided yet';
      content = [line(news, [next, state].filter(Boolean).join('. '))];
      if (seated && !need) {
        content.push(
          ready
            ? button('Not yet', () => on.ready(false))
            : button("I'm ready", () => on.ready(true), 'gold'),
        );
      } else if (!seated && room.seats.includes(null)) {
        content.push(button('Join in', on.open));
      }
    }
    this.el.replaceChildren(
      h(
        'button',
        { class: 'plate-button', 'aria-label': `Room ${room.code}`, click: on.open },
        h('small', {}, 'Room'),
        h('b', {}, room.code),
      ),
      ...content,
    );
  }
}

/** "9-ball: Ann against Noor". */
export function nowPlaying(room: RoomView): string {
  const ids = room.players!;
  const names = ids.map((id) => room.people.find((p) => p.id === id)?.name ?? 'Empty seat');
  const { game, darts } = room.setup;
  const teams = sidesFor(ids.length, game !== 'darts' || darts.pairs);
  return `${gameName(room.setup.game)}: ${lineUp(names, teams)}`;
}
