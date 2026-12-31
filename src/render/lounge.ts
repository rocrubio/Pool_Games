import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector2,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Table } from '../physics/table';
import {
  beamTexture,
  neonTexture,
  pictureTexture,
  rugTexture,
  wallTexture,
  woodTexture,
} from './textures';

export const FLOOR_Y = -0.82;
const LAMP_Y = 1.15;
/** Half the length and width of the room, and its height. */
const ROOM = { x: 7, z: 5.5, h: 3.6 };
const WAINSCOT = 1.05;

/** What the balls reflect: a dark room with the lamps above the table. */
export function environment(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  s.background = new Color('#0a0706');
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: Color) => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: c, side: 2 }));
    m.position.set(x, y, z);
    s.add(m);
  };
  for (const x of [-2.4, 0, 2.4]) box(1.3, 0.05, 0.9, x, 4, 0, new Color(16, 12.5, 8.5));
  box(5, 0.8, 0.1, 0, 0.8, -7, new Color(1.6, 0.35, 0.2));
  box(0.1, 1.2, 4, -7, 0.6, 0, new Color(0.2, 0.5, 0.7));
  box(20, 0.1, 20, 0, -3, 0, new Color(0.05, 0.035, 0.025));
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(s, 0.02);
  pmrem.dispose();
  return texture;
}

/** The room and its lights, sized to the table. */
export class Lounge {
  readonly group = new Group();
  private readonly lamps = new Group();
  private readonly beams: Mesh[] = [];
  private readonly spots: SpotLight[] = [];

  constructor(table: Table) {
    const g = this.group;
    const snooker = table.spec.kind === 'snooker';
    g.add(new HemisphereLight('#ffdfb8', '#4a3022', 0.6), this.lamps);
    const signGlow = new PointLight('#ff5a36', 12, 9);
    signGlow.position.set(6.2, FLOOR_Y + 2.5, 0);
    const barGlow = new PointLight('#ffb066', 6, 7);
    barGlow.position.set(5.2, FLOOR_Y + 1.5, 0);
    const sideGlow = new PointLight('#2f9ac4', 13, 10);
    sideGlow.position.set(-6, 0.9, 1);
    g.add(signGlow, barGlow, sideGlow);

    const shade = new MeshStandardMaterial({
      color: '#d8b98a',
      emissive: '#ffcf8f',
      emissiveIntensity: 0.55,
      side: BackSide,
    });
    const shadeOut = new MeshStandardMaterial({ color: '#0f3325', roughness: 0.3, metalness: 0.3 });
    const brass = new MeshStandardMaterial({ color: '#b08a4c', metalness: 0.9, roughness: 0.3 });
    const bulb = new MeshBasicMaterial({ color: new Color(2.4, 1.9, 1.3) });
    for (const x of snooker ? [-1.2, 0, 1.2] : [-0.7, 0.7]) {
      const lamp = new Group();
      lamp.position.set(x, LAMP_Y, 0);
      const cone = new CylinderGeometry(0.07, 0.25, 0.2, 40, 1, true);
      const rim = new Mesh(new TorusGeometry(0.25, 0.006, 8, 48).rotateX(Math.PI / 2), brass);
      rim.position.y = -0.1;
      const cap = new Mesh(new CylinderGeometry(0.03, 0.072, 0.05, 24), brass);
      cap.position.y = 0.12;
      const light = new Mesh(new SphereGeometry(0.045, 20, 12), bulb);
      const cord = new Mesh(new CylinderGeometry(0.005, 0.005, 1.6, 6), shadeOut);
      cord.position.y = 0.94;
      lamp.add(new Mesh(cone, shadeOut), new Mesh(cone, shade), rim, cap, light, cord);
      this.lamps.add(lamp);

      const spot = new SpotLight('#ffe2b8', snooker ? 6.5 : 7.5, 7, 1.12, 0.65, 1.7);
      spot.position.set(x, LAMP_Y - 0.03, 0);
      spot.target.position.set(x, 0, 0);
      spot.shadow.camera.near = 0.3;
      spot.shadow.camera.far = 3;
      spot.shadow.bias = -0.0006;
      spot.shadow.normalBias = 0.006;
      spot.shadow.radius = 2.5;
      this.spots.push(spot);
      g.add(spot, spot.target);
    }
  }

