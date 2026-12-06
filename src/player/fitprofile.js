// Character × Equipment fitting: helmets and body armour fitted to whoever wears them.
//
// Every character has its own head size, shoulder width, chest, torso height and skeleton, so nothing here
// uses one size for everyone. Fitting goes in three steps, each done once and cached:
//  1. measureBody(character): the body's proportions, measured on its own skin and bones in its bind pose
//     (cached per character).
//  2. fitProfile(characterId, gearId): how to fit that pair, from layered settings: FIT_DEFAULTS, then the
//     character's own (CHARACTER_FIT), then the item's (GEAR_FIT), then the pair's (PAIR_FIT). A new character
//     or item usually needs nothing; when one does, the adjustment goes in its own entry, not in the code.
//  3. fitGear(): the item's shape placed on the body and skinned to its bones (helmet: the head bone; armour:
//     the spine, neck and shoulders, weighted like the skin under it). Cached per character × item, so wearing
//     the same thing again (or another player with the same body) only makes a new mesh on the cached shape.
//
// The item keeps its own proportions: it is scaled per axis to the body, but the three scales are held
// within `aniso` of their average, so a helmet or vest is never visibly squashed or stretched. What still
// touches the body after that is pushed off the skin by a few millimetres (`margin`), point by point.
import * as THREE from 'three';
import { bodyData, gearGeometry, pushOut, skinned, Grid } from './fitgear.js';

// ---- profiles ------------------------------------------------------------------------------------
// Sizes are fractions of the body's own measurements (so they mean the same on every character):
//   helmet.ease [x, y, z]: the helmet's outside size over the head's (room for the padding and the shell);
//   helmet.gap: the shell's top over the top of the head, in head heights; helmet.offset: a nudge, in
//   head heights; helmet.full: it closes over the face (the head under it is hidden instead of pushed
//   through); helmet.margin: how far an open helmet is kept off the skin, in head widths.
//   armor.ease [x, y, z]: the vest's width over the chest's, its height over the torso's, its depth over the
//   chest's; armor.top: where its top sits, in torso heights above the base of the neck (- is below);
//   armor.offset: a nudge, in torso heights; armor.margin: how far it's kept off the skin, in torso heights.
//   aniso: how far each axis's scale may differ from their average (0.12 = 12%).
export const FIT_DEFAULTS = {
  helmet: { ease: [1.12, 1.08, 1.1], gap: 0.03, offset: [0, 0, 0], full: true, margin: 0.025, aniso: 0.12 },
  armor: { ease: [1.3, 0.95, 1.55], top: 0.06, offset: [0, 0, 0], margin: 0.035, aniso: 0.16 },
};
// Per character (by its id: 'cyborg', 'soldier', ...).
export const CHARACTER_FIT = {
  cyborg: {},
  soldier: {},
};
// Per item (by its id: 'helmet1', 'armor3', ...).
export const GEAR_FIT = {
  helmet5: { helmet: { full: false } }, // open-faced: the face stays, kept off the skin
};
// Per character × item ('soldier|helmet4').
export const PAIR_FIT = {};

const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(a[k] ?? {}, v) : v;
  return out;
};
export function fitProfile(charId, gearId, kind) {
  let p = { [kind]: FIT_DEFAULTS[kind] };
  for (const layer of [CHARACTER_FIT[charId], GEAR_FIT[gearId], PAIR_FIT[`${charId}|${gearId}`]]) p = merge(p, layer);
  return p[kind];
}

// ---- measuring a body ----------------------------------------------------------------------------
const TORSO = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'];
const ARMS = ['LeftArm', 'RightArm'];
const HEAD = ['Head', 'HeadTop_End'];
const measured = new Map(); // character id -> measurements

// The character's skinned meshes (not outlines or gear) and the main one (its body).
export function characterMeshes(model) {
  const all = [];
  model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.outline && !o.userData.gear) all.push(o); });
  return { body: all.find((o) => /body/i.test(o.name)) ?? all[0], all };
}

// A value at fraction q of the sorted list (q = 0.5: the middle one).
const pct = (a, q) => { if (!a.length) return 0; const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };

