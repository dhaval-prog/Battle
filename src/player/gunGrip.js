// The hands on the gun, done properly (character.js uses these):
//  - marks (gunMarks): where on each gun the hands go besides the grips: the magazine well (under the receiver,
//    found by a ray up at the gun's underside; the Thompson's drum and the pistol's magazine follow their moving
//    parts) and the charging handle or bolt (on the right side of the receiver, found by a ray from that side;
//    the Thompson's knob and the pistol's slide from their parts). Worked out once per gun, in its own frame;
//  - the reload's left hand (reloadKeys, reloadAt): from the reload's own steps (gunAnim.js RELOAD_STEPS) a
//    path for the hand: to the magazine well as the magazine comes out, down to the belt pouch, back to the well
//    with the new one, to the charging handle as the bolt is worked, back onto the front grip. A shotgun: pouch to
//    the loading port for each shell, then the pump;
//  - the wrist kept within what a wrist does (limitWrist): the hand's bend from the forearm at most GRIP.wrist
//    (a cone; past it the hand is turned back and the arm takes the rest), the twist at most GRIP.twist;
//  - no hand inside the gun (pushOut): a ray from outside the palm in towards the gun: a palm closer than its own
//    thickness to the gun's surface is moved out along the palm's normal;
//  - the gun not into the body (clearBody): the stock and the receiver kept outside the chest (a sphere at the
//    chest, its size from the shoulders), the gun slid forward in the hand if not.
import * as THREE from 'three';

export const GRIP = {
  wrist: 70 * Math.PI / 180, twist: 80 * Math.PI / 180, // the most a wrist bends and twists
  skin: 0.022, // palm thickness (m at 1.8 m tall): bone to the palm's skin
  reach: 0.95, // an arm straightens to this share of its length; past it the shoulder comes forward
  shoulder: 0.35, // the most the shoulder (clavicle) turns forward to reach (rad)
  chest: 0.3, // the chest's radius as a share of the shoulders' width
  clear: 0.06, // the most the gun slides forward to clear the chest (m)
  pole: { out: 0.55, down: 1 }, // the left elbow: out from the body and down
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _ray = new THREE.Raycaster();

// The gun's solid meshes (not its muzzle flash, glow cards or other see-through sprites), listed once.
function solids(rifle) {
  const ud = rifle.userData;
  if (ud.handMeshes && ud.handMeshes.of === rifle) return ud.handMeshes.list;
  const list = [];
  rifle.traverse((o) => {
    if (!o.isMesh || o.isSprite || o.isInstancedMesh || o.userData.noHit) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && m.transparent && m.depthWrite === false) return; // (a glow, a flash)
    list.push(o);
  });
  ud.handMeshes = { of: rifle, list };
  return list;
}
function visible(o, root) { for (let x = o; x && x !== root.parent; x = x.parent) if (!x.visible) return false; return true; }
function cast(rifle, from, dir, far) {
  _ray.set(from, dir); _ray.far = far;
  const hits = _ray.intersectObjects(solids(rifle), false).filter((h) => visible(h.object, rifle));
  return hits.length ? hits[0] : null;
}
function center(obj, rifle) {
  const g = obj.geometry;
  if (g && !g.boundingSphere) g.computeBoundingSphere();
  const c = obj.localToWorld((g?.boundingSphere?.center ?? _a.set(0, 0, 0)).clone());
  return rifle.worldToLocal(c);
}

