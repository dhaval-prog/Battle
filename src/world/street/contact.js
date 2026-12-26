// Dirt where things touch the ground (world/street/layout.js for where): what makes a street look settled.
//  - Contact shadows: a soft dark band on the ground along every building's walls, round every container (and under
//    its ends, where it stands on its castings), round the street's props (props.js adds its own footprints): black,
//    its alpha falling off from the edge (vertex alpha), one mesh, drawn over the ground and under the decals.
//  - Debris drifted where wind and feet leave it: sand against walls and in the inside corners, dead leaves and
//    litter in the corners and along the containers' sides (the decal atlas: surface.js).
//   buildContact(scene, layout, town, { extra }) -> { group }
//   extra: more footprints [{ x, z, w, d, yaw, r (how far the shadow reaches), a (its darkness) }]
import * as THREE from 'three';
import { Builder, seeded } from './build.js';
import { STREET } from './layout.js';
import { DECAL_CELLS, cellUV, decalMaterial } from './surface.js';

export const CONTACT = { wall: { r: 0.75, a: 0.42 }, container: { r: 0.6, a: 0.5 }, under: 0.55, y: 0.0015 };

// A soft ring round a rectangle (centre x z, w along its turn yaw, d across) on the ground at y: from alpha a at its
// edge to nothing r out (and under it, inset `inner` m, a too: what it stands on is in its shadow)
function ring(B, x, z, w, d, yaw, y, r, a, inner = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (u, v) => new THREE.Vector3(x + u * c + v * s, y, z - u * s + v * c);
  const hw = w / 2, hd = d / 2, up = new THREE.Vector3(0, 1, 0);
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], outs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [ax, az] = corners[i], [bx, bz] = corners[j];
    const ex = (bz - az) !== 0 ? Math.sign(bz - az) : 0, ez = (bx - ax) !== 0 ? -Math.sign(bx - ax) : 0; // (this edge's outward normal)
    // the edge's band
    const v0 = B.count;
    B.colour(0, 0, 0, a); B.vert(P(ax, az), up, [0, 0]); B.vert(P(bx, bz), up, [0, 0]);
    B.colour(0, 0, 0, 0); B.vert(P(bx + ex * r, bz + ez * r), up, [0, 0]); B.vert(P(ax + ex * r, az + ez * r), up, [0, 0]);
    // the corner's fan (a quad out to the diagonal)
    const [ox, oz] = outs[j];
    B.colour(0, 0, 0, a); B.vert(P(bx, bz), up, [0, 0]);
    B.colour(0, 0, 0, 0); B.vert(P(bx + ex * r, bz + ez * r), up, [0, 0]); B.vert(P(bx + ox * r * 0.75, bz + oz * r * 0.75), up, [0, 0]);
    const [cx2, cz2] = corners[(j + 1) % 4];
    const fx = (cz2 - bz) !== 0 ? Math.sign(cz2 - bz) : 0, fz = (cx2 - bx) !== 0 ? -Math.sign(cx2 - bx) : 0;
    B.vert(P(bx + fx * r, bz + fz * r), up, [0, 0]);
    // (wound up: counter-clockwise from above)
    const tri = (p, q, t) => { const A = new THREE.Vector3(B.P[p * 3], 0, B.P[p * 3 + 2]), Bq = new THREE.Vector3(B.P[q * 3], 0, B.P[q * 3 + 2]), C = new THREE.Vector3(B.P[t * 3], 0, B.P[t * 3 + 2]); const cr = (Bq.x - A.x) * (C.z - A.z) - (Bq.z - A.z) * (C.x - A.x); if (cr < 0) B.I.push(p, q, t); else B.I.push(p, t, q); };
    tri(v0, v0 + 1, v0 + 2); tri(v0, v0 + 2, v0 + 3);
    tri(v0 + 4, v0 + 5, v0 + 6); tri(v0 + 4, v0 + 6, v0 + 7);
  }
  if (inner > 0) {
    // under it: dark, out to its edges (only seen where it stands off the ground: a container on its castings)
    const q = [P(-hw + inner, -hd + inner), P(hw - inner, -hd + inner), P(hw - inner, hd - inner), P(-hw + inner, hd - inner)];
    const i0 = B.count; B.colour(0, 0, 0, a * 1.4); for (const p of q) B.vert(p, up, [0, 0]);
    const cr = (q[1].x - q[0].x) * (q[3].z - q[0].z) - (q[1].z - q[0].z) * (q[3].x - q[0].x);
    if (cr < 0) B.I.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else B.I.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
  }
}

