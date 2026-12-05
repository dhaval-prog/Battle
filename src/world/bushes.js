// Bushes from the Bush pack (tools/pack-anime.mjs: 28 plants, "bush-<n>": leafy bushes, grass clumps on
// moss, mossy mounds), one picked at random for each spot, turned and sized at random (the same every load):
//  - in the forest, where its pine cards and young trees stood (tools/pack-forest.html lists them in the
//    ground's userData.shrubs), but none on a tower's pads;
//  - in a ring all round the forest, up to the border (layout.js), where the pine trees used to be: none
//    beside or behind the houses, nor in front of their doors.
// Each kind of plant is one instanced mesh. The leafy bushes, which stand like small trees, are solid at
// their stems (you walk into the leaves but not through the middle); grass clumps
// and mossy mounds stop no one.
import * as THREE from 'three';
import { bakedGeometry } from './geom.js';
import { FOREST, HOUSES, houseRect, insideBorder } from './layout.js';

const SPACING = 5.2; // metres between the ring's spots

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// The ring round the forest, where the pine trees used to stand: [x, z] spots, SPACING apart.
export function ringSpots() {
  const F = { x0: FOREST.x - FOREST.hx, x1: FOREST.x + FOREST.hx, z0: FOREST.z - FOREST.hz, z1: FOREST.z + FOREST.hz };
  const rects = HOUSES.map((h) => houseRect(h, 3.5)), walls = HOUSES.map((h) => houseRect(h));
  // Nothing in front of a door (where the road comes out), nor beside or behind a house: from its front wall back, 10 m out either side.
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

// The forest's spots in world space: [{ x, y, z, big }] (big: where a pine card stood, not a young tree).
export function forestBushSpots(forest, ground) {
  forest.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  return (ground.userData.shrubs ?? []).map(([x, y, z, kind]) => {
    forest.localToWorld(v.set(x, y, z));
    return { x: v.x, y: v.y, z: v.z, big: !kind };
  });
}

const TREE_LIKE = 1.3; // metres: a plant at least this tall (at size 1) is a leafy bush, solid at its stem
const STEM = 0.16;      // the stem post's radius, metres at size 1

// Plants a bush at each spot ([{ x, y, z, big }]). model: the bush pack's scene; solids: the leafy bushes'
// stems are added to it. Returns the meshes.
export function plantBushes(model, scene, spots, solids = null, seed = 3) {
  model.updateMatrixWorld(true);
  const kinds = [];
  model.traverse((o) => { if (o.isMesh) kinds.push(o); });
  if (!kinds.length || !spots.length) return [];
  const r = rng(seed), byKind = kinds.map(() => []);
  for (const p of spots) byKind[Math.floor(r() * kinds.length)].push([p, r() * Math.PI * 2, (p.big ? 1.0 : 0.8) + r() * 0.4]);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  group.name = 'bushes';
  const stems = new THREE.Group();
  stems.name = 'bush stems';
  const post = new THREE.CylinderGeometry(STEM, STEM, 2.4, 8, 1, true).translate(0, 1.1, 0); // open: no top to stand on
  kinds.forEach((src, k) => {
    const L = byKind[k];
    if (!L.length) return;
    const geo = bakedGeometry(src);
    const im = new THREE.InstancedMesh(geo, src.material, L.length);
    L.forEach(([p, a, s], i) => im.setMatrixAt(i, M.compose(P.set(p.x, p.y - 0.05, p.z), Q.setFromAxisAngle(UP, a), S.setScalar(s))));
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.ghost = true;
    im.name = src.name;
    group.add(im);
    geo.computeBoundingBox();
    if (geo.boundingBox.max.y < TREE_LIKE) return;
    for (const [p, , sc] of L) {
      const m = new THREE.Mesh(post);
      m.position.set(p.x, p.y - 0.05, p.z);
      m.scale.setScalar(sc);
      m.visible = false;
      m.userData.see = true; // the camera and the view pass (so a bush behind you doesn't pull the camera in)
      stems.add(m);
    }
  });
  scene.add(group);
  if (solids && stems.children.length) { scene.add(stems); stems.updateMatrixWorld(true); solids.add(stems); }
  return group;
}
