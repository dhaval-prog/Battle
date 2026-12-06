// Cartoon look for the characters and what they carry: cel shading (flat colours in a lit, a mid and a
// shade band, with no soft gradients), the texture's fine detail smoothed into flat patches, a slightly
// bolder colour, a light rim on the edges and a black outline.
import * as THREE from 'three';
import { useDualQuatSkinning } from './dqskin.js';

const OUTLINE = 0.005; // outline thickness (m): a thin line
const FINE = /hair|eye|lash|brow/i; // thin cards cut out by their texture
const HEAD = /head|face|eye|hair|lash|brow|teeth|tongue/i; // the head and face keep the model's own look

// Colour from a smaller mip (detail smoothed away); the cut-out edges (hair, lashes) from the full one.
const CEL_MAP = /* glsl */`
#ifdef USE_MAP
  diffuseColor *= vec4(texture2D(map, vMapUv, CEL_SMOOTH).rgb, texture2D(map, vMapUv).a);
#endif`;
// Light from a key light fixed up and to the left of the view, so the character reads the same from every
// side, in three hard bands.
const CEL_FRAG = /* glsl */`
  {
    vec3 base = diffuseColor.rgb;
    float l = dot(base, vec3(0.299, 0.587, 0.114));
    base = clamp(mix(vec3(l), base, 1.25) * 1.1, 0.0, 1.0);
    float ndl = dot(normal, normalize(vec3(-0.45, 0.65, 0.6)));
    float band = mix(0.6, 0.82, smoothstep(-0.22, -0.18, ndl));
    band = mix(band, 1.0, smoothstep(0.38, 0.42, ndl));
    vec3 c = base * band;
    float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
    c += smoothstep(0.78, 0.82, rim) * 0.1;
    outgoingLight = clamp(c, 0.0, 1.0);
  }
  #include <opaque_fragment>`;

function celMaterial(old, skinned, smooth) {
  const m = new THREE.MeshLambertMaterial({
    map: old.map ?? null,
    color: old.color ? old.color.clone() : new THREE.Color(1, 1, 1),
    transparent: old.transparent, opacity: old.opacity, depthWrite: old.depthWrite, side: old.side,
    alphaTest: old.alphaTest,
  });
  m.name = (old.name || '') + ' cartoon';
  m.defines = { CEL_SMOOTH: smooth.toFixed(1) };
  m.toneMapped = false; // (the colours as they are)
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', CEL_MAP).replace('#include <opaque_fragment>', CEL_FRAG); };
  m.customProgramCacheKey = () => 'cel';
  if (skinned) useDualQuatSkinning(m);
  return m;
}

// The outline: the same mesh drawn again, pushed out along its normals, black, back faces only.
function outlineMaterial(skinned, width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x151515, side: THREE.BackSide, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = skinned
      // (after skinning: the point and its normal are both in the posed mesh's space)
      ? sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>\n\ttransformed += normalize(objectNormal) * ${width.toFixed(5)};`)
      : sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n\ttransformed += normalize(normal) * ${width.toFixed(5)};`);
  };
  m.customProgramCacheKey = () => `outline-${skinned}-${width.toFixed(5)}`;
  if (skinned) useDualQuatSkinning(m);
  return m;
}

// Turns everything under root to the cartoon look, except the head and face (keep: meshes left as they are).
// cel: false keeps the model's own materials (textures, metal, surface detail) and adds only the outline.
export function cartoon(root, { keep = HEAD, cel = true } = {}) {
  const meshes = [], _s = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o.isMesh && !o.userData.outline && !o.userData.cartoon && !keep.test(o.name)) meshes.push(o); });
  for (const o of meshes) {
    // Only lit, solid surfaces: glass, the muzzle flash and other glowing or see-through things keep their look.
    const mats = [].concat(o.material);
    if (mats.some((m) => m.transparent || m.blending !== THREE.NormalBlending || !(m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial))) continue;
    const skinned = !!o.isSkinnedMesh;
    o.userData.cartoon = true;
    // (hair and lashes only lightly smoothed: a small mip would mix in the dark see-through pixels round them)
    const smooth = FINE.test(o.name) || mats.some((m) => m.alphaTest > 0) ? 1 : 3;
    if (cel) o.material = Array.isArray(o.material) ? o.material.map((m) => celMaterial(m, skinned, smooth)) : celMaterial(o.material, skinned, smooth);
    // (sizes in metres; the mesh's own units can be centimetres)
    const width = OUTLINE * root.getWorldScale(_s).x / Math.max(1e-6, o.getWorldScale(_s).x);
    const line = skinned ? new THREE.SkinnedMesh(o.geometry, outlineMaterial(true, width)) : new THREE.Mesh(o.geometry, outlineMaterial(false, width));
    if (skinned) line.bind(o.skeleton, o.bindMatrix);
    line.userData.outline = true;
    line.frustumCulled = false;
    line.castShadow = false;
    line.raycast = () => {}; // (shots hit the body, not its outline)
    o.add(line);
  }
}
