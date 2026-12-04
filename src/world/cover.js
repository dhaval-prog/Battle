// Cover and wear along the road and at the towers (all made here, no models to load):
//  - Fallen logs lying beside the road, here and there in the trees, on the ground's slope.
//  - Clusters of boulders, about chest high when you crouch behind them.
//  - Sandbag walls at each tower: an arc of bags four high (crouch behind, stand to shoot over) on the road
//    side of its foot, with a gap at the stairs or the ladder.
//  - Worn dirt paths from the road to each tower's way in, the trees on them cleared.
// The logs, rocks and bags are solid (shots, the view, bodies and the enemy's routes all meet them).
import * as THREE from 'three';
import { chunkInstances } from './chunks.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadTexture } from '../textures.js';
import { ROAD, HOUSES, houseRect, insideBorder, borderDistance } from './layout.js';

// A small seeded random, so every load puts things in the same places.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 >>> 0) / 4294967296);
}

// The nearest point on the road's middle line to (x, z): { x, z, d, i, t } (segment i, t along it).
export function nearestOnRoad(x, z) {
  let best = { d: Infinity };
  for (let i = 1; i < ROAD.length; i++) {
    const [ax, az] = ROAD[i - 1], [bx, bz] = ROAD[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d, i, t, dir: [dx / Math.hypot(dx, dz), dz / Math.hypot(dx, dz)] };
  }
  return best;
}

// ---- textures drawn here ----------------------------------------------------------------------------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// Bark: dark grey-brown, deep furrows along the trunk, lighter plates between.
const barkTex = () => canvasTex(128, 256, (g, w, h) => {
  const r = rng(91);
  g.fillStyle = '#4a3d33'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const x = r() * w, y = r() * h, pw = 4 + r() * 10, ph = 14 + r() * 40, l = 50 + r() * 40;
    g.fillStyle = `rgb(${l + 18},${l + 6},${l - 4})`;
    g.fillRect(x, y, pw, ph); g.fillRect(x - w, y, pw, ph); g.fillRect(x, y - h, pw, ph);
  }
  for (let i = 0; i < 40; i++) { const x = r() * w; g.fillStyle = 'rgba(20,14,10,0.7)'; g.fillRect(x, 0, 1 + r() * 2, h); }
});
// A log's cut end: rings, pale wood, a dark edge of bark.
const ringsTex = () => canvasTex(128, 128, (g, w) => {
  const r = rng(5);
  g.fillStyle = '#3a2e25'; g.fillRect(0, 0, w, w);
  for (let k = 60; k > 2; k -= 2.2 + r() * 1.5) { g.beginPath(); g.arc(64 + r() * 2, 64 + r() * 2, k, 0, Math.PI * 2); g.fillStyle = k > 57 ? '#3a2e25' : (Math.round(k) % 2 ? '#b38f63' : '#a0794f'); g.fill(); }
});
// Burlap: a faded sand-brown weave.
const burlapTex = () => canvasTex(128, 128, (g, w, h) => {
  const r = rng(17);
  g.fillStyle = '#8c8470'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(60,48,30,${0.15 + r() * 0.15})`; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(255,240,210,${0.05 + r() * 0.08})`; g.fillRect(x, 0, 1, h); }
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(70,55,35,${r() * 0.25})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 12, 0, Math.PI * 2); g.fill(); }
});

