// Light probes for the kit buildings (kit/bake.js bakeProbes: a grid of ambient cubes over each storey, baked with
// the rooms' own light): what moves about inside a building (the soldiers, the player, the loot boxes) takes its
// ambient light from them instead of the open sky's, so it goes dimmer deep in a room, warmer under the lamps, and
// darker on the side facing away from the windows, as the walls round it are.
//  - Each frame (tickProbes) every registered object's probe is read where it stands: the four nearest probes of
//    its storey blended, eased in over PROBES.edge m from the outside walls (a doorway is half outside), and eased
//    over time (PROBES.ease) so walking in and out never pops.
//  - Its materials (probeLit) multiply the light from the sky and the surroundings (three.js's irradiance and the
//    environment map's) by the cube for each normal, and the direct light a little (PROBES.direct): the sun is
//    already shut out by the roof's shadow, the camera-side fill mostly not.
//  - Materials shared between soldiers are copied, so each object's probe is its own; outside a building, or on a
//    map with no kit buildings, it all multiplies by 1.
//   setProbeField(kitBuildings)   probeLit(root)   tickProbes(dt)
import * as THREE from 'three';

export const PROBES = { edge: 0.9, ease: 6, direct: 0.55 };

let field = [];
// The kit buildings to read (their baked probes and where they stand), or none.
export function setProbeField(kits) {
  field = (kits ?? []).filter((k) => k.out?.probes).map((k) => ({ k, P: k.out.probes, at: k.group.position }));
}
// More grids to read (after the buildings'): { P (as bakeProbes makes), at (Vector3), yaw (its turn about y), soft
// (no walls round it: full weight over all its grid, easing out only past its edge) }: the open containers' insides,
// the street outside (street/light.js).
export function addProbeFields(list) { field.push(...list); }

const tmp = new Float32Array(18);
// The probe at a point (world): fills out (18 numbers: six colours) and returns how far inside it is (0 outside .. 1).
export function sampleProbe(p, out = tmp) {
  for (const { P, at, yaw, soft } of field) {
    let lx = p.x - at.x, lz = p.z - at.z;
    const ly = p.y - at.y;
    if (yaw) { const c = Math.cos(yaw), s = Math.sin(yaw), x = lx; lx = x * c - lz * s; lz = x * s + lz * c; } // (into its own space)
    const e = Math.min(P.inX - Math.abs(lx), P.inZ - Math.abs(lz)) + (soft ? PROBES.edge : 0);
    if (e < 0 || ly < P.floors[0] - 0.6 || ly > P.tops[P.tops.length - 1] + 0.2) continue;
    let s = 0; for (let i = 0; i < P.floors.length; i++) if (ly >= P.floors[i] - 0.4) s = i;
    const fx = Math.min(P.nx - 1, Math.max(0, (lx - P.x0) / P.sx)), fz = Math.min(P.nz - 1, Math.max(0, (lz - P.z0) / P.sz));
    const ix = Math.min(P.nx - 2, Math.floor(fx)), iz = Math.min(P.nz - 2, Math.floor(fz)), tx = fx - ix, tz = fz - iz;
    const base = s * P.nz * P.nx, w = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz], idx = [[ix, iz], [ix + 1, iz], [ix, iz + 1], [ix + 1, iz + 1]];
    out.fill(0);
    for (let c = 0; c < 4; c++) { const o = (base + idx[c][1] * P.nx + idx[c][0]) * 18; for (let j = 0; j < 18; j++) out[j] += P.data[o + j] * w[c]; }
    return THREE.MathUtils.smoothstep(e, 0, PROBES.edge);
  }
  return 0;
}

const roots = new Map(); // root -> its uniforms
const owner = new WeakMap(); // material -> the root it's lit for
const GLSL_PARS = 'uniform vec3 kProbe[6];\nuniform float kProbeK;\n';
const GLSL_IN = `vec3 kProbeC = vec3(1.0);
{
  vec3 kwn = inverseTransformDirection(geometryNormal, viewMatrix), kn2 = kwn * kwn;
  kProbeC = kn2.x * (kwn.x > 0.0 ? kProbe[0] : kProbe[1]) + kn2.y * (kwn.y > 0.0 ? kProbe[2] : kProbe[3]) + kn2.z * (kwn.z > 0.0 ? kProbe[4] : kProbe[5]);
  kProbeC = mix(vec3(1.0), kProbeC, kProbeK);
  #if defined( RE_IndirectDiffuse )
  irradiance *= kProbeC; iblIrradiance *= kProbeC;
  #endif
  #if defined( RE_IndirectSpecular )
  radiance *= kProbeC;
  #endif
}
#include <lights_fragment_end>
reflectedLight.directDiffuse *= mix(vec3(1.0), kProbeC, ${PROBES.direct.toFixed(2)});`;

// Light an object (and all its meshes) by the probes where it stands. Called again when it gets new meshes (a gun):
// what it has already is left as it is.
export function probeLit(root, { skip = null } = {}) {
  let U = roots.get(root) ?? root.userData.kProbeU;
  if (U) roots.set(root, U);
  else { U = root.userData.kProbeU = { kProbe: { value: Array.from({ length: 6 }, () => new THREE.Vector3(1, 1, 1)) }, kProbeK: { value: 0 }, k: 0, gone: 0, c: new Float32Array(18).fill(1) }; roots.set(root, U); }
  root.traverse((o) => {
    if (!o.isMesh || skip?.(o)) return;
    const one = (m) => {
      if (!m || !(m.isMeshStandardMaterial || m.isMeshToonMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return m;
      if (owner.get(m) === root) return m;
      // (lit for another object, or not at all: a copy of its own, or the material itself if no one else has it yet)
      const n = owner.has(m) ? m.clone() : m;
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey, k0 = key.call(m);
      n.onBeforeCompile = function (sh, r) {
        prev?.call(this, sh, r);
        sh.uniforms.kProbe = U.kProbe; sh.uniforms.kProbeK = U.kProbeK;
        if (sh.fragmentShader.includes('uniform vec3 kProbe[6]')) return;
        sh.fragmentShader = GLSL_PARS + sh.fragmentShader.replace('#include <lights_fragment_end>', GLSL_IN);
      };
      n.customProgramCacheKey = k0.includes('|probe') ? () => k0 : () => k0 + '|probe';
      n.needsUpdate = true; // (compiled again, with it)
      owner.set(n, root);
      return n;
    };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  });
}

const _p = new THREE.Vector3(), _c = new Float32Array(18);
// Each frame: read every lit object's probe and ease its light towards it.
export function tickProbes(dt) {
  const a = Math.min(1, dt * PROBES.ease);
  for (const [root, U] of roots) {
    if (!root.parent) { if ((U.gone += dt) > 30) roots.delete(root); continue; } // (out of the scene a while: dropped; taken up again if lit again)
    U.gone = 0;
    root.getWorldPosition(_p); _p.y += 0.9;
    const k = field.length ? sampleProbe(_p, _c) : 0;
    U.k += (k - U.k) * a;
    if (k > 0) for (let j = 0; j < 18; j++) U.c[j] += (_c[j] - U.c[j]) * a;
    U.kProbeK.value = U.k;
    for (let d = 0; d < 6; d++) U.kProbe.value[d].set(U.c[d * 3], U.c[d * 3 + 1], U.c[d * 3 + 2]);
  }
}
// Stop lighting an object that's gone for good.
export function probeForget(root) { roots.delete(root); }
