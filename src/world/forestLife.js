// The forest alive (built after world/roomForest.js, its pieces solid in the solids, so the server's map has them):
//
//  1. Weather: the rain comes with the sofa tunnel's storm (the same clock: Date.now), streaks round the camera,
//     the bark and leaves darker and wet (roomForest's uWet), puddles filling, a low mist hanging after it, the
//     light dimmer under the cloud. Now and then thunder.
//  2. Ferns that give: anyone walking through them pushes them aside (they spring back), a shot through them
//     shakes them; a crouching player in them is hard to see (roomForest.inGrass, ai/enemy.js).
//  3. Tree platforms: decks round three big trunks, rope bridges between them, a climbing cable up to one and a
//     zip-line from it down to the town's edge; a hunting stand on posts. Shoot out the braces (or fell the tree)
//     and the deck comes down (a breakable 'platform': world/forestBreak.js, the server keeps its health).
//  4. A stream and a pond: a little waterfall over rocks, stepping stones, a log bridge, lily pads; wading is slow
//     and splashes; a loot crate floats round the pond (offline: online loot is the server's).
//  5. Wildlife: birds burst up out of the crowns at shots and at anyone sprinting under them, deer bolt, squirrels
//     run up the trunks, fireflies in the mist. All of it tells you where someone is.
//  6. A ranger's cabin (porch, stove, a loft up the stairs, a chest) and a campsite: two tents, seat logs, a fire
//     anyone can light or put out (its smoke column seen from far off; online, the same fire for everyone).
//  7. Secrets: a hollow stump to hide in, an earth cellar with a door, a carved arrow on a trunk pointing to a
//     buried crate (dig it up), and a giant lost lunchbox with rare loot inside.
//  8. Fire: a grenade on dry needles starts one; it creeps outward, scorching the floor and smoking, burns out,
//     and the rain puts it out. It burns whoever stands in it. (Started from the blast's own place, every player
//     sees the same fire.)
//  9. Sound and light: the wind in the treetops, trunks creaking, a woodpecker, the stream, a shot's echo back
//     off the trunks (fx/audio.js forestAmbience, setForestTone); a lens flare looking toward the sun between
//     the trunks, the dust in the sun beams stirred by who passes.
// 10. Traps: tripwires with tin cans (rattle: bots come looking), nets (held 2 s), a swinging log (knocked down);
//     some set in the forest, more set by the players (KeyK: two of each), found and taken up with Use.
//
//   buildForestLife(ctx) -> { root, breakables, kinds, ascents, ziplines, update(dt, o), use(), setTrap(kind),
//     shot(from, to), noise(at, r), blast(at), speedAt(p), stepKind(p), hideAt(p), net(m), netState(s), reset() }
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { forestAmbience, setForestTone } from '../fx/audio.js';
import { SPREAD, spreadZ } from './spread.js';

// Where things are (game m, on the forest floor; picked clear of the trunks and rocks).
export const WOODS = {
  cabin: { x: 27, z: 52.5, w: 5, d: 4, h: 2.6 },
  camp: { x: 26.2, z: 47.2 },
  tents: [[22.6, 45.0, 0.4, 0x6e7a3a], [30.4, 46.4, -0.5, 0xb8572e]],
  stand: { x: 35.5, z: 48.5, deck: 4.0 },
  decks: [{ x: 46.3, z: 49.4, y: 6.0 }, { x: 53.7, z: 47.4, y: 5.6 }, { x: 50.9, z: 59.0, y: 6.4 }],
  zipTo: [36, 36],
  pond: { x: 13, z: 72, r: 4.2 },
  stream: [[3.5, 77], [9, 76.2], [13, 72], [17.5, 69.5], [24, 66.8], [30, 64]],
  stump: { x: -5, z: 51 },
  cellar: { x: -32, z: 63 },
  arrowTree: [-38.5, 66.5],
  lunch: { x: -47, z: 70 },
  traps: [['wire', 16, 44.5, 0.3], ['net', -1, 39, 0], ['wire', 12, 33, 1.2], ['log', -6, 66, 0.2], ['net', 40, 44, 0.6], ['wire', -20, 57, 1.6]],
};
// (Placed on the map as it was; moved with the forest since the town was spread out: world/spread.js.)
{
  const W = WOODS, mv = (o) => { o.z = spreadZ(o.z); };
  [W.cabin, W.camp, W.stand, W.pond, W.stump, W.cellar, W.lunch, ...W.decks].forEach(mv);
  for (const a of [...W.tents, ...W.stream, W.zipTo, W.arrowTree]) a[1] = spreadZ(a[1]);
  for (const t of W.traps) t[2] = spreadZ(t[2]);
}
const STORM = { period: 240, len: 95, ramp: 12 }; // (world/sofaInterior.js: the same storm)
export const rainAt = (ms) => { const st = (ms / 1000 + 37) % STORM.period; return st < STORM.len ? Math.max(0, Math.min(1, st / STORM.ramp, (STORM.len - st) / STORM.ramp)) : 0; };
const LIFE = {
  wade: 0.72, deep: 0.6, // how fast through the stream, the pond's middle
  fire: { cell: 2.5, burn: 13, spread: 0.07, max: 60, size: 40, hurt: 7 }, // fire: cell m, s each cell burns, chance a second to each side, cells at once, cells one fire burns at most, health a second
  net: 2, logHit: 30, // s held in a net; the swinging log's damage
  birds: { high: 22, medium: 16, low: 10 },
  rain: { high: 900, medium: 600, low: 260 },
};
const RARE = ['sniper', 'toaster', 'helmet8', 'scope8'], COMMON = ['smg', 'pistol', 'shotgun', 'grenades', 'smokes', 'bandages', 'tommy', 'scope4'];

