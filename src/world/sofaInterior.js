// Inside the left sofa (its hollow base, tools/pack-room.mjs SOFL; game metres from room metres by K): dressed as
// the real inside of a sofa at a soldier's size, lived in and alive.
// - The structure: a wooden frame of posts and rails with staples and screws, jute webbing straps and zig-zag steel
//   springs under the ceiling, hessian lining on the walls (room light bleeding through its weave, torn in places)
//   and open-cell foam.
// - Light from outside in: shafts down through the seams between the seat cushions and in through the shooting
//   slits, warm pools on the floor, dust drifting in them; a phone dropped face up (its screen lighting the floor,
//   going dim and waking with a buzz) and an LED strip someone stuck under the back rail.
// - Lost things at that size, as cover and landmarks: a TV remote, D batteries and a lipstick standing, a lighter,
//   a pen, a sock (solid); coins, popcorn, a hair tie, a receipt, toy bricks, a bottle cap, dice that get kicked
//   about (world/kickables.js, kept inside); a key, a paperclip, an earring, crumbs.
// - Ways round: a walkway along the back rail 2.6 m up, poker-chip stacks for stairs at each end; a foam block
//   joined to it with a tunnel through it and a tear in its top to drop through.
// - Wear: torn lining hanging, stains, a mouse's nest of shredded tissue, a web in a corner with its spider (it
//   runs off when someone comes near or shoots), a stained old sock.
// - Reactions (update, shot, blast): springs twang and wobble when hit, stuffing and fibres drift down, the webbing
//   sags and dust falls under anyone walking on the seat above (the camera shaking a little), a blast shakes it
//   all; inside, the world's sound is thick and close with the room going on faintly outside (fx/audio.js), the
//   picture warmer with a soft vignette, springs creak as you jump and land, fabric rustles along the walls, and
//   the footsteps sound of what is underfoot (stepKind).
// Solid parts are hidden boxes added to the world's solids (so the multiplayer server's map has them:
// tools/export-map.cjs); the rest is only seen.
//   buildSofaInterior({ scene, solids, K, lite }) -> { group, coll, boxes, inside(p), stepKind(p), update(dt, o),
//     shot(p, dir, kind), blast(p), reset() }
//   update o: { camera, hero (its position), heroGrounded, people: [positions], effects, shake(k) }
import * as THREE from 'three';
import { KICK } from './kickables.js';
import { play, setEnclosed, sofaAmbience } from '../fx/audio.js';

// The hollow (room metres, as SOFL): its walls, ceiling, the stair up through the seat, doors, slits and seams.
const R = { x0: -2.30, x1: -1.47, z0: -0.774, z1: 1.715, ceil: 0.235, seat: 0.428 };
const STAIR = { x0: -1.62, z0: 1.0, z1: 1.62 }, HOLE = { z0: 1.19, z1: 1.62 };
const SLITS = [[-0.42, -0.30], [0.10, 0.22]], SEAMS = [0.053, 0.887];
export const SOFA_IN = {
  walk: { y: 2.6, w: 1.2, z0: -7.4, z1: 30 }, // the walkway (game m: its top, width, from the back wall; its ends)
  chip: { r: 0.48, step: 0.24, run: 0.6 }, // the poker-chip stairs: a stack's radius, each step up, each step along
  shake: 0.05, dip: 0.32, // the camera's shake under footsteps above; how far the ceiling dips under someone
};

function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

