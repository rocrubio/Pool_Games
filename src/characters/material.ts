import { MeshStandardMaterial, ShaderChunk } from 'three';

/** Lets red light creep round the edge of a shadow, as it does in real skin. */
const DIRECT = ShaderChunk.lights_physical_pars_fragment
  .replace(
    'vec3 irradiance = dotNL * directLight.color;',
    `vec3 irradiance = dotNL * directLight.color;
	vec3 wrap = vec3( 0.36, 0.2, 0.15 ) * vSurf.z;
	float facing = dot( geometryNormal, directLight.direction );
	vec3 soft = saturate( ( vec3( facing ) + wrap ) / ( 1.0 + wrap ) ) * directLight.color;`,
  )
  .replace(
    'reflectedLight.directDiffuse += irradiance * diffuseBRDF',
    'reflectedLight.directDiffuse += soft * diffuseBRDF',
  );

const FINISH = `
	float edge = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
	float velvet = max( - vSurf.w, 0.0 );
	reflectedLight.directDiffuse *= 1.0 + velvet * ( 2.6 * edge * edge - 0.35 );
	reflectedLight.indirectDiffuse *= 1.0 + velvet * 2.0 * edge * edge;
	reflectedLight.indirectDiffuse += vSurf.z * diffuseColor.rgb * vec3( 0.5, 0.2, 0.13 ) * reflectedLight.indirectDiffuse * edge;
`;

/**
 * One material for everything a person is made of. Colour comes from the vertices; the attribute
 * `surf` holds roughness, metalness, skin and glow (below zero: velvet).
 */
export function makeMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute vec4 surf;\nvarying vec4 vSurf;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSurf = surf;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', 'varying vec4 vSurf;\n#include <common>')
      .replace('#include <lights_physical_pars_fragment>', DIRECT)
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp( vSurf.x, 0.08, 1.0 );',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb * max( vSurf.w, 0.0 );',
      )
      .replace('#include <aomap_fragment>', FINISH);
  };
  m.customProgramCacheKey = () => 'regulars';
  return m;
}