// Head, shoulders, chest and torso of a character, in its bind space (its own units).
export function measureBody(charId, model) {
  if (measured.has(charId)) return measured.get(charId);
  const { body, all } = characterMeshes(model);
  const D = bodyData(body), at = D.at;
  // Points of each part, from every mesh (the head is often a mesh of its own).
  const head = [], headN = [], torso = [], arms = [];
  for (const m of all) {
    const M = m === body ? D : bodyData(m);
    for (let i = 0; i < M.n; i++) {
      const b = M.name[M.main[i]];
      if (HEAD.includes(b)) { head.push(i * 3, M); }
      else if (m === body && TORSO.includes(b)) torso.push(i);
      else if (m === body && ARMS.includes(b)) arms.push(i);
    }
  }
  // Head: its top, and its width and depth over the skull (above the eyes), so the nose, the chin and
  // the ears don't count; the centre from the same band.
  const hp = [], hn = [];
  for (let k = 0; k < head.length; k += 2) {
    const i = head[k], M = head[k + 1];
    hp.push(M.pos[i], M.pos[i + 1], M.pos[i + 2]); hn.push(M.nor[i], M.nor[i + 1], M.nor[i + 2]);
  }
  const ys = [];
  for (let i = 1; i < hp.length; i += 3) ys.push(hp[i]);
  const top = pct(ys, 0.995), neckY = at.Neck ? at.Neck.y : pct(ys, 0.01), headH = top - neckY;
  const band = top - headH * 0.38; // the skull: above the eyes
  const bx = [], bz = [];
  for (let i = 0; i < hp.length; i += 3) if (hp[i + 1] > band) { bx.push(hp[i]); bz.push(hp[i + 2]); }
  const headW = pct(bx, 0.99) - pct(bx, 0.01), headD = pct(bz, 0.99) - pct(bz, 0.01);
  const headC = new THREE.Vector3((pct(bx, 0.99) + pct(bx, 0.01)) / 2, 0, (pct(bz, 0.99) + pct(bz, 0.01)) / 2);
  // Torso: chest width and depth at the chest (Spine2), the shoulders (between the upper arms' joints), the
  // torso's height (hips to the base of the neck).
  const chestY = at.Spine2.y, spanY = (at.Neck.y - at.Hips.y) * 0.08;
  const cx = [], cz = [];
  for (const i of torso) if (Math.abs(D.pos[i * 3 + 1] - chestY) < spanY) { cx.push(D.pos[i * 3]); cz.push(D.pos[i * 3 + 2]); }
  const chestW = pct(cx, 0.99) - pct(cx, 0.01), chestD = pct(cz, 0.99) - pct(cz, 0.01);
  const chestCz = (pct(cz, 0.99) + pct(cz, 0.01)) / 2;
  const shoulderW = at.LeftArm && at.RightArm ? Math.abs(at.LeftArm.x - at.RightArm.x) : chestW * 1.3;
  const torsoH = at.Neck.y - at.Hips.y;
  const m = {
    body, all, D,
    head: { top, neckY, h: headH, w: headW, d: headD, c: headC, pts: new Float32Array(hp), nor: new Float32Array(hn) },
    torso: { chestY, chestW, chestD, chestCz, shoulderW, h: torsoH, neckY: at.Neck.y, hipsY: at.Hips.y, idx: torso, arms },
  };
  measured.set(charId, m);
  return m;
}

// ---- fitting ---------------------------------------------------------------------------------------
// Per-axis scales held within `aniso` of their average.
export function bounded(k, aniso) {
  const avg = Math.cbrt(k[0] * k[1] * k[2]);
  return k.map((v) => Math.min(avg * (1 + aniso), Math.max(avg * (1 - aniso), v)));
}

const fitted = new Map(); // `${charId}|${gearId}` -> { geometry, material }

// Places a helmet: sized to the skull, centred on it, its top just over the head's.
export function placeHelmet(M, G, P0, p) {
  const H = M.head, bb = G.bb, gs = G.size;
  const k = bounded([(H.w * p.ease[0]) / gs.x, (H.h * p.ease[1]) / gs.y, (H.d * p.ease[2]) / gs.z], p.aniso);
  // (the helmet's height isn't the head's: a cap covers less of it than a full helmet; the width and the
  // depth decide its size, and its height follows them, within `aniso`)
  k[1] = Math.min(k[1], (k[0] + k[2]) / 2 * (1 + p.aniso));
  const top = H.top + H.h * p.gap + H.h * p.offset[1], cx = H.c.x + H.h * p.offset[0], cz = H.c.z + H.h * p.offset[2];
  const n = P0.length / 3, P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    P[i * 3] = cx + (P0[i * 3] - (bb.min.x + bb.max.x) / 2) * k[0];
    P[i * 3 + 1] = top - (bb.max.y - P0[i * 3 + 1]) * k[1];
    P[i * 3 + 2] = cz + (P0[i * 3 + 2] - (bb.min.z + bb.max.z) / 2) * k[2];
  }
  if (!p.full) {
    const idx = Array.from({ length: H.pts.length / 3 }, (_, i) => i);
    pushOut(P, n, { pos: H.pts, nor: H.nor }, new Grid(H.pts, idx, H.w / 10), H.w * p.margin, H.w * 0.4);
  }
  const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), head = M.D.bones.Head;
  for (let i = 0; i < n; i++) { SI[i * 4] = head; SW[i * 4] = 1; }
  return { P, SI, SW };
}

