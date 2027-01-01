import type { Place } from '../net/protocol';
import type { Seated } from '../render/room/guests';
import { VISITS } from '../render/room/plan';
import type { View } from '../render/view';
import type { Held, Standing } from './drinks';
import type { MatchSession } from './matchSession';
import type { SidePerson } from './side/types';
import type { RoomClient } from './roomClient';
import type { Walker } from './walker';

/** Metres per second at which the steps of a figure look right at full gait. */
const FULL_PACE = 3.3;

interface Now {
  playing: boolean;
  walker: Walker;
  glass: Held | undefined;
  standing: readonly Standing[];
  match: MatchSession | undefined;
  /** Who stands at the foosball table or the dart line. */
  side: readonly SidePerson[];
  /** Where the cue ball was or is, and which way it goes. */
  shot: { x: number; y: number; angle: number };
}

/** Shows the friends in the room in our club, and us in theirs. */
export class Company {
  private shown = false;

  constructor(
    private readonly view: View,
    private readonly room: RoomClient,
  ) {}

  update(now: Now): void {
    const { view, room } = this;
    if (!room.online?.room) {
      if (this.shown) {
        view.setGuests([]);
        view.seatGuests([]);
      }
      this.shown = false;
      return;
    }
    this.shown = true;
    const others = room.others();
    view.setGuests(
      others.map(({ id, name, look, glass, place }) => ({
        id,
        name,
        look,
        glass,
        at: place,
      })),
    );
    view.seatGuests(this.players(now));
    if (!now.playing) room.move(this.whereabouts(now.walker));
    room.setGlasses(now.glass, now.standing);
  }

  /** Whoever is busy at the bar or the mirror stands there for the others. */
  private whereabouts(w: Walker): Place {
    const there = VISITS[this.view.place];
    if (there) {
      // Several at the bar stand side by side.
      const i = this.view.place === 'bar' ? this.room.number : 0;
      return { ...there, x: there.x + i * 0.62, gait: 0 };
    }
    return { x: w.x, z: w.z, turn: w.turn, gait: Math.min(1, w.speed / FULL_PACE) };
  }

  /** The friends who sit at the table, and the shot of the one whose turn it is. */
  private players({ match, side, shot }: Now): Seated[] {
    const { online, room } = this.room;
    if (!room?.players || (!match && !side.length)) return [];
    return room.players.flatMap((id, seat): Seated[] => {
      const person = room.people.find((p) => p.id === id);
      if (!person || person.bot || id === online!.you) return [];
      const at = side.find((p) => p.seat === seat);
      if (at) return [{ id: person.id, at }];
      return [{ id: person.id, shot: match?.aiming && seat === match.seat ? shot : undefined }];
    });
  }
}
