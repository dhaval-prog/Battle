// Bushes, made in code in the forest's stylized look (world/foliage.js): soft, rounded clouds of leaves,
// in five kinds (round shrub, tall bush, wide low bush, small bush, flowering bush), one picked at random
// for each spot, turned and sized at random (the same every load):
//  - in the forest, where its pine cards and young trees stood (tools/pack-forest.html lists them in the
//    ground's userData.shrubs), but none on a tower's pads;
//  - in a ring all round the forest, up to the border (layout.js), where the pine trees used to be: none
//    beside or behind the houses, nor in front of their doors.
// Each bush is a few lumpy leaf masses whose light and shade are worked out as if the bush were one ball
// (light on top, a deep cool core underneath), fringed with leaf cards that break up its outline, on short
// stems, with a warm rim where the sun catches its edge; it sways a little in the wind. Each kind is one
// instanced mesh. The tall ones are solid at their stems (you walk into the leaves but not through the
// middle).
import * as THREE from 'three';
import { InstancedLOD } from './instlod.js';
import { PAL, PlantBuilder, foliageMaterial, leafMass, leafCard, rng } from './foliage.js';
import { FOREST, HOUSES, houseRect, insideBorder } from './layout.js';

const SPACING = 5.2; // metres between the ring's spots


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

const TREE_LIKE = 1.3; // metres: a bush at least this tall (at size 1) is solid at its stem
const STEM = 0.16;      // the stem post's radius, metres at size 1

// The kinds: height and width (metres), leaf masses, flowers; big: for the spots where a big plant stood.
const KINDS = [
  { name: 'round', h: 1.15, w: 0.8, masses: 6, big: true },
  { name: 'tall', h: 1.9, w: 0.62, masses: 8, big: true },
  { name: 'wide', h: 0.8, w: 1.15, masses: 7, big: true },
  { name: 'flowering', h: 1.05, w: 0.72, masses: 6, flowers: true, big: true },
  { name: 'small', h: 0.6, w: 0.48, masses: 4, big: false },
];

// One bush: its geometry, foot at the origin. quality: { detail, cards }.
export function bushGeometry(kind, seed, quality = { detail: 1, cards: 70 }) {
  const b = new PlantBuilder(), r = rng(seed), { h, w } = kind;
  const centre = new THREE.Vector3(0, h * 0.55, 0), c = new THREE.Color(), tint = (r() - 0.5) * 0.08;
  // Light on top and on the sunny side, a deep cool core below and inside.
  const colour = (p, n) => {
    const t = THREE.MathUtils.clamp(p.y / h, 0, 1), out = Math.min(1, p.distanceTo(centre) / (w * 0.6));
    c.copy(PAL.bushDeep).lerp(PAL.bushMid, THREE.MathUtils.smoothstep(t * 0.6 + out * 0.5, 0.15, 0.75));
    c.lerp(PAL.bushLight, THREE.MathUtils.clamp(n.y * 0.55 + t * 0.35 - 0.25, 0, 1) * out);
    return c.clone().offsetHSL(tint, 0, 0);
  };
  const sway = (p) => Math.pow(THREE.MathUtils.clamp(p.y / h, 0, 1), 2);
  // The masses: a crown on top, the rest round it, the tall kind stacked up.
  const masses = [];
  for (let i = 0; i < kind.masses; i++) {
    const top = i === 0, a = (i / kind.masses) * Math.PI * 2 + r() * 0.7;
    const d = top ? 0 : w * (0.22 + r() * 0.2);
    const y = top ? h * 0.66 : h * (kind.name === 'tall' ? 0.3 + (i / kind.masses) * 0.45 : 0.36 + r() * 0.2);
    const rad = (top ? w * 0.46 : w * (0.3 + r() * 0.14)) * (kind.name === 'tall' ? 0.95 : 1);
    const at = new THREE.Vector3(Math.cos(a) * d, y, Math.sin(a) * d);
    masses.push([at, rad]);
    leafMass(b, at, rad, centre, { detail: quality.detail, squash: kind.name === 'wide' ? 0.7 : 0.85, seed: seed * 0.37 + i * 3.1, colour, sway });
  }
  // Leaf cards round the outline (mostly on the upper side), and blossoms on the flowering kind.
  const n = new THREE.Vector3(), foot = new THREE.Vector3(), dir = new THREE.Vector3();
  const cards = quality.cards + (kind.flowers ? 18 : 0);
  for (let i = 0; i < cards; i++) {
    const [at, rad] = masses[Math.floor(r() * masses.length)];
    dir.set(r() - 0.5, r() * 1.2 - 0.35, r() - 0.5).normalize();
    foot.copy(at).addScaledVector(dir, rad * (0.78 + r() * 0.12));
    if (foot.y < 0.12) continue;
    n.subVectors(foot, centre).normalize();
    const flower = kind.flowers && i >= quality.cards;
    const col = flower ? PAL.petals[2 + (i % 2)].clone() : colour(foot, n).lerp(PAL.bushRim, 0.18 * r());
    leafCard(b, foot, dir.clone().lerp(n, 0.3).add(new THREE.Vector3(0, 0.25, 0)), (flower ? 0.09 : 0.17 + r() * 0.08) * (w / 0.8 * 0.4 + 0.6), n, col, sway(foot), r);
  }
  // Short stems under it.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + r(), lean = new THREE.Vector3(Math.cos(a) * 0.12, 1, Math.sin(a) * 0.12).normalize();
    const top = lean.clone().multiplyScalar(h * 0.42), sideV = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2;
      const ring = (ang, rr, y) => sideV.clone().multiplyScalar(Math.cos(ang) * rr).add(new THREE.Vector3(0, 0, 0).crossVectors(sideV, lean).multiplyScalar(Math.sin(ang) * rr)).addScaledVector(lean, y);
      const nn = (ang) => ring(ang, 1, 0).normalize();
      const p00 = ring(a0, 0.035, 0), p01 = ring(a1, 0.035, 0), p10 = ring(a0, 0.02, top.length()), p11 = ring(a1, 0.02, top.length());
      for (const [p, ang, y] of [[p00, a0, 0], [p01, a1, 0], [p11, a1, 1], [p00, a0, 0], [p11, a1, 1], [p10, a0, 1]]) b.v(p, nn(ang), c.copy(PAL.barkDark).lerp(PAL.barkLight, y * 0.6).clone(), [0.5, 0.5], 0);
    }
  }
  return b.geometry();
}