function seeded(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();

// Soft round points (smoke, flames, embers, fireflies, mist motes): per point size, colour and alpha.
function puffs(n, { add = false, soft = 1.6 } = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uScale;
      void main() { vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * uScale / max(0.2, -mv.z), 1.0, 256.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0; if (d > 1.0) discard; gl_FragColor = vec4(vC, vA * pow(1.0 - d, ${soft.toFixed(2)})); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.userData.ghost = true; pts.renderOrder = add ? 6 : 5;
  const list = []; // live ones: { p, v, c, s, s1, a, t, life, grow }
  return {
    pts, list, n,
    add(p, v, c, s, life, { a = 1, grow = 1, drag = 0, lift = 0 } = {}) { if (list.length >= n) list.shift(); list.push({ p: p.clone(), v: v.clone(), c: new THREE.Color(c), s, a, t: 0, life, grow, drag, lift }); },
    update(dt) {
      let k = 0;
      for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; q.t += dt; if (q.t >= q.life) list.splice(i, 1); }
      for (const q of list) {
        q.v.y += q.lift * dt; if (q.drag) q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        q.p.addScaledVector(q.v, dt);
        const u = q.t / q.life;
        pos[k * 3] = q.p.x; pos[k * 3 + 1] = q.p.y; pos[k * 3 + 2] = q.p.z;
        col[k * 3] = q.c.r; col[k * 3 + 1] = q.c.g; col[k * 3 + 2] = q.c.b;
        size[k] = q.s * (1 + (q.grow - 1) * u); alpha[k] = q.a * Math.min(1, u * 6) * (1 - u);
        k++;
      }
      geo.setDrawRange(0, k);
      for (const nm of ['position', 'color', 'size', 'alpha']) geo.attributes[nm].needsUpdate = true;
    },
    clear() { list.length = 0; geo.setDrawRange(0, 0); },
  };
}

export function buildForestLife({ scene, solids, forest, floor, K, sun = () => null, quality = 'high', lite = false, isTouch = false, canvas = null, sound = null, loot = null, send = null, useKey = 'F' }) {
  const root = new THREE.Group(); root.name = 'forest_life';
  scene.add(root);
  const rnd = seeded(7041);
  const say = (name, pos, volume = 0.6, o = {}) => { try { sound?.(name, pos, volume, o); } catch { /* (no sound) */ } };
  const give = (list) => { try { loot?.(list); } catch (e) { console.warn('forest loot', e); } };
  const pick = (from) => from[Math.floor(Math.random() * from.length)];
  const gy = (x, z) => floor(x, z);

  // ---- materials ----
  const std = (color, roughness = 0.9, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...o });
  const M = {
    log: std(0x8a5a34), logEnd: std(0xc9a06a), plank: std(0x9a6c40), dark: std(0x4a3220), roof: std(0x5b4a3e), iron: std(0x2a2b2e, 0.6, { metalness: 0.5 }),
    stone: std(0x8c8a84), moss: std(0x5d7a3a), rope: std(0xb59a62, 1), cloth: std(0x7f8b50), canvasR: std(0xb8572e), dirt: std(0x5a4128, 1),
    glow: new THREE.MeshBasicMaterial({ color: 0xffa040 }), pane: std(0x2c3a40, 0.2), jar: std(0x9fb8a0, 0.3, { transparent: true, opacity: 0.8 }),
    lunch: std(0x2f9e9a, 0.5), lunchLid: std(0x3db5b0, 0.5), white: std(0xf2efe6, 0.6), red: std(0xd8453a, 0.6), bread: std(0xe8c27a), green: std(0x6bbf4a), arrow: std(0xd9b583),
  };
  // Static parts: merged by material (drawn), and their collision merged into one solid mesh.
  const parts = new Map(), coll = [];
  const place = (geo, x, y, z, ry = 0, rx = 0, rz = 0) => { geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(1, 1, 1))); return geo; };
  const part = (geo, mat, x, y, z, ry, rx, rz) => { const g = place(geo, x, y, z, ry, rx, rz); if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g.index ? g.toNonIndexed() : g); return g; };
  const solidBox = (w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, into = coll) => into.push(place(new THREE.BoxGeometry(w, h, d), x, y, z, ry, rx, rz));
  const block = (w, h, d, x, y, z, mat, ry = 0, rx = 0, rz = 0) => { part(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry, rx, rz); solidBox(w, h, d, x, y, z, ry, rx, rz); };
  const cylY = (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const cylAlong = (r, len, seg = 8) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2); // (along x)
  const flush = (into, name) => {
    for (const [mat, list] of parts) {
      const g = mergeGeometries(list.map((q) => { const c = q.clone(); for (const a of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(a)) c.deleteAttribute(a); if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2)); return c; }), false);
      if (!g) continue;
      const m = new THREE.Mesh(g, mat); m.castShadow = !lite; m.receiveShadow = true; m.name = name; m.userData.ghost = true; into.add(m);
    }
    parts.clear();
  };
  const solidMesh = (list, name, kind = 'wood') => {
    const g = mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q)).map((q) => { for (const a of Object.keys(q.attributes)) if (a !== 'position') q.deleteAttribute(a); return q; }), false);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false })); m.name = name; m.userData.kind = kind; m.userData.noToon = true;
    root.add(m); solids.add(m); return m;
  };

  // ======== 6. the ranger's cabin ========
  const C = WOODS.cabin, c0 = gy(C.x, C.z), FL = 0.3; // (its floor's top)
  {
    const x0 = C.x - C.w / 2, x1 = C.x + C.w / 2, z0 = C.z - C.d / 2, z1 = C.z + C.d / 2, T = 0.3, R = 0.165, dx = 25.4, dw = 1.2;
    // walls (solid), drawn as stacked logs with their ends crossing at the corners
    solidBox(C.w, C.h, T, C.x, c0 + C.h / 2, z1 - T / 2); solidBox(T, C.h, C.d, x0 + T / 2, c0 + C.h / 2, C.z); solidBox(T, C.h, C.d, x1 - T / 2, c0 + C.h / 2, C.z);
    solidBox(dx - x0, C.h, T, (x0 + dx) / 2, c0 + C.h / 2, z0 + T / 2); solidBox(x1 - dx - dw, C.h, T, (dx + dw + x1) / 2, c0 + C.h / 2, z0 + T / 2);
    solidBox(dw, C.h - 2.1, T, dx + dw / 2, c0 + 2.1 + (C.h - 2.1) / 2, z0 + T / 2);
    for (let i = 0; i < 8; i++) {
      const y = c0 + R + i * 0.32, off = (i % 2) * 0.02;
      part(cylAlong(R, C.w + 0.5), M.log, C.x + off, y, z1 - T / 2);
      part(cylAlong(R, C.d + 0.5), M.log, x0 + T / 2, y + 0.16, C.z + off, Math.PI / 2); part(cylAlong(R, C.d + 0.5), M.log, x1 - T / 2, y + 0.16, C.z + off, Math.PI / 2);
      if (y < c0 + 2.05) { part(cylAlong(R, dx - x0 + 0.25), M.log, (x0 + dx) / 2 - 0.12, y, z0 + T / 2); part(cylAlong(R, x1 - dx - dw + 0.25), M.log, (dx + dw + x1) / 2 + 0.12, y, z0 + T / 2); }
      else part(cylAlong(R, C.w + 0.5), M.log, C.x, y, z0 + T / 2);
    }
    for (const [x, z] of [[x0 + T / 2, z0 + T / 2], [x1 - T / 2, z0 + T / 2], [x0 + T / 2, z1 - T / 2], [x1 - T / 2, z1 - T / 2]]) for (let i = 0; i < 8; i++) part(cylY(R * 0.95, R * 0.95, 0.03, 8).rotateX(Math.PI / 2), M.logEnd, x, c0 + R + i * 0.32, z + (z < C.z ? -0.26 : 0.26));
    // the door ajar, its frame; windows on the sides
    part(new THREE.BoxGeometry(0.08, 2.1, 0.12), M.dark, dx, c0 + 1.05, z0 + 0.05); part(new THREE.BoxGeometry(0.08, 2.1, 0.12), M.dark, dx + dw, c0 + 1.05, z0 + 0.05);
    part(new THREE.BoxGeometry(1.1, 2.0, 0.07).translate(0.55, 0, 0), M.plank, dx + 0.02, c0 + FL + 1.0, z0 + 0.2, -1.25);
    for (const x of [x0, x1]) { part(new THREE.BoxGeometry(0.06, 0.75, 0.95), M.pane, x + (x < C.x ? -0.02 : 0.02), c0 + 1.45, C.z + 0.3); part(new THREE.BoxGeometry(0.1, 0.9, 0.1), M.dark, x, c0 + 1.45, C.z + 0.3); part(new THREE.BoxGeometry(0.1, 0.1, 1.1), M.dark, x, c0 + 1.45, C.z + 0.3); }
    // floor, porch, its posts and roof
    block(C.w - 0.4, FL, C.d - 0.4, C.x, c0 + FL / 2, C.z, M.plank);
    block(C.w + 0.6, FL, 1.6, C.x, c0 + FL / 2, z0 - 0.8, M.plank);
    for (let k = 0; k < 9; k++) part(new THREE.BoxGeometry(C.w + 0.6, 0.012, 0.012), M.dark, C.x, c0 + FL + 0.003, z0 - 1.55 + k * 0.18);
    for (const x of [x0 - 0.2, x1 + 0.2]) block(0.16, 2.2, 0.16, x, c0 + FL + 1.1, z0 - 1.5, M.log);
    part(new THREE.BoxGeometry(C.w + 1.0, 0.08, 1.9), M.roof, C.x, c0 + 2.55, z0 - 0.75, 0, -0.22);
    // the roof: two slopes to the ridge, the gables
    const ridge = c0 + 3.8, eave = c0 + 2.5, run = C.d / 2 + 0.4, slope = Math.atan2(ridge - eave, run), len = Math.hypot(run, ridge - eave);
    for (const s of [-1, 1]) { const zc = C.z + s * run / 2, yc = (ridge + eave) / 2; part(new THREE.BoxGeometry(C.w + 0.7, 0.12, len), M.roof, C.x, yc + 0.06, zc, 0, s * slope); solidBox(C.w + 0.7, 0.12, len, C.x, yc + 0.06, zc, 0, s * slope); }
    const gab = new THREE.Shape([new THREE.Vector2(-C.d / 2, 0), new THREE.Vector2(C.d / 2, 0), new THREE.Vector2(0, ridge - c0 - C.h)]);
    for (const x of [x0 + 0.15, x1 - 0.15]) part(new THREE.ShapeGeometry(gab).rotateY(Math.PI / 2), M.log, x, c0 + C.h, C.z);
    for (const x of [x0 + 0.15, x1 - 0.15]) part(new THREE.ShapeGeometry(gab).rotateY(-Math.PI / 2), M.log, x, c0 + C.h, C.z);
    // inside: the stove and its pipe up through the roof, a table, the loft and its stairs
    block(0.7, 0.9, 0.6, x0 + 0.75, c0 + FL + 0.45, z1 - 0.65, M.iron);
    part(cylY(0.08, 0.08, 3.4, 8), M.iron, x0 + 0.75, c0 + FL + 2.6, z1 - 0.75);
    part(new THREE.BoxGeometry(0.3, 0.22, 0.02), M.glow, x0 + 0.75, c0 + FL + 0.4, z1 - 0.96);
    block(1.0, 0.06, 0.6, C.x + 0.3, c0 + FL + 0.75, z0 + 1.0, M.plank);
    for (const [ax, az] of [[-0.45, -0.25], [0.45, -0.25], [-0.45, 0.25], [0.45, 0.25]]) part(new THREE.BoxGeometry(0.06, 0.72, 0.06), M.dark, C.x + 0.3 + ax, c0 + FL + 0.36, z0 + 1.0 + az);
    const LOFT = c0 + 1.9;
    block(C.w - 0.6, 0.12, 1.4, C.x, LOFT - 0.06, z1 - 1.0, M.plank);
    for (let i = 0; i < 8; i++) { const top = c0 + FL + (i + 1) * 0.2, z = z0 + 0.55 + i * 0.25; block(0.6, top - c0 - FL, 0.25, x1 - 0.65, c0 + FL + (top - c0 - FL) / 2, z, M.plank); }
    part(new THREE.BoxGeometry(C.w - 1.6, 0.06, 0.06), M.dark, C.x - 0.5, LOFT + 0.85, z1 - 1.7);
    for (let k = 0; k < 6; k++) part(new THREE.BoxGeometry(0.05, 0.85, 0.05), M.dark, C.x - 2.0 + k * 0.6, LOFT + 0.42, z1 - 1.7);
  }
  // the campsite: a stone ring, a fire of crossed logs, seat logs, two tents
  const F = WOODS.camp, f0 = gy(F.x, F.z);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; part(new THREE.DodecahedronGeometry(0.17 + rnd() * 0.05, 0), M.stone, F.x + Math.cos(a) * 0.62, f0 + 0.1, F.z + Math.sin(a) * 0.62, rnd() * 3); }
  for (let k = 0; k < 4; k++) part(cylY(0.06, 0.07, 0.9, 6), M.log, F.x + Math.cos(k * 1.57) * 0.16, f0 + 0.28, F.z + Math.sin(k * 1.57) * 0.16, k * 1.57, 0.95, 0);
  part(new THREE.CircleGeometry(0.42, 12).rotateX(-Math.PI / 2), M.dark, F.x, f0 + 0.02, F.z);
  for (const [x, z, ry] of [[F.x - 2.0, F.z - 0.6, 0.3], [F.x + 2.1, F.z - 1.0, -0.4], [F.x - 0.2, F.z - 2.3, 1.5]]) { part(cylAlong(0.24, 1.8, 9), M.log, x, f0 + 0.24, z, ry); solidBox(1.8, 0.46, 0.44, x, f0 + 0.23, z, ry); }
  for (const [x, z, ry, col] of WOODS.tents) {
    const sh = new THREE.Shape([new THREE.Vector2(-0.95, 0), new THREE.Vector2(0.95, 0), new THREE.Vector2(0, 1.35)]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 2.3, bevelEnabled: false }).translate(0, 0, -1.15);
    const m = std(col, 0.95, { side: THREE.DoubleSide });
    part(g, m, x, gy(x, z), z, ry);
    part(cylY(0.025, 0.025, 1.5, 5), M.dark, x + Math.sin(ry) * 1.2, gy(x, z) + 0.7, z + Math.cos(ry) * 1.2);
    solidBox(1.5, 1.0, 2.3, x, gy(x, z) + 0.5, z, ry, 0, 0);
  }

  // ======== 7. secrets ========
  // a hollow stump (open on one side) to crawl into
  const S = WOODS.stump, s0 = gy(S.x, S.z);
  for (let k = 0; k < 12; k++) {
    if (k === 0 || k === 11) continue; // (the gap, facing +x)
    const a = (k + 0.5) / 12 * Math.PI * 2, x = S.x + Math.cos(a) * 1.1, z = S.z + Math.sin(a) * 1.1, h = 1.25 + 0.25 * Math.sin(k * 2.3);
    block(0.6, h, 0.3, x, s0 + h / 2, z, M.log, -a + Math.PI / 2);
    part(new THREE.BoxGeometry(0.58, 0.05, 0.28), M.moss, x, s0 + h + 0.02, z, -a + Math.PI / 2);
  }
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.4; part(cylY(0.09, 0.16, 1.2, 5), M.log, S.x + Math.cos(a) * 1.45, s0 + 0.15, S.z + Math.sin(a) * 1.45, a, 0, 1.25); } // (roots)
  part(new THREE.CircleGeometry(0.95, 14).rotateX(-Math.PI / 2), M.dirt, S.x, s0 + 0.02, S.z);
  // an earth cellar: stone front, a wooden door (opened with Use), shelves and a crate inside, a grassy mound
  const CE = WOODS.cellar, ce0 = gy(CE.x, CE.z);
  {
    const W = 3, D = 3, H = 1.75, T = 0.3;
    solidBox(W, H, T, CE.x, ce0 + H / 2, CE.z + D / 2 - T / 2); solidBox(T, H, D, CE.x - W / 2 + T / 2, ce0 + H / 2, CE.z); solidBox(T, H, D, CE.x + W / 2 - T / 2, ce0 + H / 2, CE.z);
    for (const s of [-1, 1]) block((W - 1.0) / 2, H, T, CE.x + s * (W + 1.0) / 4, ce0 + H / 2, CE.z - D / 2 + T / 2, M.stone);
    block(1.0, H - 1.5, T, CE.x, ce0 + 1.5 + (H - 1.5) / 2, CE.z - D / 2 + T / 2, M.stone);
    solidBox(W + 0.4, 0.15, D + 0.4, CE.x, ce0 + H + 0.07, CE.z);
    const dome = new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.3, 0.75, 2.3);
    part(dome, M.moss, CE.x, ce0 + H - 0.55, CE.z + 0.25);
    for (let k = 0; k < 3; k++) { block(W - 0.8, 0.05, 0.35, CE.x, ce0 + 0.5 + k * 0.45, CE.z + D / 2 - 0.5, M.plank); for (let j = 0; j < 4; j++) part(cylY(0.07, 0.07, 0.2, 8), M.jar, CE.x - 0.8 + j * 0.5 + rnd() * 0.1, ce0 + 0.62 + k * 0.45, CE.z + D / 2 - 0.5); }
  }
  const cellarDoor = new THREE.Group(); cellarDoor.position.set(CE.x - 0.5, ce0, CE.z - 1.5 + 0.15); root.add(cellarDoor);
  cellarDoor.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.5, 0.08).translate(0.5, 0.75, 0), M.plank)));
  cellarDoor.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.1).translate(0.85, 0.8, -0.06), M.iron)));
  const cellarColl = solidMesh([place(new THREE.BoxGeometry(1.0, 1.5, 0.1), CE.x, ce0 + 0.75, CE.z - 1.35)], 'forest_cellar_door');
  // the carved arrow on a trunk and the loose earth where it points
  const AT = WOODS.arrowTree, atDir = new THREE.Vector3(-0.55, 0, 0.83).normalize(), dig = { x: AT[0] + atDir.x * 3.6, z: AT[1] + atDir.z * 3.6 };
  {
    const ry = Math.atan2(atDir.x, atDir.z), r = 0.62, cx = AT[0] + atDir.x * r, cz = AT[1] + atDir.z * r, y = gy(AT[0], AT[1]) + 1.4;
    part(new THREE.BoxGeometry(0.06, 0.55, 0.03), M.arrow, cx, y, cz, ry);
    part(new THREE.BoxGeometry(0.06, 0.25, 0.03), M.arrow, cx + Math.cos(ry) * 0.07, y - 0.2, cz - Math.sin(ry) * 0.07, ry, 0, 0.7);
    part(new THREE.BoxGeometry(0.06, 0.25, 0.03), M.arrow, cx - Math.cos(ry) * 0.07, y - 0.2, cz + Math.sin(ry) * 0.07, ry, 0, -0.7);
    part(new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 0.18, 0.7), M.dirt, dig.x, gy(dig.x, dig.z), dig.z);
    for (let k = 0; k < 4; k++) part(new THREE.DodecahedronGeometry(0.1, 0), M.stone, dig.x + (rnd() - 0.5) * 1.4, gy(dig.x, dig.z) + 0.05, dig.z + (rnd() - 0.5) * 1.2);
  }
  const buried = new THREE.Group(); buried.position.set(dig.x, gy(dig.x, dig.z) - 0.55, dig.z); root.add(buried);
  buried.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6).translate(0, 0.25, 0), M.plank));
  const buriedLid = new THREE.Group(); buriedLid.position.set(0, 0.5, -0.3); buried.add(buriedLid);
  buriedLid.add(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.64).translate(0, 0.04, 0.32), M.dark)); buried.visible = false;
  // the giant lost lunchbox
  const L = WOODS.lunch, l0 = gy(L.x, L.z);
  const lunch = new THREE.Group(); lunch.position.set(L.x, l0, L.z); lunch.rotation.y = 0.35; root.add(lunch);
  lunch.add(new THREE.Mesh(new RoundedBoxGeometry(4.6, 1.8, 3.0, 3, 0.25).translate(0, 0.9, 0), M.lunch));
  const lunchLid = new THREE.Group(); lunchLid.position.set(0, 1.8, -1.5); lunch.add(lunchLid);
  lunchLid.add(new THREE.Mesh(new RoundedBoxGeometry(4.7, 0.6, 3.1, 3, 0.25).translate(0, 0.25, 1.5), M.lunchLid));
  lunchLid.add(new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.09, 6, 16, Math.PI).translate(0, 0.55, 1.5), M.white));
  for (const s of [-1, 1]) lunch.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.12).translate(s * 1.4, 1.75, 1.56), M.white));
  const sandwich = new THREE.Group(); sandwich.position.set(-0.8, 1.6, 0); lunch.add(sandwich);
  for (const [y, m, h] of [[0, M.bread, 0.2], [0.2, M.green, 0.08], [0.28, M.red, 0.1], [0.38, M.bread, 0.2]]) sandwich.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, h, 1.8).translate(0, y + h / 2, 0), m));
  lunch.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8).translate(1.2, 2.0, 0.2), M.red));
  solidBox(4.6, 2.4, 3.0, L.x, l0 + 1.2, L.z, 0.35);

  // ======== 4. the stream and the pond ========
  const P = WOODS.pond, p0 = gy(P.x, P.z) + 0.05;
  const pondR = (a) => P.r * (1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2));
  const streamCurve = new THREE.CatmullRomCurve3(WOODS.stream.map(([x, z]) => new THREE.Vector3(x, gy(x, z) + 0.05, z)));
  const streamPts = streamCurve.getSpacedPoints(60);
  const water = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uRain: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; uniform float uRain; varying vec2 vUv; varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 q = vW.xz * 0.7 + vec2(0.0, -uT * 0.9 * vUv.y);
        float r = n(q * 1.7 + uT * 0.3) * 0.6 + n(q * 4.0 - uT * 0.5) * 0.4;
        float rings = uRain * smoothstep(0.92, 1.0, n(vW.xz * 6.0 + floor(uT * 3.0)));
        vec3 deep = vec3(0.12, 0.24, 0.26), sky = vec3(0.62, 0.78, 0.82);
        vec3 c = mix(deep, sky, 0.25 + 0.35 * r) + rings * 0.25;
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        gl_FragColor = vec4(c, 0.78 * mix(0.55, 1.0, edge));
      }`,
  });
  {
    // the pond: a fan of the uneven shore
    const n = 40, pos = [P.x, p0, P.z], uv = [0.5, 0], idx = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, r = pondR(a); pos.push(P.x + Math.cos(a) * r, p0, P.z + Math.sin(a) * r); uv.push(0.5, 0); }
    for (let i = 1; i <= n; i++) idx.push(0, i + 1, i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, water); m.name = 'forest_pond'; m.userData.ghost = true; m.userData.noToon = true; m.renderOrder = 2; root.add(m);
    // the stream: a ribbon along its line (uv.x across, uv.y 1: flowing)
    const sp = [], su = [], si = [];
    streamPts.forEach((q, i) => {
      const t = streamCurve.getTangentAt(i / (streamPts.length - 1)), sd = new THREE.Vector3(-t.z, 0, t.x).normalize(), w = 0.85 + 0.15 * Math.sin(i * 0.7);
      sp.push(q.x + sd.x * w, q.y, q.z + sd.z * w, q.x - sd.x * w, q.y, q.z - sd.z * w); su.push(0, 1, 1, 1);
      if (i) { const a = (i - 1) * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.setIndex(si); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, water); sm.name = 'forest_stream'; sm.userData.ghost = true; sm.userData.noToon = true; sm.renderOrder = 2; root.add(sm);
    // its banks: mud, pebbles; the pond's lily pads
    for (let i = 0; i < 30; i++) { const a = rnd() * Math.PI * 2, r = pondR(a) + 0.2 + rnd() * 0.4; part(new THREE.DodecahedronGeometry(0.1 + rnd() * 0.12, 0), M.stone, P.x + Math.cos(a) * r, p0, P.z + Math.sin(a) * r, rnd() * 3); }
    part(new THREE.CircleGeometry(1, 40).scale(P.r + 0.9, P.r + 0.9, 1).rotateX(-Math.PI / 2), M.dirt, P.x, p0 - 0.03, P.z);
    for (let i = 0; i < streamPts.length; i += 3) { const q = streamPts[i]; part(new THREE.DodecahedronGeometry(0.09 + rnd() * 0.1, 0), M.stone, q.x + (rnd() - 0.5) * 2.6, q.y - 0.02, q.z + (rnd() - 0.5) * 2.6, rnd() * 3); }
    const pad = new THREE.CircleGeometry(0.32, 10, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2);
    for (let i = 0; i < 9; i++) { const a = rnd() * Math.PI * 2, r = rnd() * P.r * 0.75; part(pad.clone(), M.green, P.x + Math.cos(a) * r, p0 + 0.015, P.z + Math.sin(a) * r, rnd() * 6); if (i % 3 === 0) part(new THREE.SphereGeometry(0.07, 6, 4), M.white, P.x + Math.cos(a) * r, p0 + 0.06, P.z + Math.sin(a) * r); }
    // stepping stones across, a log bridge
    for (const [t, n2] of [[0.62, 4], [0.86, 3]]) {
      const q = streamCurve.getPointAt(t), tg = streamCurve.getTangentAt(t), sd = new THREE.Vector3(-tg.z, 0, tg.x).normalize();
      for (let k = 0; k < n2; k++) { const o = (k - (n2 - 1) / 2) * 0.7; const x = q.x + sd.x * o, z = q.z + sd.z * o; part(cylY(0.3, 0.34, 0.22, 9), M.stone, x, q.y + 0.04, z, rnd() * 3); solidBox(0.52, 0.22, 0.52, x, q.y + 0.04, z); }
    }
    { const t = 0.33, q = streamCurve.getPointAt(t), tg = streamCurve.getTangentAt(t), ry = Math.atan2(-tg.z, tg.x) + Math.PI / 2; part(cylAlong(0.28, 3.6, 10), M.log, q.x, q.y + 0.18, q.z, ry); solidBox(3.6, 0.3, 0.5, q.x, q.y + 0.2, q.z, ry); }
    // the waterfall: boulders and a falling sheet into the stream's head
    const W0 = WOODS.stream[0];
    for (const [ox, oz, r] of [[-0.9, 0.6, 0.9], [0.4, 0.9, 1.0], [1.3, 0.3, 0.7], [-1.6, -0.2, 0.6], [0, 1.4, 1.1]]) { part(new THREE.DodecahedronGeometry(r, 1).scale(1, 0.8, 1), M.stone, W0[0] + ox, gy(W0[0], W0[1]) + r * 0.6, W0[1] + oz, rnd() * 3); solidBox(r * 1.4, r * 1.3, r * 1.4, W0[0] + ox, gy(W0[0], W0[1]) + r * 0.6, W0[1] + oz); }
  }
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uT: water.uniforms.uT }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uT; varying vec2 vUv; float h(float x) { return fract(sin(x * 91.7) * 4375.5); } void main() { float s = h(floor(vUv.x * 18.0)); float streak = fract(vUv.y * 2.0 + uT * (1.4 + s) + s); float a = (0.45 + 0.4 * smoothstep(0.3, 1.0, streak)) * smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x); gl_FragColor = vec4(mix(vec3(0.7, 0.85, 0.9), vec3(1.0), streak * 0.6), a * 0.8); }',
  });
  { const W0 = WOODS.stream[0], fall = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.6, 1, 6), fallMat); fall.position.set(W0[0] + 0.1, gy(W0[0], W0[1]) + 0.85, W0[1] + 0.15); fall.rotation.y = 0.15; fall.userData.ghost = true; fall.userData.noToon = true; root.add(fall); }
  const inPond = (x, z) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); return d < pondR(Math.atan2(dz, dx)) ? 1 - d / P.r : -1; };
  const streamD = (x, z) => { let d = 1e9; for (const q of streamPts) d = Math.min(d, (q.x - x) ** 2 + (q.z - z) ** 2); return Math.sqrt(d); };
  const inWater = (p) => { if (p.x < -4 || p.x > 34 || p.z < 58 + SPREAD.city || p.z > 80 + SPREAD.city || p.y > gy(p.x, p.z) + 0.6) return -1; const k = inPond(p.x, p.z); if (k >= 0) return k; return streamD(p.x, p.z) < 0.85 ? 0.2 : -1; };
  // the floating crate (offline loot)
  const raft = new THREE.Group(); root.add(raft);
  raft.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.55).translate(0, 0.12, 0), M.plank));
  raft.add(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.06, 0.6).translate(0, 0.36, 0), M.dark));
  const raftSt = { a: 0, open: false };

  // ======== 3. the tree platforms, bridges, climbing cable, zip-line; the hunting stand ========
  const breakables = [], ascents = [], ziplines = [], platforms = [];
  const treeItem = (x, z) => { let best = null, bd = 1.2; for (const it of forest.breakables) if (it.kind === 'tree' && !it.young) { const d = Math.hypot(it.pos.x - x, it.pos.z - z); if (d < bd) { bd = d; best = it; } } return best; };
  function platform(x, z, deck, { size = 3.4, tree = true, rails = [1, 1, 1, 1] } = {}) {
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const pl = { g, x, z, deck, size, list: [], bridges: [], zips: [], asc: [], broken: false, t: 0, v: 0, tip: new THREE.Vector3(1, 0, 0) };
    const h = size / 2, cl = [];
    const add = (geo, mat, px, py, pz, ry = 0, rx = 0, rz = 0) => { const m = new THREE.Mesh(place(geo, px, py, pz, ry, rx, rz), mat); m.castShadow = !lite; m.receiveShadow = true; g.add(m); return m; };
    const sb = (w, hh, d, px, py, pz, ry = 0, rx = 0, rz = 0) => cl.push(place(new THREE.BoxGeometry(w, hh, d), x + px, py, z + pz, ry, rx, rz));
    // planks (the trunk through the middle), beams under, rails
    for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(size, 0.09, size / 9 - 0.025), M.plank, 0, deck - 0.045, -h + (k + 0.5) * size / 9);
    sb(size, 0.12, size, 0, deck - 0.06, 0);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(size + 0.2, 0.16, 0.16), M.dark, 0, deck - 0.17, s * (h - 0.2));
    const sides = [[0, -h, 0], [0, h, 0], [-h, 0, Math.PI / 2], [h, 0, Math.PI / 2]];
    sides.forEach(([px, pz, ry], i) => {
      if (!rails[i]) return;
      add(new THREE.BoxGeometry(size, 0.07, 0.07), M.log, px, deck + 0.95, pz, ry); add(new THREE.BoxGeometry(size, 0.05, 0.05), M.log, px, deck + 0.5, pz, ry);
      for (const o of [-h, 0, h]) add(new THREE.BoxGeometry(0.08, 1.0, 0.08), M.log, px + (ry ? 0 : o), deck + 0.5, pz + (ry ? o : 0));
      sb(size, 1.0, 0.1, px, deck + 0.5, pz, ry);
    });
    // braces (or posts): what's shot out to bring it down
    if (tree) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const a = new THREE.Vector3(sx * 0.25, deck - 2.2, sz * 0.25), b = new THREE.Vector3(sx * (h - 0.3), deck - 0.2, sz * (h - 0.3)), mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b);
      const m = add(new THREE.BoxGeometry(0.13, len, 0.13), M.log, 0, 0, 0); m.position.copy(mid); m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
      const gg = new THREE.BoxGeometry(0.2, len, 0.2); gg.applyMatrix4(_m.compose(_v.copy(mid).add(_w.set(x, 0, z)), m.quaternion, _s.set(1, 1, 1))); cl.push(gg);
    } else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { add(new THREE.BoxGeometry(0.16, deck, 0.16), M.log, sx * (h - 0.1), deck / 2, sz * (h - 0.1)); sb(0.2, deck, 0.2, sx * (h - 0.1), deck / 2, sz * (h - 0.1)); }
    pl.coll = solidMesh(cl, 'forest_platform');
    platforms.push(pl);
    const range = solids.ranges.get(pl.coll);
    const it = { kind: 'platform', pos: new THREE.Vector3(x, deck - 1.5, z), r: size * 0.6, h: 2.5, hp: tree ? 420 : 320, faces: range ? [range] : [], platform: pl, onItem: tree ? treeItem(x, z) : null };
    it.max = it.hp; breakables.push(it); pl.item = it;
    return pl;
  }
  // a climbing cable up to a deck: its foot dist m out from the deck's edge, on the side `dir` points from (to the deck)
  function climb(pl, dir) {
    const edge = 0.5, foot = new THREE.Vector3(pl.x - dir.x * (pl.size / 2 + edge), 0, pl.z - dir.z * (pl.size / 2 + edge)); foot.y = gy(foot.x, foot.z);
    const a = { foot, top: pl.deck + 1.6, dir: dir.clone(), edge, deck: pl.deck, exit: 0.7 };
    ascents.push(a); pl.asc.push(a);
    // a rope ladder hanging beside it (drawn)
    const lx = foot.x + dir.z * 0.55, lz = foot.z - dir.x * 0.55, ry = Math.atan2(dir.x, dir.z);
    for (const s of [-1, 1]) part(cylY(0.025, 0.025, pl.deck, 5), M.rope, lx + Math.cos(ry) * s * 0.22, gy(lx, lz) + pl.deck / 2, lz - Math.sin(ry) * s * 0.22);
    for (let k = 1; k < pl.deck / 0.35; k++) part(new THREE.BoxGeometry(0.48, 0.04, 0.06), M.plank, lx, gy(lx, lz) + k * 0.35, lz, ry);
  }
  // a rope bridge between two decks
  function bridge(p1, p2) {
    const A = new THREE.Vector3(p1.x, p1.deck, p1.z), B = new THREE.Vector3(p2.x, p2.deck, p2.z), dir = B.clone().sub(A).setY(0).normalize();
    A.addScaledVector(dir, p1.size / 2 - 0.05); B.addScaledVector(dir, -(p2.size / 2 - 0.05));
    const len = Math.hypot(B.x - A.x, B.z - A.z), ry = Math.atan2(-dir.z, dir.x), side = new THREE.Vector3(-dir.z, 0, dir.x), sag = 0.35;
    const at = (t) => A.clone().lerp(B, t).add(_v.set(0, -sag * 4 * t * (1 - t), 0));
    const g = new THREE.Group(); root.add(g); const cl = [];
    const n = Math.max(6, Math.round(len / 0.32));
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, a = at(t0), b = at(t1), mid = a.clone().add(b).multiplyScalar(0.5), pitch = Math.atan2(b.y - a.y, len / n);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len / n - 0.05, 0.06, 1.1), M.plank); m.position.copy(mid).setY(mid.y - 0.03); m.rotation.set(0, ry, pitch, 'YXZ'); m.castShadow = !lite; g.add(m);
      const cg = new THREE.BoxGeometry(len / n + 0.02, 0.1, 1.15); m.updateMatrix(); cg.applyMatrix4(m.matrix); cl.push(cg);
    }
    for (const s of [-1, 1]) for (const lift of [0.5, 1.0]) {
      const pts = Array.from({ length: 13 }, (_, i) => at(i / 12).addScaledVector(side, s * 0.6).add(_v.set(0, lift - 0.1 * Math.sin(Math.PI * i / 12), 0)));
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.025, 4), M.rope); g.add(m);
    }
    const br = { g, coll: solidMesh(cl, 'forest_bridge'), A: A.clone(), B: B.clone(), down: 0, from: null };
    p1.bridges.push(br); p2.bridges.push(br);
    return br;
  }
  const D = WOODS.decks.map((d) => { const t = treeItem(d.x, d.z); return t ? { ...d, x: t.pos.x, z: t.pos.z } : d; });
  const pA = platform(D[0].x, D[0].z, D[0].y, { rails: [0, 0, 0, 0] }), pB = platform(D[1].x, D[1].z, D[1].y, { rails: [1, 1, 0, 1] }), pC = platform(D[2].x, D[2].z, D[2].y, { rails: [0, 1, 1, 1] });
  climb(pA, new THREE.Vector3(1, 0, 0));
  bridge(pA, pB); bridge(pA, pC);
  // the zip-line: from pA's deck down to a post at the town's edge
  {
    const end = new THREE.Vector3(WOODS.zipTo[0], 0, WOODS.zipTo[1]); end.y = gy(end.x, end.z);
    const dir = end.clone().sub(_v.set(pA.x, end.y, pA.z)).setY(0).normalize();
    const board = new THREE.Vector3(pA.x + dir.x * 1.2, pA.deck, pA.z + dir.z * 1.2);
    const from = board.clone().setY(pA.deck + 2.05), to = end.clone().setY(end.y + 2.05 + 0.5), length = from.distanceTo(to);
    const zip = { from, to, dir, length, board, point(s, out = new THREE.Vector3()) { return out.lerpVectors(from, to, s).setY(from.y + (to.y - from.y) * s - 0.8 * Math.sin(Math.PI * s)); } };
    ziplines.push(zip); pA.zips.push(zip);
    const pts = Array.from({ length: 17 }, (_, i) => zip.point(i / 16).add(_v.set(0, 0.06, 0)));
    pts.unshift(new THREE.Vector3(pA.x, pA.deck + 2.4, pA.z));
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.02, 4), M.iron); cable.name = 'forest_zip'; root.add(cable); pA.cable = cable;
    part(cylY(0.12, 0.14, to.y - end.y + 0.6, 7), M.log, end.x - dir.x * 0.4, end.y + (to.y - end.y + 0.6) / 2, end.z - dir.z * 0.4);
    solidBox(0.28, to.y - end.y + 0.6, 0.28, end.x - dir.x * 0.4, end.y + (to.y - end.y + 0.6) / 2, end.z - dir.z * 0.4);
    part(new THREE.BoxGeometry(0.6, 0.6, 0.25), std(0xd04a2a), end.x - dir.x * 0.2, end.y + 1.6, end.z - dir.z * 0.2, Math.atan2(dir.x, dir.z)); // (a padded bumper)
  }
  // the hunting stand: a deck on posts, cloth round three sides, a little roof; a cable up
  const HS = WOODS.stand, pS = platform(HS.x, HS.z, gy(HS.x, HS.z) + HS.deck, { size: 1.8, tree: false, rails: [0, 1, 1, 1] });
  for (const [px, pz, ry] of [[0, 0.9, 0], [-0.9, 0, Math.PI / 2], [0.9, 0, Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.85), std(0x6b7240, 1, { side: THREE.DoubleSide })); m.position.set(px, pS.deck + 0.5, pz); m.rotation.y = ry; pS.g.add(m); }
  { const m = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 2.1), M.roof); m.position.set(0, pS.deck + 2.1, 0); m.rotation.x = 0.12; pS.g.add(m); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 0.06), M.log); p.position.set(sx * 0.85, pS.deck + 1.05, sz * 0.85); pS.g.add(p); } }
  climb(pS, new THREE.Vector3(0, 0, 1));

  // ======== 10. traps ========
  const trapG = new THREE.Group(); root.add(trapG);
  const traps = new Map(); let myTraps = 0, carry = { wire: 2, net: 2 };
  function makeTrap(id, kind, x, z, yaw, own = false) {
    if (traps.has(id)) return;
    const g = new THREE.Group(), y = gy(x, z); g.position.set(x, y, z); g.rotation.y = yaw; trapG.add(g);
    const tr = { id, kind, x, z, yaw, g, live: true, t: 0, own, swing: 0 };
    if (kind === 'wire') {
      for (const s of [-1, 1]) { g.add(Object.assign(new THREE.Mesh(cylY(0.03, 0.03, 0.5, 5).translate(s * 1.5, 0.25, 0), M.dark))); }
      g.add(new THREE.Mesh(cylAlong(0.006, 3.0, 3).translate(0, 0.22, 0), std(0xdedede, 0.4)));
      for (const s of [-0.5, 0.4]) g.add(new THREE.Mesh(cylY(0.05, 0.05, 0.11, 8).translate(s, 0.12, 0), std(0xb8bcc0, 0.3, { metalness: 0.6 })));
      tr.r = 1.6; tr.line = true;
    } else if (kind === 'net') {
      const net = new THREE.Mesh(new THREE.CircleGeometry(1.0, 10).rotateX(-Math.PI / 2), std(0x7a6a48, 1, { wireframe: true })); net.position.y = 0.03; g.add(net);
      for (let k = 0; k < 6; k++) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.1).translate(Math.cos(k) * 0.6, 0.04, Math.sin(k) * 0.6), M.moss)); // (leaves over it)
      tr.net = net; tr.r = 0.9;
    } else {
      // the swinging log: hung on ropes from a bough above, pulled back and tied; let go by a tripwire
      const pivot = new THREE.Group(); pivot.position.set(0, 7.2, 0); g.add(pivot);
      pivot.add(new THREE.Mesh(cylY(0.015, 0.015, 6.0, 4).translate(-0.4, -3, 0), M.rope)); pivot.add(new THREE.Mesh(cylY(0.015, 0.015, 6.0, 4).translate(0.4, -3, 0), M.rope));
      pivot.add(new THREE.Mesh(cylAlong(0.3, 1.6, 9).translate(0, -6.2, 0), M.log));
      pivot.rotation.x = -1.15; tr.pivot = pivot;
      g.add(new THREE.Mesh(cylAlong(0.18, 7, 7).translate(0, 7.3, 0).rotateY(Math.PI / 2), M.log)); // (the bough)
      for (const s of [-1, 1]) g.add(new THREE.Mesh(cylY(0.03, 0.03, 0.5, 5).translate(s * 1.5, 0.25, 0.5), M.dark));
      g.add(new THREE.Mesh(cylAlong(0.006, 3.0, 3).translate(0, 0.22, 0.5), std(0xdedede, 0.4)));
      tr.r = 1.6; tr.line = true;
    }
    traps.set(id, tr);
    return tr;
  }
  WOODS.traps.forEach(([kind, x, z, yaw], i) => makeTrap('w' + i, kind, x, z, yaw));

  flush(root, 'forest_life_parts');
  const staticColl = solidMesh(coll, 'forest_life_solid');

  // ======== 5. wildlife ========
  const trees = forest.spots.filter((q) => !q.young).map((q) => ({ x: q.x * K, z: q.z * K, h: q.h }));
  // birds: little shapes whose wings beat in the shader (iFly: 0 perched, 1 flying)
  const nb = LIFE.birds[quality] ?? 12;
  const birdGeo = (() => {
    const v = [0, 0, 0.12, 0.03, 0.02, -0.1, -0.03, 0.02, -0.1, /* body */ 0, 0.03, 0.03, 0.2, 0.02, -0.04, 0, 0.02, -0.06, /* wing r */ 0, 0.03, 0.03, -0.2, 0.02, -0.04, 0, 0.02, -0.06];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  })();
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2622, side: THREE.DoubleSide });
  const birdT = { value: 0 };
  birdMat.onBeforeCompile = (sh) => { sh.uniforms.uBT = birdT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBT; attribute float iFly;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += abs(position.x) * 1.6 * sin(uBT * 22.0 + float(gl_InstanceID) * 1.7) * iFly;'); };
  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, nb); birdMesh.frustumCulled = false; birdMesh.userData.ghost = true; birdMesh.userData.noToon = true; birdMesh.name = 'forest_birds';
  const iFly = new Float32Array(nb); birdGeo.setAttribute('iFly', new THREE.InstancedBufferAttribute(iFly, 1));
  root.add(birdMesh);
  const perch = (b) => { const t = trees[Math.floor(rnd() * trees.length)]; b.tree = t; b.home.set(t.x + (rnd() - 0.5) * 2.4, gy(t.x, t.z) + t.h * (0.5 + rnd() * 0.25), t.z + (rnd() - 0.5) * 2.4); };
  const birds = Array.from({ length: nb }, () => { const b = { p: new THREE.Vector3(), home: new THREE.Vector3(), v: new THREE.Vector3(), fly: 0, t: 0, yaw: rnd() * 6 }; perch(b); b.p.copy(b.home); return b; });
  // deer: built of boxes; graze, look up, bolt
  const deerMat = std(0x8a5b34), deerBelly = std(0xd9c3a0);
  const deerGeo = mergeGeometries([
    new THREE.BoxGeometry(0.42, 0.42, 1.1).translate(0, 1.0, 0), new THREE.BoxGeometry(0.2, 0.55, 0.22).translate(0, 1.35, 0.5).rotateX(0), new THREE.BoxGeometry(0.2, 0.2, 0.38).translate(0, 1.62, 0.7),
    ...[[-0.15, 0.4], [0.15, 0.4], [-0.15, -0.4], [0.15, -0.4]].map(([x, z]) => new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(x, 0.4, z)),
    new THREE.BoxGeometry(0.06, 0.18, 0.04).translate(-0.08, 1.78, 0.58), new THREE.BoxGeometry(0.06, 0.18, 0.04).translate(0.08, 1.78, 0.58),
  ].map((g) => g.toNonIndexed()));
  const deer = [[-20, 40], [8, 60], [42, 68]].map(([x, z]) => [x, spreadZ(z)]).map(([x, z]) => { const m = new THREE.Mesh(deerGeo, deerMat); m.castShadow = !lite; m.position.set(x, gy(x, z), z); m.name = 'forest_deer'; root.add(m); const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05).translate(0, 1.1, -0.57), deerBelly); m.add(tail); return { m, home: new THREE.Vector2(x, z), run: 0, way: new THREE.Vector2(), t: rnd() * 5, gaze: 0, yaw: rnd() * 6, ph: 0 }; });
  // squirrels: run to the nearest trunk and up it
  const sqGeo = mergeGeometries([new THREE.BoxGeometry(0.1, 0.1, 0.22).translate(0, 0.07, 0), new THREE.BoxGeometry(0.08, 0.2, 0.08).translate(0, 0.17, -0.14)].map((g) => g.toNonIndexed()));
  const squirrels = [[-12, 48], [20, 58], [38, 40], [-30, 70], [5, 45]].map(([x, z]) => [x, spreadZ(z)]).map(([x, z]) => { const m = new THREE.Mesh(sqGeo, std(0xa0522d)); m.position.set(x, gy(x, z), z); root.add(m); return { m, home: new THREE.Vector3(x, gy(x, z), z), state: 'ground', t: 0, tree: null, up: 0 }; });
  // points: smoke (and mist), glows (flames, embers, fireflies)
  const smoke = puffs(lite ? 90 : 180), glows = puffs(lite ? 140 : 300, { add: true, soft: 1.2 });
  root.add(smoke.pts, glows.pts);
  const flies = Array.from({ length: lite ? 30 : 70 }, () => { const t = trees[Math.floor(rnd() * trees.length)]; return new THREE.Vector3(t.x + (rnd() - 0.5) * 10, 0.5 + rnd() * 1.5, t.z + (rnd() - 0.5) * 10); });

  // ======== 1. weather: rain streaks round the camera, puddles, mist ========
  const nr = LIFE.rain[quality] ?? 400;
  const rainPos = new Float32Array(nr * 6), rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
  const rainDrops = Array.from({ length: nr }, () => new THREE.Vector3((rnd() - 0.5) * 30, rnd() * 14, (rnd() - 0.5) * 30));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xbfd2dc, transparent: true, opacity: 0, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat); rainLines.frustumCulled = false; rainLines.userData.ghost = true; rainLines.visible = false; rainLines.name = 'forest_rain'; root.add(rainLines);
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x3a4a50, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0, depthWrite: false });
  const puddles = [];
  for (let i = 0, tries = 0; i < 16 && tries < 400; tries++) {
    const t = trees[Math.floor(rnd() * trees.length)], x = t.x + (rnd() - 0.5) * 12, z = t.z + (rnd() - 0.5) * 12;
    if (!forest.surfaceAt(_v.set(x, gy(x, z), z)) || inWater(_v) >= 0 || Math.hypot(x - C.x, z - C.z) < 5) continue;
    const r = 0.6 + rnd() * 0.9, m = new THREE.Mesh(new THREE.CircleGeometry(1, 14).scale(r * (1 + rnd() * 0.6), r, 1).rotateX(-Math.PI / 2), puddleMat);
    m.position.set(x, gy(x, z) + 0.025, z); m.rotation.y = rnd() * 3; m.userData.ghost = true; m.renderOrder = 1; root.add(m); puddles.push({ x, z, r }); i++;
  }
  // the mist: a few soft sheets low over the floor (mostly after the rain)
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uT: water.uniforms.uT, uK: { value: 0 }, uCam: { value: new THREE.Vector3() } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; uniform float uK; uniform vec3 uCam; varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float m = n(vW.xz * 0.08 + uT * 0.02) * 0.6 + n(vW.xz * 0.21 - uT * 0.03) * 0.4; float d = distance(vW, uCam); float a = uK * smoothstep(0.35, 0.8, m) * smoothstep(1.5, 8.0, d) * (1.0 - smoothstep(40.0, 70.0, d)); gl_FragColor = vec4(vec3(0.86, 0.9, 0.9), a * 0.5); }`,
  });
  const mist = [];
  for (const y of lite ? [0.9] : [0.5, 1.3, 2.2]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(120, 90 + SPREAD.city).rotateX(-Math.PI / 2), mistMat); m.position.set(0, y, 36 + SPREAD.city / 2); m.userData.ghost = true; m.userData.noToon = true; m.renderOrder = 7; m.visible = false; root.add(m); mist.push(m); }

  // ======== 9. the lens flare (a few soft rings along the line to the sun, when it's in view between the trunks) ========
  const flare = document.createElement('div');
  flare.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity 0.25s';
  const rings = [[0, 140, 'rgba(255,240,200,0.55)'], [0.35, 40, 'rgba(255,200,140,0.35)'], [0.6, 70, 'rgba(180,230,255,0.22)'], [0.9, 26, 'rgba(255,220,160,0.4)'], [1.3, 110, 'rgba(255,190,150,0.14)']].map(([k, s, c]) => { const d = document.createElement('i'); d.style.cssText = `position:absolute;left:0;top:0;width:${s}px;height:${s}px;margin:${-s / 2}px 0 0 ${-s / 2}px;border-radius:50%;background:radial-gradient(circle, ${c} 0%, rgba(0,0,0,0) 70%)`; flare.appendChild(d); return { d, k }; });
  (canvas?.parentNode ?? document.body).appendChild(flare);

  // ======== 8. fire ========
  const FC = LIFE.fire.cell, GX0 = -60, GZ0 = -8, GW = Math.ceil(120 / FC), GH = Math.ceil((90 + SPREAD.city) / FC);
  const burnable = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const x = GX0 + (i + 0.5) * FC, z = GZ0 + (j + 0.5) * FC; _v.set(x, gy(x, z), z); burnable[j * GW + i] = forest.surfaceAt(_v) && inWater(_v) < 0 && Math.hypot(x - F.x, z - F.z) > 2 ? 1 : 0; }
  const burning = new Map(), scorched = new Set(); // (cell -> { t, rng })
  const scorchMat = new THREE.MeshBasicMaterial({ color: 0x1a1512, transparent: true, opacity: 0.7, depthWrite: false });
  const scorchMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(FC * 0.75, 9).rotateX(-Math.PI / 2), scorchMat, GW * GH > 600 ? 600 : GW * GH);
  scorchMesh.count = 0; scorchMesh.frustumCulled = false; scorchMesh.userData.ghost = true; scorchMesh.userData.noToon = true; scorchMesh.renderOrder = 1; root.add(scorchMesh);
  const cellOf = (x, z) => { const i = Math.floor((x - GX0) / FC), j = Math.floor((z - GZ0) / FC); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; };
  const cellX = (c) => GX0 + ((c % GW) + 0.5) * FC, cellZ = (c) => GZ0 + (Math.floor(c / GW) + 0.5) * FC;
  function ignite(c, seed, fire = { left: LIFE.fire.size }) {
    if (c < 0 || !burnable[c] || burning.has(c) || scorched.has(c) || burning.size >= LIFE.fire.max || fire.left <= 0) return false;
    fire.left--;
    burning.set(c, { t: 0, tick: 0, rng: seeded(1 + (seed >>> 0) % 2147483646), fire });
    return true;
  }

  // ======== the campfire, lit or out ========
  let campLit = false, stoveGlow = null;
  root.traverse((o) => { if (o.isMesh && o.material === M.glow) stoveGlow = o; });

  // ======== ferns: bent by whoever walks through ========
  const fern = forest.ferns, fernCell = 2, fernGrid = new Map(), bent = new Map();
  if (fern) fern.at.forEach(([x, z], i) => { const k = `${Math.floor(x / fernCell)},${Math.floor(z / fernCell)}`; if (!fernGrid.has(k)) fernGrid.set(k, []); fernGrid.get(k).push(i); });
  const fernsNear = (x, z, r, fn) => { if (!fern) return; const i0 = Math.floor((x - r) / fernCell), i1 = Math.floor((x + r) / fernCell), j0 = Math.floor((z - r) / fernCell), j1 = Math.floor((z + r) / fernCell); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const f of fernGrid.get(`${i},${j}`) ?? []) { const a = fern.at[f], d = Math.hypot(a[0] - x, a[1] - z); if (d < r) fn(f, d, a); } };
  const bend = (f, k, dx, dz, shake = 0) => { let b = bent.get(f); if (!b) { b = { k: 0, to: 0, dx: 1, dz: 0, sh: 0, t: rnd() * 6 }; bent.set(f, b); } if (k > b.to) { b.to = k; const l = Math.hypot(dx, dz) || 1; b.dx = dx / l; b.dz = dz / l; } b.sh = Math.max(b.sh, shake); };
  let culler = null;
  const setFern = (f, m) => { if (culler?.moveCopy(fern.mesh, f, m)) return; fern.mesh.setMatrixAt(f, _m2.fromArray(m ?? fern.mats, m ? 0 : f * 16)); fern.mesh.instanceMatrix.needsUpdate = true; };
  const _fa = new Float32Array(16);

  // ======== the use prompt (and the trap button on a phone) ========
  const useEl = document.createElement('button');
  useEl.type = 'button'; useEl.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:30;display:none;padding:8px 14px;border-radius:18px;border:2px solid rgba(255,255,255,0.7);background:rgba(16,22,12,0.72);color:#fff;font:600 14px system-ui,sans-serif;letter-spacing:0.02em;touch-action:none';
  useEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); api.use(); });
  (canvas?.parentNode ?? document.body).appendChild(useEl);
  const trapEl = document.createElement('button');
  trapEl.type = 'button'; trapEl.style.cssText = 'position:fixed;right:18%;bottom:40%;z-index:30;display:none;width:54px;height:54px;border-radius:50%;border:2px solid rgba(255,255,255,0.7);background:rgba(16,22,12,0.6);color:#fff;font:700 11px system-ui,sans-serif;touch-action:none';
  trapEl.textContent = 'TRAP';
  trapEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); api.setTrap(); });
  (canvas?.parentNode ?? document.body).appendChild(trapEl);
  const toast = (t) => { useEl.textContent = t; useEl.style.display = 'block'; toastT = 1.6; };
  let toastT = 0, useWhat = null, hero = null, heroCtl = null, online = false;
  const opened = new Set(); // (what's been opened this round: 'lunch', 'cellar', 'dig', 'chest', 'raft')

  // ---- state each frame ----
  let time = 0, rainK = 0, wet = 0, mistK = 0, thunderT = 20 + rnd() * 30, creakT = 6, peckT = 10, sunDim = null, netT = 0, logged = null;
  let sunBase = null;
  const held = new Map(); // bots held in nets: enemy -> s left

  function open(what, at, list) {
    if (opened.has(what)) return false;
    opened.add(what);
    if (online) send?.({ t: 'fl', k: 'open', o: what }); else if (list) give(list);
    say('magIn', at, 0.7, { rate: 0.6 });
    return true;
  }
  function openShow(what) {
    if (what === 'cellar') { cellarDoor.userData.to = -1.9; const r = solids.ranges.get(cellarColl); if (r) solids.hide(r[0], r[1]); }
    if (what === 'lunch') lunchLid.userData.to = -1.7;
    if (what === 'dig') { buried.visible = true; buried.userData.up = 1; }
    if (what === 'chest') chestLid.userData.to = -1.6;
    if (what === 'raft') raftSt.open = true;
  }
  // the cabin's chest on the loft
  const chest = new THREE.Group(); chest.position.set(C.x - 1.5, c0 + 1.9, C.z + 1.3); root.add(chest);
  chest.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 0.5).translate(0, 0.225, 0), M.plank));
  const chestLid = new THREE.Group(); chestLid.position.set(0, 0.45, 0.25); chest.add(chestLid);
  chestLid.add(new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.52).translate(0, 0.05, -0.26), M.dark));
  for (const s of [-0.3, 0.3]) chest.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.47, 0.52).translate(s, 0.225, 0), M.iron));

  // What's in reach to use (and its label).
  function reach(p) {
    const near = (x, z, r, y = null) => Math.hypot(p.x - x, p.z - z) < r && (y === null || Math.abs(p.y - y) < 1.2);
    if (near(F.x, F.z, 2.4)) return { label: campLit ? 'Put out the fire' : 'Light the fire', go: () => setCamp(!campLit, true) };
    if (!opened.has('chest') && near(chest.position.x, chest.position.z, 1.4, chest.position.y)) return { label: 'Open the chest', go: () => open('chest', chest.position, [[pick(COMMON), C.x - 0.6, C.z + 1.3, c0 + 1.9], [pick(COMMON), C.x + 0.2, C.z + 1.3, c0 + 1.9]]) && openShow('chest') };
    if (!opened.has('cellar') && near(CE.x, CE.z - 1.6, 1.5)) return { label: 'Open the cellar door', go: () => { open('cellar', cellarDoor.position, [[pick(COMMON), CE.x - 0.5, CE.z + 0.4], [pick(COMMON), CE.x + 0.5, CE.z + 0.4]]); openShow('cellar'); } };
    if (!opened.has('dig') && near(dig.x, dig.z, 1.4)) return { label: 'Dig here', go: () => { open('dig', buried.position, [[pick(RARE), dig.x + 0.9, dig.z], [pick(COMMON), dig.x - 0.9, dig.z]]); openShow('dig'); say('scrabble', buried.position, 0.6); } };
    if (!opened.has('lunch') && near(L.x, L.z, 3.6)) { const fx = L.x - Math.sin(0.35) * 2.6, fz = L.z - Math.cos(0.35) * 2.6; return { label: 'Open the lunchbox', go: () => { open('lunch', lunch.position, [[pick(RARE), fx - 0.8, fz], [pick(RARE), fx + 0.8, fz], ['bandages', fx, fz - 0.8]]); openShow('lunch'); } }; }
    if (!online && !raftSt.open && near(raft.position.x, raft.position.z, 1.6)) return { label: 'Open the crate', go: () => { open('raft', raft.position, [[pick(COMMON), P.x + P.r + 1.2, P.z], [pick(COMMON), P.x + P.r + 1.2, P.z + 1]]); openShow('raft'); } };
    for (const tr of traps.values()) if (tr.live && tr.kind !== 'log' && near(tr.x, tr.z, 1.5)) return { label: `Take up the ${tr.kind === 'net' ? 'net' : 'tripwire'}`, go: () => takeTrap(tr, true) };
    return null;
  }
  function setCamp(v, mine) {
    if (v === campLit) return;
    campLit = v;
    say(v ? 'ignite' : 'splash', _v.set(F.x, f0 + 0.3, F.z), 0.7);
    if (mine && online) send?.({ t: 'fl', k: 'camp', v: v ? 1 : 0 });
  }
  function takeTrap(tr, mine) {
    if (!tr.live) return;
    tr.live = false; trapG.remove(tr.g); traps.delete(tr.id);
    if (mine) { carry[tr.kind === 'net' ? 'net' : 'wire'] = Math.min(4, carry[tr.kind === 'net' ? 'net' : 'wire'] + 1); toast(`Took up the ${tr.kind === 'net' ? 'net' : 'tripwire'}`); if (online) send?.({ t: 'fl', k: 'take', id: tr.id }); }
  }
  // A trap set off: by `who` (a position), mine: it was the hero (or a bot here) that set it off.
  function spring(tr, who, mine, cb) {
    if (!tr.live) return;
    tr.live = false; tr.t = 0;
    const at = _w.set(tr.x, gy(tr.x, tr.z) + 0.3, tr.z).clone();
    if (tr.kind === 'wire') { say('tincan', at, 0.9); tr.g.children.forEach((c, i) => { if (i >= 3) c.userData.fly = new THREE.Vector3((Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2); }); }
    if (tr.kind === 'net') { say('netSnap', at, 0.9); tr.lift = 1; }
    if (tr.kind === 'log') { say('logSwing', at, 1); tr.swing = 1; }
    cb?.alert?.(at, tr.kind === 'wire' ? 30 : 18); // (bots come looking)
    if (mine && online) send?.({ t: 'fl', k: 'spring', id: tr.id });
    setTimeout(() => { if (!traps.get(tr.id)?.live) { trapG.remove(tr.g); traps.delete(tr.id); } }, tr.kind === 'log' ? 6000 : 3500);
    return at;
  }

  const api = {
    root, breakables, ascents, ziplines,
    get rain() { return rainK; }, get wet() { return wet; }, get fireN() { return burning.size; }, get campLit() { return campLit; },
    traps, opened, platforms,
    // The platforms' own break (world/forestBreak.js kinds): shaken; down (falling about a foot, the bridges hanging down).
    kinds: {
      platform: {
        hit(it, amount) { const pl = it.platform; pl.shake = Math.min(1, (pl.shake ?? 0) + amount / 150); },
        break(it, from) { const pl = it.platform; downPlatform(pl, from, false); },
        settle(it) { downPlatform(it.platform, null, true); },
        attach() {}, update() {}, reset() {},
      },
    },
    setCuller(c) { culler = c; },

    update(dt, o) {
      time += dt; water.uniforms.uT.value = time; birdT.value = time;
      hero = o.hero; heroCtl = o.ctl; online = !!o.online;
      const cam = o.camera, here = o.presence ?? 0;
      // ---- weather ----
      rainK = rainAt(Date.now());
      wet += ((rainK > 0.05 ? 1 : 0) - wet) * Math.min(1, dt / (rainK > 0.05 ? 25 : 60));
      mistK += (Math.max(rainK * 0.6, wet * 0.9 * (1 - rainK)) - mistK) * Math.min(1, dt / 8);
      forest.setWet?.(wet);
      puddleMat.opacity = 0.75 * Math.min(1, wet * 1.4);
      water.uniforms.uRain.value = rainK;
      const showRain = rainK > 0.02 && here > 0.05 && cam;
      rainLines.visible = !!showRain;
      if (showRain) {
        rainMat.opacity = 0.45 * rainK * Math.min(1, here * 2);
        const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
        for (let i = 0; i < nr; i++) {
          const d = rainDrops[i]; d.y -= dt * 18; d.x += dt * 1.2;
          if (d.y < -2) { d.y += 16; d.x = (Math.random() - 0.5) * 30; d.z = (Math.random() - 0.5) * 30; }
          const x = cx + d.x, y = cy + d.y - 4, z = cz + d.z;
          rainPos[i * 6] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z; rainPos[i * 6 + 3] = x - 0.06; rainPos[i * 6 + 4] = y + 0.55; rainPos[i * 6 + 5] = z;
        }
        rainGeo.attributes.position.needsUpdate = true;
      }
      for (const m of mist) m.visible = mistK > 0.03 && here > 0.02;
      mistMat.uniforms.uK.value = mistK * Math.min(1, here * 2); if (cam) mistMat.uniforms.uCam.value.copy(cam.position);
      { const L = sun(); if (L) { sunBase ??= L.intensity; const k = 1 - 0.45 * rainK * Math.min(1, here * 1.5); if (Math.abs(k - (sunDim ?? 1)) > 0.002) { L.intensity = sunBase * k; sunDim = k; } } }
      if (rainK > 0.5 && here > 0.2 && (thunderT -= dt) <= 0) { thunderT = 25 + Math.random() * 40; say('thunder', null, 0.5 * rainK, { raw: true }); }
      // ---- the fire spreading, burning out, put out by rain ----
      let fireNear = 0;
      for (const [c, b] of burning) {
        b.t += dt; b.tick += dt;
        const x = cellX(c), z = cellZ(c), y = gy(x, z);
        if (b.tick >= 1) { b.tick -= 1; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (b.rng() < LIFE.fire.spread * (1 - wet) && b.t < LIFE.fire.burn * 0.8) { const i = (c % GW) + di, j = Math.floor(c / GW) + dj; if (i >= 0 && j >= 0 && i < GW && j < GH) ignite(j * GW + i, b.rng() * 2147483646, b.fire); } }
        if (b.t >= LIFE.fire.burn || rainK > 0.4) { burning.delete(c); if (!scorched.has(c) && scorchMesh.count < scorchMesh.instanceMatrix.count) { scorched.add(c); scorchMesh.setMatrixAt(scorchMesh.count++, _m.compose(_v.set(x + (b.rng() - 0.5), y + 0.02, z + (b.rng() - 0.5)), _q.setFromAxisAngle(UP, b.rng() * 6), _s.set(1, 1, 1))); scorchMesh.instanceMatrix.needsUpdate = true; } continue; }
        const life = Math.sin(Math.PI * Math.min(1, b.t / LIFE.fire.burn));
        if (Math.random() < dt * 12 * life) glows.add(_v.set(x + (Math.random() - 0.5) * FC, y + 0.2, z + (Math.random() - 0.5) * FC), _w.set(0, 1.5 + Math.random(), 0), Math.random() < 0.5 ? 0xff7a1a : 0xffc040, 0.9 + Math.random() * 0.8, 0.6 + Math.random() * 0.4, { a: 0.9, grow: 0.4 });
        if (Math.random() < dt * 3 * life) smoke.add(_v.set(x, y + 1, z), _w.set(0.4, 1.6, 0.2), 0x3a3634, 1.4, 4 + Math.random() * 2, { a: 0.45, grow: 3 });
        if (hero) fireNear = Math.max(fireNear, Math.max(0, 1 - Math.hypot(hero.x - x, hero.z - z) / 14));
        if (hero && Math.hypot(hero.x - x, hero.z - z) < FC * 0.7 && hero.y < y + 1.5) o.hurt?.(LIFE.fire.hurt * dt);
        for (const e of o.bots ?? []) if (!e.dead && Math.hypot(e.root.position.x - x, e.root.position.z - z) < FC * 0.7) e.damage(LIFE.fire.hurt * dt * 0.7);
      }
      // ---- the campfire ----
      if (campLit) {
        if (rainK > 0.7 && Math.random() < dt * 0.05) setCamp(false, true); // (a downpour can put it out)
        if (Math.random() < dt * 18) glows.add(_v.set(F.x + (Math.random() - 0.5) * 0.4, f0 + 0.25, F.z + (Math.random() - 0.5) * 0.4), _w.set((Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.7, (Math.random() - 0.5) * 0.3), Math.random() < 0.6 ? 0xff8a20 : 0xffd060, 0.5 + Math.random() * 0.5, 0.55, { a: 1, grow: 0.3 });
        if (Math.random() < dt * 2.5) glows.add(_v.set(F.x, f0 + 0.6, F.z), _w.set((Math.random() - 0.5), 2.5 + Math.random() * 1.5, (Math.random() - 0.5)), 0xffb040, 0.06, 2, { a: 1 }); // (sparks)
        if (Math.random() < dt * 5) smoke.add(_v.set(F.x, f0 + 1.2, F.z), _w.set(0.35 + Math.sin(time * 0.2) * 0.2, 1.5, 0.15), 0x9a9690, 0.9, lite ? 7 : 11, { a: 0.4, grow: 5, drag: 0.02 }); // (the column, seen from far off)
        if (hero) fireNear = Math.max(fireNear, Math.max(0, 1 - Math.hypot(hero.x - F.x, hero.z - F.z) / 10) * 0.7);
      }
      if (stoveGlow) stoveGlow.visible = campLit;
      // ---- wildlife ----
      const movers = o.movers ?? [];
      for (let i = 0; i < nb; i++) {
        const b = birds[i];
        if (b.fly > 0) {
          b.fly -= dt; b.v.y -= dt * 0.6; b.p.addScaledVector(b.v, dt);
          if (b.fly <= 0) { perch(b); b.p.copy(b.home).add(_v.set(0, 18, 0)); b.fly = -3; }
        } else if (b.fly < 0) { b.fly = Math.min(0, b.fly + dt); b.p.lerp(b.home, Math.min(1, dt * 1.2)); } // (settling again, somewhere else)
        else if (Math.random() < dt * 0.3) b.yaw += (Math.random() - 0.5);
        const flying = b.fly !== 0;
        iFly[i] = flying ? 1 : Math.random() < 0.01 ? 0.3 : 0;
        const yaw = flying ? Math.atan2(b.v.x, b.v.z) : b.yaw;
        birdMesh.setMatrixAt(i, _m.compose(b.p, _q.setFromAxisAngle(UP, yaw), _s.set(1.6, 1.6, 1.6)));
        // sprinting under them sends them up
        if (!flying) for (const mv of movers) if (mv.sprint && Math.hypot(mv.p.x - b.tree.x, mv.p.z - b.tree.z) < 7) { api.noise(mv.p, 9); break; }
      }
      birdMesh.instanceMatrix.needsUpdate = true; birdGeo.attributes.iFly.needsUpdate = true;
      for (const d of deer) {
        d.t += dt;
        const p = d.m.position;
        let threat = null, td = 1e9;
        for (const mv of movers) { const dd = Math.hypot(mv.p.x - p.x, mv.p.z - p.z); if (dd < (mv.sprint ? 18 : mv.crouch ? 6 : 11) && dd < td) { td = dd; threat = mv.p; } }
        if (threat && d.run <= 0) { d.run = 3.5; d.way.set(p.x - threat.x, p.z - threat.z).normalize(); }
        if (d.run > 0) {
          d.run -= dt; d.ph += dt * 11;
          const nx = p.x + d.way.x * 9 * dt, nz = p.z + d.way.y * 9 * dt;
          if (!forest.surfaceAt(_v.set(nx, gy(nx, nz), nz)) || trees.some((t) => Math.hypot(t.x - nx, t.z - nz) < 1.1)) d.way.rotateAround({ x: 0, y: 0 }, 1.2); else { p.x = nx; p.z = nz; }
          p.y = gy(p.x, p.z) + Math.abs(Math.sin(d.ph)) * 0.35; d.yaw = Math.atan2(d.way.x, d.way.y);
          if (d.run <= 0) d.home.set(p.x, p.z);
        } else {
          p.y = gy(p.x, p.z);
          if (d.t > 4) { d.t = 0; d.gaze = Math.random() < 0.4 ? 1 : 0; if (Math.random() < 0.5) d.yaw += (Math.random() - 0.5) * 1.5; }
          if (!d.gaze) { const nx = p.x + Math.sin(d.yaw) * 0.25 * dt, nz = p.z + Math.cos(d.yaw) * 0.25 * dt; if (forest.surfaceAt(_v.set(nx, gy(nx, nz), nz)) && Math.hypot(nx - d.home.x, nz - d.home.y) < 6) { p.x = nx; p.z = nz; } else d.yaw += 2; }
        }
        d.m.rotation.set(d.run > 0 ? -0.15 * Math.sin(d.ph) : d.gaze ? -0.05 : 0.25, d.yaw, 0, 'YXZ');
      }
      for (const s of squirrels) {
        const p = s.m.position;
        if (s.state === 'ground') {
          const scare = movers.some((mv) => Math.hypot(mv.p.x - p.x, mv.p.z - p.z) < 6);
          if (scare) { let bt = null, bd = 1e9; for (const t of trees) { const dd = Math.hypot(t.x - p.x, t.z - p.z); if (dd < bd) { bd = dd; bt = t; } } s.tree = bt; s.state = 'run'; }
          else if (Math.random() < dt * 0.5) { s.m.rotation.y += (Math.random() - 0.5) * 2; }
        } else if (s.state === 'run') {
          const dx = s.tree.x - p.x, dz = s.tree.z - p.z, dd = Math.hypot(dx, dz);
          if (dd < 0.55) { s.state = 'up'; s.up = 0; } else { p.x += dx / dd * 7 * dt; p.z += dz / dd * 7 * dt; p.y = gy(p.x, p.z); s.m.rotation.set(0, Math.atan2(dx, dz), 0); }
        } else if (s.state === 'up') {
          s.up = Math.min(5, s.up + dt * 3); const a = s.up * 1.6;
          p.set(s.tree.x + Math.cos(a) * 0.5, gy(s.tree.x, s.tree.z) + s.up, s.tree.z + Math.sin(a) * 0.5); s.m.rotation.set(-Math.PI / 2, -a, 0);
          if (s.up >= 5) { s.state = 'wait'; s.t = 8 + Math.random() * 6; }
        } else if (s.state === 'wait' && (s.t -= dt) <= 0) { s.state = 'ground'; p.copy(s.home); s.m.rotation.set(0, 0, 0); }
      }
      // fireflies in the mist (and the dusk under the cloud)
      const fk = mistK * (1 - rainK);
      if (fk > 0.1 && here > 0.05) for (let i = 0; i < flies.length; i++) if (Math.random() < dt * 1.5 * fk) { const q = flies[i]; glows.add(_v.set(q.x + Math.sin(time + i) * 2, gy(q.x, q.z) + q.y + Math.sin(time * 0.7 + i) * 0.4, q.z + Math.cos(time * 0.8 + i) * 2), _w.set(Math.sin(i) * 0.3, 0.1, Math.cos(i) * 0.3), 0xd8ff70, 0.12, 2.2, { a: fk }); }
      smoke.update(dt); glows.update(dt);
      smoke.pts.material.uniforms.uScale.value = glows.pts.material.uniforms.uScale.value = (o.viewH ?? 720) * 0.6;
      // ---- ferns: bent by who's in them ----
      if (fern) {
        for (const mv of movers) fernsNear(mv.p.x, mv.p.z, 1.1, (f, d, a) => bend(f, (1 - d / 1.1) * (mv.moving ? 1 : 0.6), a[0] - mv.p.x, a[1] - mv.p.z));
        for (const [f, b] of bent) {
          b.k += (b.to - b.k) * Math.min(1, dt * (b.to > b.k ? 12 : 3)); b.to = 0; b.sh = Math.max(0, b.sh - dt * 1.5); b.t += dt;
          const ang = b.k * 0.6 + b.sh * 0.25 * Math.sin(b.t * 22);
          if (ang < 0.004 && b.sh <= 0) { setFern(f, null); bent.delete(f); continue; }
          const a = fern.at[f];
          _m2.fromArray(fern.mats, f * 16);
          _m.makeTranslation(a[0], 0, a[1]).multiply(_m.clone().makeRotationAxis(_v.set(b.dz, 0, -b.dx), ang)).multiply(_m.clone().makeTranslation(-a[0], 0, -a[1])).multiply(_m2);
          _m.toArray(_fa); setFern(f, _fa);
        }
      }
      // ---- platforms shaking, falling; bridges hanging down ----
      for (const pl of platforms) {
        if (!pl.broken && pl.shake > 0) { pl.shake = Math.max(0, pl.shake - dt * 2); pl.g.rotation.z = 0.02 * pl.shake * Math.sin(time * 30); }
        if (pl.broken && pl.t < 1) {
          pl.t = Math.min(1, pl.t + dt * 0.9); pl.v += dt * 9.8;
          const drop = Math.min(pl.deck - 0.3, 0.5 * 9.8 * (pl.t / 0.9) ** 2 * 0.9);
          pl.g.position.y = -drop; pl.g.rotation.set(pl.tip.z * 0.9 * pl.t, 0, -pl.tip.x * 0.9 * pl.t);
          if (pl.t >= 1) { say('treeCrack', _v.set(pl.x, 0.5, pl.z), 0.8); smoke.add(_v.set(pl.x, 0.6, pl.z), _w.set(0, 0.5, 0), 0x8a7a62, 2.5, 2, { a: 0.5, grow: 2 }); }
        }
      }
      for (const pl of platforms) for (const br of pl.bridges) if (br.from && br.down < 1) { br.down = Math.min(1, br.down + dt * 1.5); const pv = br.from; br.g.position.set(0, 0, 0); br.g.rotation.set(0, 0, 0); br.g.updateMatrix(); br.g.matrix.makeTranslation(pv.x, pv.y, pv.z).multiply(_m.makeRotationAxis(br.axis, br.dirS * br.down * 1.45)).multiply(_m2.makeTranslation(-pv.x, -pv.y, -pv.z)); br.g.matrixAutoUpdate = false; }
      // ---- doors, lids, the buried crate, the raft ----
      for (const g of [cellarDoor, lunchLid, chestLid]) if (g.userData.to !== undefined) { const ax = g === cellarDoor ? 'y' : 'x'; g.rotation[ax] += (g.userData.to - g.rotation[ax]) * Math.min(1, dt * 3); }
      if (buried.userData.up) buried.position.y = Math.min(gy(dig.x, dig.z) - 0.05, buried.position.y + dt * 0.6);
      if (buried.visible && buried.position.y > gy(dig.x, dig.z) - 0.1) buriedLid.rotation.x += (-1.6 - buriedLid.rotation.x) * Math.min(1, dt * 3);
      raftSt.a += dt * 0.12;
      raft.position.set(P.x + Math.cos(raftSt.a) * P.r * 0.55, p0 + 0.03 * Math.sin(time * 1.7), P.z + Math.sin(raftSt.a) * P.r * 0.55); raft.rotation.set(0.05 * Math.sin(time * 1.3), raftSt.a * 1.4, 0.05 * Math.sin(time * 1.1));
      raft.visible = !online && !raftSt.open;
      // ---- traps: what walks into them ----
      for (const tr of traps.values()) {
        if (!tr.live) {
          tr.t += dt;
          if (tr.kind === 'wire') tr.g.children.forEach((c) => { if (c.userData.fly) { c.userData.fly.y -= dt * 9.8; c.position.addScaledVector(c.userData.fly, dt); if (c.position.y < 0) { c.position.y = 0; c.userData.fly.set(0, 0, 0); } } });
          if (tr.kind === 'net' && tr.net) { tr.net.position.y = Math.min(1.1, tr.t * 4) * (tr.t < LIFE.net ? 1 : Math.max(0, 1 - (tr.t - LIFE.net) * 2)); tr.net.scale.setScalar(tr.t < LIFE.net ? 0.6 : 0.6 + (tr.t - LIFE.net)); tr.net.rotation.x = tr.t < LIFE.net ? -0.3 : 0; }
          if (tr.kind === 'log' && tr.pivot) { tr.swing += dt; tr.pivot.rotation.x = -1.15 * Math.cos(Math.min(tr.swing * 1.8, 40)) * Math.exp(-tr.swing * 0.35); }
          continue;
        }
        const hit = (p) => { if (p.y > gy(tr.x, tr.z) + 0.8) return false; const dx = p.x - tr.x, dz = p.z - tr.z; if (tr.line) { const c = Math.cos(tr.yaw), s = Math.sin(tr.yaw); const along = dx * c - dz * s, across = dx * s + dz * c; return Math.abs(along) < 1.5 && Math.abs(across - (tr.kind === 'log' ? 0.5 : 0)) < 0.25; } return Math.hypot(dx, dz) < tr.r; };
        if (hero && !o.heroAir && hit(hero)) {
          spring(tr, hero, true, o);
          if (tr.kind === 'net') { netT = LIFE.net; toast('Caught in a net!'); }
          if (tr.kind === 'log') { logged = 0.5; }
          continue;
        }
        for (const e of o.bots ?? []) if (!e.dead && hit(e.root.position)) { spring(tr, e.root.position, true, o); if (tr.kind === 'net') held.set(e, LIFE.net); if (tr.kind === 'log') setTimeout(() => { if (!e.dead) { e.damage(LIFE.logHit, _v.set(tr.x, 2, tr.z).clone()); e.ctl.knockDown?.(Math.sin(tr.yaw) * 6, Math.cos(tr.yaw) * 6); } }, 500); break; }
      }
      if (logged !== null && (logged -= dt) <= 0) { logged = null; if (heroCtl && !heroCtl.dead) { heroCtl.knockDown?.(-Math.sin(heroCtl.facing ?? 0) * 6, -Math.cos(heroCtl.facing ?? 0) * 6); o.hurt?.(LIFE.logHit, 'trap'); } }
      netT = Math.max(0, netT - dt);
      for (const [e, t] of held) { if (t - dt <= 0 || e.dead) { held.delete(e); e.ctl.terrainSpeed = e._oldTS ?? null; delete e._oldTS; } else { held.set(e, t - dt); if (e._oldTS === undefined) { e._oldTS = e.ctl.terrainSpeed; e.ctl.terrainSpeed = () => 0; } } }
      // ---- sound: the forest's loops; creaks, a woodpecker; the shot echo ----
      const wN = hero ? Math.max(0, 1 - streamDH(hero) / 16) : 0;
      forestAmbience?.({ rain: rainK * here, wind: here * (0.5 + 0.5 * rainK), water: wN * here, fire: fireNear });
      setForestTone?.(here);
      if (here > 0.3 && (creakT -= dt) <= 0) { creakT = 7 + Math.random() * 12; const t = trees[Math.floor(Math.random() * trees.length)]; say('trunkCreak', _v.set(t.x, 6, t.z), 0.35 * (0.6 + 0.4 * rainK), { rate: 0.85 + Math.random() * 0.3 }); }
      if (here > 0.3 && rainK < 0.2 && (peckT -= dt) <= 0) { peckT = 12 + Math.random() * 20; const t = trees[Math.floor(Math.random() * trees.length)]; say('woodpecker', _v.set(t.x, t.h * 0.5, t.z), 0.35, { rate: 0.9 + Math.random() * 0.2 }); }
      // ---- the lens flare toward the sun ----
      flareUpdate(o);
      // ---- what's in reach; the trap button ----
      if (toastT > 0) { toastT -= dt; if (toastT <= 0 && !useWhat) useEl.style.display = 'none'; }
      useWhat = hero && !o.heroAir && o.inPlay ? reach(hero) : null;
      if (useWhat) { const t = (isTouch ? '' : `${useKey}  `) + useWhat.label; if (useEl.textContent !== t) useEl.textContent = t; useEl.style.display = 'block'; } else if (toastT <= 0) useEl.style.display = 'none';
      trapEl.style.display = isTouch && o.inPlay && here > 0.4 && carry.wire + carry.net > 0 ? 'block' : 'none';
    },
    // Use (F, or the button): the nearest thing in reach.
    use() { if (!useWhat) return false; const u = useWhat; useWhat = null; u.go(); return true; },
    // Sets a trap at the hero's feet (a tripwire, or a net: whichever is carried, the tripwire first; kind to choose).
    setTrap(kind = null) {
      if (!hero || !heroCtl || heroCtl.dead || (forest.presence?.(hero) ?? 0) < 0.2) return false;
      const k = kind ?? (carry.wire > 0 ? 'wire' : carry.net > 0 ? 'net' : null);
      if (!k || carry[k] <= 0) { toast('No traps left'); return false; }
      carry[k]--;
      const yaw = (heroCtl.facing ?? 0) + Math.PI / 2, x = hero.x + Math.sin(heroCtl.facing ?? 0) * 1.6, z = hero.z + Math.cos(heroCtl.facing ?? 0) * 1.6, n = myTraps++;
      if (online) send?.({ t: 'fl', k: 'set', kind: k, x, z, yaw, n });
      else makeTrap(`me-${n}`, k, x, z, yaw, true);
      toast(k === 'net' ? 'Net set' : 'Tripwire set');
      say('magIn', _v.set(x, gy(x, z), z), 0.5, { rate: 0.7 });
      return true;
    },
    // A shot from `from` to `to` (where it stopped): the ferns along it shake; the birds near its line go up.
    shot(from, to) {
      if (!from || !to) return;
      const len = from.distanceTo(to), n = Math.min(40, Math.ceil(len / 1.5));
      for (let k = 0; k <= n; k++) { _v.lerpVectors(from, to, k / n); if (_v.y > gy(_v.x, _v.z) + 1.8) continue; fernsNear(_v.x, _v.z, 0.7, (f, d, a) => bend(f, 0, a[0] - _v.x, a[1] - _v.z, 1)); }
      api.noise(from, 28);
    },
    // A loud noise at `at` (a shot, a blast): the birds within r m fly up from their trees (a flap of wings), the deer bolt.
    noise(at, r = 25) {
      if (!at) return;
      let flushed = 0, where = null;
      for (const b of birds) if (b.fly === 0 && Math.hypot(b.p.x - at.x, b.p.z - at.z) < r) { b.fly = 4 + Math.random() * 2; const away = _v.set(b.p.x - at.x, 0, b.p.z - at.z).normalize(); b.v.set(away.x * 7 + (Math.random() - 0.5) * 3, 5 + Math.random() * 3, away.z * 7 + (Math.random() - 0.5) * 3); flushed++; where = b.p; }
      if (flushed) say('flap', where, Math.min(0.8, 0.3 + flushed * 0.1), { rate: 0.9 + Math.random() * 0.2 });
      for (const d of deer) if (d.run <= 0 && Math.hypot(d.m.position.x - at.x, d.m.position.z - at.z) < r * 1.2) { d.run = 3.5; d.way.set(d.m.position.x - at.x, d.m.position.z - at.z).normalize(); }
    },
    // A blast at `at`: on dry forest floor, it catches fire (the same everywhere: seeded from its place).
    blast(at) {
      api.noise(at, 40);
      fernsNear(at.x, at.z, 5, (f, d, a) => bend(f, 1 - d / 5, a[0] - at.x, a[1] - at.z, 1));
      if (wet > 0.3 || rainK > 0.1) return;
      const c = cellOf(at.x, at.z);
      if (c >= 0 && at.y < gy(at.x, at.z) + 2 && ignite(c, Math.abs(Math.round(at.x * 13) * 7919 + Math.round(at.z * 13) * 104729) + 1)) say('ignite', at, 0.9);
    },
    // How fast on foot here (the stream, the pond, held in a net).
    speedAt(p) { if (netT > 0) return 0; const w = inWater(p); return w < 0 ? 1 : w > 0.5 ? LIFE.deep : LIFE.wade; },
    stepKind(p) { if (inWater(p) >= 0) return 'water'; if (wet > 0.35) for (const q of puddles) if (Math.hypot(p.x - q.x, p.z - q.z) < q.r) return 'water'; return null; },
    // How hidden here (1: inside the hollow stump).
    hideAt(p) { return Math.hypot(p.x - S.x, p.z - S.z) < 0.9 && p.y < s0 + 1 ? 1 : 0; },
    inWater,
    // Online: someone else's campfire, trap, chest.
    net(m) {
      if (m.k === 'camp') setCamp(!!m.v, false);
      else if (m.k === 'open') { opened.add(m.o); openShow(m.o); }
      else if (m.k === 'set') makeTrap(m.id, m.kind, m.x, m.z, m.yaw, false);
      else if (m.k === 'spring') { const tr = traps.get(m.id); if (tr?.live) spring(tr, null, false, null); }
      else if (m.k === 'take') { const tr = traps.get(m.id); if (tr) takeTrap(tr, false); }
    },
    netState(s) {
      if (!s) return;
      setCamp(!!s.camp, false);
      for (const o2 of s.open ?? []) { if (o2[0] === 't' && traps.has(o2.slice(1))) { const tr = traps.get(o2.slice(1)); tr.live = false; trapG.remove(tr.g); traps.delete(tr.id); } else { opened.add(o2); openShow(o2); } }
      for (const t of s.traps ?? []) makeTrap(t.id, t.kind, t.x, t.z, t.yaw, false);
    },
    // A new round: everything as it was.
    reset() {
      setCamp(false, false); burning.clear(); scorched.clear(); scorchMesh.count = 0; smoke.clear(); glows.clear(); netT = 0; logged = null;
      for (const [e] of held) { e.ctl.terrainSpeed = e._oldTS ?? null; delete e._oldTS; } held.clear();
      opened.clear(); raftSt.open = false; carry = { wire: 2, net: 2 }; myTraps = 0;
      cellarDoor.rotation.y = 0; delete cellarDoor.userData.to; lunchLid.rotation.x = 0; delete lunchLid.userData.to; chestLid.rotation.x = 0; delete chestLid.userData.to;
      buried.visible = false; buried.userData.up = 0; buried.position.y = gy(dig.x, dig.z) - 0.55; buriedLid.rotation.x = 0;
      for (const tr of [...traps.values()]) { trapG.remove(tr.g); traps.delete(tr.id); }
      WOODS.traps.forEach(([kind, x, z, yaw], i) => makeTrap('w' + i, kind, x, z, yaw));
      for (const pl of platforms) {
        pl.broken = false; pl.t = 0; pl.v = 0; pl.shake = 0; pl.g.position.set(pl.x, 0, pl.z); pl.g.rotation.set(0, 0, 0);
        for (const a of pl.asc) onAscent?.(a, true);
        for (const z of pl.zips) if (!zipsLive.includes(z)) zipsLive.push(z);
        if (pl.cable) pl.cable.visible = true;
        for (const br of pl.bridges) { br.from = null; br.down = 0; br.g.matrixAutoUpdate = true; br.g.position.set(0, 0, 0); br.g.rotation.set(0, 0, 0); br.g.updateMatrix(); }
      }
      for (const b of birds) { b.fly = 0; perch(b); b.p.copy(b.home); }
      for (const [f] of bent) setFern(f, null); bent.clear();
    },
    // (main.js: the arrays the controller reads, so a fallen platform's cable and zip-line go with it)
    link(zipLive, onAsc) { zipsLive = zipLive; onAscent = onAsc; },
    dispose() { useEl.remove(); trapEl.remove(); flare.remove(); },
  };
  let zipsLive = [], onAscent = null;
  const streamDH = (p) => Math.min(streamD(p.x, p.z), Math.max(0, Math.hypot(p.x - P.x, p.z - P.z) - P.r));

  // A platform down: it drops and tips (away from `from`), its solid faces gone (forestBreak hid them), its bridges
  // hang down from their other ends, its climbing cable and zip-line taken away.
  function downPlatform(pl, from, instant) {
    if (pl.broken) return;
    pl.broken = true; pl.t = instant ? 1 : 0; pl.v = 0;
    pl.tip.set(pl.x - (from?.x ?? pl.x - 1), 0, pl.z - (from?.z ?? pl.z)).normalize();
    if (instant) { pl.g.position.y = -(pl.deck - 0.3); pl.g.rotation.set(pl.tip.z * 0.9, 0, -pl.tip.x * 0.9); }
    for (const br of pl.bridges) {
      const r = solids.ranges.get(br.coll); if (r) solids.hide(r[0], r[1]);
      if (br.from) { br.g.visible = false; continue; } // (both ends gone)
      const atA = Math.hypot(br.A.x - pl.x, br.A.z - pl.z) < Math.hypot(br.B.x - pl.x, br.B.z - pl.z);
      br.from = (atA ? br.B : br.A).clone(); const d = (atA ? br.A : br.B).clone().sub(br.from).setY(0).normalize();
      br.axis = new THREE.Vector3(-d.z, 0, d.x); br.dirS = 1; br.down = instant ? 1 : 0;
    }
    for (const a of pl.asc) onAscent?.(a, false);
    for (const z of pl.zips) { const i = zipsLive.indexOf(z); if (i >= 0) zipsLive.splice(i, 1); }
    if (pl.cable) pl.cable.visible = false;
    if (!instant) say('treeCrack', _v.set(pl.x, pl.deck, pl.z), 0.9);
  }

  const _sun = new THREE.Vector3(), _ndc = new THREE.Vector3();
  function flareUpdate(o) {
    const cam = o.camera, here = o.presence ?? 0;
    const L = sun();
    if (!cam || !L || here < 0.2 || rainK > 0.3 || !o.inPlay) { flare.style.opacity = '0'; return; }
    _sun.copy(L.position).sub(L.target?.position ?? _w.set(0, 0, 0)).normalize();
    _ndc.copy(cam.position).addScaledVector(_sun, 100).project(cam);
    const facing = cam.getWorldDirection(_v).dot(_sun);
    if (facing < 0.5 || Math.abs(_ndc.x) > 1.1 || Math.abs(_ndc.y) > 1.1) { flare.style.opacity = '0'; return; }
    // (seen between the trunks? a ray toward the sun, through the crowns' solids)
    const blocked = solids.ray ? solids.ray(cam.position, _sun, 60, 'shot') : null;
    const w = innerWidth, h = innerHeight, sx = (_ndc.x * 0.5 + 0.5) * w, sy = (-_ndc.y * 0.5 + 0.5) * h, cx = w / 2, cy = h / 2;
    for (const r of rings) r.d.style.transform = `translate(${sx + (cx - sx) * r.k * 2}px, ${sy + (cy - sy) * r.k * 2}px)`;
    flare.style.opacity = blocked ? '0' : String(Math.min(1, (facing - 0.5) * 3) * 0.9);
  }

  return api;
}
