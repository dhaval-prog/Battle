// Rigs a static character mesh (no skeleton) with the soldier's Mixamo skeleton, so that
// (another model: node tools/rig-twin.mjs <in.glb> <out.glb> tools/joints/<name>.json)
// tools/pack-character.mjs can turn it into a playable body:
//   node tools/rig-twin.mjs raw/char/twin.glb raw/char/twin-rigged.glb
//   node tools/pack-character.mjs raw/char/twin-rigged.glb twin
//   node tools/ktx2.mjs public/models/twin.glb public/models/twin-lite.glb
// Made for "Meshy_AI_twin_character_model_.glb" (the "character" release): one mesh of 2.8M
// triangles standing in an A-pose, facing +Z, its left side +X, 1.9 units tall.
//  1. The mesh is simplified (meshoptimizer, keeping its UVs) to TRIS triangles.
//  2. The joints: the main ones are placed by hand (JOINTS, measured on slices of the mesh); the
//     rest (fingers, toes) follow the soldier's, swung and scaled with the bone they hang from. Each
//     bone keeps the soldier's axes, turned the way the bone turned from the soldier's T-pose.
//  3. Skin weights: the soldier's body is posed the same way (its own skin, moved by the bones), and
//     each corner of the mesh takes the weights of the closest points of it that face the same way,
//     then the weights are smoothed over the mesh a few times (so no joint folds at a hard line).
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, compactPrimitive, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';

const [src, out, jointsFile] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node tools/rig-twin.mjs <in.glb> <out.glb> [joints.json]');
const TRIS = +(process.env.TRIS || 60000);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
// Another model: its joints from a JSON file ({ "Hips": [x, y, z], ..., "LeftArm": [...], "RightArm": [...] },
// in the model's own space, y up, facing +Z, its left side +X). The Twin's are below.
const JOINTS = jointsFile ? JSON.parse((await import('node:fs')).readFileSync(jointsFile, 'utf8')) : null;

// The main joints in the model's own space (y up, feet at -0.951); the right side mirrors the left.
let L = {
  Hips: [0, 0.125, -0.03], Spine: [0, 0.235, -0.035], Spine1: [0, 0.355, -0.04], Spine2: [0, 0.49, -0.04],
  Neck: [0, 0.645, -0.035], Head: [0, 0.725, -0.02], HeadTop_End: [0, 0.935, -0.01],
  LeftShoulder: [0.055, 0.62, -0.035], LeftArm: [0.17, 0.575, -0.05], LeftForeArm: [0.29, 0.305, -0.07],
  LeftHand: [0.405, 0.08, 0.012], LeftHandMiddle1: [0.423, -0.006, 0.024],
  LeftUpLeg: [0.095, 0.07, -0.03], LeftLeg: [0.165, -0.455, -0.035], LeftFoot: [0.222, -0.862, -0.075],
  LeftToeBase: [0.238, -0.935, 0.075], LeftToe_End: [0.245, -0.94, 0.165],
};
// Which joint aims each bone (and sets its length).
if (JOINTS) L = JOINTS;
const AIM = {
  Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End',
  Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandMiddle1', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase', ToeBase: 'Toe_End',
};

// ---- the model: simplified, feet on y = 0 ---------------------------------------------------------
const doc = await io.read(src);
const root = doc.getRoot();
await doc.transform(weld());
const prim = root.listMeshes()[0].listPrimitives()[0];
if (prim.getIndices().getCount() > TRIS * 3) { // (a model already lighter than that is kept as it is)
  const pos = new Float32Array(prim.getAttribute('POSITION').getArray()), uv = new Float32Array(prim.getAttribute('TEXCOORD_0').getArray());
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(prim.getIndices().getArray()), pos, 3, uv, 2, [2, 2], null, TRIS * 3, 0.01, []);
  prim.getIndices().setArray(new Uint32Array(idx));
  compactPrimitive(prim);
  console.log('simplified to', idx.length / 3, 'triangles, error', err.toFixed(5));
}
for (const s of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) prim.setAttribute(s, null);
const POS = prim.getAttribute('POSITION').getArray();
let minY = Infinity;
for (let i = 1; i < POS.length; i += 3) minY = Math.min(minY, POS[i]);
for (let i = 1; i < POS.length; i += 3) POS[i] -= minY;
prim.getAttribute('POSITION').setArray(POS);
const NOR = prim.getAttribute('NORMAL').getArray();
const nv = POS.length / 3;

const target = {};
for (const [k, p] of Object.entries(L)) {
  target[k] = new THREE.Vector3(p[0], p[1] - minY, p[2]);
  // (the right side mirrors the left unless the joints file gives it)
  if (k.startsWith('Left') && !L['Right' + k.slice(4)]) target['Right' + k.slice(4)] = new THREE.Vector3(-p[0], p[1] - minY, p[2]);
}