export function buildSofaInterior({ scene, solids, K, lite = false, canvas = null }) {
  const X0 = R.x0 * K, X1 = R.x1 * K, Z0 = R.z0 * K, Z1 = R.z1 * K, CEIL = R.ceil * K, SEAT = R.seat * K;
  const rnd = seeded(4127), rand = (a, b) => a + (b - a) * rnd();
  const group = new THREE.Group(); group.name = 'sofa_interior';
  const coll = new THREE.Group(); coll.name = 'sofa_interior_solid';
  const HIDE = new THREE.MeshBasicMaterial({ visible: false });
  const boxes = [], tops = [], kicks = [], movers = []; // (solid boxes; what's underfoot on them; kickable things)
  const BOUNDS = [X0 + 0.4, Z0 + 0.4, X1 - 0.4, Z1 - 0.4];
  scene.add(group);

  // ---- materials ----
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });
  const woodTex = canvasTex(256, 64, (x, w, h) => {
    x.fillStyle = '#9a6a3e'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(${60 + rnd() * 40},${35 + rnd() * 20},15,${0.25 + rnd() * 0.3})`; x.lineWidth = 1 + rnd() * 2; x.beginPath(); const y = rnd() * h; x.moveTo(0, y); for (let k = 0; k <= 8; k++) x.lineTo(k * w / 8, y + Math.sin(k * 1.3 + i) * 3); x.stroke(); }
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(70,40,18,0.5)'; x.beginPath(); x.ellipse(rnd() * w, rnd() * h, 6, 3, 0, 0, Math.PI * 2); x.fill(); }
  }, [1, 1]);
  const M = {
    wood: std({ map: woodTex, color: 0xffffff, roughness: 0.85 }),
    woodDark: std({ map: woodTex, color: 0x8a7a6a, roughness: 0.9 }),
    steel: std({ color: 0x8b9197, metalness: 0.85, roughness: 0.35 }),
    zinc: std({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.3 }),
  };
  const hessTex = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#7d6440'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 4) { x.fillStyle = `rgba(${150 + rnd() * 30},${118 + rnd() * 25},${74 + rnd() * 20},0.9)`; x.fillRect(i, 0, 3, h); }
    for (let j = 0; j < h; j += 4) for (let i = 0; i < w; i += 8) { x.fillStyle = `rgba(${135 + rnd() * 30},${105 + rnd() * 20},${65},0.85)`; x.fillRect(i + ((j / 4) % 2) * 4, j, 4, 3); }
  }, [6, 3]);
  const bleedTex = canvasTex(128, 128, (x, w, h) => { // (light through the weave's gaps: the emissive)
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    for (let j = 3; j < h; j += 4) for (let i = 3; i < w; i += 4) { const a = 0.25 + rnd() * 0.75; x.fillStyle = `rgba(255,${200 + rnd() * 40},${130 + rnd() * 40},${a})`; x.fillRect(i, j, 1, 1); }
  }, [6, 3]);
  const tornAlpha = (seed) => canvasTex(128, 128, (x, w, h) => { // (a ragged tear in a panel)
    const r2 = seeded(seed); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#000'; x.beginPath();
    const cx = w * (0.3 + r2() * 0.4), cy = h * (0.35 + r2() * 0.3);
    for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, rr = 22 + r2() * 20 * (k % 2 ? 1 : 0.5); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.4); }
    x.fill();
  });
  M.hess = std({ map: hessTex, emissiveMap: bleedTex, emissive: new THREE.Color(0xffa060), emissiveIntensity: 0.22, roughness: 1, side: THREE.DoubleSide });
  const foamTex = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#f0e2b4'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const r = 0.5 + rnd() * 1.4; x.fillStyle = `rgba(170,140,80,${0.18 + rnd() * 0.25})`; x.beginPath(); x.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2); x.fill(); }
    for (let i = 0; i < 300; i++) { x.fillStyle = 'rgba(255,245,200,0.5)'; x.fillRect(rnd() * w, rnd() * h, 1, 1); }
  }, [2, 2]);
  M.foam = std({ map: foamTex, bumpMap: foamTex, bumpScale: 0.4, roughness: 1 }); foamTex.repeat.set(4, 4);
  M.foamIn = std({ map: foamTex, color: 0xb59a5c, roughness: 1 });
  const webTex = canvasTex(64, 256, (x, w, h) => { // (jute webbing: a herringbone weave with two red threads)
    x.fillStyle = '#b89a62'; x.fillRect(0, 0, w, h);
    for (let j = 0; j < h; j += 6) for (let i = 0; i < w; i += 6) { x.strokeStyle = 'rgba(110,85,45,0.5)'; x.beginPath(); x.moveTo(i, j); x.lineTo(i + 3, j + 5); x.lineTo(i + 6, j); x.stroke(); }
    x.fillStyle = '#a5352c'; x.fillRect(10, 0, 3, h); x.fillRect(w - 13, 0, 3, h);
  }, [1, 6]);
  M.web = std({ map: webTex, side: THREE.DoubleSide, roughness: 1 });

  // ---- helpers ----
  const add = (geo, mat, x, y, z, ry = 0, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = !lite; m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const solid = (cx, y0, cz, w, h, d, ry = 0, kind = null) => { // (a hidden box: what stops you)
    const m = new THREE.Mesh(box(w, h, d), HIDE); m.position.set(cx, y0 + h / 2, cz); m.rotation.y = ry; coll.add(m);
    m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); boxes.push(b); if (kind) tops.push({ b, kind }); return m;
  };
  const near = (x, z, r, list) => list.some(([a, b, c, d]) => x + r > a && x - r < c && z + r > b && z - r < d);
  // kept clear: the stair up and its foot, the doors and their ways in, the loot boxes, the slits' firing spots
  const CLEAR = [[STAIR.x0 * K - 0.6, 20, X1, Z1], [-52, Z0, -46, Z0 + 5], [-49.6, Z1 - 5, -43.8, Z1], [-55.6, -16.4, -52.4, -14], [-55.6, 14, -52.4, 16.4],
    [X1 - 2.2, SLITS[0][0] * K - 0.4, X1, SLITS[0][1] * K + 0.4], [X1 - 2.2, SLITS[1][0] * K - 0.4, X1, SLITS[1][1] * K + 0.4]];

  // ======== 1. The structure ========
  // Posts against the long walls (none in the stair's run or at the slits), rails top and bottom, glue blocks.
  const postZ = []; for (let z = Z0 + 3; z < Z1 - 2.5; z += 7.5) postZ.push(z);
  const postGeo = box(0.4, CEIL, 0.4);
  for (const z of postZ) {
    add(postGeo, M.wood, X0 + 0.2, CEIL / 2, z); solid(X0 + 0.2, 0, z, 0.4, CEIL, 0.4, 0, 'wood');
    if (!near(X1 - 0.2, z, 0.5, CLEAR)) { add(postGeo, M.wood, X1 - 0.2, CEIL / 2, z); solid(X1 - 0.2, 0, z, 0.4, CEIL, 0.4, 0, 'wood'); }
  }
  const len = Z1 - Z0;
  add(box(0.32, 0.36, len), M.woodDark, X0 + 0.16, CEIL - 0.18, (Z0 + Z1) / 2);
  add(box(0.32, 0.36, len), M.woodDark, X1 - 0.16, CEIL - 0.18, (Z0 + Z1) / 2);
  add(box(0.3, 0.34, len - 0.4), M.wood, X0 + 0.15, 0.17, (Z0 + Z1) / 2); solid(X0 + 0.15, 0, (Z0 + Z1) / 2, 0.3, 0.34, len - 0.4, 0, 'wood');
  { const zA = Z0 + 0.2, zB = STAIR.z0 * K - 0.8; add(box(0.3, 0.34, zB - zA), M.wood, X1 - 0.15, 0.17, (zA + zB) / 2); solid(X1 - 0.15, 0, (zA + zB) / 2, 0.3, 0.34, zB - zA, 0, 'wood'); }
  const glue = new THREE.BufferGeometry(); { const v = [0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.3, 0.5, 0, 0.3, 0, 0.5, 0.3]; glue.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); glue.setIndex([0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2]); glue.computeVertexNormals(); }
  for (const z of postZ) { const g = add(glue, M.woodDark, X0 + 0.4, CEIL - 0.36, z - 0.15); g.rotation.set(Math.PI, 0, 0); g.position.y = CEIL - 0.36; }
  // staples (where the lining is fixed) and screw heads
  { const st = new THREE.Group(), sg = box(0.16, 0.03, 0.03), leg = box(0.03, 0.03, 0.05);
    const staple = (x, y, z, ry) => { const s = new THREE.Group(); s.position.set(x, y, z); s.rotation.y = ry; [[0, 0, 0, sg], [-0.065, 0, -0.025, leg], [0.065, 0, -0.025, leg]].forEach(([a, b, c, g]) => { const m = new THREE.Mesh(g, M.zinc); m.position.set(a, b, c); s.add(m); }); st.add(s); };
    for (const z of postZ) for (let k = 0; k < 5; k++) { staple(X0 + 0.41, 0.6 + k * 1.1 + rand(-0.1, 0.1), z + rand(-0.12, 0.12), Math.PI / 2); if (!near(X1 - 0.2, z, 0.5, CLEAR)) staple(X1 - 0.41, 0.6 + k * 1.1, z + rand(-0.12, 0.12), -Math.PI / 2); }
    const screw = new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10).rotateZ(Math.PI / 2), slot = box(0.035, 0.1, 0.02);
    for (let z = Z0 + 1.5; z < Z1 - 1; z += 3.8) for (const [x, sx] of [[X0 + 0.32, 1], [X1 - 0.32, -1]]) { const m = new THREE.Mesh(screw, M.steel); m.position.set(x + sx * 0.01, CEIL - 0.18, z); st.add(m); const s2 = new THREE.Mesh(slot, M.woodDark); s2.position.set(x + sx * 0.025, CEIL - 0.18, z); s2.rotation.x = 0.7; st.add(s2); }
    group.add(st); }

  // Webbing: straps across under the ceiling (sagging; each its own mesh, so it can dip under weight) and three along.
  const straps = []; let dents = [];
  const strapGeo = (L, along) => { const g = new THREE.PlaneGeometry(along ? 0.55 : L, along ? L : 0.55, along ? 1 : 40, along ? 60 : 1); g.rotateX(-Math.PI / 2); return g; };
  const holeZ0 = HOLE.z0 * K - 0.6, holeZ1 = HOLE.z1 * K + 0.6, holeX0 = STAIR.x0 * K - 0.5;
  for (let z = Z0 + 2.2; z < Z1 - 1.5; z += 4.1) {
    const xa = X0 + 0.35, xb = z > holeZ0 && z < holeZ1 ? holeX0 : X1 - 0.35, L = xb - xa;
    const g = strapGeo(L, false), m = add(g, M.web, (xa + xb) / 2, CEIL - 0.42, z); m.castShadow = false;
    straps.push({ m, along: false, base: g.attributes.position.array.slice(), sag: 0.2 + rand(0, 0.15), c: (xa + xb) / 2, L });
  }
  for (const x of [X0 + 5, (X0 + X1) / 2, X1 - 5]) {
    const g = strapGeo(len - 0.8, true), m = add(g, M.web, x, CEIL - 0.47, (Z0 + Z1) / 2); m.castShadow = false;
    straps.push({ m, along: true, base: g.attributes.position.array.slice(), sag: 0.3, c: (Z0 + Z1) / 2, L: len - 0.8 });
  }
  // Zig-zag (sinuous) springs across, between the straps: tubes; each wobbles on its own (hit, a blast, weight).
  const springs = [];
  { const pts = []; const L0 = X1 - X0 - 0.8; for (let i = 0; i <= 56; i++) { const t = i / 56; pts.push(new THREE.Vector3(-L0 / 2 + t * L0, -Math.sin(Math.PI * t) * 0.18, (i % 2 ? 1 : -1) * 0.32)); }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), full = new THREE.TubeGeometry(curve, 280, 0.045, 5, false);
    const short = (() => { const L1 = holeX0 - X0 - 0.4, p2 = []; for (let i = 0; i <= 40; i++) { const t = i / 40; p2.push(new THREE.Vector3(-L1 / 2 + t * L1, -Math.sin(Math.PI * t) * 0.14, (i % 2 ? 1 : -1) * 0.32)); } return { g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p2, false, 'catmullrom', 0.2), 200, 0.045, 5, false), L: L1 }; })();
    for (let z = Z0 + 4.25; z < Z1 - 2; z += 4.1) {
      const cut = z > holeZ0 && z < holeZ1, cx = cut ? X0 + 0.4 + short.L / 2 : (X0 + X1) / 2;
      const m = add(cut ? short.g : full, M.steel, cx, CEIL - 0.62, z); m.castShadow = false;
      springs.push({ m, y0: CEIL - 0.62, z, x0: cx - (cut ? short.L : L0) / 2, x1: cx + (cut ? short.L : L0) / 2, t: 9, a: 0 });
      for (const ex of [m.position.x - (cut ? short.L : L0) / 2, m.position.x + (cut ? short.L : L0) / 2]) add(box(0.18, 0.12, 0.5), M.zinc, ex, CEIL - 0.5, z); // (the clips into the rails)
    }
  }

  // Hessian lining on the walls between the frame (behind the posts), cut round the slits, the doors and the stair;
  // a few panels torn open.
  const lining = (x, z0, z1, side) => {
    if (z1 - z0 < 0.6) return;
    const g = new THREE.PlaneGeometry(z1 - z0, CEIL - 0.75), torn = rnd() < 0.22;
    const mat = torn ? M.hess.clone() : M.hess; if (torn) { mat.alphaMap = tornAlpha(Math.floor(rnd() * 1e6)); mat.alphaTest = 0.5; }
    const m = add(g, mat, x, 0.35 + (CEIL - 0.75) / 2, (z0 + z1) / 2, side * Math.PI / 2); m.castShadow = false;
  };
  const cuts = (z0, z1, holes) => { let a = z0; const out = []; for (const [h0, h1] of holes.sort((p, q) => p[0] - q[0])) { if (h0 > a) out.push([a, Math.min(h0, z1)]); a = Math.max(a, h1); } if (a < z1) out.push([a, z1]); return out; };
  for (const [a, b] of cuts(Z0 + 0.2, Z1 - 0.2, postZ.map((z) => [z - 0.2, z + 0.2]))) lining(X0 + 0.24, a, b, 1);
  const x1Holes = [...postZ.filter((z) => !near(X1 - 0.2, z, 0.5, CLEAR)).map((z) => [z - 0.2, z + 0.2]), ...SLITS.map(([a, b]) => [a * K - 0.3, b * K + 0.3]), [STAIR.z0 * K - 1, Z1]];
  for (const [a, b] of cuts(Z0 + 0.2, Z1 - 0.2, x1Holes)) lining(X1 - 0.24, a, b, -1);

  // The floor: the black dust-cover cloth stapled under the frame, a fine weave with lint and dust drifted in it.
  { const ft = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#23262e'; x.fillRect(0, 0, w, h);
      for (let j = 0; j < h; j += 2) { x.fillStyle = `rgba(60,64,74,${0.25 + rnd() * 0.2})`; x.fillRect(0, j, w, 1); } for (let i = 0; i < w; i += 2) { x.fillStyle = 'rgba(15,16,20,0.25)'; x.fillRect(i, 0, 1, h); }
      for (let i = 0; i < 26; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, 'rgba(150,140,125,0.22)'); g.addColorStop(1, 'rgba(150,140,125,0)'); x.save(); x.translate(rnd() * w, rnd() * h); x.scale(1 + rnd(), 0.6 + rnd() * 0.6); x.fillStyle = g; x.fillRect(-30, -30, 60, 60); x.restore(); }
      for (let i = 0; i < 160; i++) { x.strokeStyle = `rgba(200,195,185,${0.15 + rnd() * 0.3})`; x.lineWidth = 0.6; x.beginPath(); const a = rnd() * w, b = rnd() * h; x.moveTo(a, b); x.quadraticCurveTo(a + rand(-6, 6), b + rand(-6, 6), a + rand(-10, 10), b + rand(-10, 10)); x.stroke(); } }, [6, 18]);
    const fm = std({ map: ft, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const fl = add(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), fm, (X0 + X1) / 2, 0.006, (Z0 + Z1) / 2); fl.rotation.x = -Math.PI / 2; fl.castShadow = false; }

  // ======== 2. Light from outside in ========
  const glowTex = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const shaftTex = canvasTex(64, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 10; i++) { x.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.4})`; x.fillRect(rnd() * w, 0, 1 + rnd() * 4, h); } x.globalCompositeOperation = 'source-over';
    const s = x.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.25, 'rgba(0,0,0,0)'); s.addColorStop(0.75, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = s; x.fillRect(0, 0, w, h); });
  const addMat = (map, color, opacity) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const shaftMat = addMat(shaftTex, 0xffc98a, lite ? 0.12 : 0.16), poolMat = addMat(glowTex, 0xffb469, 0.32), shafts = [];
  const shaft = (x, z, w, h, lean, ry) => { // (a beam: two crossed planes, wider at the foot, leaning with the sun)
    const g = new THREE.PlaneGeometry(1, 1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0; p.setX(i, p.getX(i) * (top ? w * 0.4 : w)); p.setY(i, (p.getY(i) + 0.5) * h - h); if (!top) p.setZ(i, lean); } g.computeVertexNormals();
    for (const a of [0, Math.PI / 2]) { const m = new THREE.Mesh(g, shaftMat); m.position.set(x, CEIL, z); m.rotation.y = ry + a; m.renderOrder = 4; group.add(m); shafts.push(m); }
  };
  for (const s of SEAMS) {
    const z = s * K;
    for (let x = X0 + 1.6; x < X1 - 1.2; x += 2.6) {
      if (z > holeZ0 && z < holeZ1 && x > holeX0) continue;
      shaft(x + rand(-0.3, 0.3), z, 1.0 + rand(0, 0.5), CEIL - 0.05, 0.6, 0);
      const pool = add(new THREE.PlaneGeometry(2.4, 1.4), poolMat, x, 0.03, z + 0.6); pool.rotation.x = -Math.PI / 2; pool.renderOrder = 3; pool.castShadow = pool.receiveShadow = false;
    }
    add(new THREE.PlaneGeometry(X1 - X0 - 1.2, 0.08), new THREE.MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false }), (X0 + X1) / 2, CEIL - 0.02, z).rotation.x = Math.PI / 2; // (the seam itself, bright)
  }
  for (const [a, b] of SLITS) { // (in through the slits: a beam slanting down onto the floor, a pool where it lands)
    const z = ((a + b) / 2) * K, w = (b - a) * K, y = 0.065 * K, reach = 5.5;
    const g = new THREE.PlaneGeometry(1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const out = p.getX(i) > 0; p.setX(i, out ? 0 : -reach); p.setY(i, out ? y + p.getY(i) * 0.8 : 0.05 + (p.getY(i) + 0.5) * 0.6); }
    for (const tilt of [-0.25, 0, 0.25]) { const m = new THREE.Mesh(g, shaftMat); m.position.set(X1 - 0.05, 0, z + tilt * w); m.renderOrder = 4; group.add(m); shafts.push(m); }
    const pool = add(new THREE.PlaneGeometry(4.5, w * 1.1), poolMat, X1 - reach + 1.2, 0.03, z); pool.rotation.x = -Math.PI / 2; pool.renderOrder = 3; pool.castShadow = pool.receiveShadow = false;
  }
  // dust motes and fibres drifting in the light (seen only when someone's near)
  const motes = (() => {
    if (lite) return null;
    const n = 320, pos = new Float32Array(n * 3), seed = [];
    for (let i = 0; i < n; i++) { const s = SEAMS[i % 2] * K, inSlit = i % 5 === 0; const x = inSlit ? X1 - rand(0.5, 5) : rand(X0 + 1, X1 - 1), z = inSlit ? ((SLITS[i % 2][0] + SLITS[i % 2][1]) / 2) * K + rand(-1.5, 1.5) : s + rand(-0.6, 1.6), y = inSlit ? rand(0.3, 2) : rand(0.2, CEIL - 0.3); pos.set([x, y, z], i * 3); seed.push([x, y, z, rnd() * 6.28, rand(0.04, 0.16)]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color: 0xffd9a0, size: 0.09, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pts.frustumCulled = false; group.add(pts); return { pts, seed, n };
  })();

  // Practical lights: a phone dropped face up, its screen lighting the floor round it (going dim, waking with a
  // buzz); an LED strip stuck under the back rail (flickering now and then). Fake light: emissive and glows.
  const screenTex = canvasTex(256, 512, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2b3f7a'); g.addColorStop(1, '#6b3a74'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.fillText('21:47', w / 2, 140); x.font = '22px sans-serif'; x.fillText('Saturday 27 December', w / 2, 180);
    const card = (y, a, b) => { x.fillStyle = 'rgba(255,255,255,0.22)'; x.beginPath(); x.roundRect(18, y, w - 36, 74, 16); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = 'bold 20px sans-serif'; x.fillText(a, 34, y + 30); x.font = '18px sans-serif'; x.fillText(b, 34, y + 56); };
    card(250, 'Messages', 'where did the remote go??'); card(336, 'Battery', '12% remaining');
    x.fillStyle = 'rgba(255,255,255,0.8)'; x.beginPath(); x.roundRect(w / 2 - 50, h - 24, 100, 6, 3); x.fill();
  });
  const phone = new THREE.Group(); phone.position.set(-47.4, 0, 24.6); phone.rotation.y = 0.42; group.add(phone);
  { const PW = 1.77, PL = 3.68, PH = 0.2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, PL), std({ color: 0x1b1d22, metalness: 0.6, roughness: 0.3 })); body.position.y = PH / 2; phone.add(body);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(PW - 0.12, PL - 0.14), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })); scr.rotation.x = -Math.PI / 2; scr.position.y = PH + 0.004; phone.add(scr);
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 10), std({ color: 0x050505 })); cam.position.set(0, PH + 0.006, -PL / 2 + 0.12); phone.add(cam);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(9, 11), addMat(glowTex, 0x8fb0ff, 0.5)); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.025; glow.renderOrder = 3; phone.add(glow);
    const up = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), addMat(glowTex, 0x9ab6ff, 0.22)); up.rotation.x = -Math.PI / 2; up.position.y = CEIL - 0.7; phone.add(up); // (on the webbing over it)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9fb8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); halo.scale.set(4, 2, 1); halo.position.y = 0.6; phone.add(halo);
    phone.userData = { scr, glow, up, halo, on: 1, t: 4 };
    solid(-47.4, 0, 24.6, PW, PH, PL, 0.42, 'tile');
  }
  const led = (() => {
    const z0 = -5, z1 = 22, g = new THREE.Group(), y = CEIL - 0.4;
    { const strip = new THREE.Mesh(box(0.04, 0.03, z1 - z0), std({ color: 0xdddddd })); strip.position.set(X0 + 0.33, y, (z0 + z1) / 2); g.add(strip); }
    const dots = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 0.05), new THREE.MeshBasicMaterial({ color: 0x9ff7ff, toneMapped: false })); dots.rotation.y = Math.PI / 2; dots.position.set(X0 + 0.355, y - 0.01, (z0 + z1) / 2); g.add(dots);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0 + 3, 2.4), addMat(glowTex, 0x7fe9ff, 0.4)); band.rotation.y = Math.PI / 2; band.position.set(X0 + 0.45, y - 1.0, (z0 + z1) / 2); band.renderOrder = 3; g.add(band);
    const band2 = band.clone(); band2.material = band.material.clone(); band2.material.opacity = 0.18; band2.rotation.set(-Math.PI / 2, 0, Math.PI / 2); band2.scale.set(1, 1.4, 1); band2.position.set(X0 + 2.2, 0.03, (z0 + z1) / 2); g.add(band2);
    group.add(g); return { dots, band, band2, t: 2, k: 1 };
  })();

  // ======== 3. Lost things (1 cm = K / 100 m) ========
  const cm = K / 100;
  const kick = (obj, opts) => { group.add(obj); kicks.push(KICK.add(obj, { bounds: BOUNDS, ...opts })); return obj; };
  const at = (x, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; return g; };
  const cyl = (r, h, seg = 20) => new THREE.CylinderGeometry(r, r, h, seg);
  // the TV remote (solid: knee-high cover)
  { const g = at(-44.0, -4.2, 0.32); group.add(g); const W = 4.8 * cm, L = 18 * cm, H = 2.2 * cm;
    const b = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), std({ color: 0x24262b, roughness: 0.5 })); b.position.y = H / 2; g.add(b);
    const red = new THREE.Mesh(cyl(0.16, 0.06, 14), std({ color: 0xc02a2a, roughness: 0.4 })); red.position.set(0, H + 0.02, -L / 2 + 0.6); g.add(red);
    for (let i = 0; i < 12; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.16), std({ color: 0x5a5e66, roughness: 0.6 })); k.position.set(((i % 3) - 1) * 0.32, H + 0.02, -0.4 + Math.floor(i / 3) * 0.3); g.add(k); }
    const pad = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 20), std({ color: 0x8a8f98, metalness: 0.4 })); pad.rotation.x = Math.PI / 2; pad.position.set(0, H + 0.02, -L / 2 + 1.5); g.add(pad);
    solid(-44.0, 0, -4.2, W, H, L, 0.32, 'tile'); }
  // D batteries standing (waist cover) and an AA lying
  const battery = (r, h, top) => { const g = new THREE.Group(); const b = new THREE.Mesh(cyl(r, h * 0.92), std({ color: 0x2a2a2e, metalness: 0.3, roughness: 0.4 })); b.position.y = h * 0.46; g.add(b);
    const band = new THREE.Mesh(cyl(r * 1.01, h * 0.3), std({ color: top, metalness: 0.5, roughness: 0.3 })); band.position.y = h * 0.78; g.add(band);
    const nub = new THREE.Mesh(cyl(r * 0.35, h * 0.06), M.zinc); nub.position.y = h * 0.95; g.add(nub); const base = new THREE.Mesh(cyl(r * 0.95, h * 0.03), M.zinc); base.position.y = 0.01; g.add(base); return g; };
  for (const [x, z] of [[-41.6, -12.4], [-40.7, -11.0]]) { const g = battery(1.7 * cm, 6.1 * cm, 0xd8a72a); g.position.set(x, 0, z); group.add(g); solid(x, 0, z, 3.4 * cm * 0.8, 6.1 * cm, 3.4 * cm * 0.8, 0, 'tile'); }
  { const g = battery(0.72 * cm, 5 * cm, 0xb8342c); g.rotation.z = Math.PI / 2; g.position.set(2.5 * cm, 0.72 * cm, 0); const hold = at(-42.9, -10.0, 0.9); hold.add(g); kick(hold, { r: 0.6, h: 0.36, mode: 'slide', mass: 0.6 }); }
  // a lipstick standing, its cap off beside it (the cap kicked about)
  { const g = at(-49.2, 19.4); group.add(g); const r = 1 * cm;
    const tube = new THREE.Mesh(cyl(r, 5 * cm, 24), std({ color: 0xd4a640, metalness: 0.9, roughness: 0.25 })); tube.position.y = 2.5 * cm; g.add(tube);
    const stick = new THREE.Mesh(cyl(r * 0.7, 2.5 * cm, 20), std({ color: 0xb0122e, roughness: 0.35 })); stick.position.y = 6.2 * cm; g.add(stick);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(r * 0.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), stick.material); tip.position.y = 7.45 * cm; tip.scale.y = 0.8; tip.rotation.z = 0.5; g.add(tip);
    solid(-49.2, 0, 19.4, 2 * r * 0.85, 7.6 * cm, 2 * r * 0.85, 0, 'tile');
    const cap = at(-47.8, 20.6, 1.1); const c = new THREE.Mesh(cyl(r * 1.05, 4.6 * cm, 24), tube.material); c.rotation.z = Math.PI / 2; c.position.y = r * 1.05; cap.add(c); kick(cap, { r: 0.6, h: 0.5, mode: 'slide', mass: 0.4 }); }
  // a lighter standing
  { const g = at(-42.4, 12.3, 0.7); group.add(g); const W = 2.5 * cm, H = 8 * cm, D = 1.2 * cm;
    const b = new THREE.Mesh(new THREE.BoxGeometry(W, H * 0.82, D), std({ color: 0x2e7fd0, roughness: 0.25, transparent: true, opacity: 0.85 })); b.position.y = H * 0.41; g.add(b);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, H * 0.18, D * 0.98), M.zinc); hood.position.y = H * 0.91; g.add(hood);
    const wheel = new THREE.Mesh(cyl(0.12, 0.2, 14).rotateX(Math.PI / 2), M.steel); wheel.position.set(-W * 0.2, H + 0.05, 0); g.add(wheel);
    solid(-42.4, 0, 12.3, W, H, D, 0.7, 'tile'); }
  // a pen lying
  { const g = at(-50.2, -6.2, 1.15); group.add(g); const r = 0.5 * cm, L = 14 * cm;
    const b = new THREE.Mesh(cyl(r, L * 0.8, 16), std({ color: 0x1d4fa8, roughness: 0.4 })); b.rotation.z = Math.PI / 2; b.position.y = r; g.add(b);
    const tipC = new THREE.Mesh(new THREE.ConeGeometry(r, L * 0.1, 16), M.zinc); tipC.rotation.z = -Math.PI / 2; tipC.position.set(L * 0.45, r, 0); g.add(tipC);
    const capP = new THREE.Mesh(cyl(r * 1.08, L * 0.25, 16), std({ color: 0x163e86 })); capP.rotation.z = Math.PI / 2; capP.position.set(-L * 0.4, r, 0); g.add(capP);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(L * 0.18, 0.04, 0.06), M.zinc); clip.position.set(-L * 0.38, 2 * r + 0.02, 0); g.add(clip);
    solid(-50.2, 0, -6.2, L, 2 * r, 2 * r, 1.15, 'tile'); }
  // coins lying about (kicked), one on its edge against the wall
  const coinMat = [std({ color: 0xc8892e, metalness: 0.9, roughness: 0.3 }), std({ color: 0xc0c4c8, metalness: 0.9, roughness: 0.28 })];
  const coinTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#888'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ddd'; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.stroke(); x.fillStyle = '#ccc'; x.font = 'bold 26px serif'; x.textAlign = 'center'; x.fillText('10', 32, 42); });
  const coin = (mi) => { const g = new THREE.Group(), r = 1.2 * cm, t = 0.18 * cm; const c = new THREE.Mesh(cyl(r, t, 28), coinMat[mi]); c.position.y = t / 2; g.add(c);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 28), std({ map: coinTex, color: mi ? 0xe0e4e8 : 0xe0a040, metalness: 0.8, roughness: 0.35, transparent: true, opacity: 0.6 })); face.rotation.x = -Math.PI / 2; face.position.y = t + 0.002; g.add(face); return g; };
  for (const [x, z, mi] of [[-45.3, -14.2, 0], [-38.8, 9.6, 1], [-51.5, 2.5, 0], [-43.3, 23.2, 1], [-46.8, -9.1, 1], [-52.8, -11.4, 0]]) { const g = coin(mi); g.position.set(x, 0, z); g.rotation.y = rnd() * 6; kick(g, { r: 0.3, h: 0.05, mode: 'slide', mass: 0.5 }); }
  { const g = coin(0); g.rotation.set(0, 0, Math.PI / 2 - 0.15); g.position.set(X1 - 0.5, 1.2 * cm, 11.5); group.add(g); }
  // popcorn (kicked; light)
  const popMat = std({ color: 0xfff2c6, roughness: 0.95 }), popKern = std({ color: 0xd89a3a, roughness: 0.7 });
  for (const [px, pz] of [[-46.2, -1.4], [-45.1, 0.6], [-47.6, 3.2], [-44.2, 9.8], [-46.9, 14.2], [-45.6, 18.6], [-48.1, 16.9]]) { const g = at(px, pz); const s = rand(0.35, 0.55);
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * rand(0.4, 0.6), 1), popMat); b.position.set(rand(-1, 1) * s * 0.5, s * 0.5 + rand(-0.2, 0.2) * s, rand(-1, 1) * s * 0.5); b.scale.set(1, rand(0.7, 1.1), 1); g.add(b); }
    const kn = new THREE.Mesh(new THREE.SphereGeometry(s * 0.25, 8, 6), popKern); kn.position.y = s * 0.2; g.add(kn);
    kick(g, { r: s * 0.8, h: s, mode: 'slide', mass: 0.15 }); }
  // a hair tie, a bottle cap, dice, toy bricks (studs, no maker), a crumpled receipt
  { const g = at(-52.2, 26.4); const t = new THREE.Mesh(new THREE.TorusGeometry(1.6 * cm, 0.25 * cm, 8, 32), std({ color: 0x2b2b30, roughness: 0.6 })); t.rotation.x = Math.PI / 2; t.position.y = 0.25 * cm; g.add(t); kick(g, { r: 0.45, h: 0.12, mode: 'slide', mass: 0.15 }); }
  { const g = at(-50.4, 30.6); const r = 1.3 * cm, h = 0.6 * cm; const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, h, 21, 1, true), std({ color: 0xc81e24, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide })); c.position.y = h / 2; g.add(c);
    const top = new THREE.Mesh(new THREE.CircleGeometry(r, 21), std({ color: 0xe8e2d8, metalness: 0.6, roughness: 0.4 })); top.rotation.x = -Math.PI / 2; top.position.y = h; g.add(top); kick(g, { r: 0.32, h: 0.15, mode: 'slide', mass: 0.3 }); }
  const pipTex = (n) => canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, w, h); x.fillStyle = '#1a1a1a'; const P = { 1: [[32, 32]], 2: [[18, 18], [46, 46]], 3: [[16, 16], [32, 32], [48, 48]], 4: [[18, 18], [46, 18], [18, 46], [46, 46]], 5: [[18, 18], [46, 18], [32, 32], [18, 46], [46, 46]], 6: [[18, 16], [46, 16], [18, 32], [46, 32], [18, 48], [46, 48]] }[n]; for (const [a, b] of P) { x.beginPath(); x.arc(a, b, 6, 0, Math.PI * 2); x.fill(); } });
  const dieMats = [1, 6, 2, 5, 3, 4].map((n) => std({ map: pipTex(n), roughness: 0.4 }));
  for (const [x, z] of [[-43.1, 6.1], [-42.2, 7.0]]) { const g = at(x, z, rnd() * 6); const s = 1.6 * cm; const d = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), dieMats); d.position.y = s / 2; g.add(d); kick(g, { r: s * 0.6, h: s, mode: 'tip', mass: 0.3 }); }
  const brick = (color) => { const g = new THREE.Group(), W = 3.2 * cm, D = 1.6 * cm, H = 1.15 * cm, mat = std({ color, roughness: 0.3 }); const b = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mat); b.position.y = H / 2; g.add(b);
    const stud = cyl(0.24 * cm, 0.18 * cm, 14); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const s = new THREE.Mesh(stud, mat); s.position.set((i - 1.5) * 0.8 * cm, H + 0.09 * cm, (j - 0.5) * 0.8 * cm); g.add(s); } return g; };
  { const a = at(-44.4, 16.2, 0.3); a.add(brick(0xd02a2a)); const low = kick(a, { r: 0.42, h: 0.31, mode: 'tip', mass: 0.5 });
    const b = at(-44.4, 16.2, 0.9); const bb = brick(0x2a62d0); bb.position.y = 1.15 * cm; b.add(bb); kick(b, { r: 0.42, h: 0.31, mode: 'tip', mass: 0.5, on: KICK.items[KICK.items.length - 1] });
    const c = at(-45.9, 14.4, 2.1); c.add(brick(0xf0c020)); kick(c, { r: 0.42, h: 0.31, mode: 'tip', mass: 0.5 }); void low; }
  { const g = at(-47.2, -12.4); const geo = new THREE.IcosahedronGeometry(0.6, 3), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.82 + rnd() * 0.22; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k); } geo.computeVertexNormals();
    const rt = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#f3f0e6'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(60,60,60,0.55)'; for (let j = 4; j < h; j += 6) x.fillRect(6, j, 20 + rnd() * 34, 2); });
    const b = new THREE.Mesh(geo, std({ map: rt, roughness: 0.95, flatShading: true })); b.position.y = 0.5; g.add(b); kick(g, { r: 0.6, h: 1.0, mode: 'slide', mass: 0.25 }); }
  // a key, a paperclip, an earring (glinting), crumbs: only seen
  { const g = at(-41.2, 4.3, 0.6); group.add(g); const m = M.zinc; const bow = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.1, 8, 20), m); bow.rotation.x = Math.PI / 2; bow.position.set(-0.5, 0.05, 0); g.add(bow);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.22), m); blade.position.set(0.25, 0.04, 0); g.add(blade); for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.12), m); t.position.set(0.1 + i * 0.18, 0.04, 0.14 + (i % 2) * 0.04); g.add(t); } }
  { const pts = [[0, 0], [0.7, 0], [0.7, 0.24], [-0.05, 0.24], [-0.05, 0.05], [0.6, 0.05], [0.6, 0.18], [0.1, 0.18]].map(([a, b]) => new THREE.Vector3(a, 0.03, b)); const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 60, 0.025, 5), M.zinc); t.position.set(-53.2, 0, -2.4); t.rotation.y = 0.8; group.add(t); }
  const earring = (() => { const g = at(-38.9, -2.6); group.add(g); const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 28), std({ color: 0xe8c060, metalness: 1, roughness: 0.15 })); hoop.rotation.x = 1.3; hoop.position.y = 0.06; g.add(hoop);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, toneMapped: false })); gem.position.set(0, 0.1, 0.28); g.add(gem);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); sp.position.set(0, 0.15, 0.28); sp.scale.setScalar(0.5); g.add(sp); return sp; })();
  { const n = 90, im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.06, 0), std({ color: 0xc8a060, roughness: 1 }), n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < n; i++) { const s = rand(0.5, 1.8); m4.compose(new THREE.Vector3(rand(X0 + 2, X1 - 1), 0.03, rand(Z0 + 1, Z1 - 1)), q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3)), new THREE.Vector3(s, s * 0.7, s)); im.setMatrixAt(i, m4); }
    im.castShadow = false; group.add(im); }
  // the sock: a lost, dusty, stained one, lying in a heap (solid: low cover)
  { const g = at(-44.0, 30.0, 0.15); group.add(g);
    const sockTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#7d8089'; x.fillRect(0, 0, w, h); for (let j = 0; j < h; j += 3) { x.fillStyle = `rgba(${90 + rnd() * 20},${94 + rnd() * 20},${104 + rnd() * 20},0.8)`; x.fillRect(0, j, w, 2); } x.fillStyle = '#8b2b2b'; x.fillRect(0, 10, w, 10); x.fillStyle = 'rgba(80,60,40,0.35)'; x.beginPath(); x.ellipse(80, 80, 30, 18, 0.4, 0, Math.PI * 2); x.fill(); for (let i = 0; i < 400; i++) { x.fillStyle = 'rgba(200,200,200,0.4)'; x.fillRect(rnd() * w, rnd() * h, 1, 1); } }, [2, 2]);
    const sm = std({ map: sockTex, roughness: 1 });
    const lump = (x, z, sx, sy, sz, ry) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), sm); b.position.set(x, sy * 0.85, z); b.scale.set(sx, sy, sz); b.rotation.y = ry; g.add(b); };
    lump(0, -1.8, 1.1, 0.7, 1.7, 0.1); lump(0.2, 0.2, 1.0, 0.6, 1.5, -0.1); lump(-0.4, 1.9, 1.15, 0.55, 1.0, 0.5); lump(0.9, 2.5, 0.8, 0.5, 0.9, 0.8); lump(0, -3.1, 0.85, 0.45, 0.6, 0);
    const ribs = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 8, 20), sm); ribs.position.set(0, 0.6, -3.5); ribs.scale.set(1, 0.6, 1); g.add(ribs);
    const dust = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), std({ color: 0xbbb6ad, roughness: 1, transparent: true, opacity: 0.45 })); dust.position.set(0.1, 1.05, 0.1); dust.scale.set(0.9, 0.15, 2.2); g.add(dust);
    solid(-44.0, 0, 28.3, 2.0, 1.0, 3.6, 0.15, 'fabric'); solid(-43.9, 0, 32.0, 2.0, 0.85, 2.8, 0.15, 'fabric'); }

  // ======== 4. Ways round: the walkway, chip stairs, the foam block and its tunnel ========
  const W = SOFA_IN.walk, wx = X0 + 0.4 + W.w / 2;
  add(box(W.w, 0.36, W.z1 - W.z0), M.wood, wx, W.y - 0.18, (W.z0 + W.z1) / 2); solid(wx, W.y - 0.36, (W.z0 + W.z1) / 2, W.w, 0.36, W.z1 - W.z0, 0, 'wood');
  add(box(0.08, 0.1, W.z1 - W.z0), M.woodDark, wx + W.w / 2 - 0.04, W.y + 0.05, (W.z0 + W.z1) / 2); // (a lip on its open edge)
  for (let z = W.z0 + 2; z < W.z1; z += 4) { const br = add(box(0.16, 1.4, 0.16), M.woodDark, wx + 0.1, W.y - 0.95, z); br.rotation.z = 0.55; } // (braces to the posts)
  const chipCols = [0xc8322e, 0x1f5fb8, 0x2c8a3c, 0xeeeeee, 0x222222];
  const chipTex = (c) => { const t = canvasTex(128, 16, (x, w, h) => { x.fillStyle = '#' + c.toString(16).padStart(6, '0'); x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.92)'; for (let i = 0; i < 8; i++) x.fillRect(i * 16 + 4, 2, 6, h - 4); x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 0, w, 1); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(0, 1, w, 1); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
  const capTex = (c) => canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#' + c.toString(16).padStart(6, '0'); x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 4; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; x.beginPath(); x.arc(32, 32, 28, a, a + 0.25); x.stroke(); } x.lineWidth = 2; x.beginPath(); x.arc(32, 32, 18, 0, Math.PI * 2); x.stroke(); });
  const chipMats = chipCols.map((c) => { const side = std({ map: chipTex(c), color: 0xffffff, roughness: 0.45 }), cap = std({ map: capTex(c), color: 0xffffff, roughness: 0.4 }); return [side, cap, cap]; });
  const chipStair = (zFoot, dir) => { // (stacks rising toward the walkway's end, a little wobble in each)
    const C = SOFA_IN.chip, n = Math.round(W.y / C.step);
    for (let s = 1; s <= n; s++) {
      const z = zFoot + dir * (s - 1) * C.run, h = s * C.step, cx = wx + rand(-0.06, 0.06);
      const stack = new THREE.Group(); stack.position.set(cx, 0, z); group.add(stack);
      const n2 = Math.round(h / 0.081), mats = chipMats[s % chipMats.length].map((m, i) => { if (i) return m; const c = m.clone(); c.map = m.map.clone(); c.map.repeat.set(1, n2); c.map.needsUpdate = true; return c; });
      const c = new THREE.Mesh(cyl(C.r, h, 26), mats); c.position.y = h / 2; c.rotation.y = rnd() * 6; c.castShadow = !lite; stack.add(c);
      solid(cx, 0, z, C.r * 1.6, h, C.run + 0.1, 0, 'tile');
    }
  };
  chipStair(W.z0 - Math.round(W.y / SOFA_IN.chip.step) * SOFA_IN.chip.run, 1);
  chipStair(W.z1 + Math.round(W.y / SOFA_IN.chip.step) * SOFA_IN.chip.run, -1);
  // the foam block, joined to the walkway's side: a tunnel through it along z, a tear in its top to drop through
  { const fx0 = X0 + 0.4 + W.w, fx1 = fx0 + 5, fz0 = 5, fz1 = 11, top = W.y, tx0 = fx0 + 1.6, tx1 = tx0 + 2.2, th = 2.2, hz0 = 7.4, hz1 = 8.7;
    const blk = (x0, x1, y0, y1, z0, z1, mat = M.foam) => { const m = add(box(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return m; };
    blk(fx0, tx0, 0, top, fz0, fz1); blk(tx1, fx1, 0, top, fz0, fz1); blk(tx0, tx1, th, top, fz0, hz0); blk(tx0, tx1, th, top, hz1, fz1);
    solid((fx0 + tx0) / 2, 0, (fz0 + fz1) / 2, tx0 - fx0, top, fz1 - fz0, 0, 'fabric'); solid((tx1 + fx1) / 2, 0, (fz0 + fz1) / 2, fx1 - tx1, top, fz1 - fz0, 0, 'fabric');
    solid((tx0 + tx1) / 2, th, (fz0 + hz0) / 2, tx1 - tx0, top - th, hz0 - fz0, 0, 'fabric'); solid((tx0 + tx1) / 2, th, (hz1 + fz1) / 2, tx1 - tx0, top - th, fz1 - hz1, 0, 'fabric');
    // (the tunnel's inside darker, ragged lumps round its mouths and the tear, crumbs at its foot)
    for (let i = 0; i < 14; i++) { const r = rand(0.18, 0.4), l = add(new THREE.IcosahedronGeometry(r, 1), M.foam, rand(fx0, fx1), top + r * 0.3, rnd() < 0.5 ? fz0 + rand(0, 0.3) : fz1 - rand(0, 0.3)); l.scale.y = 0.6; }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const l = add(new THREE.IcosahedronGeometry(rand(0.15, 0.3), 1), M.foam, (tx0 + tx1) / 2 + Math.cos(a) * 0.85, top + 0.05, (hz0 + hz1) / 2 + Math.sin(a) * 0.75); l.scale.y = 0.5; }
    for (let i = 0; i < 16; i++) { const l = add(new THREE.IcosahedronGeometry(rand(0.06, 0.15), 0), M.foam, rand(tx0, tx1), 0.05, rnd() < 0.5 ? fz0 - rand(0, 1.2) : fz1 + rand(0, 1.2)); l.castShadow = false; }
    add(box(tx1 - tx0 - 0.04, 0.02, fz1 - fz0 - 0.04), M.foamIn, (tx0 + tx1) / 2, th + 0.011, (fz0 + fz1) / 2).castShadow = false; } // (the tunnel's roof, darker)
  // torn-out foam lumps elsewhere (solid cover)
  for (const [x, z, w, h, d, ry] of [[-40.6, -15.4, 2.2, 1.6, 1.8, 0.3], [-52.6, 33.4, 2.0, 1.9, 2.4, -0.4]]) {
    const g = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), M.foam), p = g.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.8 + rnd() * 0.3; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.geometry.computeVertexNormals();
    g.scale.set(w / 2, h / 2, d / 2); g.position.set(x, h / 2, z); g.rotation.y = ry; g.castShadow = !lite; group.add(g); solid(x, 0, z, w * 0.8, h * 0.95, d * 0.8, ry, 'fabric');
  }

  // ======== 5. Wear and story ========
  // torn lining hanging from the ceiling (swaying in the draught)
  const flaps = [];
  { const ft = canvasTex(64, 128, (x, w, h) => { x.drawImage(hessTex.image, 0, 0, w, h); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 12; i++) x.lineTo((i / 12) * w, h - 10 - rnd() * 40); x.lineTo(w, h); x.fill(); });
    const fm = std({ map: ft, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, emissive: new THREE.Color(0x3a2410), emissiveIntensity: 0.3 });
    for (const [x, z, w, h] of [[-50.5, -10.5, 1.4, 2.2], [-41.5, 16.8, 1.1, 1.6], [-53.2, 20.5, 0.9, 2.6]]) { const g = new THREE.PlaneGeometry(w, h); g.translate(0, -h / 2, 0); const m = add(g, fm, x, CEIL - 0.3, z, rnd() * 3); m.castShadow = false; flaps.push({ m, ph: rnd() * 6, ry: m.rotation.y }); } }
  // stains on the floor
  { const stain = (fn) => new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, fn), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const ring = stain((x, w, h) => { x.strokeStyle = 'rgba(70,40,15,0.5)'; x.lineWidth = 7; x.beginPath(); x.arc(64, 64, 46, 0, Math.PI * 2); x.stroke(); x.fillStyle = 'rgba(90,55,20,0.18)'; x.beginPath(); x.arc(64, 64, 44, 0, Math.PI * 2); x.fill(); x.fillStyle = 'rgba(70,40,15,0.35)'; x.beginPath(); x.arc(100, 30, 8, 0, Math.PI * 2); x.fill(); });
    const blot = stain((x, w, h) => { for (let i = 0; i < 18; i++) { x.fillStyle = 'rgba(30,25,20,0.08)'; x.beginPath(); x.ellipse(64 + rand(-18, 18), 64 + rand(-18, 18), rand(18, 40), rand(14, 32), rnd() * 3, 0, Math.PI * 2); x.fill(); } });
    const juice = stain((x, w, h) => { for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(160,40,70,0.09)'; x.beginPath(); x.ellipse(64 + rand(-24, 24), 64 + rand(-14, 14), rand(16, 36), rand(10, 22), rnd(), 0, Math.PI * 2); x.fill(); } });
    for (const [mat, x, z, s] of [[ring, -45.2, 9.4, 3.2], [blot, -41.6, 25.2, 5], [juice, -50.4, -10.6, 4.2], [blot, -53.4, -4.6, 3.4]]) { const m = add(new THREE.PlaneGeometry(s, s), mat, x, 0.035, z); m.rotation.x = -Math.PI / 2; m.castShadow = m.receiveShadow = false; m.renderOrder = 2; } }
  // a mouse's nest of shredded tissue and fluff in the far corner
  { const g = at(X0 + 2.2, Z1 - 2.6); group.add(g); const tm = [std({ color: 0xf2efe8, roughness: 1, side: THREE.DoubleSide }), std({ color: 0xd8d2c4, roughness: 1, side: THREE.DoubleSide }), std({ color: 0x9a8e7a, roughness: 1 })];
    for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1.6, y = Math.max(0.05, (1.6 - r) * 0.45 * rnd()); const p = new THREE.Mesh(new THREE.PlaneGeometry(rand(0.15, 0.4), rand(0.05, 0.12)), tm[i % 2]); p.position.set(Math.cos(a) * r, y, Math.sin(a) * r); p.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); g.add(p); }
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tm[1]); mound.scale.y = 0.45; g.add(mound);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.28, 14), new THREE.MeshBasicMaterial({ color: 0x15110c })); hole.position.set(0.55, 0.32, 0.9); hole.lookAt(1.5, 0.3, 2.6); g.add(hole);
    for (let i = 0; i < 9; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), tm[2]); d.scale.set(1, 0.6, 2); d.position.set(rand(-2.6, 2.6), 0.03, rand(-2.6, 0.5)); d.rotation.y = rnd() * 3; g.add(d); } }
  // a web in the corner by the slits' end, its spider on it (it runs into the corner when disturbed)
  const spider = (() => {
    const cx = X1 - 0.05, cz = Z0 + 0.05, cy = CEIL - 0.05, pts = [];
    const rim = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); rim.push(new THREE.Vector3(cx - Math.cos(a) * 3.2 * (0.9 + rnd() * 0.2), cy - Math.sin(a) * 2.8 * (0.9 + rnd() * 0.2), cz + 0.1 + rnd() * 0.05)); }
    const hub = new THREE.Vector3(cx - 1.1, cy - 1.0, cz + 0.6);
    for (const r of rim) pts.push(hub.x, hub.y, hub.z, r.x, r.y, r.z);
    for (let ring = 1; ring <= 7; ring++) { const k = ring / 8; for (let i = 0; i < rim.length - 1; i++) { const a = hub.clone().lerp(rim[i], k), b = hub.clone().lerp(rim[i + 1], k * (0.95 + rnd() * 0.1)); pts.push(a.x, a.y, a.z, b.x, b.y, b.z); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xdcdcd4, transparent: true, opacity: 0.55 })));
    const s = new THREE.Group(), body = std({ color: 0x241a12, roughness: 0.6 });
    const ab = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), body); ab.scale.set(1, 0.8, 1.25); ab.position.z = -0.25; s.add(ab);
    const th = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), body); s.add(th);
    const legs = [];
    for (let i = 0; i < 8; i++) { const side = i < 4 ? 1 : -1, k = (i % 4) - 1.5; const leg = new THREE.Group(); leg.position.set(0.08 * side, 0, k * 0.06); leg.rotation.y = side * (Math.PI / 2 - k * 0.45);
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 5), body); up.rotation.z = -side * 0.9; up.position.set(0, 0.12, 0); up.rotation.x = 0; up.position.x = 0.14 * side; leg.add(up);
      const lo = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.42, 5), body); lo.rotation.z = side * 0.5; lo.position.set(0.36 * side, 0.05, 0); leg.add(lo); s.add(leg); legs.push(leg); }
    s.position.copy(hub).add(new THREE.Vector3(0, 0, -0.06)); s.rotation.x = Math.PI / 2; s.rotation.y = 0; group.add(s);
    return { s, legs, home: s.position.clone(), hide: new THREE.Vector3(cx - 0.15, cy - 0.15, cz + 0.15), run: 0, gone: false };
  })();
  // soft haze in the corners, low down and up under the webbing
  const fogs = [];
  if (!lite) for (const [x, y, z, s] of [[X0 + 2, 0.8, Z0 + 2, 7], [X1 - 2, 0.8, Z0 + 2, 6], [X0 + 2, 0.8, Z1 - 3, 7], [(X0 + X1) / 2, CEIL - 0.8, 14, 12], [(X0 + X1) / 2, 1.0, 34, 9]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8a6a48, transparent: true, opacity: 0.14, depthWrite: false })); sp.position.set(x, y, z); sp.scale.set(s, s * 0.5, 1); group.add(sp); fogs.push({ sp, s, ph: rnd() * 6 });
  }

  // (a strap's sag, a wobble, and the dents under people on the seat)
  function sagStrap(s, wob = 0) {
    const p = s.m.geometry.attributes.position, a = p.array, b = s.base, along = s.along;
    for (let i = 0; i < p.count; i++) {
      const u = along ? b[i * 3 + 2] : b[i * 3], t = u / s.L + 0.5, wx2 = along ? s.m.position.x : s.m.position.x + u, wz2 = along ? s.m.position.z + u : s.m.position.z;
      let y = -s.sag * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) + wob * Math.sin(Math.PI * t);
      for (const d of dents) { const dd = (wx2 - d.x) ** 2 + (wz2 - d.z) ** 2; y -= SOFA_IN.dip * d.k * Math.exp(-dd / 6); }
      a[i * 3 + 1] = b[i * 3 + 1] + y;
    }
    p.needsUpdate = true; s.m.geometry.computeBoundingSphere();
  }
  // ---- the colour grade inside: warmer, a soft vignette (an overlay, eased in and out) ----
  const grade = document.createElement('div');
  Object.assign(grade.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'none',
    background: 'radial-gradient(ellipse at center, rgba(255,170,90,0.07) 0%, rgba(120,60,20,0.10) 55%, rgba(25,10,0,0.55) 100%)', mixBlendMode: 'multiply' });
  grade.className = 'sofa-grade';
  if (canvas?.parentNode) canvas.after(grade); else document.body.appendChild(grade);

  coll.updateMatrixWorld(true);
  solids.add(coll);
  for (const st of straps) sagStrap(st);
  group.traverse((o) => { if (o.isMesh || o.isPoints || o.isLineSegments || o.isSprite) o.userData.ghost = true; });

  // ======== reactions and feel ========
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  let inK = 0, creakT = 0, rustleT = 0, wasGrounded = true, time = 0, prevHero = null, sentK = 0;
  const inside = (p) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y < CEIL - 0.1;
  const scare = (p, r = 8) => { if (!spider.gone && p.distanceTo(spider.s.position) < r) { spider.gone = true; spider.run = 0; } };
  const wobble = (sp, a) => { sp.a = Math.max(sp.a * Math.exp(-sp.t * 3.5), a); sp.t = 0; };
  const fibres = (effects, p, n, col = [0.95, 0.92, 0.86]) => { if (!effects?.smoke) return; for (let i = 0; i < n; i++) effects.smoke.spawn({ pos: new THREE.Vector3(p.x + rand(-0.4, 0.4), p.y + rand(-0.2, 0.2), p.z + rand(-0.4, 0.4)), vel: new THREE.Vector3(rand(-0.3, 0.3), rand(-0.25, 0.1), rand(-0.3, 0.3)), drag: 1.4, gravity: 0.12,
    size: rand(0.06, 0.14), size1: rand(0.15, 0.3), grow: 0.3, life: rand(2.5, 4), frame0: 4, frame1: 40, color: col, color1: col, alpha: 0.75, fadeIn: 0.05, fadeOut: 0.5, wind: 0.3, spin: rand(-2, 2) }); };
  const dustFall = (effects, x, z, n = 3) => { if (!effects?.smoke) return; for (let i = 0; i < n; i++) effects.smoke.spawn({ pos: new THREE.Vector3(x + rand(-1, 1), CEIL - 0.5, z + rand(-1, 1)), vel: new THREE.Vector3(rand(-0.1, 0.1), rand(-0.9, -0.4), rand(-0.1, 0.1)), drag: 0.8, gravity: 0.5,
    size: rand(0.15, 0.3), size1: rand(0.6, 1.1), grow: 0.4, life: rand(2, 3.2), frame0: 6, frame1: 50, color: [0.62, 0.55, 0.45], color1: [0.72, 0.66, 0.58], alpha: 0.35, fadeIn: 0.1, fadeOut: 0.5, wind: 0.2, spin: rand(-0.6, 0.6) }); };
  let lastEffects = null;

  const api = {
    group, coll, boxes, inside,
    stepKind(p) { if (!inside(p)) return null; for (const t of tops) if (p.x > t.b.min.x - 0.1 && p.x < t.b.max.x + 0.1 && p.z > t.b.min.z - 0.1 && p.z < t.b.max.z + 0.1 && Math.abs(p.y - t.b.max.y) < 0.3) return t.kind; return null; },
    shot(p, dir, kind) {
      if (!(p.x > X0 - 0.5 && p.x < X1 + 0.5 && p.z > Z0 - 0.5 && p.z < Z1 + 0.5 && p.y < CEIL + 0.3)) return;
      scare(p);
      let best = null, bd = 1.4; for (const sp of springs) { if (p.x < sp.x0 || p.x > sp.x1) continue; const d = Math.hypot(p.y - sp.y0, p.z - sp.z); if (d < bd) { bd = d; best = sp; } }
      if (best) { wobble(best, 0.12); play('springTwang', { volume: 0.7, rate: 0.9 + Math.random() * 0.25, pos: p, camera: api.camera, wet: 0.15, echo: 0.05 }); }
      if (p.y > CEIL - 1.2 || kind === 'fabric' || kind === 'wall' || kind === 'wood') fibres(lastEffects, p, p.y > CEIL - 1.2 ? 5 : 3, p.y > CEIL - 1.2 ? [0.95, 0.92, 0.86] : [0.84, 0.7, 0.5]);
      for (const s of straps) if (p.y > CEIL - 1.0) s.kick = Math.max(s.kick ?? 0, 0.05);
    },
    blast(p) {
      if (!(p.x > X0 - 4 && p.x < X1 + 4 && p.z > Z0 - 4 && p.z < Z1 + 4 && p.y < SEAT + 3)) return;
      scare(p, 40);
      for (const sp of springs) { const d = Math.hypot(sp.z - p.z, Math.max(0, Math.abs(p.x - (sp.x0 + sp.x1) / 2) - (sp.x1 - sp.x0) / 2)); if (d < 14) wobble(sp, 0.3 * (1 - d / 14)); }
      for (const s of straps) s.kick = Math.max(s.kick ?? 0, 0.5);
      for (let i = 0; i < 8; i++) dustFall(lastEffects, p.x + rand(-6, 6), p.z + rand(-6, 6), 2);
      fibres(lastEffects, _v.set(p.x, Math.min(CEIL - 1, p.y + 1), p.z), 10);
      play('springTwang', { volume: 0.9, rate: 0.7, pos: p, camera: api.camera, wet: 0.2, echo: 0.1 });
      phone.userData.t = 0; phone.userData.jump = 0.5;
    },
    update(dt, o = {}) {
      time += dt; const cam = o.camera, hero = o.hero; api.camera = cam; lastEffects = o.effects ?? lastEffects;
      if (hero) { o.heroSpeed = prevHero && dt > 0 ? Math.hypot(hero.x - prevHero.x, hero.z - prevHero.z) / dt : 0; (prevHero ??= new THREE.Vector3()).copy(hero); }
      const hereNow = hero ? inside(hero) : false, nearNow = hero ? hero.x > X0 - 25 && hero.x < X1 + 25 && hero.z > Z0 - 25 && hero.z < Z1 + 25 : false;
      inK += ((hereNow ? 1 : 0) - inK) * Math.min(1, dt * 2.5);
      grade.style.opacity = inK.toFixed(3);
      if (Math.abs(inK - sentK) > 0.004 || (inK < 0.004 && sentK > 0)) { sentK = inK < 0.004 ? 0 : inK; setEnclosed(sentK); sofaAmbience(sentK); } else if (sentK > 0) sofaAmbience(sentK); // (only when it changes)
      if (!nearNow && inK < 0.01) return;
      // ceiling weight: anyone on the seat over the room dents it; the dent eases after them
      const people = o.people ?? [];
      const want = people.filter((p) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y > SEAT - 1.2 && p.y < SEAT + 2.5);
      for (const p of want) { let d = dents.find((q) => q.src === p); if (!d) { d = { src: p, x: p.x, z: p.z, k: 0, px: p.x, pz: p.z, step: 0 }; dents.push(d); } d.live = true; }
      for (const d of dents) {
        if (d.live) { const mv = Math.hypot(d.src.x - d.px, d.src.z - d.pz); d.px = d.src.x; d.pz = d.src.z; d.x = d.src.x; d.z = d.src.z; d.k += (1 - d.k) * Math.min(1, dt * 4);
          d.step += mv; if (d.step > 1.4) { d.step = 0; dustFall(lastEffects, d.x, d.z, 2); if (hereNow && cam) { const dist = Math.hypot(cam.position.x - d.x, cam.position.z - d.z); if (dist < 9) o.shake?.(SOFA_IN.shake * (1 - dist / 9)); }
            if (Math.random() < 0.5) play('springCreak', { volume: 0.5, rate: 0.85 + Math.random() * 0.3, pos: _w.set(d.x, CEIL, d.z), camera: cam, wet: 0.1, echo: 0.02 }); } }
        else d.k -= dt * 1.5;
        d.live = false;
      }
      dents = dents.filter((d) => d.k > 0.01);
      // webbing: the sag, the dents, a blast's kick
      for (const s of straps) {
        s.kick = Math.max(0, (s.kick ?? 0) - dt * 0.6);
        let dentHere = false; for (const d of dents) if (s.along ? Math.abs(d.x - s.m.position.x) < 3 : Math.abs(d.z - s.m.position.z) < 3) dentHere = true;
        if (!dentHere && !s.kick && s.settled) continue;
        s.settled = !dentHere && !s.kick;
        sagStrap(s, s.kick * Math.sin(time * 18));
      }
      // springs: wobbling after a hit, dipping under a dent
      for (const sp of springs) {
        sp.t += dt; const w = sp.a * Math.exp(-sp.t * 3.5) * Math.sin(sp.t * 34);
        let dip = 0; for (const d of dents) if (Math.abs(d.z - sp.z) < 3 && d.x > sp.x0 && d.x < sp.x1) dip = Math.max(dip, SOFA_IN.dip * 0.8 * d.k * (1 - Math.abs(d.z - sp.z) / 3));
        sp.m.position.y = sp.y0 + w - dip; sp.m.rotation.x = w * 0.6;
      }
      // light: motes drifting, the phone's screen going dim and waking, the LED strip flickering, the earring's glint
      if (motes && (hereNow || inK > 0.05)) { const a = motes.pts.geometry.attributes.position.array; for (let i = 0; i < motes.n; i++) { const s = motes.seed[i]; a[i * 3] = s[0] + Math.sin(time * 0.2 + s[3]) * 0.4; a[i * 3 + 1] = s[1] + Math.sin(time * s[4] + s[3] * 2) * 0.5; a[i * 3 + 2] = s[2] + Math.cos(time * 0.17 + s[3]) * 0.4; } motes.pts.geometry.attributes.position.needsUpdate = true; }
      { const U = phone.userData; U.t += dt;
        if (U.t > 14 && U.on > 0.2) U.on = Math.max(0.12, U.on - dt * 0.8); // (dimming, then dark-ish)
        if (U.t > 26) { U.t = 0; U.on = 1; U.jump = 0.4; if (hereNow) play('phoneBuzz', { volume: 0.5, pos: phone.position, camera: cam, wet: 0.1, echo: 0.02 }); }
        if (U.jump > 0) { U.jump -= dt; phone.position.x = -47.4 + Math.sin(time * 90) * 0.02; } else phone.position.x = -47.4;
        U.scr.material.color.setScalar(U.on); U.glow.material.opacity = 0.5 * U.on; U.up.material.opacity = 0.22 * U.on; U.halo.material.opacity = 0.35 * U.on; }
      { led.t -= dt; if (led.t < 0) { led.t = 3 + Math.random() * 7; led.flick = 0.5; } if (led.flick > 0) { led.flick -= dt; led.k = Math.random() < 0.5 ? 0.25 : 1; } else led.k = 1;
        led.dots.material.color.setRGB(0.62 * led.k, 0.97 * led.k, led.k); led.band.material.opacity = 0.4 * led.k; led.band2.material.opacity = 0.18 * led.k; }
      earring.material.opacity = 0.3 + 0.7 * Math.max(0, Math.sin(time * 1.7)) ** 8;
      for (const f of flaps) { f.m.rotation.y = f.ry + Math.sin(time * 0.6 + f.ph) * 0.15; f.m.rotation.x = Math.sin(time * 0.9 + f.ph) * 0.06; }
      for (const f of fogs) { const k = 1 + 0.08 * Math.sin(time * 0.3 + f.ph); f.sp.scale.set(f.s * k, f.s * 0.5 * k, 1); }
      // the spider: near it, it runs up into the corner and stays hid till the next match
      if (!spider.gone && hero && hero.distanceTo(spider.s.position) < 7) spider.gone = true;
      if (spider.gone && spider.run < 1) { spider.run = Math.min(1, spider.run + dt * 0.9); spider.s.position.lerpVectors(spider.home, spider.hide, spider.run); spider.s.scale.setScalar(1 - 0.8 * spider.run); spider.legs.forEach((l, i) => { l.rotation.x = Math.sin(time * 40 + i * 1.7) * 0.5; }); }
      // the hero: springs creak on a jump and a landing, fabric rustles along the walls, the walls close round
      if (hereNow && o.heroGrounded !== undefined) {
        if (o.heroGrounded !== wasGrounded && (creakT -= 0) <= 0) { play('springCreak', { volume: o.heroGrounded ? 0.45 : 0.3, rate: 0.9 + Math.random() * 0.25, pos: hero, camera: cam, wet: 0.08, echo: 0 }); creakT = 0.3; }
        wasGrounded = o.heroGrounded;
        rustleT -= dt; const wall = Math.min(hero.x - X0, X1 - hero.x, hero.z - Z0, Z1 - hero.z);
        if (wall < 1.0 && rustleT < 0 && (o.heroSpeed ?? 0) > 1) { rustleT = 0.55 + Math.random() * 0.4; play('fabricRustle', { volume: 0.35, rate: 0.9 + Math.random() * 0.3, pos: hero, camera: cam, wet: 0.05, echo: 0 }); }
      }
      creakT = Math.max(0, creakT - dt);
    },
    reset() {
      spider.gone = false; spider.run = 0; spider.s.position.copy(spider.home); spider.s.scale.setScalar(1);
      for (const sp of springs) { sp.a = 0; sp.t = 9; sp.m.position.y = sp.y0; sp.m.rotation.x = 0; }
      for (const s of straps) { s.kick = 0; s.settled = false; } dents = [];
      phone.userData.t = 4; phone.userData.on = 1;
    },
  };
  return api;
}
