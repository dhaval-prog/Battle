// Ways into the house models. The models (world/houses.js) are closed shells: seen from inside, their walls
// aren't there (only their outsides are drawn), and there are no rooms. So each house is read from its solid
// copy and given rooms of its own, built in code inside its walls:
//  - Its blocks: where its shell is hollow and over 2.2 m high, in parts of one height (the main house, the
//    upper room or the roof hut on top of it, the garage's tall end): each the largest rectangle that fits.
//  - Each block is a room (plastered walls just inside the model's, a ceiling, a plank floor), split into
//    storeys of 2.6 to 3.6 m.
//  - A doorway cut through the model where its own door is (houses.js HOUSE_DOORS: its width, as tall as the
//    storey lets it), framed inside; else (1.3 m by 2.3 m, framed inside and out) on a side with open ground, or a
//    covered way such as an archway, in front of it (or, up on a roof, roof), never on the front beside the model's
//    own door or arch. The model's faces in the way are taken out.
//  - Stone stairs inside (the stone flight of world/stoneStairs.js on hidden steps), 1.4 m wide (1.0 where a room
//    is too narrow), as long as the room lets them be (risers about 0.19 m where there's room; treads 0.18 m or more), one flight a storey along
//    the side walls, turning back at each floor, the last one up through a hatch in the roof, with a curb round
//    it. Each floor is open over the flight that comes up through it, with a rail along the open edge.
//  - Its loot: one in each storey, against a wall (a corner best, the far end from the door on the ground floor),
//    clear of the flights, the openings over them, where you step on and off them, and the way in (none on a
//    floor too narrow for it beside them).
// Everything is built in the house group's own frame (its door, the model's front, along +z), so it turns with
// it. What's walked on and stops you collides (the server's map has it too, tools/export-map.cjs).
//   houseInside(h)  (world/town.js, before the house is added to the solids) -> { loot: [[x, z, y, yaw]] } (world)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stoneFlight, stoneCopies, STONE_RISERS, hasStoneStairs } from './stoneStairs.js';

export const INSIDE = {
  cell: 0.5, minH: 2.2, minSide: 2.5, inset: 0.35, wall: 0.1, slab: 0.22, roof: 0.35,
  door: { w: 1.3, h: 2.3, frame: 0.12, plug: 0.8, clear: 3 }, // (clear: no other doorway on the front this near the model's own)
  stair: { w: 1.4, narrow: 1.0, tread: 0.28, tread1: 0.34, minTread: 0.18, riser: 0.19, end: 0.6, landing: 1.4 },
  storey: { min: 2.6, max: 3.6 }, hatchFrom: 0.15, holeFrom: 0.15, rail: 0.95,
  loot: { L: 1.37, D: 0.94, wall: 0.12, walk: 0.5 }, // (the crate, m: along the wall, out from it; how far off the wall; room kept round it)
};