// ---- the soldier: skeleton (bind pose, metres) and skinned body -----------------------------------
const sDoc = await io.read('public/models/soldier.glb');
const sRoot = sDoc.getRoot();
const key = (n) => n.replace(/^mixamorig\d*:?/, '');
const bind = {}, parentKey = {};
for (const skin of sRoot.listSkins().sort((a, b) => b.listJoints().length - a.listJoints().length)) {
  const a = skin.getInverseBindMatrices().getArray();
  skin.listJoints().forEach((j, i) => {
    const k = key(j.getName());
    if (bind[k]) return;
    const m = new THREE.Matrix4().fromArray(a, i * 16).invert(); // in centimetres
    const t = new THREE.Vector3(), r = new THREE.Quaternion(), sc = new THREE.Vector3();
    m.decompose(t, r, sc);
    bind[k] = new THREE.Matrix4().compose(t.multiplyScalar(0.01), r, new THREE.Vector3(1, 1, 1)); // metres
    const p = j.getParentNode();
    let q = p; // (the small skins nest copies of their joints: climb past them)
    while (q && key(q.getName()) === k) q = q.getParentNode();
    parentKey[k] = q && q.getName().startsWith('mixamorig') ? key(q.getName()) : null;
  });
}
const names = Object.keys(bind);
const order = [];
(function walk(k) { order.push(k); names.filter((c) => parentKey[c] === k).forEach(walk); })('Hips');
const bPos = (k) => new THREE.Vector3().setFromMatrixPosition(bind[k]);
const bRot = (k) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(bind[k]));

// ---- pose the soldier's skeleton onto the model ---------------------------------------------------
const P = {}, Q = {}, S = {};
const aimOf = (k) => { const side = k.match(/^(Left|Right)/)?.[1] ?? ''; const a = AIM[k.slice(side.length)]; return a ? side + a : null; };
for (const k of order) {
  const p = parentKey[k];
  P[k] = target[k]?.clone() ?? bPos(k).sub(bPos(p)).applyQuaternion(Q[p]).multiplyScalar(S[p]).add(P[p]);
  Q[k] = p ? Q[p].clone() : new THREE.Quaternion();
  S[k] = p ? S[p] : 1;
  const c = aimOf(k);
  if (c && target[c]) {
    const rest = bPos(c).sub(bPos(k));
    const cur = rest.clone().applyQuaternion(Q[k]).normalize();
    const want = target[c].clone().sub(P[k]);
    Q[k].premultiply(new THREE.Quaternion().setFromUnitVectors(cur, want.clone().normalize()));
    S[k] = want.length() / rest.length();
  }
}
for (const k of ['Hips', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftLeg', 'Head']) console.log(k, P[k].toArray().map((v) => v.toFixed(3)).join(' '), 'scale', S[k].toFixed(2));

// Each bone's move from the soldier's bind pose to this pose (scale included, for its skin).
const move = {};
for (const k of names) move[k] = new THREE.Matrix4().compose(P[k], Q[k].clone().multiply(bRot(k)), new THREE.Vector3(S[k], S[k], S[k])).multiply(bind[k].clone().invert());

// The soldier's skin, posed: points, normals and weights (by bone name).
const donor = [];
for (const node of sRoot.listNodes()) {
  const skin = node.getSkin(), mesh = node.getMesh();
  if (!skin || !mesh) continue;
  const jk = skin.listJoints().map((j) => key(j.getName()));
  for (const pr of mesh.listPrimitives()) {
    const pa = pr.getAttribute('POSITION').getArray(), na = pr.getAttribute('NORMAL').getArray();
    const ja = pr.getAttribute('JOINTS_0').getArray(), wa = pr.getAttribute('WEIGHTS_0').getArray();
    const wn = pr.getAttribute('WEIGHTS_0').getNormalized() ? (wa instanceof Uint8Array ? 255 : 65535) : 1;
    const v = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (let i = 0; i < pa.length / 3; i++) {
      a.set(0, 0, 0); b.set(0, 0, 0);
      const w = {};
      for (let j = 0; j < 4; j++) {
        const wt = wa[i * 4 + j] / wn;
        if (!wt) continue;
        const k = jk[ja[i * 4 + j]];
        w[k] = (w[k] || 0) + wt;
        const m = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01).premultiply(move[k]);
        a.addScaledVector(v.fromArray(pa, i * 3).applyMatrix4(m), wt);
        b.addScaledVector(n.fromArray(na, i * 3).applyMatrix3(nm.getNormalMatrix(m)), wt);
      }
      donor.push({ p: a.clone(), n: b.normalize().clone(), w });
    }
  }
}
{
  const bb = new THREE.Box3(); for (const d of donor) bb.expandByPoint(d.p);
  console.log('soldier points', donor.length, 'posed within', bb.min.toArray().map((x) => x.toFixed(2)).join(' '), '..', bb.max.toArray().map((x) => x.toFixed(2)).join(' '));
  if (process.env.DRY) process.exit(0);
}

// A grid over the posed soldier, for the closest points.
const CELL = 0.03;
const grid = new Map();
const cellKey = (x, y, z) => `${x},${y},${z}`;
for (const d of donor) {
  const k = cellKey(Math.floor(d.p.x / CELL), Math.floor(d.p.y / CELL), Math.floor(d.p.z / CELL));
  (grid.get(k) ?? grid.set(k, []).get(k)).push(d);
}
const near = (p, n) => {
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), cz = Math.floor(p.z / CELL);
  for (let r = 1; r < 12; r++) {
    const found = [];
    for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (let z = cz - r; z <= cz + r; z++) {
      for (const d of grid.get(cellKey(x, y, z)) ?? []) {
        // Distance, made longer for points facing another way (the inside of an arm vs the side of the chest).
        const s = d.p.distanceTo(p) * (1.6 - 0.6 * d.n.dot(n));
        found.push([s, d]);
      }
    }
    if (found.length >= 12 || r === 11) return found.sort((a, b) => a[0] - b[0]).slice(0, 6);
  }
};