export function buildContact(scene, layout, town, { extra = [], lite = false } = {}) {
  const S = STREET, C = CONTACT, rnd = seeded(29);
  const group = new THREE.Group(); group.name = 'street_contact';
  const sh = new Builder(), dec = new Builder({ kwear: 1 });
  // buildings: along their walls, on whatever's at their foot (a raised pavement or the pad)
  for (const b of layout.bld) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    // (each wall's own height at its foot: raised pavements differ face to face, so four bands)
    const faces = [['n', x, b.z0 - 0.001, w], ['s', x, b.z1 + 0.001, w], ['w', b.x0 - 0.001, z, d], ['e', b.x1 + 0.001, z, d]];
    for (const [f, fx, fz, len] of faces) {
      const nx = f === 'e' ? 1 : f === 'w' ? -1 : 0, nz = f === 's' ? 1 : f === 'n' ? -1 : 0;
      for (let t = -len / 2; t < len / 2 - 0.01; t += 1) {
        const seg = Math.min(1, len / 2 - t), ux = nz !== 0 ? 1 : 0, uz = nx !== 0 ? 1 : 0;
        const cx = fx + ux * (t + seg / 2), cz = fz + uz * (t + seg / 2), y = layout.groundY(cx + nx * 0.3, cz + nz * 0.3) + C.y;
        const P = (a, o) => new THREE.Vector3(cx + ux * a + nx * o, y, cz + uz * a + nz * o), up = new THREE.Vector3(0, 1, 0);
        const i0 = sh.count;
        sh.colour(0, 0, 0, C.wall.a); sh.vert(P(-seg / 2, 0), up, [0, 0]); sh.vert(P(seg / 2, 0), up, [0, 0]);
        sh.colour(0, 0, 0, 0); sh.vert(P(seg / 2, C.wall.r), up, [0, 0]); sh.vert(P(-seg / 2, C.wall.r), up, [0, 0]);
        const a = sh.P, cr = (a[(i0 + 1) * 3] - a[i0 * 3]) * (a[(i0 + 3) * 3 + 2] - a[i0 * 3 + 2]) - (a[(i0 + 1) * 3 + 2] - a[i0 * 3 + 2]) * (a[(i0 + 3) * 3] - a[i0 * 3]);
        if (cr < 0) sh.I.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else sh.I.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
      }
      // sand along the wall here and there, drifts in the corners (its dark edge, the cell's bottom, to the wall)
      if (!lite) for (let t = -len / 2 + 0.6; t < len / 2 - 0.6; t += 2.5 + rnd() * 4) {
        if (rnd() < 0.45) continue;
        const ux = nz !== 0 ? 1 : 0, uz = nx !== 0 ? 1 : 0, w2 = 1 + rnd() * 1.6, dd = 0.45 + rnd() * 0.35;
        const cx = fx + ux * t + nx * dd / 2, cz = fz + uz * t + nz * dd / 2;
        if (!layout.free(cx, cz, 0)) continue;
        // (Builder.ground: its +d side gets the cell's bottom: turned so that faces the wall)
        const yaw = nz !== 0 ? (nz > 0 ? Math.PI : 0) : (nx > 0 ? Math.PI / 2 : -Math.PI / 2);
        const cell = rnd() < 0.6 ? DECAL_CELLS.sand : rnd() < 0.6 ? DECAL_CELLS.leaves : DECAL_CELLS.paper;
        dec.colour(1, 1, 1, 0.85).set('kwear', 99); dec.ground(cx, cz, w2, dd, yaw, layout.groundY(cx, cz) + 0.003, cellUV(cell));
      }
    }
    // the corners: a bigger drift
    if (!lite) for (const [cx, cz, sx, sz] of [[b.x0, b.z0, -1, -1], [b.x1, b.z0, 1, -1], [b.x0, b.z1, -1, 1], [b.x1, b.z1, 1, 1]]) {
      if (rnd() < 0.4) continue;
      const px = cx + sx * 0.45, pz = cz + sz * 0.45;
      if (!layout.free(px, pz, 0)) continue;
      dec.colour(1, 1, 1, 0.9).set('kwear', 99); dec.ground(px, pz, 1.1, 1.1, Math.atan2(sx, sz) + Math.PI * 0.25, layout.groundY(px, pz) + 0.0035, cellUV(rnd() < 0.5 ? DECAL_CELLS.leaves : DECAL_CELLS.sand));
    }
  }
  // containers: a ring round each unit, dark under it; litter along a side now and then
  for (const u of town.yard?.units ?? []) {
    const p = new THREE.Vector3().setFromMatrixPosition(u.m), yaw = Math.atan2(u.m.elements[8], u.m.elements[10]);
    if (p.y > S.pad + 0.5) continue; // (a stacked one: on another, not the ground)
    ring(sh, p.x, p.z, u.w, u.L, yaw, S.pad + C.y, C.container.r, C.container.a, 0.05);
    if (!lite && rnd() < 0.7) {
      const side = rnd() < 0.5 ? -1 : 1, along = (rnd() - 0.5) * (u.L - 1.5), c = Math.cos(yaw), s = Math.sin(yaw);
      const off = side * (u.w / 2 + 0.3), x = p.x + off * c + along * s, z = p.z - off * s + along * c;
      dec.colour(1, 1, 1, 0.85).set('kwear', 99); dec.ground(x, z, 1.3, 0.55, yaw + Math.PI / 2 + (side > 0 ? Math.PI : 0), S.pad + 0.003, cellUV(rnd() < 0.5 ? DECAL_CELLS.leaves : DECAL_CELLS.paper));
    }
  }
  for (const e of extra) ring(sh, e.x, e.z, e.w, e.d, e.yaw ?? 0, (e.y ?? layout.groundY(e.x, e.z)) + C.y, e.r ?? 0.35, e.a ?? 0.4, e.under ?? 0);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  // (vertexColors with alpha: the colour is black anyway, the alpha its darkness)
  const out = { group, shadows: null, debris: null };
  if (sh.count) { out.shadows = new THREE.Mesh(sh.geometry(), shadowMat); out.shadows.name = 'street_contact_shadows'; out.shadows.renderOrder = 0; group.add(out.shadows); }
  if (dec.count) { out.debris = new THREE.Mesh(dec.geometry(), decalMaterial()); out.debris.name = 'street_debris'; out.debris.receiveShadow = true; out.debris.renderOrder = 1; group.add(out.debris); }
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  return out;
}
