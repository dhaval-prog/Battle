// Robot or human, arm by arm and shin by shin (look.robot: lookData.js ROBOT_PARTS). The cyborg's model has a
// robot left arm and left shin and human ones on the right; any other mix is made by mirroring: a human left arm
// is the right arm copied across (the same skin, tattoos and hand, skinned to the left arm's bones), a robot right
// arm the left one copied across, and the same for the shins. Each mix is one geometry, made once per model and
// shared by every soldier wearing it (at most six).
import * as THREE from 'three';
import { deinterleaveGeometry } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LIMB = /^(mixamorig\d*)(Left|Right)(Shoulder|Arm|ArmTwist\d|ForeArm|ForeArmTwist\d|Hand.*|Leg)$/; // (the twist bones a deeper rig has: player/rigExtras.js)
const variants = new WeakMap(); // base geometry -> Map(key -> geometry)

// The geometry with robot parts [left arm, right arm, left shin, right shin] (1 = robot), for this mesh's model.
export function limbGeometry(mesh, parts) {
  const base = mesh.geometry.userData.lookBase ?? baseOf(mesh);
  const key = parts.join('');
  let m = variants.get(base);
  if (!m) variants.set(base, (m = new Map()));
  if (!m.has(key)) m.set(key, build(base, mesh.skeleton, parts));
  return m.get(key);
}
// (The model's own geometry, its points one array each: they come packed together, shared with the face.)
function baseOf(mesh) {
  let g = mesh.geometry;
  if (Object.values(g.attributes).some((A) => A.isInterleavedBufferAttribute)) { g = g.clone(); deinterleaveGeometry(g); }
  g.userData.lookBase = g;
  return g;
}

function build(base, skeleton, [aL, aR, sL, sR]) {
  const names = skeleton.bones.map((b) => b.name);
  // Each limb bone's twin on the other side (a finger the other hand hasn't: that hand); any other bone is itself.
  const twin = names.map((n, i) => {
    const m = LIMB.exec(n);
    if (!m) return i;
    const other = m[2] === 'Left' ? 'Right' : 'Left';
    const j = names.indexOf(m[1] + other + m[3]);
    if (j >= 0) return j;
    const h = names.indexOf(m[1] + other + 'Hand');
    return h >= 0 ? h : i;
  });
  const kind = names.map((n) => { const m = LIMB.exec(n); return m ? (m[3] === 'Leg' ? 's' : 'a') + m[2][0] : null; }); // aL aR sL sR
  const g = base, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, n = SI.count;
  const dom = new Array(n);
  for (let i = 0; i < n; i++) {
    let bi = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
    dom[i] = kind[bi];
  }
  const robot = { aL, aR, sL, sR }, mirrorOf = { aL: 'aR', aR: 'aL', sL: 'sR', sR: 'sL' };
  // The model's own: robot on the left, human on the right.
  const own = { aL: 1, aR: 0, sL: 1, sR: 0 };
  const keep = [], add = [];
  const tri = g.index.array;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const k = dom[a] ?? dom[b] ?? dom[c];
    if (!k) { keep.push(a, b, c); continue; }
    if (robot[k] === own[k]) keep.push(a, b, c); // (as the model has it)
    const o = mirrorOf[k];
    if (robot[o] !== own[o]) add.push(a, c, b); // (copied across to the other side: the winding turned)
  }
  const map = new Map(), order = [];
  for (const v of add) if (!map.has(v)) { map.set(v, n + order.length); order.push(v); }
  const m = order.length, out = new THREE.BufferGeometry();
  for (const [name, A] of Object.entries(g.attributes)) {
    const k = A.itemSize, src = A.array, arr = new src.constructor((n + m) * k);
    arr.set(src.subarray(0, n * k));
    for (let j = 0; j < m; j++) for (let q = 0; q < k; q++) arr[(n + j) * k + q] = src[order[j] * k + q];
    if (name === 'position' || name === 'normal' || name === 'outlineNormal' || name === 'tangent') for (let j = 0; j < m; j++) arr[(n + j) * k] *= -1;
    if (name === 'skinIndex') for (let j = 0; j < m * 4; j++) arr[n * 4 + j] = twin[arr[n * 4 + j]];
    out.setAttribute(name, new THREE.BufferAttribute(arr, k, A.normalized));
  }
  // The corrective shapes (player/rigExtras.js): a copied limb takes its twin's shape (elbow_L for elbow_R),
  // mirrored, so the side it's now on drives it.
  const mp = g.morphAttributes.position;
  if (mp?.length) {
    const byName = new Map(mp.map((A, i) => [A.name, i]));
    out.morphAttributes.position = mp.map((A) => {
      const arr = new Float32Array((n + m) * 3), src = A.array;
      for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) arr[i * 3 + q] = A.getComponent(i, q);
      const twinShape = mp[byName.get(A.name.replace(/_(L|R)$/, (x, s) => (s === 'L' ? '_R' : '_L'))) ?? byName.get(A.name)];
      for (let j = 0; j < m; j++) for (let q = 0; q < 3; q++) arr[(n + j) * 3 + q] = twinShape.getComponent(order[j], q) * (q === 0 ? -1 : 1);
      const B = new THREE.BufferAttribute(arr, 3); B.name = A.name; return B;
    });
    out.morphTargetsRelative = g.morphTargetsRelative;
  }
  const all = keep.concat(add.map((v) => map.get(v)));
  out.setIndex(new THREE.BufferAttribute(n + m > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  out.userData.lookBase = base;
  return out;
}