// ---- shapes -----------------------------------------------------------------------------------------
// A boulder: a lumpy ball, flattened, its corners pushed in and out (the same corner always the same way).
function boulder(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, v = new THREE.Vector3(), r = rng(seed), bump = new Map();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const k = v.toArray().map((x) => x.toFixed(3)).join();
    if (!bump.has(k)) bump.set(k, 0.82 + r() * 0.3 + 0.12 * Math.sin(v.x * 3 + seed) * Math.cos(v.z * 2.5));
    v.multiplyScalar(bump.get(k));
    P.setXYZ(i, v.x, v.y < 0 ? v.y * 0.4 : v.y * 0.75, v.z);
  }
  g.computeVertexNormals();
  return g;
}
// A sandbag: a squashed ball, flat on top and underneath (a filled sack), 0.6 x 0.2 x 0.34 m.
function bagGeometry() {
  const g = new THREE.SphereGeometry(1, 14, 10), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const fy = Math.sign(y) * Math.min(Math.abs(y), 0.62);
    const squeeze = 1 + 0.18 * (1 - Math.abs(fy) / 0.62); // bulging at the sides
    P.setXYZ(i, x * 0.3 * Math.min(1.12, squeeze), fy * 0.165, z * 0.17 * squeeze);
  }
  g.computeVertexNormals();
  g.translate(0, 0.1, 0);
  return g;
}

