import * as THREE from 'three';
import { paints, mergeByMaterial, WC } from './wcBuilding.js';
import { BRIDGE, at } from './town.js';

// The town's bridge (BLDG 4 to the middle-left wing) as a concrete and steel overpass in the buildings' watercolour
// colours (world/wcBuilding.js paints): seen only. The stone arch's look is hidden; its collision (the invisible
// solid copy world/houses.js loads) stays, so walking, shots and the server's map are as before. The new bridge is
// shaped round that collision: its deck follows the solid's top and its concrete sides come down to the solid's
// underside (down to the ground where the arch's legs are), so nothing seen floats and nothing solid is unseen.
//  - Deck: a pedestrian walkway on the river side (the cream wash, with the river railing's baluster shadows painted
//    across it in the walls' soft shade colour), a raised kerb (pale top, shaded face), and the roadway (a warmer
//    grey-cream wash with faded lane marks: a white edge line by the kerb, a double yellow line on the far side).
//  - River railing: dense dark metal balusters (the window frames' colour) between flat rails, posts every 2 m.
//  - Road-side guardrail: round posts bolted down on square plates (four bolts each) carrying three thin tubes.
//  - Below: cream concrete sides with a pale fascia band and a ledge (the lower tier), steel girders under the deck.
export const WCB = {
  samples: 48, // (along the bridge: where the solid's top and underside are read)
  // (across, m, fitted to the collision: a 2 m deck between low stone parapets, -1.6 to 1.6 in all; - is the river side)
  parapet: [-1.62, -1.0], walk: [-1.0, -0.3], kerb: [-0.3, -0.14], road: [-0.14, 1.0], barrier: [1.0, 1.62], rail: -1.31, wallH: 0.57,
  baluster: 2 / 14, slant: 0.571, // (balusters every 1/7 m: 14 to a 2 m paint tile; their shadows slant 8 of them across a tile)
};

const draw = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };

