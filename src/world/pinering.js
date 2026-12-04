// Pine trees all round the forest, up to the border (layout.js), but none beside or behind the houses and
// none in front of their doors.
//  - The trees come from the pine wood model (pine-forest.glb, tools/pack-pine.mjs): each trunk there is
//    found, and the branch cards nearest it go with it, so each tree can be planted on its own.
//  - The fullest twelve are planted (turned and sized at random, the same every load) as instanced meshes.
//  - Each trunk gets a solid post (an invisible six-sided one) so you can't walk through it.
import * as THREE from 'three';
import { chunkInstances } from './chunks.js';
import { FOREST, HOUSES, houseRect, insideBorder } from './layout.js';

const SPACING = 5.2, TEMPLATES = 12;

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// The single trees in the pine wood: [{ bark, leaves }] geometries in metres, foot at 0.
function extractTrees(model) {
  model.updateMatrixWorld(true);
  const parts = ['pine-bark', 'pine-leaves'].map((n) => model.getObjectByName(n));
  const v = new THREE.Vector3();
  const bark = parts[0], BP = bark.geometry.attributes.position;
  const bases = [];
  for (let i = 0; i < BP.count; i++) {
    v.fromBufferAttribute(BP, i).applyMatrix4(bark.matrixWorld);
    if (v.y > 1.2) continue;
    let c = bases.find((q) => Math.hypot(q.sx / q.n - v.x, q.sz / q.n - v.z) < 1.2);
    if (!c) bases.push(c = { sx: 0, sz: 0, n: 0, y: v.y });
    c.sx += v.x; c.sz += v.z; c.n++; c.y = Math.min(c.y, v.y);
  }
  for (const c of bases) { c.x = c.sx / c.n; c.z = c.sz / c.n; }
  const groups = bases.map(() => [[], []]);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  parts.forEach((m, pi) => {
    const P = m.geometry.attributes.position, I = m.geometry.index;
    for (let i = 0; i < I.count; i += 3) {
      a.fromBufferAttribute(P, I.getX(i)).applyMatrix4(m.matrixWorld);
      b.fromBufferAttribute(P, I.getX(i + 1)).applyMatrix4(m.matrixWorld);
      c.fromBufferAttribute(P, I.getX(i + 2)).applyMatrix4(m.matrixWorld);
      const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3;
      let best = 0, bd = Infinity;
      bases.forEach((q, k) => { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = k; } });
      groups[best][pi].push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    }
  });
  const trees = bases.map((q, k) => {
    const [gb, gl] = parts.map((m, pi) => {
      const src = m.geometry, idx = groups[k][pi], g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv', 'color']) {
        const A = src.attributes[name];
        if (!A) continue;
        const arr = new Float32Array(idx.length * A.itemSize);
        idx.forEach((vi, j) => { for (let e = 0; e < A.itemSize; e++) arr[j * A.itemSize + e] = A.getComponent(vi, e); });
        g.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
      }
      g.applyMatrix4(m.matrixWorld);
      g.translate(-q.x, -q.y, -q.z);
      return g;
    });
    return { bark: gb, leaves: gl, size: gl.attributes.position.count };
  });
  return { trees: trees.sort((p, q) => q.size - p.size).slice(0, TEMPLATES), mats: parts.map((m) => m.material) };
}

// Where the trees go: [x, z] spots, SPACING apart.
function spots() {
  const F = { x0: FOREST.x - FOREST.hx, x1: FOREST.x + FOREST.hx, z0: FOREST.z - FOREST.hz, z1: FOREST.z + FOREST.hz };
  const rects = HOUSES.map((h) => houseRect(h, 3.5)), walls = HOUSES.map((h) => houseRect(h));
  // No trees in front of a door (where the road comes out), nor beside or behind a house: from its front wall back, 10 m out either side.
  const front = HOUSES.map((h) => { const a = (h.deg * Math.PI) / 180; return [h.x - Math.sin(a) * 2, h.z - Math.cos(a) * 2]; }); // 2 m out of the door
  const clear = (x, z) => HOUSES.some((h, i) => {
    if (Math.hypot(x - front[i][0], z - front[i][1]) < 11.5) return true;
    const r = rects[i], w = walls[i], south = Math.cos((h.deg * Math.PI) / 180) < 0; // door to the south?
    const behind = south ? z < w.z1 + 1 : z > w.z0 - 1;
    return x > r.x0 - 10 && x < r.x1 + 10 && behind && z > r.z0 - 12 && z < r.z1 + 12;
  });
  const ok = (x, z) => [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].every(([dx, dz]) => insideBorder(x + dx, z + dz));
  const r = rng(99), out = [];
  for (let t = 0; t < 80000 && out.length < 600; t++) {
    const x = FOREST.x - 80 + r() * 160, z = FOREST.z - 80 + r() * 160;
    if (x > F.x0 - 1 && x < F.x1 + 1 && z > F.z0 - 1 && z < F.z1 + 1) continue;
    if (clear(x, z) || !ok(x, z)) continue;
    if (out.some((q) => Math.hypot(q[0] - x, q[1] - z) < SPACING)) continue;
    out.push([x, z]);
  }
  return out;
}

// Plants the ring. model: the pine wood's scene (not added to the scene). Returns the number of trees.
export function plantPineRing(model, scene, solids) {
  const { trees, mats } = extractTrees(model);
  const places = spots(), r = rng(7);
  const byT = trees.map(() => []);
  for (const [x, z] of places) byT[Math.floor(r() * trees.length)].push([x, z, r() * Math.PI * 2, 0.85 + r() * 0.35]);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  const group = new THREE.Group();
  group.name = 'pine ring';
  trees.forEach((tr, k) => {
    const L = byT[k];
    if (!L.length) return;
    [[tr.bark, mats[0]], [tr.leaves, mats[1]]].forEach(([g, mat], pi) => {
      const im = new THREE.InstancedMesh(g, mat, L.length);
      L.forEach(([x, z, a, s], i) => im.setMatrixAt(i, M.compose(P.set(x, 0, z), Q.setFromAxisAngle(UP, a), S.set(s, s, s))));
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      im.userData.ghost = true; // (Solids: the trunk posts below stand in for them)
      im.name = pi ? 'pine ring leaves' : 'pine ring bark';
      group.add(im);
    });
  });
  scene.add(group);
  for (const im of [...group.children]) chunkInstances(im, { cell: 40 }); // (only the squares in view drawn)
  // Solid trunks.
  const post = new THREE.CylinderGeometry(0.26, 0.3, 4, 6, 1, true).translate(0, 2, 0); // open (no top to stand or land on)
  const posts = new THREE.Group();
  for (const [x, z] of places) { const m = new THREE.Mesh(post); m.position.set(x, 0, z); m.visible = false; posts.add(m); }
  posts.updateMatrixWorld(true);
  solids.add(posts);
  return places.length;
}
