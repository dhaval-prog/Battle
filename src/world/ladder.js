// A ladder made in code, to carry a model's own ladder on up (the water towers' up the tank to the roof, the
// houses' up the gable to the ridge): two square rails, round rungs, and brackets back to the wall. In the
// parent's own space: the rails stand in x (their middles x0 and x1), from `front` to `back` in z (front
// is the side the climber is on), from y0 to y1; rungs at each height in `rungs`; brackets at each height
// in `brackets` run from the rails' back to z = `wall`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function makeLadder({ x0, x1, front, back, y0, y1, rungs = [], brackets = [], wall = back, rail = 0.05, rungR = 0.017, material }) {
  const parts = [];
  const depth = Math.abs(front - back), zm = (front + back) / 2;
  for (const x of [x0, x1]) {
    const g = new THREE.BoxGeometry(rail, y1 - y0, depth);
    g.translate(x, (y0 + y1) / 2, zm);
    parts.push(g);
  }
  for (const y of rungs) {
    const g = new THREE.CylinderGeometry(rungR, rungR, Math.abs(x1 - x0), 8);
    g.rotateZ(Math.PI / 2);
    g.translate((x0 + x1) / 2, y, zm);
    parts.push(g);
  }
  for (const y of brackets) for (const x of [x0, x1]) {
    const len = Math.abs(wall - back) + depth / 2;
    if (len < 0.01) continue;
    const g = new THREE.BoxGeometry(rail * 0.7, rail * 0.7, len);
    g.translate(x, y, (zm + wall) / 2);
    parts.push(g);
  }
  // (Box and cylinder geometries differ in their attributes' layout: keep position, normal and uv only.)
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => g.toNonIndexed())), material);
  mesh.name = 'ladder';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// The front of the rungs at height y (local) on a ladder whose front runs through the points [y, x, z] (in
// order of height): straight between them, level beyond the ends.
export function frontAlong(points) {
  return (y, out = new THREE.Vector3()) => {
    if (y <= points[0][0]) return out.set(points[0][1], 0, points[0][2]);
    for (let i = 1; i < points.length; i++) {
      const [ya, xa, za] = points[i - 1], [yb, xb, zb] = points[i];
      if (y <= yb) { const k = (y - ya) / (yb - ya); return out.set(xa + (xb - xa) * k, 0, za + (zb - za) * k); }
    }
    const l = points[points.length - 1];
    return out.set(l[1], 0, l[2]);
  };
}

// A ladder for the controller (world/solids.js ladders), from one given in `obj`'s own space (obj placed,
// its matrix up to date): front: the front of its rungs as [y, x, z] points up it (one for a straight
// ladder); dir: the way into the wall; y0: the first rung's height less one rung (where you stand at the
// foot); rung: their spacing; top: the floor it lets you off onto; via, exit: the way off at the top.
export function ladderEntry(obj, { front, dir, y0, rung, top, via, exit }) {
  obj.updateMatrixWorld(true);
  const M = obj.matrixWorld, base = new THREE.Vector3().setFromMatrixPosition(M).y;
  const f = frontAlong(front.length > 1 ? front : [[0, front[0][1], front[0][2]]]);
  const W = (a) => new THREE.Vector3(...a).applyMatrix4(M);
  const d = new THREE.Vector3(...dir).transformDirection(M).setY(0).normalize();
  const footAt = (y, out = new THREE.Vector3()) => { f(y - base, out); out.y = y - base; return out.applyMatrix4(M); };
  const standAt = (y, out = new THREE.Vector3()) => footAt(y, out).addScaledVector(d, -0.38);
  return {
    foot: footAt(base + y0), footAt, dir: d, y0: base + y0, rung, top: base + top, over: 0, via: via.map(W), exit: W(exit),
    stand: standAt(base + y0).setY(base), standAt, standTop: standAt(base + top),
  };
}