// scene, solids; spots: the towers' spots (towers.js); felling: the trees; ground(x, z): the ground's height.
// Returns { paths: [[x, z], ...][] } (the paths' middle lines, for what's underfoot).
export function placeCover(scene, solids, { spots, felling, ground, renderer, lite = false }) {
  const r = rng(2024);
  const houses = HOUSES.map((h) => houseRect(h, 2.5));
  const nearSpot = (x, z, more) => spots.some((s) => s.pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + more));
  const okAt = (x, z) => insideBorder(x, z) && borderDistance(x, z) > 3 && !houses.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) && !nearSpot(x, z, 2.5);
  // Where the trees, bushes and floor litter are taken away: { x, z, r, h } (h: the ground there).
  const clear = [];
  const clearTrees = (x, z, rad) => { felling?.clear(x, z, rad); clear.push({ x, z, r: rad, h: ground(x, z) }); };
  const solid = new THREE.Group();
  solid.name = 'cover';
  const aniso = renderer ? Math.min(lite ? 8 : 16, renderer.capabilities.getMaxAnisotropy()) : 8;
  const tex = (f, srgb) => { const t = loadTexture('/textures/ground/' + f, renderer); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

  // ---- fallen logs ----
  const bark = barkTex(), rings = ringsTex();
  const barkMat = new THREE.MeshStandardMaterial({ map: bark, color: 0xd8d0c8, roughness: 0.95 });
  const endMat = new THREE.MeshStandardMaterial({ map: rings, roughness: 0.9 });
  let logs = 0;
  for (let tries = 0; logs < 11 && tries < 400; tries++) {
    const seg = 1 + Math.floor(r() * (ROAD.length - 2)), t = r();
    const [ax, az] = ROAD[seg - 1], [bx, bz] = ROAD[seg];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), side = r() < 0.5 ? -1 : 1, off = 4 + r() * 5;
    const cx = ax + dx * t - dz / L * off * side, cz = az + dz * t + dx / L * off * side;
    const len = 3 + r() * 2.5, rad = 0.2 + r() * 0.1;
    const ang = Math.atan2(dx, dz) + (r() - 0.5) * 1.2; // roughly along the road
    const ex = Math.sin(ang) * len / 2, ez = Math.cos(ang) * len / 2;
    if (!okAt(cx, cz) || !okAt(cx + ex, cz + ez) || !okAt(cx - ex, cz - ez) || nearestOnRoad(cx, cz).d < 3.3) continue;
    const y0 = ground(cx - ex, cz - ez), y1 = ground(cx + ex, cz + ez), ym = ground(cx, cz);
    if (Math.abs(y1 - y0) > len * 0.35 || Math.abs(ym - (y0 + y1) / 2) > 0.35) continue;
    const geo = new THREE.CylinderGeometry(rad * 0.92, rad, len, 12, 1);
    geo.rotateZ(Math.PI / 2); // along x
    const uvs = geo.attributes.uv; for (let i = 0; i < 26; i++) uvs.setXY(i, uvs.getX(i) * 2, uvs.getY(i) * len / 2);
    const log = new THREE.Mesh(geo, [barkMat, endMat, endMat]);
    log.position.set(cx, (y0 + y1) / 2 + rad * 0.82, cz);
    log.rotation.set(0, ang - Math.PI / 2, Math.atan2(y1 - y0, len), 'YZX');
    log.castShadow = log.receiveShadow = true;
    solid.add(log);
    for (let k = -1; k <= 1; k += 0.5) clearTrees(cx + ex * k, cz + ez * k, 0.55);
    logs++;
  }

  // ---- boulders ----
  const stony = tex('stony.ktx2', true), stonyN = lite ? null : tex('stony-n.ktx2', false);
  const rockMat = new THREE.MeshStandardMaterial({ map: stony, normalMap: stonyN, color: 0x9a948c, roughness: 0.92 });
  const rockGeos = [1, 2, 3, 4].map((s) => {
    const g = boulder(s * 13);
    // Texture by position (no stretching over the squashed ball).
    const P = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + P.getZ(i) * 0.7) * 0.6, P.getY(i) * 0.6);
    return g;
  });
  let clusters = 0;
  for (let tries = 0; clusters < 9 && tries < 400; tries++) {
    const seg = 1 + Math.floor(r() * (ROAD.length - 2)), t = r();
    const [ax, az] = ROAD[seg - 1], [bx, bz] = ROAD[seg];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), side = r() < 0.5 ? -1 : 1, off = 3.8 + r() * 6;
    const cx = ax + dx * t - dz / L * off * side, cz = az + dz * t + dx / L * off * side;
    if (!okAt(cx, cz) || nearestOnRoad(cx, cz).d < 3.2) continue;
    if (solid.children.some((o) => Math.hypot(o.position.x - cx, o.position.z - cz) < 6)) continue;
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2, d = k ? 0.6 + r() * 0.7 : 0, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const w = k ? 0.35 + r() * 0.35 : 0.65 + r() * 0.3, h = k ? w * (0.7 + r() * 0.4) : 1.05 + r() * 0.25;
      const rock = new THREE.Mesh(rockGeos[Math.floor(r() * 4)], rockMat);
      rock.scale.set(w, h, w * (0.8 + r() * 0.4));
      rock.position.set(x, ground(x, z) - h * 0.12, z);
      rock.rotation.set((r() - 0.5) * 0.2, r() * Math.PI * 2, (r() - 0.5) * 0.2);
      rock.castShadow = rock.receiveShadow = true;
      solid.add(rock);
    }
    clearTrees(cx, cz, 1.6);
    clusters++;
  }

  // ---- worn paths to the towers ----
  const sand = tex(lite ? 'sand-512.ktx2' : 'sand.ktx2', true);
  const pathMat = new THREE.MeshStandardMaterial({ map: sand, color: 0xbaa07f, roughness: 1, transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const paths = [], pos = [], col = [], uv = [], idx = [];
  for (const s of spots) {
    // To the far end of the way in (stairs, ladder); the radio mast: to the edge of its foot, from the road.
    let end = s.pads[s.pads.length - 1];
    if (s.pads.length === 1) { const rr = nearestOnRoad(s.x, s.z), k = (s.pads[0].r + 0.6) / rr.d; end = { x: s.x + (rr.x - s.x) * k, z: s.z + (rr.z - s.z) * k }; }
    const rd = nearestOnRoad(end.x, end.z);
    if (rd.d < 4) continue;
    // From the edge of the road to the way in, a gentle bend.
    const sx = rd.x + (end.x - rd.x) / rd.d * 1.8, sz = rd.z + (end.z - rd.z) / rd.d * 1.8;
    const L = Math.hypot(end.x - sx, end.z - sz), bend = (r() - 0.5) * 0.3 * L;
    const cx = (sx + end.x) / 2 - (end.z - sz) / L * bend, cz = (sz + end.z) / 2 + (end.x - sx) / L * bend;
    const line = [];
    const n = Math.max(2, Math.ceil(L / 0.5));
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      line.push([u * u * sx + 2 * u * t * cx + t * t * end.x, u * u * sz + 2 * u * t * cz + t * t * end.z]);
    }
    paths.push(line);
    const base = pos.length / 3;
    for (let k = 0; k <= n; k++) {
      const [x, z] = line[k], [px, pz] = line[Math.max(0, k - 1)], [nx, nz] = line[Math.min(n, k + 1)];
      let tx = nx - px, tz = nz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const fade = Math.min(1, k / 4, (n - k) / 3); // softly into the road and onto the pad
      const wob = 0.15 * Math.sin(k * 0.7 + s.x);
      for (const [o, a] of [[-1.4, 0], [-0.7, 1], [0.7, 1], [1.4, 0]]) {
        const ox = x - tz * (o + wob), oz = z + tx * (o + wob);
        pos.push(ox, ground(ox, oz) + 0.03, oz);
        col.push(1, 1, 1, a * fade * (a ? 0.85 + r() * 0.15 : 1));
        uv.push(ox / 2, oz / 2);
      }
      if (k) for (let c = 0; c < 3; c++) { const i0 = base + (k - 1) * 4 + c, i1 = base + k * 4 + c; idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1); }
      if (k % 2 === 0) clearTrees(x, z, 1.0);
    }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, pathMat);
    mesh.name = 'tower paths';
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.userData.noAO = true;
    scene.add(mesh);
  }

  // ---- sandbag walls at the towers ----
  const bagGeo = bagGeometry(), burlap = burlapTex();
  const bagMat = new THREE.MeshStandardMaterial({ map: burlap, color: 0xb9b2a4, roughness: 1 });
  const bags = [], blocks = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const s of spots) {
    const R = s.pads[0].r + 1.3, toRoad = nearestOnRoad(s.x, s.z);
    const face = Math.atan2(toRoad.x - s.x, toRoad.z - s.z), span = 1.0; // ±57° round the side facing the road
    const step = 0.56 / R;
    for (let a = face - span; a <= face + span; a += step) {
      const x = s.x + Math.sin(a) * R, z = s.z + Math.cos(a) * R;
      // A gap where the way in is (stairs, ladder), and none in the trees' trunks or off the map.
      if (s.pads.slice(1).some((pd) => Math.hypot(x - pd.x, z - pd.z) < pd.r + 0.5) || !insideBorder(x, z)) continue;
      if (paths.some((l) => l.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.5))) continue; // where a path comes in
      const y = ground(x, z), yaw = a + Math.PI / 2;
      for (let c = 0; c < 4; c++) {
        const sh = (c % 2 ? 0.5 : 0) * step;
        const xa = s.x + Math.sin(a + sh) * R, za = s.z + Math.cos(a + sh) * R;
        p.set(xa, y + c * 0.24 - 0.03, za);
        q.setFromEuler(e.set((r() - 0.5) * 0.06, yaw + (r() - 0.5) * 0.12, (r() - 0.5) * 0.06));
        sc.setScalar(0.95 + r() * 0.1);
        bags.push(m4.compose(p, q, sc).clone());
      }
      // What stops you and the shots: a block the size of the column.
      const b = new THREE.BoxGeometry(0.6, 1.0, 0.36);
      b.applyMatrix4(m4.compose(p.set(x, y + 0.48, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), sc.setScalar(1)));
      blocks.push(b);
      clearTrees(x, z, 0.6);
    }
  }
  if (bags.length) {
    const im = new THREE.InstancedMesh(bagGeo, bagMat, bags.length);
    bags.forEach((m, i) => im.setMatrixAt(i, m));
    im.name = 'sandbags';
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
    chunkInstances(im, { cell: 30 }); // (a wall per tower: only those in view drawn)
    const proxy = new THREE.Mesh(mergeGeometries(blocks), new THREE.MeshBasicMaterial());
    proxy.visible = false;
    proxy.name = 'sandbag walls';
    scene.add(proxy);
    proxy.updateMatrixWorld(true);
    solids.add(proxy);
  }
  scene.add(solid);
  solids.add(solid);

  return { paths, clear, logs, clusters, bags: bags.length };
}