// Places body armour: as wide and deep as the chest (with room), its height from the torso's (within
// `aniso` of the other two, so it isn't stretched), its top at the base of the neck; then pushed off the
// chest, back, shoulders and the tops of the arms, and weighted like the skin under each point.
export function placeArmor(M, G, P0, p) {
  const T = M.torso, D = M.D, bb = G.bb, gs = G.size;
  const width = Math.max(T.chestW * p.ease[0], T.shoulderW * 0.92);
  const k = bounded([width / gs.x, (T.h * p.ease[1]) / gs.y, (T.chestD * p.ease[2]) / gs.z], p.aniso);
  const top = T.neckY + T.h * (p.top + p.offset[1]), cx = T.h * p.offset[0], cz = T.chestCz + T.h * p.offset[2];
  const n = P0.length / 3, P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    P[i * 3] = cx + (P0[i * 3] - (bb.min.x + bb.max.x) / 2) * k[0];
    P[i * 3 + 1] = top - (bb.max.y - P0[i * 3 + 1]) * k[1];
    P[i * 3 + 2] = cz + (P0[i * 3 + 2] - (bb.min.z + bb.max.z) / 2) * k[2];
  }
  // Off the skin: the torso and the tops of the arms (near the shoulders, where the armholes are).
  const at = D.at, near = T.shoulderW * 0.35, hit = T.idx.slice();
  for (const i of T.arms) {
    const x = D.pos[i * 3], y = D.pos[i * 3 + 1], z = D.pos[i * 3 + 2];
    for (const s of [at.LeftArm, at.RightArm]) if (s && Math.hypot(x - s.x, y - s.y, z - s.z) < near) { hit.push(i); break; }
  }
  const cell = T.h / 20;
  pushOut(P, n, D, new Grid(D.pos, hit, cell), T.h * p.margin, T.h * 0.25);
  // Skin weights: the torso's under each point (the arms' never: the vest doesn't swing with them).
  const grid = new Grid(D.pos, T.idx, cell), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), spine2 = D.bones.Spine2;
  for (let i = 0; i < n; i++) {
    const q = grid.nearest(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], T.h * 0.4);
    if (q < 0) { SI[i * 4] = spine2; SW[i * 4] = 1; continue; }
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      const b = D.si.getComponent(q, j), w = D.sw.getComponent(q, j), ok = TORSO.includes(D.name[b]);
      SI[i * 4 + j] = ok ? b : spine2; SW[i * 4 + j] = w; sum += w;
    }
    for (let j = 0; j < 4; j++) SW[i * 4 + j] /= sum || 1;
  }
  return { P, SI, SW };
}

const gearShapes = new WeakMap(); // the item's model -> its geometry in its own space and its bounds
function gearShape(scene) {
  if (gearShapes.has(scene)) return gearShapes.get(scene);
  const G = gearGeometry(scene);
  if (!G) return null;
  G.geo.computeBoundingBox();
  G.bb = G.geo.boundingBox.clone();
  G.size = G.bb.getSize(new THREE.Vector3());
  G.P0 = Float32Array.from(G.geo.attributes.position.array);
  gearShapes.set(scene, G);
  return G;
}

// Fits item `gearId` (kind 'helmet' | 'armor', its loaded model `scene`: upright, facing +Z) to character
// `charId` (its model). Returns the worn mesh, bound to the character's skeleton beside its body, or null.
export function fitGear(charId, model, gearId, kind, scene) {
  const M = measureBody(charId, model);
  const key = `${charId}|${gearId}`;
  let f = fitted.get(key);
  if (!f) {
    const G = gearShape(scene);
    if (!G) return null;
    const p = fitProfile(charId, gearId, kind);
    const { P, SI, SW } = kind === 'helmet' ? placeHelmet(M, G, G.P0, p) : placeArmor(M, G, G.P0, p);
    const made = skinned(M.body, G.geo, P, SI, SW, G.material);
    made.removeFromParent();
    f = { geometry: made.geometry, material: G.material, full: kind === 'helmet' && p.full };
    fitted.set(key, f);
  }
  // (this character's own body: every copy of a character shares its measurements and fitted shapes)
  const { body } = characterMeshes(model);
  const mesh = new THREE.SkinnedMesh(f.geometry, f.material);
  mesh.name = kind;
  mesh.userData.gear = true;
  mesh.userData.full = f.full;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  body.parent.add(mesh);
  mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale);
  mesh.updateMatrixWorld(true);
  mesh.bind(body.skeleton, body.bindMatrix);
  return mesh;
}