// ---- textures and materials (painted on canvases once) ----
function tex(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; }
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const plaster = tex(128, 128, (x, w, h) => { x.fillStyle = '#d8cdb8'; x.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { const v = Math.random(); x.fillStyle = `rgba(${v < 0.5 ? '120,100,80' : '255,250,235'},${Math.random() * 0.12})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); }
    for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(90,70,50,.12)'; x.beginPath(); let px = Math.random() * w, py = Math.random() * h; x.moveTo(px, py); for (let k = 0; k < 6; k++) x.lineTo(px += (Math.random() - 0.5) * 20, py += Math.random() * 14); x.stroke(); } });
  const planks = tex(128, 128, (x, w, h) => { for (let i = 0; i < 8; i++) { const v = 85 + Math.random() * 35; x.fillStyle = `rgb(${v + 35},${v + 8},${v * 0.55})`; x.fillRect(0, i * 16, w, 16); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(0, i * 16, w, 1); x.fillRect(Math.random() * w, i * 16, 1, 16); }
    for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(40,25,10,${Math.random() * 0.2})`; x.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 1); } });
  const wood = tex(64, 64, (x, w, h) => { x.fillStyle = '#6a4326'; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(30,15,5,${Math.random() * 0.4})`; x.fillRect(0, Math.random() * h, w, 1); } });
  MATS = {
    plaster: new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 }),
    planks: new THREE.MeshStandardMaterial({ map: planks, roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.75 }),
    curb: new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 0.9 }),
    hidden: new THREE.MeshBasicMaterial({ visible: false }),
  };
  return MATS;
}
export const insideTextures = () => { const M = mats(); return [M.plaster.map, M.planks.map, M.wood.map]; };

// Boxes gathered per material, merged into one mesh each at the end. UVs in metres (u along, v up).
class Boxes {
  constructor() { this.by = new Map(); }
  add(mat, x0, y0, z0, x1, y1, z1, ghost = false) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), X = p.getX(i) + (x0 + x1) / 2, Y = p.getY(i) + (y0 + y1) / 2, Z = p.getZ(i) + (z0 + z1) / 2;
      uv.setXY(i, ax > 0.5 ? Z : X, ay > 0.5 ? Z : Y);
    }
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const k = mat.uuid + (ghost ? 'g' : '');
    if (!this.by.has(k)) this.by.set(k, { mat, ghost, list: [] });
    this.by.get(k).list.push(g);
  }
  build(group, name) {
    for (const { mat, ghost, list } of this.by.values()) {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.name = name; m.userData.ghost = ghost;
      if (mat.visible === false) m.visible = false; else m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
  }
}

// ---- reading the shell ----
// Each cell's hollow intervals [bottom, top] (from a ray straight down through all its faces, either side: a
// face looking up is a way in, one looking down a way out; no bottom face: open down to the ground).
function readShell(group, solids, lb) {
  const C = INSIDE.cell, rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const sides = solids.map((m) => m.material.side);
  solids.forEach((m) => (m.material.side = THREE.DoubleSide));
  const xs = [], zs = [];
  for (let x = lb.min.x + C / 2; x < lb.max.x; x += C) xs.push(x);
  for (let z = lb.min.z + C / 2; z < lb.max.z; z += C) zs.push(z);
  const up = new THREE.Vector3(), cells = zs.map((z) => xs.map((x) => {
    rc.set(group.localToWorld(o.set(x, lb.max.y + 3, z)), down);
    const hits = rc.intersectObjects(solids, false), iv = [];
    let top = null;
    for (const h of hits) {
      const y = group.worldToLocal(h.point.clone()).y, ny = up.copy(h.face.normal).transformDirection(h.object.matrixWorld).y;
      if (ny > 0.2) { if (top === null) top = y; } else if (ny < -0.2 && top !== null) { iv.push([y, top]); top = null; }
    }
    if (top !== null) iv.push([0, top]);
    return { iv, top: hits.length ? group.worldToLocal(hits[0].point.clone()).y : 0 };
  }));
  solids.forEach((m, i) => (m.material.side = sides[i]));
  return { xs, zs, cells };
}

// The largest rectangle of cells in a set ('i,j' keys) -> { a0, a1, b0, b1 } (cell indices), or null.
function largestRect(on, nx, nz) {
  let best = null;
  for (let b0 = 0; b0 < nz; b0++) for (let a0 = 0; a0 < nx; a0++) {
    if (!on.has(a0 + ',' + b0)) continue;
    let maxA = nx;
    for (let b1 = b0; b1 < nz && on.has(a0 + ',' + b1); b1++) {
      let a1 = a0; while (a1 + 1 < maxA && on.has(a1 + 1 + ',' + b1)) a1++;
      maxA = a1 + 1;
      const area = (a1 - a0 + 1) * (b1 - b0 + 1);
      if (!best || area > best.area) best = { a0, a1, b0, b1, area };
    }
  }
  return best;
}
const pct = (list, q) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
// The blocks: rooms standing on the ground (neighbouring cells hollow from the ground up to about the same roof:
// the main house, the garage's tall end), and on their roofs the parts that stand over 1.8 m higher (the upper
// room, the roof hut: their shells are open down to the ground, so they're found by their tops), each its largest
// rectangle and its floor and roof.
function findBlocks({ xs, zs, cells }) {
  const I = INSIDE, C = I.cell, seen = new Set(), blocks = [], inGround = new Map(), key = (i, j, k) => `${i},${j},${k}`;
  const rectOf = (b) => ({ x0: xs[b.a0] - C / 2, x1: xs[b.a1] + C / 2, z0: zs[b.b0] - C / 2, z1: zs[b.b1] + C / 2 });
  const big = (r) => r.x1 - r.x0 >= I.minSide && r.z1 - r.z0 >= I.minSide;
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) cells[j][i].iv.forEach((v, k) => {
    if (v[1] - v[0] < I.minH || v[0] > 0.9 || seen.has(key(i, j, k))) return;
    const list = [], stack = [[i, j, k]]; seen.add(key(i, j, k));
    while (stack.length) {
      const [a, b, c] = stack.pop(), iv = cells[b][a].iv[c]; list.push([a, b, iv]);
      for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const na = a + da, nb = b + db; if (na < 0 || nb < 0 || na >= xs.length || nb >= zs.length) continue;
        cells[nb][na].iv.forEach((w, nc) => { if (!seen.has(key(na, nb, nc)) && w[1] - w[0] >= I.minH && w[0] <= 0.9 && Math.abs(w[1] - iv[1]) < 0.8) { seen.add(key(na, nb, nc)); stack.push([na, nb, nc]); } });
      }
    }
    if (list.length < 30) return;
    const on = new Set(list.map(([a, b]) => a + ',' + b)), best = largestRect(on, xs.length, zs.length), r = rectOf(best);
    if (!big(r)) return;
    for (const [a, b, w] of list) inGround.set(a + ',' + b, Math.max(inGround.get(a + ',' + b) ?? 0, w[1]));
    const ivs = list.filter(([a, b]) => a >= best.a0 && a <= best.a1 && b >= best.b0 && b <= best.b1).map(([, , w]) => w);
    blocks.push({ ...r, floor: 0, roof: pct(ivs.map((w) => w[1]), 0.2), cells: list.length, on });
  });
  // on each ground block's roof: what stands over 1.8 m higher, not part of a ground block
  const usedTop = new Set();
  for (const G of [...blocks]) {
    const on = new Set();
    for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
      const k2 = i + ',' + j;
      if ((inGround.get(k2) ?? 0) > G.roof + 1 || usedTop.has(k2) || cells[j][i].top < G.roof + 1.5) continue; // (not a tall room from the ground up)
      on.add(k2);
    }
    const best = on.size >= 9 && largestRect(on, xs.length, zs.length), r = best && rectOf(best);
    if (!best || !big(r)) continue;
    // (its ceiling: the hollow over the roof's level in each cell, not the model's top: a hut has a roof slab)
    const tops = []; for (let j = best.b0; j <= best.b1; j++) for (let i = best.a0; i <= best.a1; i++) { const iv = cells[j][i].iv.find((w) => w[0] < G.roof + 1 && w[1] > G.roof + 1); tops.push(iv ? iv[1] : cells[j][i].top); }
    for (const k2 of on) usedTop.add(k2);
    blocks.push({ ...r, floor: G.roof, roof: pct(tops, 0.2), cells: on.size, top: true });
  }
  return blocks;
}

// The height of what's walkable at (x, z) at about level y (the tops of its intervals; the ground under none).
function standAt(shell, x, z, y) {
  const C = INSIDE.cell, i = Math.floor((x - (shell.xs[0] - C / 2)) / C), j = Math.floor((z - (shell.zs[0] - C / 2)) / C);
  const c = shell.cells[j]?.[i];
  if (!c) return 0;
  let best = 0;
  for (const [, t] of c.iv) if (Math.abs(t - y) < Math.abs(best - y)) best = t;
  return best;
}
// Nothing over (x, z) above y (no hut over a hatch, no wall over a doorway).
function openAbove(shell, x, z, y) {
  const C = INSIDE.cell, i = Math.floor((x - (shell.xs[0] - C / 2)) / C), j = Math.floor((z - (shell.zs[0] - C / 2)) / C);
  const c = shell.cells[j]?.[i];
  return !c || c.top < y; // (past the model's bounds: open)
}

// Room to walk at (x, z) on level y, h high: none of the model over it below y + h (open sky, or a covered way
// such as an archway: what's over it starts higher).
function clearAt(shell, x, z, y, h) {
  const C = INSIDE.cell, i = Math.floor((x - (shell.xs[0] - C / 2)) / C), j = Math.floor((z - (shell.zs[0] - C / 2)) / C);
  const c = shell.cells[j]?.[i];
  return !c || c.iv.every(([a, b]) => b <= y + 0.3 || a >= y + h);
}

// ---- taking faces out of the model (doorways and hatches) ----
// seen: faces with a corner or their middle in a box; solid: faces whose bounds touch it.
function cutOut(group, boxes) {
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), tb = new THREE.Box3();
  let n = 0;
  const done = new Set();
  group.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position || o.parent?.name === 'house_inside' || done.has(o.geometry)) return;
    done.add(o.geometry);
    const solid = o.name === 'house_solid', g = o.geometry, p = g.attributes.position;
    M.multiplyMatrices(inv, o.matrixWorld);
    const idx = g.index ? g.index.array : [...Array(p.count).keys()];
    const groupOf = (t) => { for (const G of g.groups) if (t >= G.start && t < G.start + G.count) return G.materialIndex ?? 0; return 0; };
    // the solid copy: a triangle touching a box goes; the seen model: each is clipped round the boxes, its parts
    // outside them kept (a big wall triangle keeps all but the doorway)
    const out = []; // [materialIndex, i0, i1, i2, polygons (each a list of weights over the three)]
    for (let t = 0; t < idx.length; t += 3) {
      a.fromBufferAttribute(p, idx[t]).applyMatrix4(M); b.fromBufferAttribute(p, idx[t + 1]).applyMatrix4(M); c.fromBufferAttribute(p, idx[t + 2]).applyMatrix4(M);
      tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      const hit = boxes.filter((B) => B.intersectsBox(tb));
      const mi = g.groups.length ? groupOf(t) : 0;
      if (!hit.length) { out.push([mi, idx[t], idx[t + 1], idx[t + 2], null]); continue; }
      n++;
      if (solid) continue;
      let polys = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
      const at = (w) => [0, 1, 2].map((k) => w[0] * a.getComponent(k) + w[1] * b.getComponent(k) + w[2] * c.getComponent(k));
      for (const B of hit) {
        const next = [];
        for (let poly of polys) {
          for (const [k, lim, sgn] of [[0, B.min.x, -1], [0, B.max.x, 1], [1, B.min.y, -1], [1, B.max.y, 1], [2, B.min.z, -1], [2, B.max.z, 1]]) {
            // the part beyond this face (kept), and the rest (on to the next face)
            const beyond = clipPoly(poly, (w) => sgn * (at(w)[k] - lim)), rest = clipPoly(poly, (w) => -sgn * (at(w)[k] - lim));
            if (beyond.length >= 3) next.push(beyond);
            poly = rest; if (poly.length < 3) break;
          }
        }
        polys = next;
      }
      if (polys.length) out.push([mi, idx[t], idx[t + 1], idx[t + 2], polys]);
    }
    if (solid) { g.setIndex(out.map((r) => r.slice(1, 4)).flat()); return; }
    // the seen model: rebuilt without an index, every attribute weighted
    const names = Object.keys(g.attributes), cols = Object.fromEntries(names.map((k) => [k, []]));
    const groups = [];
    out.sort((r, q) => r[0] - q[0]);
    let count = 0;
    for (const [mi, i0, i1, i2, polys] of out) {
      const tris = polys ? polys.flatMap((P) => P.slice(1, -1).map((_, k) => [P[0], P[k + 1], P[k + 2]])) : [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
      for (const tri of tris) for (const w of tri) for (const k of names) {
        const A = g.attributes[k];
        for (let e = 0; e < A.itemSize; e++) cols[k].push(w[0] * A.getComponent(i0, e) + w[1] * A.getComponent(i1, e) + w[2] * A.getComponent(i2, e));
      }
      if (!groups.length || groups[groups.length - 1].materialIndex !== mi) groups.push({ start: count, count: 0, materialIndex: mi });
      groups[groups.length - 1].count += tris.length * 3; count += tris.length * 3;
    }
    const G2 = new THREE.BufferGeometry();
    for (const k of names) { const A = g.attributes[k]; G2.setAttribute(k, new THREE.BufferAttribute(new Float32Array(cols[k]), A.itemSize, A.normalized)); }
    if (g.groups.length) for (const q of groups) G2.addGroup(q.start, q.count, q.materialIndex);
    G2.computeBoundingBox(); G2.computeBoundingSphere();
    const old = g; group.traverse((q) => { if (q.isMesh && q.geometry === old) q.geometry = G2; });
  });
  return n;
}
// Sutherland-Hodgman: the part of a polygon (weights over a triangle) where f(w) >= 0.
function clipPoly(poly, f) {
  const res = [];
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k], Q = poly[(k + 1) % poly.length], fp = f(P), fq = f(Q);
    if (fp >= 0) res.push(P);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); res.push([0, 1, 2].map((e) => P[e] + (Q[e] - P[e]) * t)); }
  }
  return res;
}

// ---- one house ----
export function houseInside(h) {
  const I = INSIDE, M = mats(), group = h.group;
  group.updateMatrixWorld(true);
  const solids = [], seenMeshes = []; group.traverse((o) => { if (o.isMesh) (o.name === 'house_solid' ? solids : seenMeshes).push(o); });
  if (!solids.length) return { loot: [] };
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), lb = new THREE.Box3();
  for (const o of seenMeshes) { o.geometry.computeBoundingBox(); lb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv)); }
  const shell = readShell(group, solids, lb), blocks = findBlocks(shell);
  const B = new Boxes(), cuts = [], flights = [], loot = [], built = [];
  const rc = new THREE.Raycaster();
  // How far out along `dir` from (x, y, z) (the room's wall, inside) the model's outside face is: from the room
  // out, the faces within reach one after another (a wall's inside and outside, a door in a recess), the last one
  // before a gap (not the next house's wall across an archway); else from outside in.
  const outerFace = (x, y, z, dx, dz, from) => {
    const sides = seenMeshes.map((m) => [].concat(m.material).map((q) => q.side));
    seenMeshes.forEach((m) => [].concat(m.material).forEach((q) => (q.side = THREE.DoubleSide)));
    rc.set(group.localToWorld(new THREE.Vector3(x - dx * 0.05, y, z - dz * 0.05)), new THREE.Vector3(dx, 0, dz).transformDirection(group.matrixWorld)); rc.far = 2.5;
    const hits = rc.intersectObjects(seenMeshes, false);
    seenMeshes.forEach((m, i) => [].concat(m.material).forEach((q, k) => (q.side = sides[i][k])));
    let last = null;
    for (const h of hits) { if (last && h.distance - last.distance > 0.6) break; last = h; }
    if (last) { const p = group.worldToLocal(last.point.clone()); return dx ? p.x : p.z; }
    const o = group.localToWorld(new THREE.Vector3(x + dx * 6, y, z + dz * 6)), d = new THREE.Vector3(-dx, 0, -dz).transformDirection(group.matrixWorld);
    rc.set(o, d); rc.far = 6;
    const hit = rc.intersectObjects(seenMeshes, false)[0];
    if (!hit) return from;
    const p = group.worldToLocal(hit.point.clone());
    return dx ? p.x : p.z;
  };
  // The model's own ways in (houses.js HOUSE_DOORS), in the group's frame: on its front (+z).
  const lw = lb.max.x - lb.min.x, lh = lb.max.y - lb.min.y;
  const real = (h.doors ?? []).map((q) => {
    const r = { x: lb.min.x + q.u * lw, w: q.w * lw, h: q.h * lh, arch: !!q.arch };
    // (how far back it is: its face, from in front, high up in it, over anything standing before it)
    rc.set(group.localToWorld(new THREE.Vector3(r.x, r.h * 0.85, lb.max.z + 1)), new THREE.Vector3(0, 0, -1).transformDirection(group.matrixWorld)); rc.far = lb.max.z - lb.min.z + 2;
    const hit = rc.intersectObjects(seenMeshes, false)[0];
    r.z = hit ? group.worldToLocal(hit.point.clone()).z : lb.max.z;
    return r;
  });
  for (const blk of blocks) {
    // the room, just inside the model's walls
    const R = { x0: blk.x0 + I.inset, x1: blk.x1 - I.inset, z0: blk.z0 + I.inset, z1: blk.z1 - I.inset };
    const ceil = blk.roof - I.roof, clear = ceil - blk.floor;
    if (clear < I.storey.min - 0.3) continue;
    const n = Math.max(1, Math.min(Math.floor(clear / I.storey.min), Math.ceil(clear / I.storey.max)));
    const E = I.stair.end, ground = blk.floor < 1;
    // the model's doors in this room's front wall (a room on the ground, its front by the model's)
    const realHere = !ground ? [] : real.filter((r) => !r.arch && Math.abs(r.z - blk.z1) < 1.6 && r.x > R.x0 + 0.5 && r.x < R.x1 - 0.5);
    const nearReal = (side, c) => ground && side === '+z' && real.some((r) => Math.abs(c - r.x) < r.w / 2 + I.door.clear);
    // A plan: the door's side, and the flights. They run away from the door's wall (along s) at the far end of
    // the room, in strips along the side walls (across: c), turning back at each floor; with only room for one strip
    // (a narrow room), one storey. The door: where the model's is (`door`), else beside the strips if there's room,
    // else in the middle with room to step in before them. (No room for stairs: a room with a door and no stairs,
    // one storey.) strict: no doorway on the front near the model's own.
    const why = [];
    const tryPlan = (stairs, side, W, door, strict) => {
      const nn = stairs ? n : 1, floors = [...Array(nn).keys()].map((k) => blk.floor + (clear * k) / nn);
      const alongZ = side[1] === 'z', d = side[0] === '+' ? 1 : -1, P = (s, c) => (alongZ ? [c, s] : [s, c]);
      const C0 = alongZ ? R.x0 : R.z0, C1 = alongZ ? R.x1 : R.z1, S0 = alongZ ? R.z0 : R.x0, S1 = alongZ ? R.z1 : R.x1;
      const wallAt = alongZ ? (d > 0 ? blk.z1 : blk.z0) : (d > 0 ? blk.x1 : blk.x0);
      const len = S1 - S0, width = C1 - C0, two = width >= 2 * W + 0.1, tag = side + (door ? 'D' : '') + W;
      if (stairs && nn > 1 && !two) { why.push(tag + ':narrow'); return null; }
      const used = !stairs ? 0 : two && nn > 1 ? 2 * W : W;
      const doorW = door ? Math.min(door.w, width - 0.3) : Math.min(I.door.w, width - used - 0.05), beside = door || doorW >= 1.0; // (a narrow room: a narrower door)
      // Flight k, at most `cap` long: as many copies (9 risers each) as keep the risers low, fewer where the room
      // is too short for them (as long as it lets them be).
      const flight = (k, cap) => {
        const y0 = floors[k], y1 = k + 1 < nn ? floors[k + 1] : blk.roof, rise = y1 - y0;
        let copies = Math.max(1, Math.round(rise / (STONE_RISERS * I.stair.riser))), run;
        for (;; copies--) { run = Math.min(STONE_RISERS * copies * (copies === 1 ? I.stair.tread1 : I.stair.tread), cap); if (copies === 1 || run / (STONE_RISERS * copies) >= I.stair.minTread) break; }
        return run / (STONE_RISERS * copies) < I.stair.minTread ? null : { y0, y1, copies, run, away: k % 2 === 0 };
      };
      // (a door in the middle, not beside them: room to step in before them)
      const fl = [...Array(stairs ? nn : 0).keys()].map((k) => flight(k, len - 2 * E - (beside ? 0 : I.stair.landing)));
      if (fl.some((f) => !f)) { why.push(tag + ':short'); return null; }
      const farEnd = d > 0 ? S0 + E : S1 - E;
      for (const swap of [0, 1]) {
        let F = fl.map((f, k) => ({ ...f, strip: two ? (k % 2) ^ swap : swap }));
        const stripC = (st) => (st === 0 ? [C0, C0 + W] : [C1 - W, C1]);
        const place = (f) => { const [c0, c1] = stripC(f.strip), a = farEnd + d * f.run; return { c0, c1, s0: f.away ? a : farEnd, s1: f.away ? farEnd : a }; };
        let doorC;
        if (door) {
          doorC = Math.min(Math.max(door.x, C0 + doorW / 2 + 0.05), C1 - doorW / 2 - 0.05);
          // (a flight in line with it stops short of its wall: room to step in before it)
          const inLine = (f) => { const [c0, c1] = stripC(f.strip); return c0 < doorC + doorW / 2 && c1 > doorC - doorW / 2; };
          F = F.map((f, k) => (inLine(f) && len - E - f.run < I.stair.landing ? { ...f, ...flight(k, len - E - I.stair.landing), strip: f.strip, ok: !!flight(k, len - E - I.stair.landing) } : f));
          if (F.some((f) => f.ok === false)) { why.push(tag + (swap ? 's' : '') + ':onto stairs'); continue; }
        } else doorC = !stairs ? (C0 + C1) / 2 : beside ? (two && nn > 1 ? (C0 + C1) / 2 : (F[0].strip === 0 ? (C0 + W + C1) / 2 : (C0 + C1 - W) / 2)) : (C0 + C1) / 2;
        if (strict && !door && nearReal(side, doorC)) { why.push(tag + ':by its door'); break; }
        // the last flight comes up through the roof: open sky over its top end, roof to step out onto
        const pl = stairs && place(F[F.length - 1]), mid = stairs && (pl.c0 + pl.c1) / 2;
        const sky = !stairs || [0.35, 0.65, 1].every((t) => { const [x, z] = P(pl.s0 + (pl.s1 - pl.s0) * t, mid); return openAbove(shell, x, z, blk.roof + 0.6); })
          && Math.abs(standAt(shell, ...P(pl.s1 + (pl.s1 - pl.s0 > 0 ? 0.4 : -0.4), mid), blk.roof) - blk.roof) < 0.7;
        // in front of the door (after up to 3 m of wall or other rooms): walkable at the floor for 1.2 m, with
        // room to walk (open, or a covered way)
        let front = false;
        for (let o = 0.25; o <= 3 && !front; o += 0.25) {
          const at = (q) => { const [x, z] = alongZ ? [doorC, wallAt + d * q] : [wallAt + d * q, doorC]; return Math.abs(standAt(shell, x, z, blk.floor) - blk.floor) < 0.5 && clearAt(shell, x, z, blk.floor, I.door.h); };
          if (at(o)) front = at(o + 0.6) && at(o + 1.2);
        }
        if (sky && front) return { side, alongZ, d, F, place, doorC, wallAt, P, doorW: beside ? doorW : I.door.w, n: nn, floors, real: door, W };
        if (!stairs) break;
        why.push(tag + (swap ? 's' : '') + ':' + (sky ? '' : 'sky') + (front ? '' : 'front'));
      }
      return null;
    };
    // in order: the model's door with stairs; another side with stairs; the model's door, no stairs; another side,
    // no stairs; then anywhere (the front too)
    const sides = ['+z', '-z', '+x', '-x'], Ws = [I.stair.w, I.stair.narrow], tries = [];
    for (const r of realHere) for (const W of Ws) tries.push([true, '+z', W, r, true]);
    for (const W of Ws) for (const sd of sides) tries.push([true, sd, W, null, true]);
    for (const r of realHere) tries.push([false, '+z', Ws[0], r, true]);
    for (const sd of sides) tries.push([false, sd, Ws[0], null, true]);
    for (const sd of sides) tries.push([true, sd, Ws[1], null, false]);
    for (const sd of sides) tries.push([false, sd, Ws[0], null, false]);
    let plan = null;
    for (const t of tries) if ((plan = tryPlan(...t))) break;
    if (!plan) { console.warn('house: no way into a block', JSON.stringify({ x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1, floor: blk.floor, roof: blk.roof, n, why })); continue; }
    const { alongZ, d, F, place, doorC, P, floors } = plan, storeys = plan.n;
    const box = (mat, s0, y0, c0, s1, y1, c1, ghost) => { const [x0, z0] = P(Math.min(s0, s1), Math.min(c0, c1)), [x1, z1] = P(Math.max(s0, s1), Math.max(c0, c1)); B.add(mat, x0, y0, z0, x1, y1, z1, ghost); };
    // (s: along the flights, the door wall's normal axis; c: across)
    const S0 = alongZ ? R.z0 : R.x0, S1 = alongZ ? R.z1 : R.x1, C0 = alongZ ? R.x0 : R.z0, C1 = alongZ ? R.x1 : R.z1, doorS = d > 0 ? S1 : S0;
    const T = I.wall, dw = plan.doorW / 2;
    // the walls (the door's split round it), floors, ceilings
    const top = ceil;
    if (d > 0) box(M.plaster, S0 - T, blk.floor, C0 - T, S0, top, C1 + T); else box(M.plaster, S1, blk.floor, C0 - T, S1 + T, top, C1 + T); // (the back wall)
    box(M.plaster, S0, blk.floor, C0 - T, S1, top, C0); box(M.plaster, S0, blk.floor, C1, S1, top, C1 + T); // (the sides)
    // the door's wall, round the doorway
    // (as tall as the model's door, up to the floor above)
    const dy = blk.floor + Math.max(2.1, Math.min(plan.real ? plan.real.h : I.door.h, (storeys > 1 ? floors[1] - I.slab : ceil) - blk.floor - 0.08)), ws = d > 0 ? S1 : S0 - T, we = ws + T;
    box(M.plaster, ws, blk.floor, C0 - T, we, top, doorC - dw); box(M.plaster, ws, blk.floor, doorC + dw, we, top, C1 + T); box(M.plaster, ws, dy, doorC - dw, we, top, doorC + dw);
    // the doorway through the model: out to its outside face (and a little past), framed
    const outer = alongZ ? outerFace(doorC, blk.floor + 1.2, doorS, 0, d, doorS + d * 0.4) : outerFace(doorS, blk.floor + 1.2, doorC, d, 0, doorS + d * 0.4);
    const o1 = (d > 0 ? Math.max(outer, doorS + 0.15) : Math.min(outer, doorS - 0.15)) + d * 0.06, fr = I.door.frame;
    built.push({ floor: blk.floor, roof: blk.roof, storeys, real: !!plan.real, doorC, room: [R.x0, R.x1, R.z0, R.z1], side: plan.side, door: P(o1 + d * 1.5, doorC), inside: P((S0 + S1) / 2, (C0 + C1) / 2) });
    {
      const [x0, z0] = P(Math.min(doorS, o1 + d * 0.5), doorC - dw), [x1, z1] = P(Math.max(doorS, o1 + d * 0.5), doorC + dw);
      cuts.push(new THREE.Box3(new THREE.Vector3(Math.min(x0, x1), blk.floor + 0.05, Math.min(z0, z1)), new THREE.Vector3(Math.max(x0, x1), dy, Math.max(z0, z1))));
      box(M.wood, doorS, blk.floor, doorC - dw - fr, o1, dy + fr, doorC - dw); box(M.wood, doorS, blk.floor, doorC + dw, o1, dy + fr, doorC + dw + fr);
      box(M.wood, doorS, dy, doorC - dw, o1, dy + fr, doorC + dw);
      if (!plan.real) { // (the trim outside: the model's own door has its frame)
        box(M.wood, o1 - d * 0.04, blk.floor, doorC - dw - 0.3, o1, dy + 0.3, doorC - dw - fr, false); box(M.wood, o1 - d * 0.04, blk.floor, doorC + dw + fr, o1, dy + 0.3, doorC + dw + 0.3);
        box(M.wood, o1 - d * 0.04, dy + fr, doorC - dw - 0.3, o1, dy + 0.3, doorC + dw + 0.3);
      }
      // (the model's solid copy, opened wider than the door: walled up again either side and above, invisibly)
      const pl = I.door.plug;
      box(M.hidden, doorS, blk.floor, doorC - dw - fr - pl, o1, dy + 1, doorC - dw - fr); box(M.hidden, doorS, blk.floor, doorC + dw + fr, o1, dy + 1, doorC + dw + fr + pl);
      box(M.hidden, doorS, dy + fr, doorC - dw, o1, dy + 1, doorC + dw);
    }
    // The loot on floor k: against a wall, clear of what's kept free on that floor (rects [s0, s1, c0, c1]).
    // (tight: smaller, for a narrow room with no room otherwise)
    const keepOn = (k, tight) => {
      const step = tight ? 0.7 : 1.1;
      const out = [], grow = (r, e) => [r[0] - e, r[1] + e, r[2] - e, r[3] + e];
      const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
      if (k === 0) out.push([...span(doorS, doorS - d * (!tight ? 2.2 : F.length ? 1.6 : 1.0)), doorC - dw - 0.5, doorC + dw + 0.5]); // (the way in)
      for (const j of [k - 1, k]) {
        const f = F[j]; if (!f) continue;
        const pl = place(f), dir = Math.sign(pl.s1 - pl.s0);
        // the flight from this floor, and where you step on at its foot; the one up to it: its opening, and where
        // you step off at its top
        if (j === k) out.push(grow([...span(pl.s0 - dir * step, pl.s1), pl.c0, pl.c1], 0.1));
        else out.push(grow([...span(pl.s0 + (pl.s1 - pl.s0) * I.holeFrom, pl.s1 + dir * step), pl.c0, pl.c1], 0.15));
      }
      return out;
    };
    const lootOn = (k, y) => {
      const { L, D, wall, walk } = I.loot, m = D / 2 + wall;
      let best = null, keep;
      const hits = (r, e) => keep.some((q) => r[0] - e < q[1] && r[1] + e > q[0] && r[2] - e < q[3] && r[3] + e > q[2]);
      for (const [e, tight] of [[walk, false], [0.25, false], [0.05, false], [0.05, true]]) {
        keep = keepOn(k, tight);
        // along each wall: [its axis ('s' or 'c'), where, the way into the room]
        for (const [ax, at, inn] of [['s', S0, 1], ['s', S1, -1], ['c', C0, 1], ['c', C1, -1]]) {
          const lo = ax === 's' ? C0 : S0, hi = ax === 's' ? C1 : S1;
          for (let u = lo + L / 2 + wall; u <= hi - L / 2 - wall + 1e-6; u += 0.25) {
            if (k === 0 && ax === 's' && at === doorS) continue; // (never the wall the door's in)
            const v = at + inn * m, r = ax === 's' ? [v - D / 2, v + D / 2, u - L / 2, u + L / 2] : [u - L / 2, u + L / 2, v - D / 2, v + D / 2];
            if (hits(r, e)) continue;
            // a corner best; on the ground floor the far end from the door
            const corner = Math.min(u - lo, hi - u) < L / 2 + wall + 0.3 ? 2 : 0;
            const far = Math.abs((ax === 's' ? v : u) - doorS) / (S1 - S0);
            const score = corner + (k === 0 ? 2 * far : far * 0.5) + (e === walk ? 3 : 0);
            if (!best || score > best.score) best = { score, s: (r[0] + r[1]) / 2, c: (r[2] + r[3]) / 2, n: ax === 's' ? [inn, 0] : [0, inn] };
          }
        }
        if (best) break;
      }
      if (!best) return; // (no room for it clear of the stairs: none on this floor)
      const [lx, lz] = P(best.s, best.c), [nx, nz] = P(...best.n), w = group.localToWorld(new THREE.Vector3(lx, 0, lz));
      loot.push([w.x, w.z, group.position.y + y + 0.06, group.rotation.y + Math.atan2(nx, nz)]); // (just over the floor: the crate's put down on it; its front, +z, into the room)
    };
    // each storey: its floor (over the one below: open over the flight coming up), a ceiling under the roof
    if (!F.length) { // (a room with no stairs: its floor, its ceiling, its loot)
      box(M.planks, S0, blk.floor, C0, S1, blk.floor + 0.06, C1); box(M.plaster, S0, ceil, C0, S1, ceil + 0.08, C1);
      lootOn(0, blk.floor);
    }
    F.forEach((f, k) => {
      const pl = place(f), y = floors[k];
      if (k === 0) box(M.planks, S0, y, C0, S1, y + 0.06, C1);
      // the floor above (or the ceiling): open over this flight from holeFrom (hatchFrom under the roof) to its top end
      const last = k === F.length - 1, from = last ? I.hatchFrom : I.holeFrom;
      const hs = pl.s0 + (pl.s1 - pl.s0) * from, he = pl.s1 + (pl.s1 - pl.s0 > 0 ? 0.02 : -0.02), h0 = Math.min(hs, he), h1 = Math.max(hs, he);
      const yb = last ? ceil : floors[k + 1] - I.slab, yt = last ? ceil + 0.08 : floors[k + 1];
      const mat = last ? M.plaster : M.planks;
      box(mat, S0, yb, C0, h0, yt, C1); box(mat, h1, yb, C0, S1, yt, C1);
      box(mat, h0, yb, C0, h1, yt, pl.c0); box(mat, h0, yb, pl.c1, h1, yt, C1);
      // the rail along the open edge of the floor above
      if (!last) { const rc0 = pl.c0 === C0 ? pl.c1 : pl.c0 - 0.06; box(M.wood, h0, yt, rc0, h1, yt + I.rail, rc0 + 0.06); }
      else {
        // the hatch: the roof taken out over it, a curb round it, and the model's solid copy plugged round it
        const [x0, z0] = P(h0, pl.c0), [x1, z1] = P(h1, pl.c1);
        cuts.push(new THREE.Box3(new THREE.Vector3(Math.min(x0, x1) + 0.02, ceil - 0.2, Math.min(z0, z1) + 0.02), new THREE.Vector3(Math.max(x0, x1) - 0.02, blk.roof + 1.6, Math.max(z0, z1) - 0.02)));
        const ry = blk.roof, cb = 0.12;
        box(M.curb, h0 - cb, ry - 0.05, pl.c0 - cb, h0, ry + 0.14, pl.c1 + cb); box(M.curb, h0, ry - 0.05, pl.c0 - cb, h1, ry + 0.14, pl.c0);
        box(M.curb, h0, ry - 0.05, pl.c1, h1, ry + 0.14, pl.c1 + cb);
        box(M.hidden, h0 - 0.8, yb, pl.c0 - 0.8, h0, ry, pl.c1 + 0.8); box(M.hidden, h1, yb, pl.c0 - 0.8, h1 + 0.8, ry, pl.c1 + 0.8);
        box(M.hidden, h0, yb, pl.c0 - 0.8, h1, ry, pl.c0); box(M.hidden, h0, yb, pl.c1, h1, ry, pl.c1 + 0.8);
      }
      // the flight: hidden steps under the stone
      const n = STONE_RISERS * f.copies;
      for (let i = 0; i < n; i++) {
        const p = pl.s0 + (pl.s1 - pl.s0) * i / n, q = pl.s0 + (pl.s1 - pl.s0) * (i + 1) / n;
        box(hasStoneStairs() ? M.hidden : M.wood, p, f.y0, pl.c0, q, f.y0 + (f.y1 - f.y0) * (i + 1) / n, pl.c1);
      }
      flights.push(alongZ ? { x0: pl.c0, x1: pl.c1, a0: pl.s0, a1: pl.s1, y0: f.y0, y1: f.y1, axis: 'z', copies: f.copies } : { x0: pl.c0, x1: pl.c1, a0: pl.s0, a1: pl.s1, y0: f.y0, y1: f.y1, axis: 'x', copies: f.copies });
      lootOn(k, y); // (its loot)
    });
  }
  // the model's faces in the doorways and hatches taken out
  const taken = cutOut(group, cuts);
  const inside = new THREE.Group(); inside.name = 'house_inside';
  B.build(inside, 'house_inside');
  for (const f of flights) { const m = stoneFlight(f); if (m) inside.add(m); }
  group.add(inside);
  group.updateMatrixWorld(true);
  group.userData.inside = { rooms: built, flights };
  console.log('house inside:', built.length, 'rooms,', flights.length, 'flights,', taken, 'faces cut');
  return { loot, blocks: built.length };
}