// Plants a bush at each spot ([{ x, y, z, big }]). solids: the tall bushes' stems are added to it.
// lite: fewer leaf cards (phones, Low graphics). Returns their InstancedLODs (world/instlod.js: each bush
// culled on its own; update(camera, player, distances) each frame).
export function plantBushes(scene, spots, solids = null, { lite = false, seed = 3 } = {}) {
  if (!spots.length) return [];
  const quality = lite ? { detail: 1, cards: 34 } : { detail: 1, cards: 70 };
  const mat = foliageMaterial({ wind: 0.05, wrap: 0.6, rim: 0.4 });
  const r = rng(seed);
  const byKind = KINDS.map(() => []);
  const big = KINDS.map((k, i) => (k.big ? i : -1)).filter((i) => i >= 0), small = [KINDS.length - 1, 0, 2];
  for (const p of spots) {
    const pick = p.big ? big : small;
    byKind[pick[Math.floor(r() * pick.length)]].push([p, r() * Math.PI * 2, (p.big ? 0.9 : 0.75) + r() * 0.4]);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  group.name = 'bushes';
  const lods = [];
  const stems = new THREE.Group();
  stems.name = 'bush stems';
  const post = new THREE.CylinderGeometry(STEM, STEM, 2.4, 8, 1, true).translate(0, 1.1, 0); // open: no top to stand on
  KINDS.forEach((kind, k) => {
    const L = byKind[k];
    if (!L.length) return;
    const mats = L.map(([p, a, s], i) => M.compose(P.set(p.x, p.y - 0.06, p.z), Q.setFromAxisAngle(UP, a), S.set(s, s * (0.9 + ((i * 37) % 10) / 50), s)).clone());
    const lod = new InstancedLOD({ levels: [{ parts: [{ geo: bushGeometry(kind, 101 + k * 17, quality), mat }] }], matrices: mats, name: 'bush ' + kind.name, ao: true });
    lods.push(lod);
    group.add(lod.group);
    if (kind.h < TREE_LIKE) return;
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
  return lods;
}
