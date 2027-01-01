import { Group } from 'three';
import { SIPS, type Standing } from '../../game/drinks';
import { makeGlass, type GlassModel } from '../glasses';

/** The glasses that stand about the room, ours and those of friends. In room coordinates. */
export class Shelf {
  readonly group = new Group();
  private readonly shown = new Map<string, GlassModel>();

  set(list: readonly Standing[]): void {
    const wanted = new Set<string>();
    for (const g of list) {
      const key = [g.id, g.x.toFixed(3), g.y.toFixed(3), g.z.toFixed(3)].join();
      wanted.add(key);
      let glass = this.shown.get(key);
      if (!glass) {
        glass = makeGlass(g.id);
        glass.group.position.set(g.x, g.y, g.z);
        this.group.add(glass.group);
        this.shown.set(key, glass);
      }
      glass.fill(g.sips / SIPS);
    }
    for (const [key, glass] of this.shown) {
      if (wanted.has(key)) continue;
      glass.dispose();
      this.shown.delete(key);
    }
  }
}
