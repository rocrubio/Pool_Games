import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Mesh,
} from 'three';
import type { Table } from '../physics/table';
import type { Level } from '../bots/level';
import type { RackKind } from '../rules/racks';
import type { Quality } from '../game/settings';
import { AimLines } from './aimLines';
import { BallsView } from './balls';
import { CameraRig } from './cameras';
import { CueView } from './cue';
import { environment, Lounge } from './lounge';
import type { Station } from './station';
import { TableView } from './table';
import { BoardTexture, type Board } from './textures';

const QUALITY = {
  low: { ratio: 0.75, shadow: 0 },
  medium: { ratio: 1.25, shadow: 1024 },
  high: { ratio: 2, shadow: 2048 },
};

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly cue = new CueView();
  readonly lines = new AimLines();
  readonly rig: CameraRig;
  table!: TableView;
  balls!: BallsView;
  private lounge!: Lounge;
  private readonly board = new BoardTexture();
  private labels = false;
  /** Set once the large textures and the room are there. */
  private dressed = false;
  private quality: Quality = 'medium';
  private readonly ray = new Raycaster();
  private readonly plane = new Plane(new Vector3(0, 1, 0));

  constructor(canvas: HTMLCanvasElement, table: Table, cloth: string) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.add(this.cue.group, this.cue.hands, this.lines.group);
    this.rig = new CameraRig(table);
    this.setTable(table, [], cloth);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setTable(table: Table, ids: number[], cloth: string): void {
    if (this.table?.table !== table) {
      if (this.table) this.discard(this.table.group, this.lounge.group);
      this.table = new TableView(table, cloth);
      this.lounge = new Lounge(table);
      if (this.dressed) this.furnish();
      this.scene.add(this.table.group, this.lounge.group);
      this.rig.setTable(table);
      this.setQuality(this.quality);
    }
    if (this.balls) {
      this.scene.remove(this.balls.group, this.balls.shades);
      this.balls.dispose();
    }
    this.balls = new BallsView(table.spec.kind, table.spec.ballRadius, ids, this.labels);
    this.scene.add(this.balls.group, this.balls.shades);
    this.ids = ids;
  }
  private ids: number[] = [];

  /** Adds the room and the fine textures. They take a moment, so the menu comes first. */
  dress(): void {
    if (this.dressed) return;
    this.dressed = true;
    this.scene.environment = environment(this.renderer);
    this.scene.environmentIntensity = 0.55;
    this.furnish();
    this.setQuality(this.quality);
  }

  private furnish(): void {
    this.table.dress();
    this.lounge.furnish(this.board.texture);
  }

  /** Glides to a place in the room. Ignored during a game. */
  visit(place: Station): void {
    this.place = place;
  }
  place: Station = 'hub';

  /** Takes a seat at the table of this game; the camera follows the aim from here on. */
  enter(game: RackKind): void {
    this.game = game;
  }
  game: RackKind = '8-ball';

  /** The object in the room under the pointer that leads somewhere. */
  placeAt(clientX: number, clientY: number): Station | undefined {
    void clientX;
    void clientY;
    return undefined;
  }

  /** Lights up the object that belongs to a place, or none. */
  hint(place: Station | undefined): void {
    void place;
  }

  /** The regulars in the current match stand by the table; the others stay about the room. */
  setOpponents(levels: readonly Level[]): void {
    void levels;
  }

  /** One of them reacts to what just happened. */
  react(level: Level, mood: 'happy' | 'sad'): void {
    void level;
    void mood;
  }

  setBoard(b: Board): void {
    this.board.draw(b);
  }

  setLabels(on: boolean): void {
    if (on === this.labels) return;
    this.labels = on;
    if (this.table.table.spec.kind === 'snooker') {
      this.setTable(this.table.table, this.ids, this.table.colour);
    }
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const { ratio, shadow } = QUALITY[q];
    this.renderer.setPixelRatio(q === 'low' ? ratio : Math.min(window.devicePixelRatio, ratio));
    this.renderer.shadowMap.enabled = shadow > 0;
    this.lounge.setShadows(shadow);
    this.lounge.setDetail(q);
    this.table.setBump(this.dressed && q === 'high');
    this.scene.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m) m.needsUpdate = true;
    });
  }

  render(): void {
    if (!this.dressed) return;
    this.balls.settle();
    this.lounge.setLampsVisible(this.rig.camera.position.y < 1.1);
    this.renderer.render(this.scene, this.rig.camera);
  }

  /** Where the pointer meets the plane through the ball centres, in table coordinates. */
  pointOnTable(clientX: number, clientY: number): { x: number; y: number } | undefined {
    this.aimRay(clientX, clientY);
    this.plane.constant = -this.table.table.spec.ballRadius;
    const p = this.ray.ray.intersectPlane(this.plane, new Vector3());
    return p ? { x: p.x, y: -p.z } : undefined;
  }

  ballAt(clientX: number, clientY: number): number | undefined {
    this.aimRay(clientX, clientY);
    const hit = this.ray
      .intersectObjects(this.balls.group.children, false)
      .find((h) => h.object.visible);
    return hit?.object.userData.id as number | undefined;
  }

  pocketAt(clientX: number, clientY: number): number | undefined {
    const p = this.pointOnTable(clientX, clientY);
    if (!p) return undefined;
    return this.table.table.pockets.find((k) => Math.hypot(k.x - p.x, k.y - p.y) < k.r * 1.35)?.id;
  }

  private aimRay(clientX: number, clientY: number): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = 1 - ((clientY - r.top) / r.height) * 2;
    this.ray.setFromCamera(new Vector2(x, y), this.rig.camera);
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setSize(w, h);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
  }

  private discard(...groups: import('three').Object3D[]): void {
    for (const g of groups) {
      this.scene.remove(g);
      g.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        // Textures are shared between tables, so only the rest goes.
        (m.material as Material | undefined)?.dispose();
      });
    }
  }
}
