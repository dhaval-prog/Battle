// One art direction for the whole map: the town's watercolour street style (world/wcBuilding.js) carried through
// everything else, at the strength that suits it:
//  - the town's last two buildings in the old toon look (BLDG 3, the water tower): the full treatment, as the other
//    house models get it (watercolourModel: the palette, the cream wash, the soft glow);
//  - props (the containers, the road barriers, the rope bridges, the TV unit's dressing), the forest and the room
//    itself: a lighter pass that keeps their own colours (paperWash): the same pigment wash laid over them by world
//    position, a little paler in the shade (as watercolour never goes fully dark), and the paper's grain.
// Each material gets its own copy with the wash added after whatever it already does (the toon look, its wind sway).
import * as THREE from 'three';
import { paints, watercolourModel } from './wcBuilding.js';

export const ART = {
  houses: ['watertower'], // house models given the full watercolour (the town's buildings are kit buildings now: world/kit/)
  wash: { props: 0.55, forest: 0.35, room: 0.4 }, // how much of the wash each gets (0 none, 1 the walls' own)
  pale: 0.22, // how far the shade is lifted towards the paper (times the wash)
};

const washed = new WeakMap();
// The lighter pass on everything under root: k, how much.
export function paperWash(root, k, { skip = null } = {}) {
  const tex = paints().wallTex;
  root.traverse((o) => {
    if (!o.isMesh || o.userData.outline || o.userData.ghost && !o.userData.wash || skip?.(o)) return;
    const one = (m) => {
      if (!m || m.isShaderMaterial || m.isRawShaderMaterial || !('color' in m)) return m;
      let byK = washed.get(m);
      if (byK?.has(k)) return byK.get(k);
      const n = m.clone(), prev = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
      n.onBeforeCompile = (sh, r) => {
        prev?.call(n, sh, r);
        sh.uniforms.artWash = { value: tex }; sh.uniforms.artK = { value: k }; sh.uniforms.artPale = { value: ART.pale };
        if (!sh.vertexShader.includes('vArtPos')) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vArtPos;\nvarying vec3 vArtN;')
          .replace('#include <fog_vertex>', '#include <fog_vertex>\nvArtPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvArtN = normalize(mat3(modelMatrix) * ' + (n.isMeshBasicMaterial && !n.envMap ? 'normal' : 'objectNormal') + ');'); // (an unlit material without an env map has no objectNormal: the mesh's own normal)
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D artWash; uniform float artK; uniform float artPale; varying vec3 vArtPos; varying vec3 vArtN;')
          .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 an = abs(vArtN); vec2 wuv = an.y > 0.6 ? vArtPos.xz * 0.5 : vec2((an.x > an.z ? vArtPos.z : vArtPos.x) * 0.5, vArtPos.y * 0.5);
  vec3 w = texture2D(artWash, wuv).rgb;
  vec3 c = diffuseColor.rgb;
  c *= mix(vec3(1.0), w * 1.1, artK); // (the pigment blotches and grain, laid over its own colour)
  float l = dot(sqrt(max(c, 0.0)), vec3(0.3, 0.55, 0.15));
  c = mix(c, w * 0.8, artPale * artK * (1.0 - smoothstep(0.15, 0.6, l))); // (its darks lifted towards the paper)
  diffuseColor.rgb = c;
}`);
      };
      n.customProgramCacheKey = () => (key ? key() : '') + '|art' + k;
      n.needsUpdate = true;
      if (!byK) washed.set(m, (byK = new Map()));
      byK.set(k, n);
      return n;
    };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  });
}

// The full watercolour on the town's house models still in the toon look.
export function watercolourHouses(town) {
  const done = new Map();
  for (const h of town?.houses ?? []) {
    if (!ART.houses.includes(h.name)) continue;
    h.group.traverse((o) => {
      if (!o.isMesh || o.userData.outline || o.userData.ghost) return;
      const one = (m) => { if (!m) return m; if (!done.has(m)) done.set(m, watercolourModel(m, 0.15)); return done.get(m); };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
    });
  }
  return done.size;
}
