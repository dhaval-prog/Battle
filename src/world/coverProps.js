// Low cover on the room's open floor (made in code, no model file): wooden crates and sandbag walls, about waist
// high, to crouch behind (the cover system, player/cover.js: 0.85 to 1.55 m is low cover; a crate stacked on
// another, 2.2 m, is high). The room had walls, containers, trunks and rocks to stand behind, but almost nothing
// low. Each piece is solid (its own plain boxes in world/solids.js: the multiplayer server's map has them too,
// tools/export-map.cjs) and kept clear of by loot and spawns (the footprints returned, as the containers').
//   buildCoverProps(scene, solids, { K, floorAt }) -> [THREE.Box3, ...] (their footprints on the floor)
import * as THREE from 'three';

// Where they stand: [kind, x, z, yaw] with x, z in the room's own metres (as FOREST_CONTAINERS: scaled with the
// room, K, so they keep their places when it grows round smaller characters). Kinds: 'bags' a sandbag wall (a
// gentle arc, 3.6 m long, 1 m high); 'crates' two crates and a small one in a row (1.1 m high); 'stack' two
// crates with a third on top of one (low cover along it, high at the stacked end).
export const COVER_PROPS = [
  // the town's streets (world/town.js; the open floor in the middle of the room is its pad now)
  ['bags', 0.49, 0.42, 1.57], ['crates', -0.08, -0.47, 0], ['stack', -0.591, 0.326, 1.2], ['bags', 0.57, 0.49, 0.4],
  // the floor by the right sofa
  ['bags', 1.14, -1.96, 0], ['crates', 1.63, -1.79, 0.5], ['stack', 1.22, -1.3, 1.57], ['bags', 1.6, -1.2, 0],
  // behind the TV unit
  ['bags', -1.43, -3.34, 0], ['stack', -0.2, -3.18, 0.4], ['bags', 1.02, -3.42, 0], ['crates', 1.96, -3.1, 1.2],
  // in the forest's clearings
  ['bags', -0.546, 2.604, 0.6], ['crates', 0.187, 2.034, 0], ['bags', 1.65, 1.5, 0.3], ['crates', 0.513, 2.6, 1.1], ['stack', 0.513, 2.849, 0.8],
  // the strip beside the left sofa
  ['crates', -2.16, 0.2, 1.57],
];

export const CRATE = { size: 1.1, small: 0.75 }; // m: a crate's side; the small one's
export const BAGS = { length: 3.6, high: 1.0, deep: 0.45, bend: 6, bag: [0.62, 0.2, 0.36] }; // m (bend: the arc's radius)