// The marks, in the gun's own frame (cached on it). gripL: the front grip's point.
export function gunMarks(rifle) {
  const ud = rifle.userData;
  if (ud.handMarks && ud.handMarks.of === rifle) return ud.handMarks;
  rifle.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const inv = rifle.matrixWorld.clone().invert();
  solids(rifle).forEach((o) => { if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(_m.multiplyMatrices(inv, o.matrixWorld))); } });
  const gl = ud.gripL ?? new THREE.Vector3(0, 0, 0.23);
  const size = box.getSize(new THREE.Vector3()), s = rifle.getWorldScale(new THREE.Vector3()).x || 1;
  // the well: up from under the gun, a little ahead of the trigger
  const zw = THREE.MathUtils.clamp(gl.z * 0.4, box.min.z, box.max.z);
  let well = new THREE.Vector3(0, box.min.y, zw);
  const up = rifle.localToWorld(new THREE.Vector3(0, box.min.y - 0.05, zw)), dirUp = _b.set(0, 1, 0).transformDirection(rifle.matrixWorld);
  const h1 = cast(rifle, up, dirUp, (size.y + 0.1) * s);
  if (h1) well = rifle.worldToLocal(h1.point.clone());
  // the charging handle: in from the right side of the receiver (its -X: the gun's left is +X), upper half
  const zc = THREE.MathUtils.clamp(gl.z * 0.15, box.min.z, box.max.z), yc = box.max.y - size.y * 0.3;
  let charge = new THREE.Vector3(box.min.x, yc, zc);
  const side = rifle.localToWorld(new THREE.Vector3(box.min.x - 0.05, yc, zc)), dirIn = _b.set(1, 0, 0).transformDirection(rifle.matrixWorld);
  const h2 = cast(rifle, side, dirIn, (size.x + 0.1) * s);
  if (h2) charge = rifle.worldToLocal(h2.point.clone());
  return (ud.handMarks = { of: rifle, well, charge, box });
}
const _m = new THREE.Matrix4();
// The Toastanator's marks for the left hand (in the gun's frame: +X its left): in the hatch, on the hatch (shutting
// it), the crust tray pulled out, the lever on its right side (pushed down), the dial (tapped), its side (slapped; slapUp: the
// palm raised for it).
const TOASTER_HAND = { well: [0.1, 0.15, 0.11], hatch: [0.106, 0.2, 0.11], tray: [0.17, 0.1, 0.11], charge: [-0.125, 0.236, 0.19], dial: [-0.06, 0.2, -0.005], slap: [0.1, 0.2, 0.09], slapUp: [0.2, 0.27, 0.09] };
// The marks now (moving parts followed): parts from gunParts.js splitGun.
export function marksNow(rifle, kind, out = {}) {
  const M = gunMarks(rifle), parts = rifle.userData.parts;
  out.well = (kind === 'tommy' && parts?.mag?.obj.visible) ? center(parts.mag.obj, rifle) : (kind === 'pistol' && parts?.cell?.obj.visible) ? center(parts.cell.obj, rifle) : M.well.clone();
  const top = kind === 'toaster' && rifle.getObjectByName('topSlot'); // (the Toastanator: slices go in its top slot, the lever beside it)
  if (top) { // (its marks: weapons/toasterRig.js TOASTER - the hatch on its left side, the tray out of it, the knob on top, the dial)
    const T = TOASTER_HAND;
    for (const k in T) (out[k] ??= new THREE.Vector3()).fromArray(T[k]);
    return out;
  }
  if (kind === 'pistol' && parts?.slide) out.charge = center(parts.slide.obj, rifle).add(_c.set(0, 0, -0.04));
  else if (kind === 'tommy' && parts?.bolt) out.charge = center(parts.bolt.obj, rifle);
  else out.charge = M.charge.clone();
  return out;
}

