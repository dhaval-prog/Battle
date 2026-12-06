// VERDANT RIDGE: builds the map round the forest. buildRidge(scene, solids, opts) puts in the terrain, the
// river, the far mountains, every district's buildings and props (one merged mesh per material per
// district), and makes them solid (world/solids.js), so walking, shooting, grenades, the camera and the bots'
// walkable grid all work on them with no change. Returns what the game needs each frame and for loot.
import * as THREE from 'three';
import * as P from './plan.js';
import { Kit } from './kit.js';
import { BUILDERS } from './buildings.js';
import * as PR from './props.js';
import { makeMaterials, signAtlas } from './texgen.js';
import { buildTerrain, buildWater, buildHorizon, onField } from './terrain.js';

const deg = (d) => (d * Math.PI) / 180;

export function buildRidge(scene, solids, { lite = false, single = false, renderer, envMap = null } = {}) {
  const t0 = performance.now();
  const mats = makeMaterials({ size: lite ? 256 : 512, envMap });
  const words = [...new Set([...P.BUILDINGS.map((b) => b.sign).filter(Boolean), 'PINEWOOD', 'RIVERSIDE', 'QUARRY', 'BASE', 'MARKET', 'NO ENTRY', 'BRIDGE', 'GREENFIELD'])];
  const signs = signAtlas(words);
  const signMat = new THREE.MeshStandardMaterial({ map: signs.texture, roughness: 0.6, emissive: 0xffffff, emissiveMap: signs.texture, emissiveIntensity: 0.15 });
  signMat.name = 'ridge sign';
  mats.sign = { mat: signMat, tile: 1, solid: false, see: false };
  const ground = (x, z) => P.heightAt(x, z);
  const kits = new Map();
  const kitFor = (id) => { let k = kits.get(id); if (!k) { k = new Kit(mats); k.signs = signs; kits.set(id, k); } return k; };
  const loot = []; // { x, y, z, district }

  // ---- Terrain, water, horizon ----
  const terrain = buildTerrain({ lite, single, renderer });
  scene.add(terrain.group);
  solids.add(terrain.group);
  const water = buildWater({ lite });
  scene.add(water.mesh);
  scene.add(buildHorizon());

  // ---- Buildings ----
  for (const b of P.BUILDINGS) {
    const d = P.districtAt(b.x, b.z)?.id ?? 'wild';
    const k = kitFor(d);
    k.frame(b.x, b.y, b.z, deg(b.rot));
    k.loot = [];
    BUILDERS[b.type](k, b);
    for (const p of k.loot) loot.push({ x: p.x, y: p.y, z: p.z, district: d, inside: true });
    // Yard fences behind the village's and Riverside's houses.
    if ((d === 'village' || d === 'riverside') && (b.type === 'house1' || b.type === 'house2')) {
      const [hx, hz] = P.FOOT[b.type], a = deg(b.rot), c = Math.cos(a), s = Math.sin(a);
      const W = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
      const pts = [W(-hx - 0.8, -hz + 2.5), W(-hx - 0.8, -hz - 4.5), W(hx + 0.8, -hz - 4.5), W(hx + 0.8, -hz + 2.5)];
      const fk = kitFor(d), col = [0xffffff, 0xf6e7c1, 0xd4e4bc][Math.abs(Math.round(b.x + b.z)) % 3];
      for (let i = 1; i < pts.length; i++) {
        if (i === 2) { // a gate gap in the back fence
          const [ax, az] = pts[1], [bx, bz] = pts[2];
          PR.picketFence(fk, ax, az, ax + (bx - ax) * 0.42, az + (bz - az) * 0.42, ground, col);
          PR.picketFence(fk, ax + (bx - ax) * 0.58, az + (bz - az) * 0.58, bx, bz, ground, col);
        } else PR.picketFence(fk, ...pts[i - 1], ...pts[i], ground, col);
      }
    }
  }

  // ---- Props by district ----
  let seed = 1;
  const rnd = P.rng(2024);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const along = (road, every, fn) => {
    const r = P.ROADS.find((q) => q.id === road), S = r.samples;
    let acc = every / 2;
    for (let i = 1; i < S.length; i++) {
      const [ax, az] = S[i - 1], [bx, bz] = S[i], L = Math.hypot(bx - ax, bz - az);
      acc += L;
      if (acc >= every) { acc = 0; const dx = (bx - ax) / L, dz = (bz - az) / L; fn(bx, bz, dx, dz, r); }
    }
  };
  const blocked = (x, z, m = 0.8) => P.BUILDINGS.some((b) => { const f = P.footprint(b, m); return x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1; });

  // Village: street lights, parked cars, benches, bins, hydrants, the playground.
  {
    const k = kitFor('village');
    let side = 1;
    for (const road of ['village-main', 'village-cross']) along(road, 21, (x, z, dx, dz, r) => {
      if (P.districtAt(x, z)?.id !== 'village') return;
      side = -side;
      const nx = -dz * side, nz = dx * side, o = r.w / 2 + 1.0, lx = x + nx * o, lz = z + nz * o;
      if (blocked(lx, lz)) return;
      k.frame(0, 0, 0, 0);
      PR.streetLight(k, lx, ground(lx, lz), lz, Math.atan2(-nx, -nz));
      // A car parked at the kerb on the other side now and then.
      const cx = x - nx * (r.w / 2 + 1.2), cz = z - nz * (r.w / 2 + 1.2);
      if (rnd() < 0.55 && !blocked(cx, cz, 1.5)) PR.car(k, cx, ground(cx, cz), cz, Math.atan2(dx, dz) + (rnd() < 0.5 ? Math.PI : 0), pick(PR.CAR_COLORS));
      if (rnd() < 0.5) { const bx = x + nx * (o + 1.2) + dx * 2.5, bz = z + nz * (o + 1.2) + dz * 2.5; if (!blocked(bx, bz)) PR.bench(k, bx, ground(bx, bz), bz, Math.atan2(-nx, -nz)); }
      if (rnd() < 0.35) { const hx = x + nx * o - dx * 3, hz = z + nz * o - dz * 3; if (!blocked(hx, hz)) PR.hydrant(k, hx, ground(hx, hz), hz); }
    });
    // Cars in the garages' drives.
    for (const b of P.BUILDINGS.filter((q) => q.type === 'garage')) {
      const a = deg(b.rot), fx = b.x + Math.sin(a) * 7, fz = b.z + Math.cos(a) * 7;
      PR.car(k, fx, ground(fx, fz), fz, a + Math.PI, pick(PR.CAR_COLORS));
    }
    PR.playground(k, -16, 0, 132, 0);
    for (const [x, z] of [[-24, 126], [-8, 126], [-24, 138]]) PR.bench(k, x, 0, z, 0);
    PR.trashBin(k, -6, 0, 128);
    PR.signPost(k, 26, ground(26, 30), 30, -Math.PI / 2, 'PINEWOOD');
  }

  // Central Market: stalls on the plaza, parked cars in the bays, street lights, benches and bins.
  {
    const k = kitFor('market'), y = P.districtById.market.h;
    k.frame(0, 0, 0, 0);
    const cols = [0xe63946, 0xf4a261, 0x2a9d8f, 0x8338ec, 0xffbe0b, 0x3a86ff, 0xff006e];
    for (let i = 0; i < 7; i++) PR.stall(k, 117 + i * 6.8, y, -39 + (i % 2 ? 0.8 : -0.8), i % 2 ? Math.PI : 0, cols[i]);
    for (let i = 0; i < 8; i++) if (rnd() < 0.7) PR.car(k, 99.4 + i * 2.8, y, -60.5, rnd() < 0.5 ? 0 : Math.PI, pick(PR.CAR_COLORS));
    for (let x = 96; x <= 180; x += 14) { PR.streetLight(k, x, y, -54.6, 0); PR.streetLight(k, x + 7, y, -45.4, Math.PI); }
    for (let x = 112; x <= 160; x += 12) { PR.bench(k, x, y, -45, Math.PI); PR.trashBin(k, x + 2, y, -44.6, 0x1565c0); }
    for (let i = 0; i < 3; i++) PR.car(k, 167 + i * 6.5, y, -44.6, Math.PI / 2 + (i % 2) * Math.PI, pick(PR.CAR_COLORS));
    PR.signPost(k, 92, ground(92, -55.5), -55.5, -Math.PI / 2, 'MARKET');
    // A fountain in the middle of the plaza.
    k.cyl(137, y, -34.5, 2.2, 0.55, 'concrete', 0xe0e0e0, { n: 16 }); k.cyl(137, y + 0.55, -34.5, 0.4, 1.6, 'concrete', 0xe0e0e0, { n: 10, r2: 0.25 });
  }

  // Ridge Military Base: perimeter fence with gates, containers, trucks, radar, comm tower, sandbags, barriers.
  {
    const k = kitFor('base'), y = P.districtById.base.h, F = P.BASE_FENCE;
    const edges = [[[F.x0, F.z0], [F.x1, F.z0]], [[F.x1, F.z0], [F.x1, F.z1]], [[F.x1, F.z1], [F.x0, F.z1]], [[F.x0, F.z1], [F.x0, F.z0]]];
    for (const [[ax, az], [bx, bz]] of edges) {
      // Cut the gates out of this edge.
      const L = Math.hypot(bx - ax, bz - az), cuts = [];
      for (const [gx, gz, gw] of F.gates) {
        const t = ((gx - ax) * (bx - ax) + (gz - az) * (bz - az)) / (L * L), px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        if (t > 0 && t < 1 && Math.hypot(px - gx, pz - gz) < 1) cuts.push([t - gw / 2 / L, t + gw / 2 / L]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let s = 0;
      const seg = (t0, t1) => { if (t1 - t0 > 0.002) PR.chainFence(k, ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, ground); };
      for (const [c0, c1] of cuts) { seg(s, c0); s = c1; }
      seg(s, 1);
    }
    k.frame(0, 0, 0, 0);
    // Gate posts, barriers and sandbags.
    for (const [gx, gz, gw] of F.gates) {
      const along = gz === F.z1 ? [1, 0] : [0, 1];
      for (const s of [-1, 1]) { const px = gx + along[0] * s * gw / 2, pz = gz + along[1] * s * gw / 2; k.box(px - 0.3, y - 0.3, pz - 0.3, px + 0.3, y + 3.2, pz + 0.3, 'concrete', 0xd0d0d0); k.box(px - 0.32, y + 2.6, pz - 0.32, px + 0.32, y + 2.9, pz + 0.32, 'paint', 0xe74c3c); }
      const ix = gx + (gz === F.z1 ? 0 : 9), iz = gz + (gz === F.z1 ? -9 : 0);
      PR.sandbags(k, ix + along[0] * 4, y, iz + along[1] * 4, Math.atan2(along[0], along[1]) + Math.PI / 2);
      PR.sandbags(k, ix - along[0] * 4, y, iz - along[1] * 4, Math.atan2(along[0], along[1]) + Math.PI / 2);
    }
    // Containers: stacks in the yard (corridors between them), a few open.
    const C = [0xc0392b, 0x2980b9, 0x27ae60, 0xd35400, 0x8e44ad, 0x16a085, 0x7f8c8d];
    const yard = [[98, -200, 0], [104, -200, 0], [110, -200, 0], [98, -214, Math.PI / 2], [113, -218, 0], [119, -218, 0], [128, -206, Math.PI / 2], [128, -214, Math.PI / 2], [96, -226, 0], [140, -224, 0]];
    yard.forEach(([x, z, r], i) => PR.container(k, x, y, z, r, C[i % C.length], i % 4 === 1));
    PR.container(k, 104, y + 2.6, -200, 0, C[3]); PR.container(k, 128, y + 2.6, -210, Math.PI / 2 + 0.05, C[5]);
    loot.push({ x: 104, y, z: -200, district: 'base', inside: true }, { x: 113, y, z: -218, district: 'base', inside: true }, { x: 96, y, z: -226, district: 'base', inside: true });
    PR.radar(k, 152, y, -218, -0.6);
    PR.commTower(k, 106, y, -250, 30);
    PR.truck(k, 108, y, -186, Math.PI / 2); PR.truck(k, 92, y, -186, Math.PI / 2 + 0.1);
    PR.jeep(k, 84, y, -205, 0.2); PR.jeep(k, 146, y, -205, -0.3); PR.jeep(k, 118, y, -232, Math.PI / 2);
    for (const [x, z, r] of [[66, -214, 0], [86, -214, 0], [118, -196, Math.PI / 2], [136, -232, 0], [60, -226, 0.3]]) PR.barrier(k, x, y, z, r);
    for (const [x, z, r] of [[100, -238, 0], [146, -200, Math.PI / 2], [72, -205, 0]]) PR.sandbags(k, x, y, z, r);
    // Helipad marking: a big concrete pad.
    k.cyl(144, y, -186.5, 0.01, 0.01, 'concrete', 0xffffff, { n: 3 });
  }

  // Quarry Point: machines on the floor, containers and a conveyor on the rim, rock piles on the steps.
  {
    const k = kitFor('quarry'), q = P.districtById.quarry, floor = q.h - P.PIT.step * P.PIT.levels;
    k.frame(0, 0, 0, 0);
    PR.excavator(k, -111, floor, -212, 0.5);
    PR.dumpTruck(k, -97, floor, -216, Math.PI / 2 + 0.2);
    PR.conveyor(k, -58, q.h, -184, Math.PI / 2, 12, 5);
    PR.container(k, -82, q.h, -170, Math.PI / 2, 0xf39c12, true); PR.container(k, -90, q.h, -170, Math.PI / 2, 0x2980b9);
    PR.container(k, -153, q.h, -212, 0, 0xc0392b, true);
    loot.push({ x: -82, y: q.h, z: -170, district: 'quarry', inside: true }, { x: -153, y: q.h, z: -212, district: 'quarry', inside: true }, { x: -111, y: floor, z: -206, district: 'quarry' });
    PR.jeep(k, -132, q.h, -176, 1.2, 0xf1c40f);
    // Rocks on the steps and the rim (cover, sniper perches).
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, rr = 0.55 + rnd() * 0.5;
      const x = P.PIT.cx + Math.cos(a) * (P.PIT.hx + 4) * rr, z = P.PIT.cz + Math.sin(a) * (P.PIT.hz + 4) * rr;
      if (Math.abs(z - (-200)) < 5 && x > -95) continue; // keep the ramps clear
      if (Math.abs(x - (-125)) < 5 && z < -217) continue;
      PR.rock(k, x, ground(x, z), z, 0.8 + rnd() * 1.4, seed++);
    }
  }

  // Riverside: the road bridge, a footbridge, docks and boats.
  {
    const k = kitFor('riverside');
    k.frame(0, 0, 0, 0);
    for (const b of P.BRIDGES) {
      let yaw = b.yaw;
      if (b.kind === 'road') { const r = P.ROADS.find((q) => q.id === 'west'); const [ax, az] = r.pts[2], [bx, bz] = r.pts[3]; yaw = Math.atan2(bx - ax, bz - az); }
      PR.bridge(k, b.x, b.deck, b.z, yaw, b.len, b.w, ground, b.kind === 'road');
    }
    const lvl = P.RIVER.level;
    const docks = [[5, 1], [-70, -1], [30, 1]];
    for (const [z, side] of docks) {
      const x = P.riverX(z) + side * (P.RIVER.half + 4.5);
      PR.dock(k, x, lvl + 0.75, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, 7.5, 2.2);
      const bx = P.riverX(z + 3.2) + side * (P.RIVER.half - 2.8);
      PR.boat(k, bx, lvl - 0.05, z + 3.2, 0.1 * side, pick([0xffffff, 0xe63946, 0x3a86ff, 0xffbe0b]));
    }
    // From the boathouse out to the water.
    const bh = P.BUILDINGS.find((q) => q.type === 'boathouse');
    PR.dock(k, bh.x + 4.6, lvl + 0.75, bh.z, Math.PI / 2, P.riverX(bh.z) - P.RIVER.half + 3 - bh.x - 4.6, 2.4);
    PR.boat(k, P.riverX(bh.z - 3) - P.RIVER.half + 3, lvl - 0.05, bh.z - 3, Math.PI / 2, 0x2a9d8f, 5);
    for (const z of [-60, -30, -5, 20]) { const x = -116; PR.bench(k, x, ground(x, z), z, -Math.PI / 2); }
    along('west', 20, (x, z, dx, dz, r) => {
      if (Math.abs(x - P.riverX(z)) < 24 || P.districtAt(x, z)?.id !== 'riverside') return;
      PR.streetLight(k, x + dz * (r.w / 2 + 1), ground(x + dz * (r.w / 2 + 1), z - dx * (r.w / 2 + 1)), z - dx * (r.w / 2 + 1), Math.atan2(-dz, dx));
    });
    PR.signPost(k, -98, ground(-98, -37), -37, Math.PI, 'RIVERSIDE');
  }

  // The wild: rocks on the hills and the ridge (cover and sniper perches), sign posts at the junctions.
  {
    const k = kitFor('wild');
    k.frame(0, 0, 0, 0);
    // The ridge's summit: a ring of big rocks.
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3, x = -12 + Math.cos(a) * 9, z = -214 + Math.sin(a) * 7; PR.rock(k, x, ground(x, z), z, 1.3 + rnd() * 1.1, seed++); }
    let n = 0;
    for (let t = 0; t < 4000 && n < 90; t++) {
      const x = P.PLAY.x0 + rnd() * (P.PLAY.x1 - P.PLAY.x0), z = P.PLAY.z0 + rnd() * (P.PLAY.z1 - P.PLAY.z0);
      const Z = P.FOREST_ZONE;
      if (P.clearAt(x, z, 2) || P.rrect(x, z, Z.cx, Z.cz, Z.hx, Z.hz, Z.r) < 0) continue;
      if (P.DISTRICTS.some((d) => d.id !== 'forest' && d.id !== 'quarry' && P.rrect(x, z, d.cx, d.cz, d.hx, d.hz, d.r ?? 0) < 0)) continue;
      if (Math.abs(x - P.riverX(z)) < 20) continue;
      const slope = Math.abs(ground(x + 1, z) - ground(x - 1, z)) + Math.abs(ground(x, z + 1) - ground(x, z - 1));
      if (slope > 1.4 || rnd() > 0.35 + slope * 0.4) continue;
      PR.rock(k, x, ground(x, z), z, 0.6 + rnd() * 1.6, seed++);
      n++;
    }
    PR.signPost(k, 30, ground(30, -132), -132, -Math.PI / 2, 'BASE');
    PR.signPost(k, 20, ground(20, -142), -142, Math.PI / 2, 'QUARRY');
    PR.signPost(k, -66, ground(-66, -50), -50, -Math.PI / 2, 'BRIDGE');
  }

  // ---- Build the meshes, make them solid ----
  const meshes = [];
  for (const [id, k] of kits) {
    const group = new THREE.Group();
    group.name = 'ridge ' + id;
    for (const { mesh } of k.build()) group.add(mesh);
    // Glass: one mesh per district; each pane solid on its own and breakable (hidden by squashing its corners).
    if (k.panes.length) {
      const pos = new Float32Array(k.panes.length * 18), nrm = new Float32Array(k.panes.length * 18);
      const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
      k.panes.forEach(([a, b, c, d], i) => {
        e1.subVectors(b, a); e2.subVectors(c, a); nn.crossVectors(e1, e2).normalize();
        [a, b, c, a, c, d].forEach((p, j) => { pos.set([p.x, p.y, p.z], i * 18 + j * 3); nrm.set([nn.x, nn.y, nn.z], i * 18 + j * 3); });
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.computeBoundingSphere();
      const glass = new THREE.Mesh(g, mats.glass.mat);
      glass.name = 'ridge glass';
      glass.userData.ghost = true; // (each pane is solid through its own collision piece below)
      glass.renderOrder = 1;
      group.add(glass);
      const first = solids.panes.length;
      const holder = new THREE.Group();
      k.panes.forEach((q) => {
        const pg = new THREE.BufferGeometry().setFromPoints([q[0], q[1], q[2], q[0], q[2], q[3]]);
        const pm = new THREE.Mesh(pg);
        pm.userData.glass = true;
        holder.add(pm);
      });
      solids.add(holder);
      k.panes.forEach((_, i) => {
        const pane = solids.panes[first + i];
        pane.mesh = { set visible(v) { if (v) return; const P0 = pos[i * 18], P1 = pos[i * 18 + 1], P2 = pos[i * 18 + 2]; for (let j = 0; j < 6; j++) pos.set([P0, P1, P2], i * 18 + j * 3); g.attributes.position.needsUpdate = true; } };
      });
    }
    scene.add(group);
    solids.add(group);
    meshes.push(group);
  }

  // The map's edge: an invisible wall round the playable area (shots and the view go over it).
  {
    const E = P.PLAY, pts = [[E.x0, E.z0], [E.x1, E.z0], [E.x1, E.z1], [E.x0, E.z1]], pos = [];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % 4], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
      for (let s = 0; s < n; s++) {
        const x0 = ax + (bx - ax) * s / n, z0 = az + (bz - az) * s / n, x1 = ax + (bx - ax) * (s + 1) / n, z1 = az + (bz - az) * (s + 1) / n;
        const y0 = Math.min(ground(x0, z0), ground(x1, z1)) - 2, y1 = Math.max(ground(x0, z0), ground(x1, z1)) + 9;
        pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const wall = new THREE.Mesh(g);
    wall.name = 'ridge border';
    wall.userData.see = true;
    wall.updateMatrixWorld();
    solids.add(wall);
  }

  const ms = performance.now() - t0;
  return {
    terrain, water, meshes, loot, mats, ms, mask: terrain.mask,
    trees: P.treeSpots().map((t) => ({ ...t, y: ground(t.x, t.z) })),
    bushes: P.bushSpots().map((b) => ({ ...b, y: ground(b.x, b.z) })),
    update(dt) { water.update(dt); },
  };
}
export { P as plan, onField };
