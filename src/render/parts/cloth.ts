import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshLambertMaterial,
  Shape,
  ShapeGeometry,
  type IUniform,
  type Texture,
} from 'three';
import type { CushionPiece, Pt, Table } from '../../physics/table';
import { v3 } from '../space';
import { SHADE_SCALE } from '../textures';
import { grid, merge, paint } from './mesh';
import { bedOutline, cuts, turn } from './outline';

/** Nose to foot of a cushion: how far in from the edge, and how high above the nose line. */
const NOSE: readonly (readonly [number, number])[] = [
  [0.0046, 0.0033],
  [0.0028, 0.0028],
  [0.0013, 0.0018],
  [0.0003, 0.0005],
  [0.0001, -0.0012],
  [0.0012, -0.003],
  [0.0027, -0.0056],
  [0.0043, -0.0105],
];
const FOOT = 0.0062;
/** Baked light: the rubber below the nose lies in its own shadow. */
const NOSE_LIGHT = [1, 1.02, 1.06, 1.04, 0.95, 0.8, 0.66, 0.52, 0.16];

function inward(line: readonly Pt[], i: number): Pt {
  const a = line[Math.max(0, i - 1)]!;
  const b = line[Math.min(line.length - 1, i + 1)]!;
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  // Pieces run clockwise, so the rubber is on the left.
  return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
}

function cushion(t: Table, railTop: number, { nose, back }: CushionPiece): BufferGeometry {
  const depth = t.spec.cushionDepth;
  const edge = railTop - 0.0015;
  const line: Pt[] = [];
  const rear: Pt[] = [];
  /** How far the inner lines may go in: at a tight corner they meet at its centre. */
  const limit: number[] = [];
  const round = Math.min(t.spec.corner.round, t.spec.side.round) / FOOT;
  nose.forEach((p, i) => {
    line.push(p);
    rear.push(back[i]!);
    limit.push(round);
    const q = nose[i + 1];
    const l = q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
    if (!q || l < 0.03) return;
    // Long straight stretches go to full depth a little way from their ends.
    const r = back[i + 1]!;
    for (const k of [0.014 / l, 1 - 0.014 / l]) {
      line.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
      rear.push({ x: back[i]!.x + (r.x - back[i]!.x) * k, y: back[i]!.y + (r.y - back[i]!.y) * k });
      limit.push(1);
    }
  });
  const columns = line.map((p, i) => {
    const b = rear[i]!;
    const room = Math.hypot(b.x - p.x, b.y - p.y);
    const n = inward(line, i);
    const slope = (edge - t.noseZ - NOSE[0]![1]) * (1 - room / depth);
    const reach = Math.min(1, room / 0.02, limit[i]!);
    const at = (d: number, z: number) => v3(p.x + n.x * d * reach, p.y + n.y * d * reach, z);
    const top = NOSE.map(([d, up]) => at(d, t.noseZ + up + slope));
    // Straight back from the first line, so that no two columns cross.
    const d = NOSE[0]![0] * reach;
    const [bx, by] = room > 1e-6 ? [(b.x - p.x) / room, (b.y - p.y) / room] : [0, 0];
    const gone = d * (n.x * bx + n.y * by);
    const left = Math.max(0, room - gone);
    return [v3(p.x + n.x * d + bx * left, p.y + n.y * d + by * left, edge), ...top, at(FOOT, 0)];
  });
  const rows = columns[0]!.map((_, r) => columns.map((c) => c[r]!));
  const down = [0, 0.042, 0.046, 0.049, 0.051, 0.053, 0.055, 0.058, 0.062, 0.09];
  const alongX = Math.abs(nose[0]!.x - nose.at(-1)!.x) > Math.abs(nose[0]!.y - nose.at(-1)!.y);
  return grid(rows, {
    uv: (r, _, p) => [alongX ? p.x : p.z, down[r]!],
    shade: (r) => (r === 0 ? 0.8 : NOSE_LIGHT[r - 1]!),
  });
}

/** Cloth pulled over the edge of the slate into a pocket. */
function drop(t: Table, i: number): BufferGeometry {
  const { p, a0, a1 } = cuts(t)[i]!;
  const sweep = turn(a1 - a0);
  const rows = (
    [
      [0, 0],
      [0.0025, -0.0008],
      [0.005, -0.0045],
      [0.0055, -0.032],
    ] as const
  ).map(([d, z]) =>
    Array.from({ length: 25 }, (_, k) => {
      const a = a0 + (sweep * k) / 24;
      return v3(p.x + Math.cos(a) * (p.r - d), p.y + Math.sin(a) * (p.r - d), z);
    }),
  );
  return grid(rows, {
    uv: (r, _, q) => [q.x, q.z + r * 0.01],
    shade: (r) => [0.62, 0.5, 0.26, 0.03][r]!,
  });
}

/** Half the size of the bed, cloth under the cushions included. */
export const bedSize = (t: Table): [number, number] => [
  t.halfL + t.spec.cushionDepth,
  t.halfW + t.spec.cushionDepth,
];

/** Bed and cushions in one piece. `shadeUv` finds the baked light of the bed. */
export function clothGeometry(t: Table, railTop: number): BufferGeometry {
  const [sx, sy] = bedSize(t);
  const bed = paint(
    new ShapeGeometry(bedOutline(new Shape(), t), 24).rotateX(-Math.PI / 2),
    '#ffffff',
  );
  const flat = bed.getAttribute('position').count;
  const g = merge([
    bed,
    ...t.pieces.map((p) => cushion(t, railTop, p)),
    ...t.pockets.map((_, i) => drop(t, i)),
  ]);
  const pos = g.getAttribute('position');
  const uv: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    if (i < flat) uv.push((pos.getX(i) + sx) / 2 / sx, (sy - pos.getZ(i)) / 2 / sy);
    else uv.push(0.0005, 0.0005);
  }
  g.setAttribute('shadeUv', new Float32BufferAttribute(uv, 2));
  return g;
}

export class ClothMaterial extends MeshLambertMaterial {
  private readonly shade: IUniform<Texture | null> = { value: null };
  private readonly glow: IUniform<number>;

  /** `glow` is light the cloth has without any lamp, for tables that are only scenery. */
  constructor(colour: string, glow = 0) {
    super({ color: colour, side: DoubleSide, vertexColors: true });
    this.glow = { value: glow };
    this.defines = {};
    this.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { shade: this.shade, glow: this.glow });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec2 shadeUv; varying vec2 vShade;',
        )
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvShade = shadeUv;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D shade; uniform float glow; varying vec2 vShade;',
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef SHADE
            diffuseColor.rgb *= texture2D(shade, vShade).rgb * ${SHADE_SCALE.toFixed(3)};
          #endif
          // The underside of the bed is slate in the dark.
          if (cameraPosition.y < 0.0) diffuseColor.rgb *= 0.04;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // Faces that look away from the lamps still get light back from the bed.
          float facing = (vec4(normal, 0.0) * viewMatrix).y;
          totalEmissiveRadiance += diffuseColor.rgb * (glow + 0.3 * clamp(0.55 - facing, 0.0, 1.0));`,
        );
    };
    this.customProgramCacheKey = () => 'cloth';
  }

  /** Adds the weave and the baked light. */
  dress(weave: Texture, shade: Texture): void {
    this.map = weave;
    this.shade.value = shade;
    this.defines = { SHADE: '' };
    this.needsUpdate = true;
  }
}
