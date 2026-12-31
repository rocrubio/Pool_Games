import { Color, MeshStandardMaterial, Vector3, type Texture } from 'three';

/** Lamps over the table in play and the colour under the balls: all that the balls reflect. */
export const ballLight = {
  lamps: [new Vector3(-0.7, 1.05, 0), new Vector3(0.7, 1.05, 0), new Vector3(0, -1, 0)],
  /** Half the length and width of a lamp opening. */
  size: new Vector3(0.34, 0.2, 0),
  lampColour: new Color('#ffe7c2'),
  cloth: new Color('#1b6b45'),
};

/** Tells the balls where the lamps hang, in metres from the middle of the table. At most three. */
export function setBallLamps(at: readonly { x: number; y: number; z: number }[]): void {
  ballLight.lamps.forEach((v, i) => {
    const p = at[i];
    if (p) v.set(p.x, p.y, p.z);
    else v.set(0, -1, 0);
  });
}

const PARS = `
uniform vec3 uLamps[3];
uniform vec2 uLampSize;
uniform vec3 uLampColour;
uniform vec3 uCloth;
uniform float uGlow;
varying vec3 vAt;
varying vec3 vEye;
varying vec3 vOut;
vec3 ballRoom(vec3 r) {
  // Dark ceiling, a warm glow of the bar and the neon at eye level.
  float level = exp(-pow((r.y - 0.16) * 5.0, 2.0));
  float side = 0.5 + 0.5 * sin(atan(r.z, r.x) * 3.0 + 0.6);
  return mix(vec3(0.02, 0.011, 0.009), mix(vec3(0.5, 0.09, 0.05), vec3(0.75, 0.42, 0.17), side), level * 0.8);
}
vec3 ballMirror(vec3 p, vec3 r) {
  if (r.y < 0.0) {
    float t = p.y / max(-r.y, 0.001);
    float open = smoothstep(0.0, 0.05, t);
    return mix(uCloth * 0.5 * open, ballRoom(r), smoothstep(-0.12, 0.0, r.y));
  }
  vec3 c = ballRoom(r);
  for (int i = 0; i < 3; i++) {
    if (uLamps[i].y < 0.0) continue;
    vec2 hit = p.xz + r.xz * (uLamps[i].y - p.y) / max(r.y, 0.001) - uLamps[i].xz;
    float e = length(hit / uLampSize);
    float w = clamp(fwidth(e), 0.02, 0.5);
    float on = 1.0 - smoothstep(1.0 - w, 1.0 + w, e);
    c += uLampColour * (on * mix(26.0, 13.0, min(e, 1.0)) + 1.1 * exp(-e * 0.9));
  }
  return c;
}`;

const LIGHT = `#include <emissivemap_fragment>
{
  vec3 n = normalize(vOut);
  vec3 v = normalize(vEye - vAt);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  float below = clamp(-n.y, 0.0, 1.0);
  float near = smoothstep(-1.0, -0.15, n.y);
  diffuseColor.rgb *= 0.35 + 0.65 * near;
  totalEmissiveRadiance += (0.045 + 0.75 * edge) * ballMirror(vAt, reflect(-v, n));
  totalEmissiveRadiance += diffuseColor.rgb * uCloth * (0.16 + 0.75 * below * near);
  // The lamps are wide, so their light ends softly round the side of the ball.
  float turn = smoothstep(-0.75, 0.05, n.y) * (1.0 - smoothstep(0.0, 0.65, n.y));
  totalEmissiveRadiance += diffuseColor.rgb * uLampColour * 0.3 * turn * (1.0 - uGlow);
  totalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.45 + 0.55 * n.y);
}`;

/**
 * Polished resin. Reflections are worked out per pixel from the lamps and the cloth, which is
 * sharper and cheaper than a reflection picture. `still` keeps the sums in the mesh's own space,
 * for balls that never move on a table somewhere else in the room.
 */
export function ballMaterial(map: Texture, still?: { cloth: string; glow: number }) {
  const m = new MeshStandardMaterial({ map, roughness: 0.2, metalness: 0 });
  const own = still && new Color(still.cloth);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uLamps: { value: ballLight.lamps },
      uLampSize: { value: ballLight.size },
      uLampColour: { value: ballLight.lampColour },
      uCloth: { value: own ?? ballLight.cloth },
      uGlow: { value: still?.glow ?? 0 },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt, vEye, vOut;')
      .replace(
        '#include <project_vertex>',
        still
          ? `#include <project_vertex>
             vAt = position; vOut = normal;
             vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`
          : `#include <project_vertex>
             vAt = (modelMatrix * vec4(position, 1.0)).xyz; vEye = cameraPosition;
             vOut = mat3(modelMatrix) * normal;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>${PARS}`)
      .replace('#include <emissivemap_fragment>', LIGHT)
      // The room picture would lay a second, blurred lamp over the sharp one.
      .replace('#include <lights_fragment_maps>', '')
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight *= smoothstep(-0.085, 0.012, vAt.y);\n#include <opaque_fragment>',
      );
  };
  m.customProgramCacheKey = () => (still ? 'ball-still' : 'ball');
  return m;
}