// ---- the weights ----------------------------------------------------------------------------------
const bones = order;
const bi = Object.fromEntries(bones.map((k, i) => [k, i]));
const NB = bones.length;
let W = new Float32Array(nv * NB);
const v = new THREE.Vector3(), n = new THREE.Vector3();
for (let i = 0; i < nv; i++) {
  v.fromArray(POS, i * 3); n.fromArray(NOR, i * 3).normalize();
  const c = near(v, n);
  let tot = 0;
  for (const [s, d] of c) {
    const f = 1 / (s + 0.004) ** 2;
    for (const [k, w] of Object.entries(d.w)) W[i * NB + bi[k]] += w * f;
    tot += f;
  }
  for (let b = 0; b < NB; b++) W[i * NB + b] /= tot;
}
// Smoothed over the mesh: corners at the same place count as joined (the UV seams).
const idx = prim.getIndices().getArray();
const same = new Map(), weldTo = new Uint32Array(nv);
for (let i = 0; i < nv; i++) {
  const k = `${POS[i * 3].toFixed(5)},${POS[i * 3 + 1].toFixed(5)},${POS[i * 3 + 2].toFixed(5)}`;
  weldTo[i] = same.get(k) ?? (same.set(k, i), i);
}
const adj = Array.from({ length: nv }, () => new Set());
for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) {
  const x = weldTo[idx[t + a]], y = weldTo[idx[t + ((a + 1) % 3)]];
  adj[x].add(y); adj[y].add(x);
}
for (let it = 0; it < 4; it++) {
  const N2 = new Float32Array(W.length);
  for (let i = 0; i < nv; i++) {
    const r = weldTo[i];
    if (r !== i) continue;
    const nb = adj[i];
    for (let b = 0; b < NB; b++) {
      let s = 0;
      for (const j of nb) s += W[j * NB + b];
      N2[i * NB + b] = W[i * NB + b] * 0.5 + (nb.size ? (s / nb.size) * 0.5 : W[i * NB + b] * 0.5);
    }
  }
  for (let i = 0; i < nv; i++) if (weldTo[i] !== i) N2.copyWithin(i * NB, weldTo[i] * NB, weldTo[i] * NB + NB);
  W = N2;
}
// The four biggest, summing to 1.
const J4 = new Uint16Array(nv * 4), W4 = new Float32Array(nv * 4);
for (let i = 0; i < nv; i++) {
  const top = [];
  for (let b = 0; b < NB; b++) if (W[i * NB + b] > 0.01) top.push([W[i * NB + b], b]);
  top.sort((a, b) => b[0] - a[0]);
  const t4 = top.slice(0, 4), s = t4.reduce((a, x) => a + x[0], 0);
  t4.forEach(([w, b], j) => { J4[i * 4 + j] = b; W4[i * 4 + j] = w / s; });
}

// ---- the skeleton nodes and the skin ---------------------------------------------------------------
const buf = root.listBuffers()[0];
const world = {};
const nodes = {};
for (const k of bones) {
  world[k] = new THREE.Matrix4().compose(P[k], Q[k].clone().multiply(bRot(k)), new THREE.Vector3(1, 1, 1));
  const p = parentKey[k];
  const local = p ? world[p].clone().invert().multiply(world[k]) : world[k].clone();
  const t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  local.decompose(t, q, s);
  nodes[k] = doc.createNode('mixamorig1' + k).setTranslation(t.toArray()).setRotation(q.toArray());
  if (p) nodes[p].addChild(nodes[k]);
}
const ibm = new Float32Array(NB * 16);
bones.forEach((k, i) => world[k].clone().invert().toArray(ibm, i * 16));
const skin = doc.createSkin('twin').setSkeleton(nodes.Hips).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));
for (const k of bones) skin.addJoint(nodes[k]);
prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(J4).setBuffer(buf));
prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(W4).setBuffer(buf));
const scene = root.listScenes()[0];
for (const nd of root.listNodes()) if (!Object.values(nodes).includes(nd)) nd.dispose();
const body = doc.createNode('Body').setMesh(root.listMeshes()[0]).setSkin(skin);
scene.addChild(body).addChild(nodes.Hips);
await doc.transform(prune());
await io.write(out, doc);
console.log('wrote', out, nv, 'corners,', NB, 'bones');
