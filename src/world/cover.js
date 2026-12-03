// What is under a roof. A top-down map of the highest surface over every spot of the village
// (worked out once from the collision mesh): anything below it is indoors. It is used to
//  - darken the sky light (ambient) on whatever is inside, so rooms are dim and a hole in the
//    roof lets a shaft of daylight in (the sun itself is already cut off by the shadows),
//  - tell the sound whether the listener and a sound are inside,
//  - let the eyes adjust: coming in it is dark for a moment, going out it is bright.
import * as THREE from 'three';

const CELL = 0.4, MAX_H = 16; // heights stored as 0..255 over 16 m
export const coverUniforms = {
  coverMap: { value: null },
  coverBox: { value: new THREE.Vector4(0, 0, 1, 1) }, // min x, min z, width, depth
  coverDark: { value: 0.35 }, // how much sky light gets indoors
};
let grid = null;

export function buildCover(ruins) {
  const bb = ruins.geometry.boundingBox.clone().expandByScalar(1);
  const nx = Math.ceil((bb.max.x - bb.min.x) / CELL), nz = Math.ceil((bb.max.z - bb.min.z) / CELL);
  const data = new Uint8Array(nx * nz);
  const o = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
  for (const f of ruins.footprints) {
    const r = f.r + 1;
    const ix0 = Math.max(0, Math.floor((f.x - r - bb.min.x) / CELL)), ix1 = Math.min(nx - 1, Math.ceil((f.x + r - bb.min.x) / CELL));
    const iz0 = Math.max(0, Math.floor((f.z - r - bb.min.z) / CELL)), iz1 = Math.min(nz - 1, Math.ceil((f.z + r - bb.min.z) / CELL));
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      o.set(bb.min.x + (ix + 0.5) * CELL, bb.max.y + 1, bb.min.z + (iz + 0.5) * CELL);
      const hit = ruins.raycast(o, DOWN);
      if (hit && hit.point.y > 0.05) data[iz * nx + ix] = Math.min(255, Math.round((hit.point.y / MAX_H) * 255));
    }
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  coverUniforms.coverMap.value = tex;
  coverUniforms.coverBox.value.set(bb.min.x, bb.min.z, nx * CELL, nz * CELL);
  grid = { data, nx, nz, x0: bb.min.x, z0: bb.min.z };
}

// The roof height over (x, z), or 0.
export function roofAt(x, z) {
  if (!grid) return 0;
  const ix = Math.floor((x - grid.x0) / CELL), iz = Math.floor((z - grid.z0) / CELL);
  if (ix < 0 || iz < 0 || ix >= grid.nx || iz >= grid.nz) return 0;
  return (grid.data[iz * grid.nx + ix] / 255) * MAX_H;
}
// 0..1: how far a point (a head, a sound) is under a roof (a few spots around it, so it fades
// in over a doorway rather than switching).
export function coverAt(x, y, z) {
  let c = 0;
  for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (roofAt(x + dx, z + dz) > y + 0.3) c++;
  return c / 5;
}

// Makes a standard material darken its sky light under a roof.
export function applyCover(m) {
  if (!m || !m.isMeshStandardMaterial || m.userData.cover) return;
  m.userData.cover = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    Object.assign(s.uniforms, coverUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoverPos;\nvarying vec3 vCoverN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vCoverPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vCoverN = normalize(mat3(modelMatrix) * objectNormal);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoverPos;\nvarying vec3 vCoverN;\nuniform sampler2D coverMap;\nuniform vec4 coverBox;\nuniform float coverDark;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    vec3 q = vCoverPos + normalize(vCoverN) * 0.35; // just off the surface, on its open side
    vec2 cuv = (q.xz - coverBox.xy) / coverBox.zw;
    float roof = texture2D(coverMap, cuv).r * ${MAX_H.toFixed(1)};
    float cov = smoothstep(0.1, 0.7, roof - q.y) * step(0.0, cuv.x) * step(cuv.x, 1.0) * step(0.0, cuv.y) * step(cuv.y, 1.0);
    float k = mix(1.0, coverDark, cov);
    reflectedLight.indirectDiffuse *= k;
    reflectedLight.indirectSpecular *= k;
  }`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|cover';
  m.needsUpdate = true;
}

// Every standard material in the scene (called now and then, for things added later).
export function coverScene(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) applyCover(m);
  });
}