export function buildWatercolourBridge({ scene, town }) {
  const old = town?.root?.getObjectByName('town_bridge');
  if (!old) return null;
  const [ax, az] = at(...BRIDGE.a), [bx, bz] = at(...BRIDGE.b);
  const A = new THREE.Vector3(ax, 0, az), dir = new THREE.Vector3(bx - ax, 0, bz - az), L = dir.length(); dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x); // (across: + one way, - the other; which is the river side doesn't matter)

  // ---- the collision's top and underside along the middle line; then the stone look hidden ----
  old.updateMatrixWorld(true);
  const solids = [], seen = [];
  old.traverse((o) => { if (!o.isMesh) return; (o.name === 'house_solid' || !o.visible ? solids : seen).push(o); });
  const hit = solids.length ? solids : seen; // (no stone model: the kit bridge is its own collision)
  const sides = hit.map((o) => { const m = [].concat(o.material); const was = m.map((x) => x.side); m.forEach((x) => { x.side = THREE.DoubleSide; }); return [m, was]; });
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
  const N = WCB.samples, raw = [], under = [], wallL = [], wallR = [];
  const topHit = (p) => { ray.set(new THREE.Vector3(p.x, BRIDGE.y + 4, p.z), down); ray.far = 8; const t = ray.intersectObjects(hit, false)[0]; return t ? t.point.y : null; };
  for (let i = 0; i <= N; i++) {
    const p = A.clone().addScaledVector(dir, (L * i) / N);
    raw.push(topHit(p) ?? BRIDGE.y + WC.pad);
    wallL.push(topHit(p.clone().addScaledVector(side, -1.3))); wallR.push(topHit(p.clone().addScaledVector(side, 1.3)));
  }
  // (the deck's top a little smoothed, never below the collision by more than 2 cm: feet stay on the paint)
  const top = raw.map((y, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(N, i + 2); j++) { s += raw[j]; n++; } return Math.max(s / n, y - 0.02); });
  const wallTop = (arr) => arr.map((y, i) => (y != null && y > top[i] + 0.25 ? y : top[i] + WCB.wallH));
  const even = (arr, k) => arr.map((_, i) => { let m = -Infinity; for (let j = Math.max(0, i - k); j <= Math.min(N, i + k); j++) m = Math.max(m, arr[j]); return m; }); // (a rolling top, never under the stone)
  const soften = (arr, k) => arr.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(N, i + k); j++) { s += arr[j]; n++; } return s / n; });
  const wl = soften(even(wallTop(wallL), 3), 2), wr = soften(even(wallTop(wallR), 3), 2);
  for (let i = 0; i <= N; i++) {
    const p = A.clone().addScaledVector(dir, (L * i) / N);
    ray.set(new THREE.Vector3(p.x, 0.02, p.z), up); ray.far = top[i] + 1;
    const u = ray.intersectObjects(hit, false)[0];
    const inside = u && u.face && u.face.normal.clone().transformDirection(u.object.matrixWorld).y > 0.2; // (hit from inside: the ray began in an arch leg)
    under.push(inside ? WC.pad : u ? Math.min(u.point.y, top[i] - 0.3) : top[i] - 0.3);
  }
  sides.forEach(([m, was]) => m.forEach((x, k) => { x.side = was[k]; }));
  for (const o of seen) o.visible = false;
  for (const o of solids) if (o.name !== 'house_solid') o.visible = false; // (the kit bridge's own boxes: their look)
  const topAt = (t) => { const f = Math.min(N, Math.max(0, (t / L) * N)), i = Math.min(N - 1, Math.floor(f)); return top[i] + (top[i + 1] - top[i]) * (f - i); };
  const underAt = (t) => { const f = Math.min(N, Math.max(0, (t / L) * N)), i = Math.min(N - 1, Math.floor(f)); return under[i] + (under[i + 1] - under[i]) * (f - i); };
  const lerpAt = (arr) => (t) => { const f = Math.min(N, Math.max(0, (t / L) * N)), i = Math.min(N - 1, Math.floor(f)); return arr[i] + (arr[i + 1] - arr[i]) * (f - i); };
  const wlAt = lerpAt(wl), wrAt = lerpAt(wr);
  const P = (t, u, y) => new THREE.Vector3(A.x + dir.x * t + side.x * u, y, A.z + dir.z * t + side.z * u);

  // ---- the colours: the buildings' paints ----
  const { wallTex, trimTex } = paints();
  const glow = (m, t, k) => { m.emissive = new THREE.Color(0xffe6c8); m.emissiveMap = t; m.emissiveIntensity = k; return m; };
  const CREAM = glow(new THREE.MeshToonMaterial({ map: wallTex, color: 0xf2e2cc }), wallTex, WC.glow.wall);
  const PALE = glow(new THREE.MeshToonMaterial({ map: trimTex, color: 0xf4f1ea }), trimTex, WC.glow.trim);
  const WARM = glow(new THREE.MeshToonMaterial({ map: trimTex, color: 0xd9cbbd }), trimTex, WC.glow.trim);
  const SHADE = glow(new THREE.MeshToonMaterial({ map: trimTex, color: 0xb9aab0 }), trimTex, 0.2);
  const SOFFIT = glow(new THREE.MeshToonMaterial({ map: trimTex, color: 0xb9aab0, side: THREE.DoubleSide }), trimTex, 0.2);
  const tone = (c, e = 0.25) => new THREE.MeshToonMaterial({ color: c, emissive: c, emissiveIntensity: e });
  const FRAME = tone(0x2c3038, 0.15), STEEL = tone(0x4a525c, 0.2), BOLT = tone(0xa8aea6, 0.3);
  const INK = new THREE.MeshBasicMaterial({ color: 0x262a33, side: THREE.BackSide });
  // the walkway: the cream wash, the balusters' shadows across it in the walls' shade colour
  const walkTex = draw(1024, 1024, (x, w, h) => {
    x.drawImage(wallTex.image, 0, 0, w, h);
    const step = (WCB.baluster / 2) * w, k = WCB.slant;
    x.save(); x.transform(1, 0, -k, 1, 0, 0);
    for (let i = -20; i < 40; i++) { x.fillStyle = 'rgba(150,128,150,0.32)'; x.fillRect(i * step + k * 0, 0, step * 0.42, h); }
    x.restore();
  });
  const WALK = glow(new THREE.MeshToonMaterial({ map: walkTex, color: 0xf2e2cc }), walkTex, WC.glow.wall);
  // the roadway: a warmer grey-cream wash, faded lane marks (across the texture: v 0 at the kerb)
  const roadTex = draw(1024, 1024, (x, w, h) => {
    x.drawImage(trimTex.image, 0, 0, w, h); x.fillStyle = 'rgba(150,130,120,0.28)'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { x.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,230,0.10)' : 'rgba(90,70,80,0.12)'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  const ROAD = glow(new THREE.MeshToonMaterial({ map: roadTex, color: 0xd9cbbd }), roadTex, 0.3);
  const lineTex = (c) => draw(256, 32, (x, w, h) => { x.fillStyle = c; x.globalAlpha = 0.75; x.fillRect(0, 4, w, h - 8); x.globalAlpha = 1; for (let i = 0; i < 40; i++) x.clearRect(Math.random() * w, Math.random() * h, 6, 4); });
  const WHITE = new THREE.MeshBasicMaterial({ map: lineTex('#f6f1e6'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const YELLOW = new THREE.MeshBasicMaterial({ map: lineTex('#e3c25a'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

  const root = new THREE.Group(); root.name = 'wc_bridge'; scene.add(root);
  const add = (geo, m, ink = false) => { const o = new THREE.Mesh(geo, m); o.receiveShadow = true; o.castShadow = true; root.add(o); if (ink) { const s = new THREE.Mesh(geo, INK); s.scale.setScalar(1.1); o.add(s); } return o; };
  // A strip along the bridge between u0 and u1 (across), at height f(t) + dy; uv in metres / 2 (one paint tile per 2 m).
  const strip = (u0, u1, f, dy = 0, uvAcross = 0.5) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const t = (L * i) / N, y = f(t) + dy; const a = P(t, u0, y), b = P(t, u1, y); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); uv.push(t / 2, 0, t / 2, (u1 - u0) * uvAcross); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.map((_, j) => idx[j - (j % 3) + [0, 2, 1][j % 3]])); g.computeVertexNormals(); }
    return g;
  };
  // A wall along the bridge at u, from lo(t) to hi(t), facing out (sign of u); uv in metres / 2.
  const wall = (u, lo, hi, out) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const t = (L * i) / N, a = P(t, u, lo(t)), b = P(t, u, hi(t)); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); uv.push(t / 2, a.y / 2, t / 2, b.y / 2); if (i < N) { const k = i * 2; idx.push(...(out > 0 ? [k, k + 2, k + 1, k + 1, k + 2, k + 3] : [k, k + 1, k + 2, k + 1, k + 3, k + 2])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const n = new THREE.Vector3(g.attributes.normal.getX(0), 0, g.attributes.normal.getZ(0)); if (n.dot(side) * out < 0) { g.setIndex(idx.map((_, j) => idx[j - (j % 3) + [0, 2, 1][j % 3]])); g.computeVertexNormals(); }
    return g;
  };
  const W0 = WCB.parapet[0], W1 = WCB.barrier[1];

  // ---- the deck: walkway, kerb, roadway with its lines ----
  add(strip(WCB.walk[0], WCB.walk[1], topAt, 0.02), WALK);
  add(strip(WCB.kerb[0], WCB.kerb[1], topAt, 0.17), PALE);
  add(wall(WCB.kerb[1], (t) => topAt(t) + 0.01, (t) => topAt(t) + 0.17, 1), SHADE);
  add(wall(WCB.kerb[0], (t) => topAt(t) + 0.02, (t) => topAt(t) + 0.17, -1), WARM);
  add(strip(WCB.road[0], WCB.road[1], topAt, 0.01), ROAD);
  add(strip(WCB.road[0] + 0.12, WCB.road[0] + 0.24, topAt, 0.016, 1 / 0.12), WHITE);
  add(strip(WCB.road[1] - 0.42, WCB.road[1] - 0.32, topAt, 0.016, 1 / 0.1), YELLOW);
  add(strip(WCB.road[1] - 0.28, WCB.road[1] - 0.18, topAt, 0.016, 1 / 0.1), YELLOW);
  // ---- the far side: a low concrete barrier; the river side: a concrete parapet under the railing (both on the stone parapets) ----
  add(strip(WCB.barrier[0], WCB.barrier[1], wrAt, 0.01), PALE);
  add(wall(WCB.barrier[0], (t) => topAt(t), (t) => wrAt(t) + 0.01, -1), WARM);
  add(strip(WCB.parapet[0], WCB.parapet[1], wlAt, 0.01), PALE);
  add(wall(WCB.parapet[1], (t) => topAt(t), (t) => wlAt(t) + 0.01, 1), WARM);
  // ---- the concrete sides down to the solid's underside (to the ground at the arch's legs), a pale fascia, a ledge ----
  for (const [u, out] of [[W0 - 0.04, -1], [W1 + 0.02, 1]]) {
    add(wall(u, underAt, (t) => topAt(t) - 0.5, out), CREAM);
    add(wall(u + out * 0.05, (t) => topAt(t) - 0.5, (t) => (out > 0 ? wrAt(t) : wlAt(t)) + 0.01, out), PALE, false);
    add(strip(u, u + out * 0.12, (t) => Math.max(underAt(t), topAt(t) - 1.15), 0, 0.5), WARM); // (the ledge: the lower tier)
  }
  add(strip(W0 - 0.04, W1 + 0.02, underAt, 0), SOFFIT); // (the soffit, seen from below)
  // ---- steel girders under the deck where it stands clear of the solid ----
  for (const u of [-1.1, 0.1, 1.2]) {
    for (let i = 0; i < N; i++) {
      const t0 = (L * i) / N, t1 = (L * (i + 1)) / N, tm = (t0 + t1) / 2; if (underAt(tm) > topAt(tm) - 0.9) continue;
      const a = P(t0, u, topAt(t0) - 0.55), b = P(t1, u, topAt(t1) - 0.55), g = new THREE.BoxGeometry(a.distanceTo(b) + 0.01, 0.4, 0.1);
      const m = add(g, STEEL); m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); m.rotateY(Math.PI / 2);
    }
  }

  // ---- the river railing: dense balusters between flat rails, posts every 2 m ----
  const railLine = (u, dy, f = topAt) => new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => P((L * i) / 12, u, f((L * i) / 12) + dy)));
  const uR = WCB.rail; // (on the river parapet: a 0.6 m railing over its ~0.57 m wall)
  for (const [dy, r] of [[0.62, 0.035], [0.1, 0.025]]) { add(new THREE.TubeGeometry(railLine(uR, dy, wlAt), 48, r, 6), FRAME, false); }
  add(new THREE.TubeGeometry(railLine(uR, 0.62, wlAt), 48, 0.05, 6), INK);
  for (let t = WCB.baluster / 2; t < L; t += WCB.baluster) { const y = wlAt(t), g = new THREE.BoxGeometry(0.022, 0.6, 0.022); const m = add(g, FRAME); m.position.copy(P(t, uR, y + 0.31)); }
  for (let t = 0.15; t < L; t += 2) { const y = wlAt(t), g = new THREE.BoxGeometry(0.08, 0.66, 0.08); const m = add(g, FRAME, true); m.position.copy(P(t, uR, y + 0.33)); m.rotation.y = Math.atan2(-dir.z, dir.x); }
  // ---- the road-side guardrail on the kerb: round posts on bolted plates, three thin tubes ----
  const uG = (WCB.kerb[0] + WCB.kerb[1]) / 2;
  for (let t = 0.3; t < L; t += 1.5) {
    const y = topAt(t) + 0.17, c = P(t, uG, y);
    const post = add(new THREE.CylinderGeometry(0.042, 0.042, 0.95, 12), FRAME, true); post.position.set(c.x, y + 0.475, c.z);
    const cap = add(new THREE.SphereGeometry(0.048, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), FRAME); cap.position.set(c.x, y + 0.95, c.z);
    const plate = add(new THREE.BoxGeometry(0.14, 0.02, 0.14), STEEL); plate.position.set(c.x, y + 0.01, c.z); plate.rotation.y = Math.atan2(-dir.z, dir.x);
    for (const [da, db] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) { const q = P(t + da, uG + db, y + 0.03), b = add(new THREE.CylinderGeometry(0.011, 0.011, 0.025, 6), BOLT); b.position.copy(q); }
  }
  for (const dy of [0.4, 0.66, 0.92]) add(new THREE.TubeGeometry(railLine(uG, 0.17 + dy), 48, 0.02, 6), FRAME, false);

  mergeByMaterial(root);
  root.traverse((o) => { o.userData.ghost = true; o.userData.noAO = true; });
  return root;
}
