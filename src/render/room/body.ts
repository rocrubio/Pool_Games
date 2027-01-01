import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { makeFigure, type Figure } from '../../characters/figures';
import type { AvatarLook } from '../../characters/look';
import type { CueHold } from '../../characters/reach';
import type { DrinkId } from '../../game/drinks';
import { makeGlass, type GlassModel } from '../glasses';
import { contactTexture } from '../textures';
import { FLOOR_Y } from './plan';

/** Ground covered by one step at full swing, in metres. */
const STEP = 0.68;
/** How the hand of a raised forearm is turned, so that a glass in it stands upright. */
const UPRIGHT = 1.75;

let shade: { g: PlaneGeometry; m: MeshBasicMaterial } | undefined;

/** Somebody put together from choices, who walks, bends over a table and carries a glass. */
export class Body {
  readonly group = new Group();
  private readonly figure: Figure;
  private glass: GlassModel | undefined;
  private gait = 0;
  private stride = 0;
  private hold = 0;
  private bend = 0;
  /** What the arms should do. */
  bent = false;
  /** The cue in their hands while bent, in their own space. Stays until the next one. */
  cue: CueHold | undefined;

  constructor(
    readonly look: AvatarLook,
    private layer = 0,
  ) {
    this.figure = makeFigure(look);
    shade ??= {
      g: new PlaneGeometry(0.85, 0.7).rotateX(-Math.PI / 2),
      m: new MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false }),
    };
    const under = new Mesh(shade.g, shade.m);
    under.position.y = 0.012;
    this.group.add(this.figure.group, under);
    this.group.position.y = FLOOR_Y;
    this.setLayer(layer);
  }

  /** On which layer it is drawn: see `OWN_LAYER`. */
  setLayer(layer: number): void {
    this.layer = layer;
    this.group.traverse((o) => o.layers.set(layer));
  }

  carry(id: DrinkId | undefined): void {
    if (this.glass?.id === id) return;
    this.glass?.dispose();
    this.glass = id && makeGlass(id);
    if (!this.glass) return;
    const { group } = this.glass;
    group.position.set(0.036, -0.075, -0.05);
    group.rotation.x = UPRIGHT;
    group.traverse((o) => o.layers.set(this.layer));
    this.figure.hand.add(group);
  }

  lookAt(p: { x: number; y: number; z: number } | undefined): void {
    this.figure.lookAt(p);
  }

  react(mood: 'happy' | 'sad'): void {
    this.figure.react(mood);
  }

  /** `speed` in metres a second, below zero backwards. */
  update(t: number, dt: number, speed: number): void {
    const { act } = this.figure;
    const ease = (a: number, b: number, k: number): number => b + (a - b) * Math.exp(-k * dt);
    this.gait = ease(this.gait, Math.min(1, Math.abs(speed) / 1.3), 9);
    this.stride += ((speed * dt) / (STEP * Math.max(0.4, this.gait))) * Math.PI;
    // Now and then a sip.
    const sip = this.glass ? Math.max(0, Math.sin(t * 0.37 + this.group.id)) ** 30 * 0.45 : 0;
    this.hold = ease(this.hold, this.glass && !this.bent ? 1 + sip : 0, 6);
    this.bend = ease(this.bend, this.bent ? 1 : 0, 4);
    act.gait = this.gait;
    act.stride = this.stride;
    act.hold = this.hold;
    act.bend = this.bend;
    act.cue = this.cue;
    if (this.glass) this.glass.group.visible = !this.bent;
    this.figure.update(t, dt);
  }

  dispose(): void {
    this.glass?.dispose();
    this.figure.dispose();
    this.group.removeFromParent();
  }
}