  /** Everything that is only there to look at. */
  furnish(board: Texture): void {
    const g = this.group;
    this.addBeams();
    this.addRoom(g);
    // Built facing -z, then turned: the bar is where the players look on the break.
    const end = new Group();
    end.rotation.y = -Math.PI / 2;
    end.position.x = ROOM.x - ROOM.z;
    g.add(end);
    this.addBar(end, board);
    this.addSides(g);
  }

  /** Faint light in the air under each lamp. */
  private addBeams(): void {
    const air = new MeshBasicMaterial({
      map: beamTexture(),
      transparent: true,
      opacity: 0.05,
      blending: AdditiveBlending,
      side: DoubleSide,
      depthWrite: false,
    });
    for (const lamp of [...this.lamps.children]) {
      const beam = new Mesh(new CylinderGeometry(0.24, 0.95, 0.95, 40, 1, true), air);
      beam.position.set(lamp.position.x, LAMP_Y - 0.58, 0);
      this.lamps.add(beam);
      this.beams.push(beam);
    }
  }

  private addRoom(g: Group): void {
    const flat = (w: number, h: number, m: MeshStandardMaterial, y: number): Mesh => {
      const p = new Mesh(new PlaneGeometry(w, h).rotateX(-Math.PI / 2), m);
      p.position.y = y;
      p.receiveShadow = true;
      g.add(p);
      return p;
    };
    const boards = woodTexture('#3a2316', '#0b0503', 21, [4, 4], 8);
    flat(
      2 * ROOM.x,
      2 * ROOM.z,
      new MeshStandardMaterial({ map: boards, roughness: 0.42 }),
      FLOOR_Y,
    );
    flat(6.2, 4.2, new MeshStandardMaterial({ map: rugTexture(), roughness: 1 }), FLOOR_Y + 0.006);

    const paper = new MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 });
    const panel = this.panel;
    const lip = new MeshStandardMaterial({ color: '#5b3220', roughness: 0.35 });
    const box = (w: number, h: number, d: number, m: MeshStandardMaterial, to: Group) => {
      const b = new Mesh(new BoxGeometry(w, h, d), m);
      to.add(b);
      return b;
    };
    for (const [length, distance, turn] of [
      [2 * ROOM.z, ROOM.x, Math.PI / 2],
      [2 * ROOM.x, ROOM.z, 0],
      [2 * ROOM.z, ROOM.x, -Math.PI / 2],
      [2 * ROOM.x, ROOM.z, Math.PI],
    ] as const) {
      const wall = new Group();
      wall.rotation.y = turn;
      const face = new Mesh(new PlaneGeometry(length, ROOM.h), paper);
      face.position.set(0, FLOOR_Y + ROOM.h / 2, -distance);
      wall.add(face);
      box(length, WAINSCOT, 0.04, panel, wall).position.set(
        0,
        FLOOR_Y + WAINSCOT / 2,
        -distance + 0.02,
      );
      box(length, 0.05, 0.09, lip, wall).position.set(0, FLOOR_Y + WAINSCOT, -distance + 0.045);
      box(length, 0.12, 0.06, lip, wall).position.set(0, FLOOR_Y + 0.06, -distance + 0.03);
      const n = Math.floor(length / 0.9);
      const fields = new InstancedMesh(new BoxGeometry(0.68, 0.7, 0.03), lip, n);
      const at = new Object3D();
      for (let i = 0; i < n; i++) {
        at.position.set((i - (n - 1) / 2) * 0.9, FLOOR_Y + 0.56, -distance + 0.045);
        at.updateMatrix();
        fields.setMatrixAt(i, at.matrix);
      }
      wall.add(fields);
      g.add(wall);
    }
    const roof = new Mesh(
      new PlaneGeometry(2 * ROOM.x, 2 * ROOM.z).rotateX(Math.PI / 2),
      new MeshStandardMaterial({ color: '#1d1210', roughness: 1 }),
    );
    roof.position.y = FLOOR_Y + ROOM.h;
    g.add(roof);
  }

  private readonly panel = new MeshStandardMaterial({ color: '#43241a', roughness: 0.4 });

  private addBar(end: Group, board: Texture): void {
    const wall = -ROOM.z;
    const top = new MeshStandardMaterial({
      map: woodTexture('#6b3420', '#1d0a05', 5, [1.4, 1.4]),
      roughness: 0.2,
    });
    const brass = new MeshStandardMaterial({ color: '#b08a4c', metalness: 0.9, roughness: 0.28 });
    const put = (m: Mesh, x: number, y: number, z: number): Mesh => {
      m.position.set(x, FLOOR_Y + y, wall + z);
      end.add(m);
      return m;
    };
    put(new Mesh(new BoxGeometry(6, 1.06, 0.55), this.panel), 0, 0.53, 1);
    put(new Mesh(new BoxGeometry(6.2, 0.06, 0.75), top), 0, 1.09, 1.02);
    for (let i = 0; i < 7; i++) {
      put(new Mesh(new BoxGeometry(0.7, 0.72, 0.03), top), (i - 3) * 0.84, 0.56, 1.29);
    }
    const strip = new MeshBasicMaterial({ color: new Color(2.2, 1.2, 0.5) });
    put(new Mesh(new BoxGeometry(5.9, 0.012, 0.012), strip), 0, 1.045, 1.33);
    put(
      new Mesh(new CylinderGeometry(0.022, 0.022, 6, 12).rotateZ(Math.PI / 2), brass),
      0,
      0.2,
      1.46,
    );

    const mirror = new MeshStandardMaterial({ color: '#6c7f86', metalness: 0.8, roughness: 0.42 });
    put(new Mesh(new PlaneGeometry(4.2, 0.82), mirror), 0, 1.56, 0.06);
    for (const y of [1.2, 1.62]) {
      put(new Mesh(new BoxGeometry(4.4, 0.035, 0.28), top), 0, y, 0.2);
      put(new Mesh(new BoxGeometry(4.3, 0.008, 0.008), strip), 0, y + 0.022, 0.08);
    }
    this.addBottles(end, wall + 0.22);

    const sign = new Mesh(
      new PlaneGeometry(3.4, 0.85),
      new MeshBasicMaterial({
        map: neonTexture('Last Frame', '#ff5a36'),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    put(sign, 0, 2.27, 0.1);

    const frame = new MeshStandardMaterial({ color: '#3a1d12', roughness: 0.35 });
    put(new Mesh(new BoxGeometry(1.72, 1.04, 0.05), frame), 3.2, 1.62, 0.04);
    const face = new MeshStandardMaterial({
      map: board,
      emissive: '#ffffff',
      emissiveMap: board,
      emissiveIntensity: 0.55,
      roughness: 0.7,
    });
    put(new Mesh(new PlaneGeometry(1.6, 0.93), face), 3.2, 1.62, 0.07);

    const seat = new MeshStandardMaterial({ color: '#5a1c1c', roughness: 0.45 });
    for (const x of [-2.2, -0.75, 0.75, 2.2]) {
      put(new Mesh(new CylinderGeometry(0.18, 0.17, 0.08, 28), seat), x, 0.76, 1.85);
      put(new Mesh(new CylinderGeometry(0.022, 0.022, 0.72, 12), brass), x, 0.36, 1.85);
      put(new Mesh(new CylinderGeometry(0.17, 0.2, 0.025, 28), brass), x, 0.015, 1.85);
      put(
        new Mesh(new TorusGeometry(0.13, 0.01, 8, 28).rotateX(Math.PI / 2), brass),
        x,
        0.28,
        1.85,
      );
    }
  }

  private addBottles(end: Group, z: number): void {
    const outline = [
      [0, 0],
      [0.036, 0],
      [0.038, 0.01],
      [0.038, 0.17],
      [0.03, 0.2],
      [0.013, 0.225],
      [0.012, 0.29],
      [0.015, 0.292],
      [0.015, 0.305],
      [0, 0.305],
    ].map(([x, y]) => new Vector2(x, y));
    const glass = new MeshStandardMaterial({ roughness: 0.08, metalness: 0.1, envMapIntensity: 2 });
    const n = 38;
    const bottles = new InstancedMesh(new LatheGeometry(outline, 16), glass, n);
    const at = new Object3D();
    const colours = ['#8a5418', '#1f5a38', '#7c2420', '#2a5475', '#b98a3a', '#3c2a1c'];
    for (let i = 0; i < n; i++) {
      const row = i < n / 2 ? 0 : 1;
      const k = row ? i - n / 2 : i;
      at.position.set(-2 + k * 0.222 + ((i * 13) % 5) * 0.008, FLOOR_Y + (row ? 1.64 : 1.22), z);
      at.scale.set(1 + ((i * 5) % 3) * 0.12, 0.82 + ((i * 7) % 5) * 0.07, 1 + ((i * 5) % 3) * 0.12);
      at.updateMatrix();
      bottles.setMatrixAt(i, at.matrix);
      bottles.setColorAt(
        i,
        new Color(colours[(i * 5 + row) % colours.length]!).multiplyScalar(1.6),
      );
    }
    end.add(bottles);
  }

  /** Pictures, wall lights and a rack of cues along the long walls. */
  private addSides(g: Group): void {
    const frame = new MeshStandardMaterial({ color: '#8c6a34', metalness: 0.6, roughness: 0.4 });
    const warm = new MeshBasicMaterial({ color: new Color(2, 1.35, 0.75) });
    const pine = new MeshStandardMaterial({ color: '#d9b67c', roughness: 0.4 });
    const dark = new MeshStandardMaterial({ color: '#24130e', roughness: 0.4 });
    let picture = 0;
    for (const turn of [0, Math.PI]) {
      const side = new Group();
      side.rotation.y = turn;
      const put = (m: Mesh, x: number, y: number, z: number): void => {
        m.position.set(x, FLOOR_Y + y, -ROOM.z + z);
        side.add(m);
      };
      for (const x of [-4.4, 1.6, 4.4]) {
        const art = new MeshStandardMaterial({
          map: pictureTexture(picture++ % 4),
          roughness: 0.6,
        });
        put(new Mesh(new BoxGeometry(1.08, 0.83, 0.04), frame), x, 1.9, 0.02);
        put(new Mesh(new PlaneGeometry(0.98, 0.73), art), x, 1.9, 0.045);
      }
      for (const x of [-2.9, 3]) {
        put(new Mesh(new CylinderGeometry(0.09, 0.06, 0.2, 20), warm), x, 2.05, 0.12);
        put(new Mesh(new BoxGeometry(0.05, 0.2, 0.08), frame), x, 1.92, 0.04);
      }
      put(new Mesh(new BoxGeometry(1.1, 0.06, 0.12), dark), -1, 2.35, 0.06);
      put(new Mesh(new BoxGeometry(1.1, 0.08, 0.16), dark), -1, 1.12, 0.1);
      for (let i = 0; i < 6; i++) {
        const x = -1.42 + i * 0.17;
        put(new Mesh(new CylinderGeometry(0.0065, 0.0105, 0.75, 10), pine), x, 2.24, 0.1);
        put(new Mesh(new CylinderGeometry(0.0105, 0.0145, 0.72, 10), dark), x, 1.505, 0.1);
      }
      g.add(side);
    }
  }

  /** Low uses cheap materials. Call again after `furnish`. */
  setDetail(q: 'low' | 'medium' | 'high'): void {
    const on = q === 'low';
    // The light in the air covers most of the screen, which is slow to draw.
    for (const b of this.beams) b.visible = q === 'high';
    this.group.traverse((o) => {
      const m = o as Mesh;
      const full = (m.userData.full ?? m.material) as MeshStandardMaterial | undefined;
      if (!full?.isMeshStandardMaterial) return;
      m.userData.full = full;
      if (!on) {
        m.material = full;
        return;
      }
      let plain = this.plain.get(full);
      if (!plain) {
        const { color, map, side, emissive, emissiveMap, emissiveIntensity } = full;
        plain = new MeshLambertMaterial({
          color,
          map,
          side,
          emissive,
          emissiveMap,
          emissiveIntensity,
        });
        this.plain.set(full, plain);
      }
      m.material = plain;
    });
  }

  private readonly plain = new Map<MeshStandardMaterial, MeshLambertMaterial>();

  /** The shades would block the view from above. */
  setLampsVisible(on: boolean): void {
    this.lamps.visible = on;
  }

  setShadows(size: number): void {
    for (const s of this.spots) {
      s.castShadow = size > 0;
      if (size > 0) s.shadow.mapSize.set(size, size);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
  }
}