let mats = null;
function materials() {
  if (mats) return mats;
  // A crate's face: planks across, a frame round the edge and a brace corner to corner.
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const woods = ['#c99456', '#bb8749', '#d29e5f', '#c18d50'];
  for (let i = 0; i < 5; i++) { g.fillStyle = woods[i % 4]; g.fillRect(0, i * 51.2, 256, 51.2); g.fillStyle = 'rgba(40,20,5,0.55)'; g.fillRect(0, i * 51.2, 256, 3); }
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(60,35,10,${0.08 + rnd() * 0.12})`; g.fillRect(rnd() * 256, rnd() * 256, 10 + rnd() * 40, 1.5); } // (grain)
  g.fillStyle = '#93642f';
  g.fillRect(0, 0, 256, 30); g.fillRect(0, 226, 256, 30); g.fillRect(0, 0, 30, 256); g.fillRect(226, 0, 30, 256);
  g.save(); g.translate(128, 128); g.rotate(Math.PI / 4); g.fillRect(-170, -15, 340, 30); g.restore();
  g.strokeStyle = 'rgba(30,15,0,0.6)'; g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 253, 253); g.strokeRect(30, 30, 196, 196);
  g.fillStyle = '#3b3b3b'; for (const [x, y] of [[15, 15], [241, 15], [15, 241], [241, 241]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } // (nails)
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  // Burlap: a coarse weave, light and dark threads, and the seam down the middle.
  const b = document.createElement('canvas'); b.width = b.height = 64;
  const k = b.getContext('2d');
  k.fillStyle = '#d8c39a'; k.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 64; i += 4) { k.fillStyle = 'rgba(90,65,30,0.22)'; k.fillRect(i, 0, 1.5, 64); k.fillRect(0, i + 2, 64, 1.5); }
  for (let i = 0; i < 60; i++) { k.fillStyle = `rgba(${rnd() < 0.5 ? '255,245,220' : '70,50,20'},0.15)`; k.fillRect(rnd() * 64, rnd() * 64, 3, 1); }
  k.fillStyle = 'rgba(70,50,20,0.35)'; k.fillRect(0, 31, 64, 2);
  const weave = new THREE.CanvasTexture(b); weave.colorSpace = THREE.SRGBColorSpace; weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  mats = {
    crate: new THREE.MeshStandardMaterial({ map, roughness: 0.85 }),
    bag: new THREE.MeshStandardMaterial({ color: 0xffffff, map: weave, roughness: 1 }), // (each bag's colour its own: instanceColor)
    hidden: new THREE.MeshBasicMaterial({ visible: false }),
  };
  return mats;
}
export const coverPropTextures = () => [materials().crate.map, materials().bag.map];

// One sandbag: a box puffed up like a filled sack (thick in the middle, pinched at the ends and seams).
let bagGeo = null;
function bagGeometry() {
  if (bagGeo) return bagGeo;
  const [w, h, d] = BAGS.bag;
  const geo = new THREE.BoxGeometry(w, h, d, 6, 3, 4), P = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const x = v.x / (w / 2), y = v.y / (h / 2), z = v.z / (d / 2);
    v.y *= (1 - 0.45 * x * x) * (1 - 0.3 * z * z); // (flatter towards its ends and sides)
    v.z *= 1 - 0.25 * x * x * x * x; // (the tied ends pinched)
    v.x *= 1 - 0.08 * y * y; // (its ends rounded top to bottom)
    P.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return (bagGeo = geo);
}

// The pieces. Each returns its seen meshes (ghost: nothing stops at them) and adds its plain boxes to `hit`.
function crates(group, hit, kind) {
  const { crate } = materials(), S = CRATE.size, sm = CRATE.small;
  const put = (size, x, y, z, yaw) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crate);
    m.position.set(x, y + size / 2, z); m.rotation.y = yaw;
    m.castShadow = m.receiveShadow = true; m.name = 'cover_crate';
    group.add(m); hit.add(m.clone()); // (a crate is its own box: the same one solid)
  };
  put(S, -S / 2 - 0.02, 0, 0, 0.04);
  put(S, S / 2 + 0.02, 0, 0.03, -0.03);
  if (kind === 'stack') put(S * 0.92, -S / 2, S, 0.02, 0.12); // (on the first: 2.1 m there)
  else put(sm, S + 0.02 + sm / 2 + 0.05, 0, 0.1, 0.35); // (the small one at the end, turned)
}

function sandbags(group, hit) {
  const { bag, hidden } = materials(), [bw, bh] = BAGS.bag;
  const R = BAGS.bend, arc = BAGS.length / R, rows = Math.round(BAGS.high / bh);
  const per = Math.ceil(BAGS.length / (bw - 0.04));
  const at = (a, out = 0) => [Math.sin(a) * (R + out), (R + out) - Math.cos(a) * (R + out) - (R - R * Math.cos(arc / 2)) / 2]; // (the arc bulging to -z, centred)
  const n = rows * (per + 1), im = new THREE.InstancedMesh(bagGeometry(), bag, n);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), col = new THREE.Color();
  let s = 29, k = 0; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 0.5 : 0, inset = r === rows - 1 ? 0.02 : 0; // (each course staggered over the one below)
    for (let i = 0; i < per - (off ? 1 : 0); i++) {
      const a = ((i + 0.5 + off) / per - 0.5) * arc;
      const [x, z] = at(a);
      p.set(x + (rnd() - 0.5) * 0.03, bh * 0.5 + r * bh * 0.96, -z + (rnd() - 0.5) * 0.03 + inset);
      e.set((rnd() - 0.5) * 0.06, -a + (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.05); q.setFromEuler(e);
      sc.set(1 + (rnd() - 0.5) * 0.08, 1 + (rnd() - 0.5) * 0.12, 1);
      im.setMatrixAt(k, M.compose(p, q, sc));
      col.setHSL(0.09 + (rnd() - 0.5) * 0.025, 0.42 + rnd() * 0.12, 0.6 + (rnd() - 0.5) * 0.12);
      im.setColorAt(k++, col);
    }
  }
  im.count = k;
  im.castShadow = im.receiveShadow = true; im.name = 'cover_sandbags';
  im.computeBoundingSphere(); im.computeBoundingBox?.();
  group.add(im);
  // What stops shots and bodies: three plain boxes along the arc, as high as the bags.
  for (let j = 0; j < 3; j++) {
    const a0 = (j / 3 - 0.5) * arc, a1 = ((j + 1) / 3 - 0.5) * arc, [x0, z0] = at(a0), [x1, z1] = at(a1);
    const len = Math.hypot(x1 - x0, z1 - z0) + 0.06;
    const b = new THREE.Mesh(new THREE.BoxGeometry(len, BAGS.high, BAGS.deep), hidden);
    b.position.set((x0 + x1) / 2, BAGS.high / 2, -(z0 + z1) / 2); b.rotation.y = -(a0 + a1) / 2;
    hit.add(b);
  }
}

export function buildCoverProps(scene, solids, { K, floorAt, list = COVER_PROPS }) {
  const root = new THREE.Group(); root.name = 'cover_props';
  const hits = new THREE.Group(); // (not drawn: only into the solids)
  const boxes = [];
  for (const [kind, rx, rz, yaw] of list) {
    const x = rx * K, z = rz * K, y = floorAt(x, z);
    const g = new THREE.Group(), h = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = yaw; h.position.copy(g.position); h.rotation.y = yaw;
    if (kind === 'bags') sandbags(g, h); else crates(g, h, kind);
    g.traverse((o) => { if (o.isMesh) o.userData.ghost = true; });
    root.add(g); hits.add(h);
    h.updateMatrixWorld(true);
    boxes.push(new THREE.Box3().setFromObject(h));
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  hits.updateMatrixWorld(true);
  solids.add(hits);
  return { root, boxes };
}