// The reload's path for the left hand: [p, target] keys, target 'grip' | 'well' | 'pouch' | 'charge'.
export function reloadKeys(steps) {
  const at = (n) => steps.find((s) => s.s === n)?.p;
  const keys = [[0, 'grip'], [0.04, 'grip']];
  if (steps.some((s) => s.hand)) { // (each step its own path for the hand: gunAnim.js RELOAD_STEPS hand)
    let last = 0;
    for (const s of steps) for (const [d, m] of s.hand ?? []) { keys.push([s.p + d, m]); last = Math.max(last, s.p + d); }
    keys.push([Math.min(0.97, last + 0.12), 'grip'], [1, 'grip']);
    return keys.sort((x, y) => x[0] - y[0]);
  }
  const shells = steps.filter((s) => s.s === 'shellIn');
  let last = 0;
  if (shells.length) {
    for (const s of shells) { keys.push([s.p - 0.12, 'pouch'], [s.p - 0.03, 'well'], [s.p + 0.02, 'well']); last = s.p + 0.02; }
  } else {
    const bu = at('boltUp'), out = at('magOut'), inn = at('magIn');
    if (bu !== undefined) { keys.push([Math.max(0.05, bu - 0.06), 'charge'], [bu + 0.05, 'charge']); last = bu + 0.05; }
    if (out !== undefined && inn !== undefined) {
      keys.push([out - 0.06, 'well'], [out + 0.07, 'well'], [(out + inn) / 2, 'pouch'], [inn - 0.08, 'well'], [inn + 0.03, 'well']);
      last = inn + 0.03;
    }
    const rk = steps.filter((s) => /^rack|^boltDown/.test(s.s));
    if (rk.length) { keys.push([rk[0].p - 0.07, 'charge'], [rk[rk.length - 1].p + 0.03, 'charge']); last = rk[rk.length - 1].p + 0.03; }
  }
  keys.push([Math.min(0.97, last + 0.12), 'grip'], [1, 'grip']);
  return keys.sort((x, y) => x[0] - y[0]);
}
// Where along the path at p: { a, b, k } (from target a to b, k 0..1 eased).
export function reloadAt(keys, p) {
  for (let i = 0; i + 1 < keys.length; i++) {
    const [p0, a] = keys[i], [p1, b] = keys[i + 1];
    if (p <= p1) { const t = p1 > p0 ? THREE.MathUtils.clamp((p - p0) / (p1 - p0), 0, 1) : 1; return { a, b, k: t * t * (3 - 2 * t) }; }
  }
  return { a: 'grip', b: 'grip', k: 1 };
}

// The hand's turn kept within a wrist's reach of the forearm: rest (the hand's rest local turn), axis (the
// forearm's length in its own frame). Returns true if it was turned back (the hand's local quaternion set).
export function limitWrist(hand, rest, axis) {
  const d = _q.copy(rest).invert().multiply(hand.quaternion); // (from rest, in the hand's rest frame)
  const ax = _a.copy(axis).applyQuaternion(_q2.copy(rest).invert()).normalize();
  // twist about the forearm, and the swing (the rest)
  const p = d.x * ax.x + d.y * ax.y + d.z * ax.z;
  const tw = new THREE.Quaternion(ax.x * p, ax.y * p, ax.z * p, d.w);
  if (tw.lengthSq() < 1e-10) tw.identity(); else tw.normalize();
  const sw = d.clone().multiply(tw.clone().invert());
  const swA = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(sw.w), -1, 1)), twA = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(tw.w), -1, 1));
  let changed = false;
  if (swA > GRIP.wrist) { sw.slerp(_q2.identity(), 1 - GRIP.wrist / swA); changed = true; }
  if (twA > GRIP.twist) { tw.slerp(_q2.identity(), 1 - GRIP.twist / twA); changed = true; }
  if (changed) hand.quaternion.copy(rest).multiply(sw.multiply(tw));
  return changed;
}

// How far (world m) to move a palm out of the gun along its normal (0: it isn't in it). palm: the palm's middle,
// n: the way the palm faces (unit, world), k: the body's scale.
export function pushOut(rifle, palm, n, k = 1) {
  const back = 0.12 * k, from = _a.copy(palm).addScaledVector(n, -back);
  const h = cast(rifle, from, n, back + 0.05 * k);
  if (!h) return 0;
  const gap = h.distance - back; // (palm to the surface, along n: <0 inside it)
  const want = GRIP.skin * k;
  return gap < want ? want - gap : 0;
}

// How far (world m) to slide the gun forward so its back end and its grip stay outside the chest.
export function clearBody(rifle, chest, r) {
  const M = gunMarks(rifle);
  let most = 0;
  for (const z of [M.box.min.z, M.box.min.z * 0.5]) {
    const p = rifle.localToWorld(_a.set(0, (M.box.min.y + M.box.max.y) / 2, z));
    const fwd = _b.set(0, 0, 1).transformDirection(rifle.matrixWorld);
    const off = _c.subVectors(p, chest), along = off.dot(fwd), perp2 = off.lengthSq() - along * along;
    if (perp2 >= r * r) continue;
    // forward until the point leaves the sphere along the gun's line
    const need = Math.sqrt(r * r - perp2) - along;
    if (need > most) most = need;
  }
  return Math.min(most, GRIP.clear);
}
