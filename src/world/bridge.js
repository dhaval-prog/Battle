// Rope bridges high across the room, from the top of the TV unit (beside the TV) to the arms of the sofas:
// wooden planks on a gentle sag, rope hand rails with a rope net down to the deck, a carved post at each corner
// and a landing board at each end. Made in code, no model file.
//   buildBridge(scene, solids, { a, b }) -> the bridge's group
// a, b: its two ends [x, z] in game metres (main.js scales BRIDGE's room-metre ends with the room); each end
// sits on the floor found under it (solids.groundAt), so it lands on the furniture's own top.
// Walked on and kept on: a deck of thin boxes along the sag and a waist-high side wall each side are added to
// solids (not drawn); the side walls are grilles (userData.see), so shots and the view pass through the ropes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The bridges' ends in the room's own metres (x, z), from the TV unit's top on either side of the TV: one to
// the back sofa's right arm, a long one (twice as long, a deeper sag) across the room to the left sofa's front arm.
export const BRIDGE = { width: 2.6, sag: 1.4, rail: 1.5 };
export const BRIDGES = [
  { a: [1.9686, -1.2015], b: [0.1358, -1.6292] },
  { a: [1.9687, 0.4956], b: [-1.4663, 1.8736], sag: 2.4 },
];

function woodTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const k = cv.getContext('2d');
  k.fillStyle = '#9a6a3e'; k.fillRect(0, 0, 256, 64);
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) { // grain
    k.strokeStyle = `rgba(${60 + rnd() * 40 | 0},${35 + rnd() * 25 | 0},20,0.5)`;
    k.lineWidth = 1 + rnd() * 2;
    const y = rnd() * 64;
    k.beginPath(); k.moveTo(0, y);
    k.bezierCurveTo(80, y + (rnd() - 0.5) * 10, 170, y + (rnd() - 0.5) * 10, 256, y);
    k.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The bridge's few hundred pieces joined into one mesh per material and shadow setting: a phone draws each
// mesh separately (twice, with the shadow), so ~400 draws become 4. It looks the same.
function merged(group) {
  group.updateMatrixWorld(true);
  const sets = new Map();
  for (const m of group.children) {
    if (!m.isMesh) continue;
    const k = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}`;
    if (!sets.has(k)) sets.set(k, { mat: m.material, cast: m.castShadow, receive: m.receiveShadow, geos: [] });
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    sets.get(k).geos.push(g.applyMatrix4(m.matrixWorld));
  }
  const out = new THREE.Group();
  out.name = group.name;
  for (const { mat, cast, receive, geos } of sets.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    m.castShadow = cast; m.receiveShadow = receive; m.name = 'rope_bridge_part';
    out.add(m);
    geos.forEach((g) => g.dispose());
  }
  return out;
}

export function buildBridge(scene, solids, { a, b, width: W = BRIDGE.width, sag = BRIDGE.sag, rail = BRIDGE.rail } = {}) {
  const A = new THREE.Vector3(a[0], 0, a[1]), B = new THREE.Vector3(b[0], 0, b[1]);
  A.y = solids.groundAt(A.x, A.z, 40);
  B.y = solids.groundAt(B.x, B.z, 40);
  const dir = B.clone().sub(A).setY(0).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
  const len = A.distanceTo(B);
  const LEVEL = 1.5; // (m at each end kept level with the furniture's top, so you step straight on)
  const dip = (t) => { const u = Math.min(1, Math.max(0, (t * len - LEVEL) / (len - 2 * LEVEL))); return 4 * u * (1 - u); };
  const at = (t, lift = 0, sagK = 1) => A.clone().lerp(B, t).add(new THREE.Vector3(0, -sag * sagK * dip(t) + lift, 0));
  const curve = (off, lift, sagK = 1) => new THREE.CatmullRomCurve3(Array.from({ length: 31 }, (_, i) => at(i / 30, lift, sagK).addScaledVector(side, off)));

  let s = 9;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const woodMap = woodTexture();
  const wood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.85 });
  const post = new THREE.MeshStandardMaterial({ map: woodMap, color: 0x8a5a33, roughness: 0.8 });
  const rope = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 1 });
  const group = new THREE.Group();
  group.name = 'rope_bridge';
  const up = new THREE.Vector3(0, 1, 0), basis = new THREE.Matrix4();
  const place = (m, p, fwd) => { // a box lying along fwd at p
    const r = new THREE.Vector3().crossVectors(fwd, up).normalize(), u = new THREE.Vector3().crossVectors(r, fwd);
    m.quaternion.setFromRotationMatrix(basis.makeBasis(r, u, fwd.clone().negate()));
    m.position.copy(p);
    return m;
  };
  const tangent = (t) => at(Math.min(1, t + 0.01)).sub(at(Math.max(0, t - 0.01))).normalize();

  // The planks, a small gap between each, a little uneven.
  const N = Math.round(len / 0.75), plank = new THREE.BoxGeometry(1, 0.14, 0.6);
  for (let i = 0; i <= N; i++) {
    const t = i / N, m = place(new THREE.Mesh(plank, wood), at(t), tangent(t));
    m.scale.x = W * (0.95 + rnd() * 0.1);
    m.rotateY((rnd() - 0.5) * 0.06);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  // Rope stringers under the planks, hand rails, hangers and a diagonal net, posts at the corners.
  const hanger = new THREE.CylinderGeometry(0.03, 0.03, 1, 5), strand = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
  const between = (geo, p, q) => {
    const m = new THREE.Mesh(geo, rope);
    m.position.copy(p).lerp(q, 0.5);
    m.scale.y = p.distanceTo(q);
    m.quaternion.setFromUnitVectors(up, q.clone().sub(p).normalize());
    group.add(m);
  };
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, rail + 0.7, 8), capGeo = new THREE.SphereGeometry(0.2, 10, 8);
  for (const sgn of [-1, 1]) {
    const under = new THREE.Mesh(new THREE.TubeGeometry(curve(sgn * W * 0.38, -0.12), 120, 0.07, 6), rope);
    const railC = curve(sgn * W * 0.5, rail, 0.75), top = new THREE.Mesh(new THREE.TubeGeometry(railC, 120, 0.06, 6), rope);
    under.castShadow = top.castShadow = true;
    group.add(under, top);
    for (let i = 1; i < 16; i++) {
      const t = i / 16, foot = at(t).addScaledVector(side, sgn * W * 0.5);
      between(hanger, foot, railC.getPoint(t));
      between(strand, foot, railC.getPoint(Math.min(1, t + 1 / 16)));
    }
    for (const [E, d] of [[A, 1], [B, -1]]) {
      const p = new THREE.Mesh(postGeo, post);
      p.position.copy(E).addScaledVector(side, sgn * W * 0.5).addScaledVector(dir, -d * 0.2);
      p.position.y += (rail + 0.7) / 2;
      p.castShadow = true;
      const cap = new THREE.Mesh(capGeo, post);
      cap.position.copy(p.position).setY(p.position.y + (rail + 0.7) / 2 + 0.05);
      group.add(p, cap);
    }
  }
  // A landing board at each end, on the furniture's top.
  for (const [E, d] of [[A, 1], [B, -1]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.12, 1.4), wood);
    l.position.copy(E).addScaledVector(dir, -d * 0.5);
    l.position.y += 0.06;
    l.rotation.y = Math.atan2(dir.x, dir.z);
    l.castShadow = l.receiveShadow = true;
    group.add(l);
  }
  scene.add(merged(group));

  // What stops you (not drawn): the deck in short pieces along the sag (each step between them well under a
  // stair's), and a waist-high grille each side.
  const hit = new THREE.Group(), deckGeo = new THREE.BoxGeometry(1, 0.14, 1), wallGeo = new THREE.BoxGeometry(0.06, 1, 1);
  const SEG = 24, segLen = len / SEG + 0.05;
  for (let i = 0; i < SEG; i++) {
    const t = (i + 0.5) / SEG, fwd = tangent(t);
    const d = place(new THREE.Mesh(deckGeo), at(t).addScaledVector(up, -0.01), fwd);
    d.scale.set(W, 1, segLen / Math.abs(fwd.dot(dir) || 1));
    hit.add(d);
    for (const sgn of [-1, 1]) {
      const w = place(new THREE.Mesh(wallGeo), at(t).addScaledVector(side, sgn * W * 0.5).addScaledVector(up, rail * 0.6), fwd);
      w.scale.set(1, rail * 1.2, segLen);
      w.userData.see = true;
      hit.add(w);
    }
  }
  hit.updateMatrixWorld(true);
  solids.add(hit);
  return scene.children.at(-1);
}
