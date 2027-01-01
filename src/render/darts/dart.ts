/* A steel-tip dart, its point at the origin and pointing along -z. */
import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three';
import { merge, paint } from '../parts/mesh';

export const DART_LENGTH = 0.158;

/** One colour of flights for each player or side. */
export const DART_COLOURS = ['#c9302a', '#2f6fd0', '#e0b23c', '#2fa45c'] as const;

const turned = (
  outline: readonly (readonly [number, number])[],
  colour: string,
): BufferGeometry => {
  const g = new LatheGeometry(
    outline.map(([r, y]) => new Vector2(r, y)),
    14,
  );
  return paint(g.rotateX(Math.PI / 2), colour);
};

/** Two crossed vanes, so four fins. */
function flights(colour: string): BufferGeometry[] {
  const shape: readonly (readonly [number, number])[] = [
    [0.108, 0.002],
    [0.128, 0.019],
    [0.152, 0.019],
    [0.158, 0.012],
    [0.15, 0.002],
  ];
  return [0, 1, 2, 3].map((k) => {
    const pos: number[] = [];
    for (let i = 1; i + 1 < shape.length; i++) {
      for (const j of [0, i, i + 1]) pos.push(shape[j]![1], 0, shape[j]![0]);
    }
    // Both faces.
    const back: number[] = [];
    for (let i = 0; i < pos.length; i += 9) {
      back.push(...pos.slice(i, i + 3), ...pos.slice(i + 6, i + 9), ...pos.slice(i + 3, i + 6));
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([...pos, ...back], 3));
    g.setAttribute(
      'uv',
      new Float32BufferAttribute(new Float32Array(((pos.length * 2) / 3) * 2), 2),
    );
    g.computeVertexNormals();
    g.rotateZ(Math.PI / 4 + (k * Math.PI) / 2);
    return paint(g, colour, (p) => (p.z > 0.14 && p.z < 0.146 ? 1.9 : 1));
  });
}

export function dartGeometry(colour: string): BufferGeometry {
  const barrel: [number, number][] = [
    [0.0006, 0.028],
    [0.0028, 0.032],
  ];
  // Grooves for the fingers.
  for (let i = 0; i < 9; i++) {
    const y = 0.036 + i * 0.0036;
    barrel.push([0.0037, y], [0.0037, y + 0.0022], [0.003, y + 0.0028]);
  }
  barrel.push([0.0031, 0.073], [0.0018, 0.077]);
  return merge([
    turned(
      [
        [0.0001, 0],
        [0.0009, 0.006],
        [0.0011, 0.03],
      ],
      '#cfd2d6',
    ),
    turned(barrel, '#7d756a'),
    turned(
      [
        [0.0018, 0.075],
        [0.0015, 0.085],
        [0.0019, 0.11],
        [0.0017, 0.15],
        [0.0001, 0.152],
      ],
      '#151210',
    ),
    ...flights(colour),
  ]);
}
