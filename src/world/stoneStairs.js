// Stone stairs: one straight flight cut from a scanned stone staircase (public/models/stairs/flight.glb, cut and
// packed by tools/cut-flight.mjs: 9 risers, low side walls, about 2 500 faces), fitted to every flight of stairs in
// the town and the sofas (not the TV unit's).
//  - A flight is stretched across to its width and along to its run, and repeated up it (`copies`, each 9 risers),
//    so its steps come out about the size of the ones it stands for. Its underside goes down to the floor it
//    stands on, so a repeated copy never floats.
//  - Only seen: what you walk on stays the plain steps (boxes, hidden), so the multiplayer server's map has the
//    same steps (risers: STONE_RISERS a copy, world/town.js).
//   await loadStoneStairs(loader)        once, before anything is built with it (main.js)
//   stoneFlight({ x0, x1, a0, a1, y0, y1, axis, copies })  -> a Mesh (null if the model didn't load)
//     x0..x1 across, a0 (its foot) to a1 (its top) along `axis` ('z' or 'x'), from y0 up to y1.
import * as THREE from 'three';

export const STONE_RISERS = 9; // (the model's: 8 steps and the step off its top)
// How many copies up a flight of `rise` m, for steps about `step` m high.
export const stoneCopies = (rise, step = 0.3) => Math.max(1, Math.round(rise / (STONE_RISERS * step)));

let FL = null; // { pos, uv, idx, mat, min, size }
export async function loadStoneStairs(loader) {
  if (FL) return true;
  try {
    const g = await loader.loadAsync('/models/stairs/flight.glb');
    g.scene.updateMatrixWorld(true);
    let mesh = null;
    g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    // (Quantized in the file: read back to plain floats, in the model's own space.)
    const a = mesh.geometry.attributes, n = a.position.count, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(mesh.matrixWorld); pos.set([v.x, v.y, v.z], i * 3); uv.set([a.uv.getX(i), a.uv.getY(i)], i * 2); }
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
    for (let i = 0; i < n; i++) { v.fromArray(pos, i * 3); min.min(v); max.max(v); }
    const mat = mesh.material;
    mat.side = THREE.FrontSide;
    FL = { pos, uv, idx: mesh.geometry.index.array, mat, min, size: max.clone().sub(min) };
    return true;
  } catch (e) { console.warn('stone stairs', e); return false; }
}
export const hasStoneStairs = () => !!FL;
export const stoneStairTextures = () => (FL ? ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].map((k) => FL.mat[k]).filter(Boolean) : []);

// Its underside: the flight is a slab on a sloping soffit (only its foot on the ground); a vertex under the line
// h = UNDER.k u - UNDER.c (h, u: up and along a copy, 0..1), or lower than UNDER.foot, is taken down to the floor,
// so each flight stands solid from the floor up (and a repeated copy never floats).
const UNDER = { k: 0.9, c: 0.07, foot: 0.04 };
export function stoneFlight({ x0, x1, a0, a1, y0, y1, axis = 'z', copies = 1 }) {
  if (!FL) return null;
  const { pos, uv, idx, min, size } = FL, n = pos.length / 3, K = copies, hc = (y1 - y0) / K, mid = (x0 + x1) / 2, w = x1 - x0;
  const P = new Float32Array(n * 3 * K), U = new Float32Array(n * 2 * K), I = new Uint32Array(idx.length * K);
  // Its foot-to-top along the axis, across, up: a mirror image (flip the faces' winding) if those turn it over.
  const flip = (Math.sign(a1 - a0) * (axis === 'x' ? -1 : 1)) < 0;
  for (let k = 0; k < K; k++) {
    for (let i = 0; i < n; i++) {
      const s = (pos[i * 3] - min.x) / size.x - 0.5, h = (pos[i * 3 + 1] - min.y) / size.y, u = (pos[i * 3 + 2] - min.z) / size.z;
      const across = mid + s * w, along = a0 + (a1 - a0) * (k + u) / K, y = h < UNDER.foot || h < UNDER.k * u - UNDER.c ? y0 : y0 + hc * (k + h);
      const o = (k * n + i) * 3;
      if (axis === 'z') { P[o] = across; P[o + 2] = along; } else { P[o] = along; P[o + 2] = across; }
      P[o + 1] = y;
      U[(k * n + i) * 2] = uv[i * 2]; U[(k * n + i) * 2 + 1] = uv[i * 2 + 1];
    }
    for (let t = 0; t < idx.length; t += 3) {
      const o = k * idx.length + t, b = k * n;
      I[o] = idx[t] + b; I[o + 1] = idx[t + (flip ? 2 : 1)] + b; I[o + 2] = idx[t + (flip ? 1 : 2)] + b;
    }
  }
  // Its top end: the model is open where it meets the landing, so from under the landing you looked into it (only
  // its inner edges showed, as thin strips). Closed with a stone panel from the floor to its top step.
  const cap = capEnd({ x0, x1, a1, y0, y1, axis, sign: Math.sign(a1 - a0) || 1 });
  const P2 = new Float32Array(P.length + 12); P2.set(P); P2.set(cap.pos, P.length);
  const U2 = new Float32Array(U.length + 8); U2.set(U); U2.set(cap.uv, U.length);
  const I2 = new Uint32Array(I.length + 6); I2.set(I); I2.set(cap.idx.map((k) => k + n * K), I.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P2, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
  g.setIndex(new THREE.BufferAttribute(I2, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, FL.mat);
  m.name = 'stone_stairs'; m.castShadow = m.receiveShadow = true; m.userData.ghost = true;
  return m;
}

// A quad across the flight's top end (a1), floor to top, facing on along the flight; textured with a small patch
// of the model's side wall, so it reads as the same stone.
function capEnd({ x0, x1, a1, y0, y1, axis, sign }) {
  const at = (across, y) => (axis === 'z' ? [across, y, a1] : [a1, y, across]);
  const pos = [...at(x0, y0), ...at(x1, y0), ...at(x1, y1), ...at(x0, y1)];
  // Which way the two triangles face: out of the flight's end (+sign along the axis).
  const out = axis === 'z' ? [0, 0, sign] : [sign, 0, 0];
  const e1 = [pos[3] - pos[0], pos[4] - pos[1], pos[5] - pos[2]], e2 = [pos[6] - pos[0], pos[7] - pos[1], pos[8] - pos[2]];
  const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const idx = nrm[0] * out[0] + nrm[1] * out[1] + nrm[2] * out[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  const [u, v] = sidePatch(), d = 0.04;
  return { pos, uv: [u, v, u + d, v, u + d, v + d, u, v + d], idx };
}
// The uv of the model's side wall, halfway up and along (found once).
let SIDE = null;
function sidePatch() {
  if (SIDE) return SIDE;
  const { pos, uv, min, size } = FL;
  let best = Infinity;
  SIDE = [0.5, 0.5];
  for (let i = 0; i < pos.length / 3; i++) {
    const s = (pos[i * 3] - min.x) / size.x, h = (pos[i * 3 + 1] - min.y) / size.y, u = (pos[i * 3 + 2] - min.z) / size.z;
    const dd = s * s + (h - 0.3) ** 2 + (u - 0.5) ** 2;
    if (dd < best) { best = dd; SIDE = [uv[i * 2], uv[i * 2 + 1]]; }
  }
  return SIDE;
}
