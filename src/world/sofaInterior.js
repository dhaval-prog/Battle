// Inside the left sofa (its hollow base, tools/pack-room.mjs SOFL; game metres from room metres by K), dressed
// as a gutter tunnel at a soldier's size: a sewer down under the seat.
// - Shape: brick walls up to an arched brick vault with concrete ribs, a water channel down the middle with a
//   concrete ledge each side behind a low curb, a manhole ring where the stair goes up through the seat.
// - Water: shallow, murky, flowing toward the near arm; it slows you, your feet splash in it and leave rings;
//   shots and grenades throw it up.
// - Walls: wet streaks, a green slime line, moss, cracks and rust under the pipes; drips from the vault.
// - Pipes along both walls with flanges, brackets and valve wheels; downpipes and a big outfall pouring into
//   runnels across the ledges. Shot, a pipe springs a leak (water, or steam from the hot ones) for the round.
// - Light down through drain grates in the vault, in stripes, with drips falling through; caged work lamps that
//   buzz and flicker; a red emergency beacon over the culvert at the near end.
// - Sound: running water, drips, a distant rumble, footsteps ringing off the walls (fx/audio.js: setEnclosed,
//   sofaAmbience, the water and metal footsteps).
// - Mist low over the water; rats along the ledges (they run for their holes when someone comes near); beetles
//   round the lamps scattering; rubbish floating down the channel.
// - Hazards and routes: every SURGE.period s (the same moment on every player's game: the clock) the sluice's
//   klaxon goes and the beacon spins, then the gate lifts and a surge comes down the channel, deeper and faster,
//   carrying anyone in it toward the culvert; the slime by the curbs is slippery; a catwalk along the back wall
//   with steel stairs at each end; a brick culvert block with a tunnel through it and a hatch in its top to drop
//   through; a big corrugated pipe on the far ledge to go through.
// - Story: warning signs, a flood gauge, maintenance tags and spray paint (nothing real), a rats' nest, a web.
// - Kept from before: grit falls and the camera shakes under people walking on the seat above; a grade inside
//   (cool, green, a vignette), eased in and out.
// Solid parts are hidden boxes added to the world's solids (so the multiplayer server's map has them:
// tools/export-map.cjs); the rest is only seen.
//   buildSofaInterior({ scene, solids, K, lite, canvas }) -> { group, coll, boxes, inside(p), stepKind(p),
//     speedAt(p), gripAt(p), driftAt(p), update(dt, o), shot(p, dir, kind), blast(p), reset() }
//   update o: { camera, hero (its position), heroGrounded, people: [positions], effects, shake(k) }
import * as THREE from 'three';
import { KICK } from './kickables.js';
import { play, setEnclosed, sofaAmbience } from '../fx/audio.js';

// The hollow (room metres, as SOFL): its walls, ceiling, the stair up through the seat, slits, seams.
const R = { x0: -2.30, x1: -1.47, z0: -0.774, z1: 1.715, ceil: 0.235, seat: 0.428 };
const STAIR = { x0: -1.62, z0: 1.0 }, HOLE = { z0: 1.19, z1: 1.62 };
const SLITS = [[-0.42, -0.30], [0.10, 0.22]], SEAMS = [0.053, 0.887];
export const SOFA_IN = {
  walk: { y: 2.4, w: 1.2, z0: -7.4, z1: 30 }, // the catwalk (game m: its top, width, from the back wall; its ends)
  stair: { step: 0.24, run: 0.6 }, // its steel stairs: each step up, each step along
  channel: { w: 6.6, curb: 0.28, level: 0.18, flow: 0.7 }, // the water channel: width, curb height, water level, flow m/s
  slow: 0.72, grip: { slime: 0.35, water: 0.6 }, // pace in the water; how well the feet hold on the slime and in water
  shake: 0.05, // the camera's shake under footsteps above
};
// The sluice: every `period` s (wall clock), `warn` s of klaxon, the water rising over `rise` s to `level`, held
// `hold` s, falling over `fall` s; anyone in the channel carried `push` m/s toward the culvert; the flow `flow` m/s.
export const SURGE = { period: 100, warn: 4, rise: 3, hold: 8, fall: 5, level: 0.8, push: 3.2, flow: 4 };

function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const rep = (t, x, y) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; return c; };

export function buildSofaInterior({ scene, solids, K, lite = false, canvas = null }) {
  const X0 = R.x0 * K, X1 = R.x1 * K, Z0 = R.z0 * K, Z1 = R.z1 * K, CEIL = R.ceil * K, SEAT = R.seat * K;
  const XC = (X0 + X1) / 2, HW = (X1 - X0) / 2, LEN = Z1 - Z0;
  const SPRING = 4.4, CROWN = Math.min(CEIL - 0.2, 5.55);
  const archY = (x) => SPRING + (CROWN - SPRING) * (1 - ((x - XC) / HW) ** 2);
  const C = SOFA_IN.channel, CH0 = X0 + 6.9, CH1 = CH0 + C.w; // (the channel, between the curbs)
  const rnd = seeded(5101), rand = (a, b) => a + (b - a) * rnd();
  const group = new THREE.Group(); group.name = 'sofa_interior';
  const coll = new THREE.Group(); coll.name = 'sofa_interior_solid';
  const HIDE = new THREE.MeshBasicMaterial({ visible: false });
  const boxes = [], tops = [], kicks = [];
  const BOUNDS = [X0 + 0.4, Z0 + 0.4, X1 - 0.4, Z1 - 0.4];
  scene.add(group);

  // ---- textures and materials ----
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  const brickTex = canvasTex(256, 256, (x, w, h) => { // (8 courses of bricks: a tile 1 m x 0.6 m)
    x.fillStyle = '#34404c'; x.fillRect(0, 0, w, h);
    const ch = h / 8, bw = w / 4.5;
    for (let r = 0; r < 8; r++) for (let i = -1; i < 6; i++) {
      const bx = i * bw + (r % 2) * bw / 2, v = rnd();
      x.fillStyle = `rgb(${64 + v * 34},${84 + v * 34},${108 + v * 38})`; x.fillRect(bx + 2, r * ch + 2, bw - 4, ch - 4);
      x.fillStyle = `rgba(0,0,0,${rnd() * 0.2})`; x.fillRect(bx + 2, r * ch + 2, bw - 4, ch - 4); x.fillStyle = 'rgba(190,215,235,0.22)'; x.fillRect(bx + 2, r * ch + 2, bw - 4, 3); // (a lit top edge on each brick: the painted look)
      for (let k = 0; k < 6; k++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '20,15,10' : '160,120,90'},0.25)`; x.fillRect(bx + 2 + rnd() * (bw - 6), r * ch + 2 + rnd() * (ch - 6), 2 + rnd() * 4, 1 + rnd() * 2); }
    }
  });
  const brickBump = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; const ch = h / 8, bw = w / 4.5; for (let r = 0; r < 8; r++) { x.fillRect(0, r * ch, w, 3); for (let i = -1; i < 6; i++) x.fillRect(i * bw + (r % 2) * bw / 2, r * ch, 3, ch); } });
  const grimeTex = canvasTex(512, 256, (x, w, h) => { // (over the bricks: dark low down, the slime line, wet streaks, rust, moss, cracks)
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(10,20,30,0.05)'); g.addColorStop(0.6, 'rgba(10,20,30,0)'); g.addColorStop(0.85, 'rgba(15,40,30,0.3)'); g.addColorStop(1, 'rgba(10,30,24,0.55)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(48,78,34,0.75)'; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 64; i++) x.lineTo((i / 64) * w, h * 0.86 - rnd() * h * 0.06 - Math.sin(i * 0.7) * 3); x.lineTo(w, h); x.fill();
    x.fillStyle = 'rgba(120,150,70,0.35)'; for (let i = 0; i <= 64; i++) x.fillRect((i / 64) * w, h * 0.84 - rnd() * h * 0.05, 8, 3);
    for (let i = 0; i < 26; i++) { const sx = rnd() * w, sw = 3 + rnd() * 14, sl = h * (0.25 + rnd() * 0.6), sg = x.createLinearGradient(0, 0, 0, sl); sg.addColorStop(0, 'rgba(15,25,35,0.3)'); sg.addColorStop(1, 'rgba(15,25,35,0)'); x.fillStyle = sg; x.fillRect(sx, 0, sw, sl); }
    for (let i = 0; i < 7; i++) { const rx = rnd() * w, rg = x.createLinearGradient(0, h * 0.1, 0, h * 0.7); rg.addColorStop(0, 'rgba(120,60,20,0.45)'); rg.addColorStop(1, 'rgba(120,60,20,0)'); x.fillStyle = rg; x.fillRect(rx, h * 0.1, 6 + rnd() * 10, h * 0.6); }
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${50 + rnd() * 30},${80 + rnd() * 40},30,${0.3 + rnd() * 0.3})`; x.beginPath(); x.ellipse(rnd() * w, h * (0.6 + rnd() * 0.35), 4 + rnd() * 14, 3 + rnd() * 8, 0, 0, Math.PI * 2); x.fill(); }
    x.strokeStyle = 'rgba(10,8,6,0.6)'; x.lineWidth = 1.2; for (let i = 0; i < 9; i++) { let cx = rnd() * w, cy = rnd() * h * 0.7; x.beginPath(); x.moveTo(cx, cy); for (let k = 0; k < 6; k++) { cx += rand(-12, 12); cy += rand(4, 16); x.lineTo(cx, cy); } x.stroke(); }
  });
  const concTex = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#62737e'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { const v = rnd(); x.fillStyle = `rgba(${v < 0.5 ? '30,30,28' : '140,138,130'},${0.1 + rnd() * 0.15})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 10; i++) { x.fillStyle = 'rgba(25,28,22,0.18)'; x.beginPath(); x.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 40, 6 + rnd() * 24, rnd() * 3, 0, Math.PI * 2); x.fill(); }
    x.strokeStyle = 'rgba(20,20,18,0.5)'; x.lineWidth = 1; for (let i = 0; i < 5; i++) { let cx = rnd() * w, cy = rnd() * h; x.beginPath(); x.moveTo(cx, cy); for (let k = 0; k < 8; k++) { cx += rand(-14, 14); cy += rand(-14, 14); x.lineTo(cx, cy); } x.stroke(); }
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, 0, w, 2); x.fillRect(0, 0, 2, h); // (the slab joints)
  });
  const bedTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#2c6a5e'; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${40 + rnd() * 40},${110 + rnd() * 50},${90 + rnd() * 30},${0.3 + rnd() * 0.4})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); } });
  const rustTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#5b5248'; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${120 + rnd() * 60},${55 + rnd() * 25},20,${0.2 + rnd() * 0.5})`; x.beginPath(); x.arc(rnd() * w, rnd() * h, 1 + rnd() * 5, 0, Math.PI * 2); x.fill(); } });
  const gratingTex = canvasTex(64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < w; i += 8) x.fillRect(i, 0, 3, h); for (let j = 0; j < h; j += 16) x.fillRect(0, j, w, 3); });
  gratingTex.colorSpace = THREE.NoColorSpace;
  const corrTex = canvasTex(32, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, k % 2 ? '#8b9093' : '#5a5f62'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 80; i++) { x.fillStyle = `rgba(130,70,30,${rnd() * 0.4})`; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 4); } });
  const sandTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c99462'; x.fillRect(0, 0, w, h); // (warm sandstone blocks: arches, rings round the outlets, door frames)
    for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '120,70,35' : '240,200,150'},${0.12 + rnd() * 0.2})`; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1 + rnd() * 3); }
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,230,190,0.35)'); g.addColorStop(0.25, 'rgba(255,230,190,0)'); g.addColorStop(0.8, 'rgba(60,30,10,0)'); g.addColorStop(1, 'rgba(60,30,10,0.4)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(70,40,20,0.7)'; x.lineWidth = 4; x.strokeRect(0, 0, w, h); });
  const M = {
    brick: std({ map: brickTex, bumpMap: brickBump, bumpScale: 1.5, roughness: 0.9, emissive: 0x1e3248 }), // (a little blue light of its own: shadows read blue, not black)
    vault: std({ map: rep(brickTex, 1, 1), bumpMap: brickBump, bumpScale: 1.2, color: 0xc8d4e0, roughness: 0.95, side: THREE.DoubleSide, emissive: 0x1a2c44 }),
    grime: new THREE.MeshStandardMaterial({ map: grimeTex, transparent: true, depthWrite: false, roughness: 0.4, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }),
    conc: std({ map: concTex, roughness: 0.85, emissive: 0x0a1820 }),
    concWet: std({ map: concTex, color: 0xa8bcc8, roughness: 0.35, emissive: 0x0c1c24 }),
    bed: std({ map: bedTex, roughness: 1 }),
    sand: std({ map: sandTex, roughness: 0.8, emissive: 0x24140a }),
    sand2: std({ map: sandTex, color: 0xe8c8a8, roughness: 0.8, emissive: 0x24140a }),
    copper: std({ color: 0xc8743a, metalness: 0.55, roughness: 0.35, emissive: 0x2a1006 }),
    pipe: std({ map: rustTex, color: 0xb0a494, metalness: 0.55, roughness: 0.55 }),
    pipeDark: std({ map: rustTex, color: 0x6c6a62, metalness: 0.6, roughness: 0.5 }),
    steel: std({ color: 0x7c8186, metalness: 0.8, roughness: 0.4 }),
    rust: std({ map: rustTex, metalness: 0.4, roughness: 0.75 }),
    grate: std({ map: gratingTex, alphaMap: gratingTex, alphaTest: 0.5, color: 0x6d7175, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }),
    corr: std({ map: corrTex, bumpMap: corrTex, bumpScale: 2, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }),
    wood: std({ color: 0x8a6a45, roughness: 0.9 }),
    yellow: std({ color: 0xd8b020, roughness: 0.6 }),
  };

  // ---- helpers ----
  const add = (geo, mat, x, y, z, ry = 0, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = !lite; m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r, h, seg = 20) => new THREE.CylinderGeometry(r, r, h, seg);
  const solid = (cx, y0, cz, w, h, d, ry = 0, kind = null) => {
    const m = new THREE.Mesh(box(w, h, d), HIDE); m.position.set(cx, y0 + h / 2, cz); m.rotation.y = ry; coll.add(m);
    m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); boxes.push(b); if (kind) tops.push({ b, kind }); return m;
  };
  const panel = (w, h, mat, x, y, z, ry, tx = 2.6, ty = 2.2) => { // (a flat wall panel, its texture tiled every tx m by ty m)
    const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tx, uv.getY(i) * h / ty); const m = add(g, mat, x, y, z, ry); m.castShadow = false; return m;
  };
  const glowTex = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const addMat = (map, color, opacity) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const sprite = (color, opacity, sx, sy) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); s.scale.set(sx, sy, 1); return s; };
  const pool = (x, z, sx, sz, color, opacity, y = 0.03) => { const m = add(new THREE.PlaneGeometry(sx, sz), addMat(glowTex, color, opacity), x, y, z); m.rotation.x = -Math.PI / 2; m.renderOrder = 3; m.castShadow = m.receiveShadow = false; return m; };
  const near = (x, z, r, list) => list.some(([a, b, c, d]) => x + r > a && x - r < c && z + r > b && z - r < d);
  const SLITZ = SLITS.map(([a, b]) => [a * K, b * K]), STAIRZ0 = STAIR.z0 * K - 1;

  // ======== 1. The tunnel ========
  // Brick walls up to the springing of the vault (cut round the slits), grime over them.
  const wallX = (x, ry, holes) => {
    let a = Z0; const segs = [];
    for (const [h0, h1] of holes) { if (h0 > a) segs.push([a, h0, 'full']); segs.push([h0, h1, 'slit']); a = h1; }
    if (a < Z1) segs.push([a, Z1, 'full']);
    const gx = x + Math.sign(XC - x) * 0.01;
    for (const [za, zb, kind] of segs) {
      const w = zb - za, zc = (za + zb) / 2;
      if (kind === 'full') { panel(w, SPRING, M.brick, x, SPRING / 2, zc, ry); panel(w, SPRING, M.grime, gx, SPRING / 2, zc, ry, 8, SPRING); }
      else { const y0 = 1.1, y1 = 2.1; panel(w, y0, M.brick, x, y0 / 2, zc, ry); panel(w, SPRING - y1, M.brick, x, (SPRING + y1) / 2, zc, ry); panel(w, y0, M.grime, gx, y0 / 2, zc, ry, 8, SPRING); }
    }
  };
  wallX(X0 + 0.07, Math.PI / 2, []); // (just in front of the room's own wood lining)
  wallX(X1 - 0.07, -Math.PI / 2, SLITZ.map(([a, b]) => [a - 0.05, b + 0.05]));
  // the end walls, round the doors (the near arm's door and the tunnel to the back sofa; the far arm's door)
  const wallZ = (z, ry, gaps) => {
    const gz = z + Math.sign(-z) * 0.01; let a = X0;
    for (const [g0, g1] of gaps) { if (g0 > a) { panel(g0 - a, SPRING, M.brick, (a + g0) / 2, SPRING / 2, z, ry); panel(g0 - a, SPRING, M.grime, (a + g0) / 2, SPRING / 2, gz, ry, 8, SPRING); } panel(g1 - g0, SPRING - 3.3, M.brick, (g0 + g1) / 2, (SPRING + 3.3) / 2, z, ry); a = g1; }
    if (a < X1) { panel(X1 - a, SPRING, M.brick, (a + X1) / 2, SPRING / 2, z, ry); panel(X1 - a, SPRING, M.grime, (a + X1) / 2, SPRING / 2, gz, ry, 8, SPRING); }
  };
  wallZ(Z0 + 0.07, 0, [[-51.9, -46.8]]);
  wallZ(Z1 - 0.07, Math.PI, [[-49.6, -43.7]]);
  // The vault: brick tiles following the arch, left open for the drain grates and the manhole over the stair.
  const grates = [];
  for (const s of SEAMS) for (const gx of [-52.6, XC, -40.2]) grates.push({ x: gx, z: s * K, w: 1.6, d: 1.4 });
  grates.push({ x: -51.0, z: 33.5, w: 1.6, d: 1.4 }, { x: XC, z: -12.5, w: 1.7, d: 1.7, round: true });
  const manhole = { x0: STAIR.x0 * K - 0.9, z0: HOLE.z0 * K - 0.8, z1: HOLE.z1 * K + 0.8 };
  { const NX = 26, NZ = Math.ceil(LEN / 1.5), dx = (X1 - X0) / NX, dz = LEN / NZ, pos = [], uv = [];
    const hole = (x, z) => grates.some((g) => Math.abs(x - g.x) < g.w / 2 && Math.abs(z - g.z) < g.d / 2) || (x > manhole.x0 && z > manhole.z0 && z < manhole.z1);
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const xa = X0 + i * dx, xb = xa + dx, za = Z0 + j * dz, zb = za + dz;
      if (hole((xa + xb) / 2, (za + zb) / 2)) continue;
      const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]].map(([x, z]) => [x, archY(x), z]);
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push((q[k][0] - X0) / 2.6, q[k][2] / 2.2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.vault); m.receiveShadow = true; group.add(m); }
  // arches: chunky sandstone blocks round the vault every 6 m, on block pilasters (none at the slits or over the stair)
  const ribZ = []; for (let z = Z0 + 3; z < Z1 - 2; z += 6) ribZ.push(z);
  const archAt = (z, depth = 0.55, thick = 0.34) => {
    const N = 17, xa0 = X0 + 0.02, xb0 = X1 - 0.02;
    for (let i = 0; i < N; i++) {
      const xa = xa0 + (i / N) * (xb0 - xa0), xb = xa0 + ((i + 1) / N) * (xb0 - xa0), ya = archY(xa), yb = archY(xb), L = Math.hypot(xb - xa, yb - ya), key = i === (N - 1) / 2;
      const m = add(box(L * 0.95, key ? thick * 1.35 : thick, key ? depth * 1.15 : depth), i % 2 ? M.sand : M.sand2, (xa + xb) / 2, (ya + yb) / 2 - thick / 2 + 0.02, z);
      m.rotation.z = Math.atan2(yb - ya, xb - xa); m.castShadow = false;
    }
  };
  const pilaster = (x, z) => { const s = Math.sign(XC - x); // (stacked blocks, a capital on top)
    for (let y = 0, k = 0; y < SPRING - 0.3; y += 0.55, k++) add(box(0.4, 0.52, k % 2 ? 0.62 : 0.72), k % 2 ? M.sand : M.sand2, x + s * 0.2, y + 0.26, z).castShadow = false;
    add(box(0.55, 0.3, 0.85), M.sand2, x + s * 0.26, SPRING - 0.15, z).castShadow = false;
    solid(x + s * 0.2, 0, z, 0.4, SPRING, 0.72, 0, 'concrete'); };
  for (const z of ribZ) {
    if (near(XC, z, 0.4, grates.map((g) => [g.x - 20, g.z - g.d / 2, g.x + 20, g.z + g.d / 2]))) continue;
    archAt(z); pilaster(X0, z);
    const slit = SLITZ.some(([a, b]) => z > a - 0.8 && z < b + 0.8);
    if (!slit && z < STAIRZ0) pilaster(X1, z);
  }
  // The floor: concrete ledges, the channel's silty bed, the curbs (wet, slimy beside), the water.
  { const fl = (x0, x1, mat) => { const m = add(new THREE.PlaneGeometry(x1 - x0, LEN), mat, (x0 + x1) / 2, 0.006, (Z0 + Z1) / 2); m.rotation.x = -Math.PI / 2; m.castShadow = false; m.material = mat.clone(); m.material.map = rep(mat.map, (x1 - x0) / 3, LEN / 3); m.material.polygonOffset = true; m.material.polygonOffsetFactor = -1; };
    fl(X0, CH0 - 0.35, M.conc); fl(CH1 + 0.35, X1, M.conc); fl(CH0, CH1, M.bed);
    for (const cx of [CH0 - 0.175, CH1 + 0.175]) {
      add(box(0.35, C.curb, LEN - 0.4), M.concWet, cx, C.curb / 2, (Z0 + Z1) / 2).castShadow = false;
      solid(cx, 0, (Z0 + Z1) / 2, 0.35, C.curb, LEN - 0.4, 0, 'concrete');
      const slime = add(new THREE.PlaneGeometry(0.9, LEN - 0.4), new THREE.MeshStandardMaterial({ color: 0x3e5a2a, roughness: 0.2, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), cx + Math.sign(cx - XC) * 0.6, 0.012, (Z0 + Z1) / 2); slime.rotation.x = -Math.PI / 2; slime.castShadow = false;
    }
  }
  const waterTex = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#3aa8a0'; x.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { x.strokeStyle = `rgba(${150 + rnd() * 60},${230 + rnd() * 25},${220 + rnd() * 35},${0.15 + rnd() * 0.3})`; x.lineWidth = 1 + rnd() * 2; x.beginPath(); const sx = rnd() * w, sy = rnd() * h; x.moveTo(sx, sy); x.bezierCurveTo(sx + rand(-8, 8), sy + 20, sx + rand(-8, 8), sy + 40, sx + rand(-10, 10), sy + 60 + rnd() * 40); x.stroke(); } }, [2, LEN / 6]);
  const foamTex = canvasTex(128, 256, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(230,235,220,${0.1 + rnd() * 0.35})`; x.beginPath(); x.ellipse(rnd() * w, rnd() * h, 1 + rnd() * 5, 4 + rnd() * 18, 0, 0, Math.PI * 2); x.fill(); } }, [2, LEN / 8]);
  const water = add(new THREE.PlaneGeometry(C.w, LEN - 0.2), std({ map: waterTex, color: 0x6fdcd2, emissive: 0x08504f, roughness: 0.45, metalness: 0, transparent: true, opacity: 0.7, depthWrite: false }), (CH0 + CH1) / 2, C.level, (Z0 + Z1) / 2);
  water.rotation.x = -Math.PI / 2; water.castShadow = false; water.renderOrder = 2;
  const foam = add(new THREE.PlaneGeometry(C.w - 0.2, LEN - 0.2), new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.5, depthWrite: false, color: 0xe8fffa }), (CH0 + CH1) / 2, C.level + 0.01, (Z0 + Z1) / 2);
  foam.rotation.x = -Math.PI / 2; foam.castShadow = foam.receiveShadow = false; foam.renderOrder = 3;
  // caustics: a bright web of light rippling over the channel's bed (two layers sliding past each other)
  const causTex = canvasTex(256, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(200,255,250,0.9)'; x.lineCap = 'round';
    const pts = Array.from({ length: 22 }, () => [rnd() * w, rnd() * h]);
    for (const [px, py] of pts) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const cx = px + dx * w, cy = py + dy * h; x.lineWidth = 1.5 + rnd() * 2.5; x.beginPath(); const r = 18 + rnd() * 20; for (let k = 0; k <= 9; k++) { const a = (k / 9) * Math.PI * 2, rr = r * (0.75 + 0.5 * Math.sin(k * 2.3 + px)); x[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.stroke(); } }, [C.w / 3, LEN / 3]);
  const caustics = [0, 1].map((i) => { const m = add(new THREE.PlaneGeometry(C.w, LEN - 0.2), addMat(i ? rep(causTex, C.w / 4.3, LEN / 4.3) : causTex, 0x9ff8f0, lite ? 0.25 : 0.3), (CH0 + CH1) / 2, 0.02 + i * 0.005, (Z0 + Z1) / 2); m.rotation.x = -Math.PI / 2; m.castShadow = m.receiveShadow = false; m.renderOrder = 1; m.material.side = THREE.FrontSide; return m; });
  // bright rims where the water meets the curbs (the painted look)
  const rims = [CH0 + 0.07, CH1 - 0.07].map((x) => { const m = add(new THREE.PlaneGeometry(0.14, LEN - 0.3), addMat(rep(foamTex, 0.3, LEN / 4), 0xf0fffc, 0.8), x, C.level + 0.014, (Z0 + Z1) / 2); m.rotation.x = -Math.PI / 2; m.castShadow = m.receiveShadow = false; m.renderOrder = 4; return m; });
  // junk sunk on the bed, seen through the water
  { const glass = std({ color: 0x3f9a5a, roughness: 0.15, transparent: true, opacity: 0.75 }), tyre = std({ color: 0x1c2426, roughness: 0.8 });
    for (const [x, z, r] of [[-47.2, -9, 0.4], [-45.1, 6.5, 2.1], [-48.4, 24, 1.2], [-44.4, 31, 2.8]]) { const b = add(new THREE.CylinderGeometry(0.035, 0.045, 0.28, 10), glass, x, 0.05, z); b.rotation.set(Math.PI / 2, 0, r); }
    add(new THREE.TorusGeometry(0.32, 0.12, 8, 18), tyre, -44.8, 0.1, -3.5).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.32, 0.12, 8, 18), tyre, -47.6, 0.1, 18.5).rotation.set(Math.PI / 2 - 0.3, 0, 0);
    for (const [x, z] of [[-46.2, 13], [-48.1, -14]]) { const n = add(new THREE.PlaneGeometry(0.4, 0.3), std({ color: 0xd8d0b8, roughness: 1, side: THREE.DoubleSide }), x, 0.025, z); n.rotation.set(-Math.PI / 2, 0, rnd() * 3); } }
  const runnels = [];
  const runnel = (xa, xb, z, w) => { const m = add(new THREE.PlaneGeometry(xb - xa, w), new THREE.MeshStandardMaterial({ map: rep(waterTex, (xb - xa) / 2, 1), color: 0x9ff0e4, emissive: 0x0a5a58, roughness: 0.3, metalness: 0, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), (xa + xb) / 2, 0.02, z); m.rotation.x = -Math.PI / 2; m.castShadow = false; runnels.push(m); };

  // ======== 2. Pipes, valves, downpipes, the outfall ========
  const pipes = []; // { a, b, r, steam } (shot: a leak)
  const pipeRun = (x, y, za, zb, r, mat, steam = false) => {
    const L = zb - za, wallAt = x < XC ? X0 : X1, m = add(cyl(r, L, 18), mat, x, y, (za + zb) / 2); m.rotation.x = Math.PI / 2; m.castShadow = false;
    for (let z = za + 1; z < zb - 0.5; z += 3) { const f = add(cyl(r * 1.25, 0.12, 18), M.pipeDark, x, y, z); f.rotation.x = Math.PI / 2; f.castShadow = false; add(box(Math.abs(x - wallAt) + 0.05, 0.08, 0.1), M.steel, (x + wallAt) / 2, y - r - 0.04, z); }
    const cap = add(cyl(r * 1.3, 0.1, 18), M.pipeDark, x, y, zb); cap.rotation.x = Math.PI / 2;
    pipes.push({ a: new THREE.Vector3(x, y, za), b: new THREE.Vector3(x, y, zb), r, steam });
  };
  pipeRun(X0 + 0.3, 1.0, Z0 + 0.3, Z1 - 0.3, 0.25, M.pipe); // (the back wall's run low, under the catwalk, clear of heads on it)
  pipeRun(X0 + 0.22, 1.65, Z0 + 0.3, Z1 - 0.3, 0.14, M.pipeDark, true);
  pipeRun(X1 - 0.35, 3.6, Z0 + 0.3, STAIRZ0 - 0.6, 0.3, M.pipe);
  pipeRun(X1 - 0.25, 2.9, Z0 + 0.3, STAIRZ0 - 0.6, 0.17, M.pipeDark, true);
  for (const ox of [-2.3, 2.3]) { const x = XC + ox, y = archY(x) - 0.62, r = 0.2, za = Z0 + 0.2, zb = Z1 - 0.2; // (two copper mains under the crown)
    add(cyl(r, zb - za, 20), M.copper, x, y, (za + zb) / 2).rotation.x = Math.PI / 2;
    for (let z = za + 1.5; z < zb; z += 3) { add(cyl(r * 1.22, 0.14, 20), M.pipeDark, x, y, z).rotation.x = Math.PI / 2; add(cyl(0.025, archY(x) - y - r, 6), M.steel, x, (archY(x) + y + r) / 2, z); }
    pipes.push({ a: new THREE.Vector3(x, y, za), b: new THREE.Vector3(x, y, zb), r, steam: false }); }
  const valves = [];
  const valve = (x, y, z, side) => { const g = new THREE.Group(); g.position.set(x, y, z); group.add(g);
    const stem = new THREE.Mesh(cyl(0.05, 0.4, 8), M.steel); stem.rotation.z = Math.PI / 2; stem.position.x = side * 0.2; g.add(stem);
    const w = new THREE.Group(); w.position.x = side * 0.42; w.rotation.y = Math.PI / 2; g.add(w);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 24), std({ color: 0xa82a22, roughness: 0.5, metalness: 0.4 })); w.add(rim);
    for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(box(0.56, 0.04, 0.04), rim.material); sp.rotation.z = i * Math.PI / 4; w.add(sp); }
    valves.push(w); };
  valve(X1 - 0.6, 3.6, -14, -1); valve(X1 - 0.6, 3.6, 10.5, -1); valve(X0 + 0.55, 1.0, 20, 1);
  // copper spouts down from the vault over the curbs, pouring into the channel; a runnel from each downpipe
  const spills = [], pours = [];
  const fallTex = canvasTex(64, 256, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 80; i++) { x.fillStyle = `rgba(220,255,250,${0.2 + rnd() * 0.6})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 4, 10 + rnd() * 60); } });
  fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, color: 0xc8fff6, toneMapped: false });
  const spoutPipe = (cx, z, s) => { const top = archY(cx), mY = 2.05, mx = cx + s * 0.5; // (s: toward the channel)
    add(cyl(0.16, top - mY, 16), M.copper, cx, (top + mY) / 2, z).castShadow = false;
    const el = add(cyl(0.16, 0.5, 16), M.copper, cx + s * 0.25, mY - 0.02, z); el.rotation.z = Math.PI / 2; el.castShadow = false;
    add(new THREE.SphereGeometry(0.17, 12, 8), M.copper, cx, mY - 0.02, z).castShadow = false;
    const lip = add(new THREE.TorusGeometry(0.16, 0.04, 6, 16), M.pipeDark, mx, mY - 0.02, z); lip.rotation.y = Math.PI / 2;
    for (const a of [0, Math.PI / 2]) { const f = add(new THREE.PlaneGeometry(0.26, 1), fallMat, mx + s * 0.08, 0, z); f.rotation.y = a; f.castShadow = f.receiveShadow = false; f.renderOrder = 4; f.userData.top = mY - 0.1; pours.push(f); }
    solid(cx, 0, z, 0.35, 2.3, 0.4);
    spills.push(new THREE.Vector3(mx + s * 0.08, 0, z)); };
  for (const z of [-3, 15, 27]) spoutPipe(CH0 - 0.175, z, 1);
  for (const z of [-15.5, 9, 29]) spoutPipe(CH1 + 0.175, z, -1);
  for (const z of [-6.5, 28.5]) { add(cyl(0.12, SPRING - 0.4, 12), M.pipeDark, X0 + 0.12, (SPRING + 0.4) / 2, z).castShadow = false; runnel(X0 + 0.5, CH0 - 0.35, z, 0.7); }
  // the big outlet in the front wall: a round tunnel mouth in a ring of sandstone, water sheeting out across the ledge
  const OUT = { y: 1.35, z: 16.8, r: 1.05 };
  { const m = add(new THREE.CylinderGeometry(OUT.r, OUT.r, 1.4, 28, 1, true), std({ map: rep(corrTex, 6, 1), metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x081820 }), X1 - 0.7, OUT.y, OUT.z); m.rotation.z = Math.PI / 2; m.castShadow = false;
    const depth = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, '#02060c'); g.addColorStop(0.6, '#0a2238'); g.addColorStop(1, '#1e5068'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    add(new THREE.CircleGeometry(OUT.r, 28), new THREE.MeshBasicMaterial({ map: depth }), X1 - 0.1, OUT.y, OUT.z, -Math.PI / 2).castShadow = false;
    const NB = 16; for (let i = 0; i < NB; i++) { const a = (i / NB) * Math.PI * 2, rr = OUT.r + 0.22, b = add(box(0.3, 0.42, 0.36), i % 2 ? M.sand : M.sand2, X1 - 0.17, OUT.y + Math.sin(a) * rr, OUT.z + Math.cos(a) * rr); b.rotation.x = -a; b.castShadow = false; }
    for (const s of [-1, 1]) solid(X1 - 0.7, 0.3, OUT.z + s * (OUT.r + 0.05), 1.4, 2.2, 0.15);
    solid(X1 - 0.7, OUT.y + OUT.r - 0.05, OUT.z, 1.4, 0.3, 2.2);
    runnel(CH1 + 0.35, X1 - 0.3, OUT.z, 1.6); }
  const fall = (() => { // (the sheet pouring off the outlet's lip: a curved ribbon, the streaks running down it)
    const lip = OUT.y - OUT.r + 0.1, g = new THREE.PlaneGeometry(1.5, 1, 1, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = 0.5 - p.getY(i); p.setXYZ(i, -1.0 * Math.sqrt(t), lip - t * (lip - 0.03), p.getX(i)); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, fallMat); m.position.set(X1 - 1.4, 0, OUT.z); m.renderOrder = 4; group.add(m);
    const mist = sprite(0xc8f8f0, 0.25, 2.6, 1.2); mist.position.set(X1 - 2.4, 0.35, OUT.z); mist.material.blending = THREE.NormalBlending; group.add(mist);
    return { m, mist };
  })();

  // ======== 3. Light down through the grates; lamps; the beacon ========
  const shaftTex = canvasTex(64, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.85)'; for (let i = 0; i < w; i += 11) x.fillRect(i, 0, 4, h); const s = x.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.2, 'rgba(0,0,0,0)'); s.addColorStop(0.8, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = s; x.fillRect(0, 0, w, h); });
  const shaftMat = addMat(shaftTex, 0xd0f0ff, lite ? 0.12 : 0.17); // (cool daylight down through the grates)
  for (const g of grates) {
    const y = archY(g.x);
    const fr = new THREE.Group(); fr.position.set(g.x, y, g.z); group.add(fr);
    if (g.round) { const r = g.w / 2, rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 8, 28), M.rust); rim.rotation.x = Math.PI / 2; fr.add(rim); // (a round grate, its bars across)
      for (let i = -3; i <= 3; i++) { const x = (i / 4) * r, L = 2 * Math.sqrt(r * r - x * x); const b = new THREE.Mesh(box(0.06, 0.1, L), M.rust); b.position.set(x, 0.02, 0); fr.add(b); }
      const b2 = new THREE.Mesh(box(g.w, 0.1, 0.07), M.rust); b2.position.y = 0.03; fr.add(b2); }
    else for (const [w, d, ox, oz] of [[g.w + 0.2, 0.12, 0, g.d / 2], [g.w + 0.2, 0.12, 0, -g.d / 2], [0.12, g.d, g.w / 2, 0], [0.12, g.d, -g.w / 2, 0]]) { const b = new THREE.Mesh(box(w, 0.15, d), M.rust); b.position.set(ox, 0, oz); fr.add(b); }
    if (!g.round) for (let i = -3; i <= 3; i++) { const b = new THREE.Mesh(box(0.06, 0.12, g.d), M.rust); b.position.set(i * g.w / 7, 0.02, 0); fr.add(b); }
    const sky = new THREE.Mesh(g.round ? new THREE.CircleGeometry(g.w / 2, 24) : new THREE.PlaneGeometry(g.w, g.d), new THREE.MeshBasicMaterial({ color: 0xeafaff, toneMapped: false, side: THREE.DoubleSide })); sky.rotation.x = Math.PI / 2; sky.position.y = Math.min(CEIL - 0.03, y + 0.5) - y; fr.add(sky);
    for (const a of [0, Math.PI / 2]) { const sg = new THREE.PlaneGeometry(1, 1), p = sg.attributes.position; for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0; p.setX(i, p.getX(i) * (top ? g.w * 0.9 : g.w * 1.5)); p.setY(i, (p.getY(i) + 0.5) * y - y); if (!top) p.setZ(i, 0.5); } const sm = new THREE.Mesh(sg, shaftMat); sm.position.set(g.x, y, g.z); sm.rotation.y = a; sm.renderOrder = 4; group.add(sm); }
    pool(g.x + 0.2, g.z + 0.4, g.w * 1.8, g.d * 1.8, 0xc0ecff, 0.3, g.x > CH0 && g.x < CH1 ? C.level + 0.02 : 0.03);
  }
  // the manhole's rim round the opening over the stair
  { const mx = (manhole.x0 + X1) / 2, mz = (manhole.z0 + manhole.z1) / 2, my = archY(manhole.x0) - 0.05;
    for (const [w, d, ox, oz] of [[X1 - manhole.x0, 0.2, 0, (manhole.z1 - manhole.z0) / 2], [X1 - manhole.x0, 0.2, 0, -(manhole.z1 - manhole.z0) / 2], [0.2, manhole.z1 - manhole.z0, -(X1 - manhole.x0) / 2, 0]]) add(box(w, 0.25, d), M.rust, mx + ox, my, mz + oz).castShadow = false; }
  // caged work lamps on the walls, a cable sagging between them
  const lamps = [];
  const lampAt = (x, z, side) => {
    const y = 3.25, g = new THREE.Group(); g.position.set(x, y, z); group.add(g);
    const arm = new THREE.Mesh(box(0.35, 0.06, 0.06), M.steel); arm.position.x = side * 0.17; g.add(arm);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, toneMapped: false }); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), bulbMat); bulb.position.set(side * 0.38, -0.1, 0); g.add(bulb);
    const cage = new THREE.Group(); cage.position.copy(bulb.position); g.add(cage);
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 4, 14), M.steel); r.rotation.y = (i * Math.PI) / 4; cage.add(r); }
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.12, 14, 1, true), std({ color: 0x2f3a33, metalness: 0.5, side: THREE.DoubleSide })); hood.position.set(side * 0.38, 0.02, 0); g.add(hood);
    const halo = sprite(0xffd890, 0.6, 1.4, 1.4); halo.position.copy(bulb.position); g.add(halo);
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), addMat(glowTex, 0xffc070, 0.2)); wash.position.set(0.04 * side, -0.6, 0); wash.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; wash.renderOrder = 3; g.add(wash);
    const fl = pool(x + side * 2.2, z, 6, 5, 0xffc070, 0.3);
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 6), addMat(glowTex, 0xffe0a0, 0.35)); glint.rotation.x = -Math.PI / 2; glint.position.set(side > 0 ? CH0 + 1.2 : CH1 - 1.2, C.level + 0.015, z); glint.renderOrder = 4; group.add(glint);
    lamps.push({ bulbMat, halo, wash, fl, glint, flick: rnd() < 0.4, t: rand(1, 6), f: 0, k: 1, pos: new THREE.Vector3(x + side * 0.38, y, z), side });
  };
  const LAMPZ = [[-1, [-15, 0, 19.5]]]; // (the back wall has string lights instead, clear of heads on the catwalk)
  for (const [side, zs] of LAMPZ) for (const z of zs) lampAt(side > 0 ? X0 + 0.02 : X1 - 0.02, z, side);
  const cableMat = std({ color: 0x1b1b1b });
  for (const [side, zs] of LAMPZ) for (let i = 0; i < zs.length - 1; i++) { const x = side > 0 ? X0 + 0.08 : X1 - 0.08; const y = side > 0 ? 4.15 : 3.35, c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, y, zs[i]), new THREE.Vector3(x, y - 0.35, (zs[i] + zs[i + 1]) / 2), new THREE.Vector3(x, y, zs[i + 1])]); add(new THREE.TubeGeometry(c, 20, 0.025, 4), cableMat, 0, 0, 0).castShadow = false; }
  // warm string lights along the back wall above the catwalk, sagging between hooks
  const fairy = { mats: [] };
  { const bulbGeo = new THREE.SphereGeometry(0.05, 8, 6), hooks = []; for (let z = Z0 + 2.5; z < Z1 - 2; z += 3.2) hooks.push(z);
    const haloMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffc878, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    fairy.halo = haloMat;
    for (let i = 0; i < hooks.length - 1; i++) {
      const za = hooks[i], zb = hooks[i + 1], x = X0 + 0.14, y = 4.3, c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, y, za), new THREE.Vector3(x + 0.04, y - 0.35, (za + zb) / 2), new THREE.Vector3(x, y, zb)]);
      add(new THREE.TubeGeometry(c, 16, 0.012, 3), cableMat, 0, 0, 0).castShadow = false;
      for (let k = 1; k < 6; k++) { const pt = c.getPoint(k / 6), m = new THREE.MeshBasicMaterial({ color: 0xffd89a, toneMapped: false }); fairy.mats.push(m); const b = add(bulbGeo, m, pt.x, pt.y - 0.06, pt.z); b.castShadow = false;
        if (!lite) { const h = new THREE.Sprite(haloMat); h.scale.set(0.7, 0.7, 1); h.position.set(pt.x + 0.05, pt.y - 0.06, pt.z); group.add(h); } }
      const w = add(new THREE.PlaneGeometry(3.2, 1.8), addMat(glowTex, 0xffb060, 0.16), X0 + 0.03, 4.0, (za + zb) / 2, Math.PI / 2); w.castShadow = w.receiveShadow = false; w.renderOrder = 3;
    } }
  // the culvert's mouth at the near end, barred, the channel running into it, the emergency beacon over it
  const CULV = { x0: -46.4, x1: -43.4 };
  { const mouthMat = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); const g = x.createRadialGradient(w / 2, h, 4, w / 2, h, h); g.addColorStop(0, 'rgba(30,34,28,1)'); g.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, h); x.lineTo(0, h * 0.4); x.quadraticCurveTo(w / 2, -h * 0.2, w, h * 0.4); x.lineTo(w, h); x.fill(); }) });
    const mw = CULV.x1 - CULV.x0; add(new THREE.PlaneGeometry(mw, 2.2), mouthMat, (CULV.x0 + CULV.x1) / 2, 1.1, Z0 + 0.1).castShadow = false;
    for (let i = 0; i <= 8; i++) add(cyl(0.04, 2.2, 6), M.rust, CULV.x0 + (i / 8) * mw, 1.1, Z0 + 0.17);
    add(box(mw + 0.4, 0.15, 0.15), M.rust, (CULV.x0 + CULV.x1) / 2, 2.2, Z0 + 0.17); }
  const frame = (x0, x1, h, z, dz) => { // (sandstone jambs and a lintel of blocks round an opening in an end wall)
    for (const x of [x0 - 0.22, x1 + 0.22]) for (let y = 0, k = 0; y < h; y += 0.5, k++) add(box(0.44, 0.48, 0.3), k % 2 ? M.sand : M.sand2, x, y + 0.24, z + dz * 0.12).castShadow = false;
    const n = Math.max(3, Math.round((x1 - x0 + 0.9) / 0.6)); for (let i = 0; i < n; i++) { const w = (x1 - x0 + 0.88) / n, key = i === (n - 1) >> 1; add(box(w * 0.94, key ? 0.6 : 0.48, 0.32), i % 2 ? M.sand : M.sand2, x0 - 0.44 + w * (i + 0.5), h + 0.24, z + dz * 0.12).castShadow = false; } };
  frame(CULV.x0, CULV.x1, 2.2, Z0, 1); frame(-49.6, -43.7, 3.3, Z1, -1);
  const beacon = (() => { const x = (CULV.x0 + CULV.x1) / 2, y = 3.0, z = Z0 + 0.25, g = new THREE.Group(); g.position.set(x, y, z); group.add(g);
    g.add(new THREE.Mesh(cyl(0.12, 0.08, 14), M.steel));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.85, toneMapped: false })); dome.position.y = 0.04; g.add(dome);
    const halo = sprite(0xff3020, 0.5, 1.6, 1.6); halo.position.y = 0.08; g.add(halo);
    const sweep = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.2), addMat(glowTex, 0xff2a1a, 0)); sweep.position.set(0, 0.08, 4); sweep.rotation.x = -Math.PI / 2; sweep.renderOrder = 4; const spin = new THREE.Group(); spin.add(sweep); g.add(spin);
    const floor = pool(x, Z0 + 3, 8, 6, 0xff2a1a, 0.0);
    return { halo, spin, sweep, floor }; })();

  // ======== 4. The sluice gate (its surge on the clock) ========
  const GATE = { z: 36.5 };
  const gate = (() => { const g = new THREE.Group(); group.add(g);
    const stripe = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#d8b020'; x.fillRect(0, 0, w, h); x.fillStyle = '#1a1a1a'; for (let i = -64; i < 128; i += 24) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 12, 0); x.lineTo(i + 12 - 64, h); x.lineTo(i - 64, h); x.fill(); } }, [1, 4]);
    const postMat = std({ map: stripe, roughness: 0.6 });
    for (const x of [CH0 - 0.175, CH1 + 0.175]) { add(box(0.32, 3.4, 0.32), postMat, x, 1.7, GATE.z); solid(x, 0, GATE.z, 0.32, 3.4, 0.32, 0, 'metal'); }
    add(box(C.w + 0.7, 0.35, 0.4), M.steel, (CH0 + CH1) / 2, 3.4, GATE.z);
    const plateTex = canvasTex(256, 128, (x, w, h) => { x.drawImage(rustTex.image, 0, 0, w, h); x.fillStyle = 'rgba(30,30,30,0.6)'; for (let i = 0; i < w; i += 32) x.fillRect(i, 0, 3, h); x.fillStyle = '#e8e0c8'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center'; x.fillText('SLUICE 3', w / 2, 52); x.font = 'bold 15px sans-serif'; x.fillText('KEEP CLEAR WHEN ALARM SOUNDS', w / 2, 84); });
    const plate = new THREE.Mesh(box(C.w, 1.6, 0.12), std({ map: plateTex, metalness: 0.5, roughness: 0.6 })); plate.position.set((CH0 + CH1) / 2, -0.25, GATE.z); g.add(plate);
    for (const x of [CH0 + 1, CH1 - 1]) { const ch = new THREE.Mesh(cyl(0.03, 2.6, 6), M.steel); ch.position.set(x, 2.1, GATE.z); g.add(ch); }
    const gush = new THREE.Mesh(new THREE.PlaneGeometry(C.w - 0.2, 3), new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, color: 0xe8f2ee })); gush.rotation.x = -Math.PI / 2; gush.position.set((CH0 + CH1) / 2, C.level + 0.25, GATE.z - 1.6); gush.renderOrder = 4; g.add(gush);
    add(box(0.7, 1.3, 0.45), std({ color: 0x55635a, roughness: 0.6, metalness: 0.4 }), CH1 + 1.4, 0.65, GATE.z - 1.5); solid(CH1 + 1.4, 0, GATE.z - 1.5, 0.7, 1.3, 0.45, 0, 'metal'); // (its control box)
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x401010, toneMapped: false }); add(new THREE.SphereGeometry(0.07, 10, 8), lampMat, CH1 + 1.4, 1.38, GATE.z - 1.5);
    return { plate, gush, lampMat }; })();

  // ======== 5. Cover, rubbish kicked about, the catwalk and its stairs, the culvert block, the big pipe ========
  { const bag = new THREE.SphereGeometry(1, 12, 8), bm = std({ color: 0x8a7a58, roughness: 1 }); const x0 = -53.6, z0 = -11.2; // (sandbags)
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) { const m = add(bag, bm, x0 + 0.3 + i * 0.62 + r * 0.31, 0.17 + r * 0.3, z0 + rand(-0.05, 0.05)); m.scale.set(0.34, 0.17, 0.26); m.rotation.y = rand(-0.2, 0.2); }
    solid(x0 + 1.2, 0, z0, 2.6, 0.9, 0.55, 0, 'fabric'); }
  const drumTex = canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#2f5c8a'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(0, h * 0.3, w, 3); x.fillRect(0, h * 0.7, w, 3); for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(140,70,30,${rnd() * 0.5})`; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1 + rnd() * 4); } });
  const drumMat = std({ map: drumTex, metalness: 0.5, roughness: 0.55 });
  for (const [x, z] of [[-51.4, 19.6], [-50.75, 20.3], [-51.5, 20.6]]) { add(cyl(0.29, 0.88, 22), drumMat, x, 0.44, z); solid(x, 0, z, 0.5, 0.88, 0.5, 0, 'metal'); }
  { for (let k = 0; k < 6; k++) { const g = new THREE.Group(); g.position.set(-53.3, k * 0.145, 33.2); g.rotation.y = rand(-0.08, 0.08); group.add(g); for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(box(1.2, 0.022, 0.15), M.wood); b.position.set(0, 0.123, -0.42 + i * 0.21); g.add(b); } for (const z of [-0.4, 0, 0.4]) { const b = new THREE.Mesh(box(1.2, 0.1, 0.1), M.wood); b.position.set(0, 0.06, z); g.add(b); } } // (pallets)
    solid(-53.3, 0, 33.2, 1.25, 0.88, 1.05, 0, 'wood'); }
  { const g = new THREE.Group(); g.position.set(-39.3, 0.62, 10.6); g.rotation.z = Math.PI / 2; group.add(g); for (const y of [-0.38, 0.38]) { const d = new THREE.Mesh(cyl(0.62, 0.05, 24), M.wood); d.position.y = y; g.add(d); } g.add(new THREE.Mesh(cyl(0.3, 0.76, 16), std({ color: 0x1a1a1a, roughness: 0.6 }))); solid(-39.3, 0, 10.6, 0.82, 1.24, 1.24, 0, 'wood'); } // (a cable reel)
  { const pm = std({ map: rep(concTex, 1, 1), roughness: 0.9, side: THREE.DoubleSide }); for (const [y, z] of [[0.45, 21.1], [0.45, 22.1], [1.22, 21.6]]) { const m = add(new THREE.CylinderGeometry(0.45, 0.45, 0.95, 20, 1, true), pm, -41.5, y, z); m.rotation.z = Math.PI / 2; const inn = add(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 20, 1, true), std({ color: 0x3a4650, roughness: 1, side: THREE.BackSide }), -41.5, y, z); inn.rotation.z = Math.PI / 2; for (const s of [-1, 1]) { const r = add(new THREE.RingGeometry(0.36, 0.45, 20), pm, -41.5 + s * 0.475, y, z, s * Math.PI / 2); r.castShadow = false; } } solid(-41.5, 0, 21.6, 0.95, 1.67, 1.9, 0, 'concrete'); } // (concrete pipe sections)
  { const cm = std({ color: 0x7a6040, roughness: 0.9 }); add(box(0.8, 0.8, 0.8), cm, -38.6, 0.4, -16.4); add(box(0.8, 0.8, 0.8), cm, -38.5, 1.2, -16.3, 0.2); solid(-38.6, 0, -16.4, 0.85, 1.6, 0.85, 0, 'wood'); } // (crates)
  const kick = (obj, opts) => { group.add(obj); kicks.push(KICK.add(obj, { bounds: BOUNDS, ...opts })); return obj; };
  const at = (x, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; return g; };
  const canTex = (c) => canvasTex(64, 32, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.8)'; x.fillRect(0, h * 0.45, w, 4); x.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 20; i++) x.fillRect(rnd() * w, rnd() * h, 3, 2); });
  const can = (c) => { const g = new THREE.Group(); const m = new THREE.Mesh(cyl(0.033, 0.12, 14), [std({ map: canTex(c), metalness: 0.6, roughness: 0.35 }), M.steel, M.steel]); m.rotation.z = Math.PI / 2; m.position.y = 0.033; m.scale.y = rand(0.7, 1); g.add(m); return g; };
  for (const [x, z, c] of [[-52.2, -2.0, '#b02020'], [-40.5, 4.0, '#1f6a2a'], [-53.0, 25.0, '#d0a020'], [-38.8, 19.5, '#2050a0']]) { const g = can(c); g.position.set(x, 0, z); g.rotation.y = rnd() * 6; kick(g, { r: 0.12, h: 0.07, mode: 'slide', mass: 0.2 }); }
  { const g = at(-41.0, -14.5); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.24, 14), std({ color: 0x9ad0d8, roughness: 0.15, transparent: true, opacity: 0.55 })); b.rotation.z = Math.PI / 2; b.position.y = 0.04; g.add(b); kick(g, { r: 0.15, h: 0.08, mode: 'slide', mass: 0.1 }); }
  { const g = at(-54.8, 4.0); const geo = new THREE.IcosahedronGeometry(0.12, 1), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.75 + rnd() * 0.4; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } geo.computeVertexNormals(); const m = new THREE.Mesh(geo, std({ color: 0xcfc8b4, roughness: 1, flatShading: true })); m.position.y = 0.1; g.add(m); kick(g, { r: 0.13, h: 0.2, mode: 'slide', mass: 0.1 }); }
  const coinMat = std({ color: 0xc8892e, metalness: 0.9, roughness: 0.3 });
  for (const [x, z] of [[-45.8, 8.2], [-47.1, -6.6], [-44.3, 26.4]]) { const g = at(x, z, rnd() * 6); const c = new THREE.Mesh(cyl(0.011, 0.002, 16), coinMat); c.position.y = 0.002; g.add(c); kick(g, { r: 0.05, h: 0.01, mode: 'slide', mass: 0.3 }); }

  // The catwalk along the back wall (steel grating, a railing on its open side), steel stairs at each end.
  const W = SOFA_IN.walk, wx = X0 + 0.4 + W.w / 2, wTop = W.y;
  { const deckMat = M.grate.clone(); deckMat.map = rep(gratingTex, W.w / 0.4, (W.z1 - W.z0) / 0.4); deckMat.alphaMap = deckMat.map;
    add(box(W.w, 0.06, W.z1 - W.z0), deckMat, wx, wTop - 0.03, (W.z0 + W.z1) / 2).castShadow = false;
    for (const x of [wx - W.w / 2 + 0.04, wx + W.w / 2 - 0.04]) add(box(0.08, 0.2, W.z1 - W.z0), M.steel, x, wTop - 0.1, (W.z0 + W.z1) / 2);
    for (let z = W.z0 + 1; z < W.z1; z += 3) { add(box(W.w, 0.08, 0.08), M.steel, wx, wTop - 0.2, z); const br = add(box(0.06, 1.3, 0.06), M.steel, X0 + 0.7, wTop - 0.8, z); br.rotation.z = -0.7; }
    solid(wx, wTop - 0.25, (W.z0 + W.z1) / 2, W.w, 0.25, W.z1 - W.z0, 0, 'metal');
    const rx = wx + W.w / 2 - 0.04;
    for (const [za, zb] of [[W.z0, 4.8], [11.2, W.z1]]) {
      for (const y of [wTop + 0.5, wTop + 1.0]) add(cyl(0.025, zb - za, 8), M.yellow, rx, y, (za + zb) / 2).rotation.x = Math.PI / 2;
      for (let z = za; z <= zb + 0.01; z += 1.5) add(box(0.05, 1.0, 0.05), M.yellow, rx, wTop + 0.5, Math.min(z, zb));
      solid(rx, wTop, (za + zb) / 2, 0.1, 1.0, zb - za);
    }
  }
  const stairs = (zFoot, dir) => {
    const S = SOFA_IN.stair, n = Math.round(W.y / S.step);
    for (let s = 1; s <= n; s++) { const z = zFoot + dir * (s - 1) * S.run, h = s * S.step; add(box(W.w, 0.05, S.run), M.grate, wx, h - 0.025, z).castShadow = false; solid(wx, 0, z, W.w, h, S.run + 0.02, 0, 'metal'); }
    const zTop = zFoot + dir * (n - 1) * S.run, L = Math.hypot((n - 1) * S.run, W.y), ang = Math.atan2(W.y, (n - 1) * S.run);
    for (const x of [wx - W.w / 2 - 0.03, wx + W.w / 2 + 0.03]) { const st = add(box(0.05, 0.25, L), M.steel, x, W.y / 2, (zFoot + zTop) / 2); st.rotation.x = -dir * ang; }
  };
  stairs(W.z0 - Math.round(W.y / SOFA_IN.stair.step) * SOFA_IN.stair.run, 1);
  stairs(W.z1 + Math.round(W.y / SOFA_IN.stair.step) * SOFA_IN.stair.run, -1);
  // The brick culvert block joined to the catwalk: a tunnel through it, a hatch in its top to drop through.
  { const fx0 = X0 + 0.4 + W.w, fx1 = fx0 + 5, fz0 = 5, fz1 = 11, top = W.y, tx0 = fx0 + 1.6, tx1 = tx0 + 2.2, th = 2.2, hz0 = 7.4, hz1 = 8.7;
    const blk = (x0, x1, y0, y1, z0, z1) => { const g = box(x1 - x0, y1 - y0, z1 - z0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(x1 - x0, z1 - z0) / 2.6, uv.getY(i) * (y1 - y0) / 2.2); return add(g, M.brick, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); };
    blk(fx0, tx0, 0, top, fz0, fz1); blk(tx1, fx1, 0, top, fz0, fz1); blk(tx0, tx1, th, top, fz0, hz0); blk(tx0, tx1, th, top, hz1, fz1);
    solid((fx0 + tx0) / 2, 0, (fz0 + fz1) / 2, tx0 - fx0, top, fz1 - fz0, 0, 'concrete'); solid((tx1 + fx1) / 2, 0, (fz0 + fz1) / 2, fx1 - tx1, top, fz1 - fz0, 0, 'concrete');
    solid((tx0 + tx1) / 2, th, (fz0 + hz0) / 2, tx1 - tx0, top - th, hz0 - fz0, 0, 'concrete'); solid((tx0 + tx1) / 2, th, (hz1 + fz1) / 2, tx1 - tx0, top - th, fz1 - hz1, 0, 'concrete');
    for (const z of [fz0 - 0.06, fz1 + 0.06]) add(box(tx1 - tx0 + 0.5, 0.3, 0.12), M.conc, (tx0 + tx1) / 2, th + 0.15, z); // (lintels)
    const hf = new THREE.Group(); hf.position.set((tx0 + tx1) / 2, top + 0.03, (hz0 + hz1) / 2); group.add(hf);
    for (const [w, d, ox, oz] of [[tx1 - tx0 + 0.2, 0.1, 0, (hz1 - hz0) / 2 + 0.05], [tx1 - tx0 + 0.2, 0.1, 0, -(hz1 - hz0) / 2 - 0.05], [0.1, hz1 - hz0, (tx1 - tx0) / 2 + 0.05, 0], [0.1, hz1 - hz0, -(tx1 - tx0) / 2 - 0.05, 0]]) { const b = new THREE.Mesh(box(w, 0.06, d), M.rust); b.position.set(ox, 0, oz); hf.add(b); }
    const lid = new THREE.Mesh(box(tx1 - tx0, 0.05, hz1 - hz0), M.grate); lid.position.set(0, (hz1 - hz0) / 2 * 0.95, -(hz1 - hz0) / 2 - 0.1); lid.rotation.x = -1.35; hf.add(lid);
  }
  // The big corrugated pipe on the far ledge, to go through (a floor plate inside, its walls solid).
  const PIPE = { x: -40.4, z0: -12.5, z1: -1.5, r: 1.3 };
  { const L = PIPE.z1 - PIPE.z0, zc = (PIPE.z0 + PIPE.z1) / 2, pm = M.corr.clone(); pm.map = rep(corrTex, 6, L / 0.6); pm.bumpMap = pm.map;
    add(new THREE.CylinderGeometry(PIPE.r, PIPE.r, L, 32, 1, true), pm, PIPE.x, PIPE.r, zc).rotation.x = Math.PI / 2;
    for (const z of [PIPE.z0, PIPE.z1]) add(new THREE.TorusGeometry(PIPE.r, 0.06, 6, 32), M.rust, PIPE.x, PIPE.r, z).castShadow = false;
    add(box(2.0, 0.05, L), M.grate, PIPE.x, 0.33, zc).castShadow = false;
    solid(PIPE.x, 0, zc, 2.0, 0.35, L, 0, 'metal');
    for (const s of [-1, 1]) solid(PIPE.x + s * 1.12, 0, zc, 0.25, 2.5, L);
    solid(PIPE.x, 2.35, zc, 2.4, 0.3, L);
    add(box(0.5, 0.25, 0.5), M.conc, PIPE.x - 1.0, 0.12, PIPE.z0 + 1); add(box(0.5, 0.25, 0.5), M.conc, PIPE.x + 1.0, 0.12, PIPE.z1 - 1); // (chocks)
  }

  // ======== 6. Story: signs, a gauge, tags, a rats' nest, a web, puddles ========
  const sign = (w, h, draw, x, y, z, ry) => { const t = canvasTex(Math.round(w * 160), Math.round(h * 160), draw); const m = add(new THREE.PlaneGeometry(w, h), std({ map: t, roughness: 0.6, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -4 }), x, y, z, ry); m.castShadow = false; return m; };
  const plaque = (bg, fg, lines) => (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = fg; x.textAlign = 'center'; const fs = h / (lines.length + 1.2); lines.forEach((l, i) => { x.font = `bold ${Math.round(fs * (i ? 0.62 : 0.85))}px sans-serif`; x.fillText(l, w / 2, fs * (i + 1.05)); }); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(100,60,20,${rnd() * 0.3})`; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 2 + rnd() * 4); } };
  const RY0 = Math.PI / 2, RY1 = -Math.PI / 2;
  sign(1.1, 0.7, plaque('#d8b020', '#111', ['DANGER', 'NO ENTRY', 'AUTHORISED STAFF ONLY']), X0 + 0.1, 1.5, -1.5, RY0);
  sign(1.3, 0.6, plaque('#f2f0e8', '#b01818', ['FLOOD RISK', 'KEEP OUT OF CHANNEL']), X1 - 0.1, 2.7, 11.6, RY1);
  sign(0.9, 0.6, plaque('#d8b020', '#111', ['CAUTION', 'SLIPPERY SURFACE']), X0 + 0.1, 1.4, 16.2, RY0);
  sign(1.0, 0.5, plaque('#1f6a3a', '#f2f0e8', ['MAINTENANCE', 'ACCESS  \u2191']), X1 - 0.1, 2.2, 22.4, RY1);
  sign(0.32, 2.1, (x, w, h) => { x.fillStyle = '#f2f0e8'; x.fillRect(0, 0, w, h); x.fillStyle = '#111'; x.textAlign = 'left'; for (let i = 0; i <= 20; i++) { const y = h - (i / 20) * h; x.fillRect(0, y - 1, i % 5 ? w * 0.3 : w * 0.6, 3); if (i % 5 === 0) { x.font = 'bold 22px sans-serif'; x.fillText((i / 10).toFixed(1), w * 0.62, y + 8); } } x.fillStyle = 'rgba(180,20,20,0.85)'; x.fillRect(0, h * 0.58, w, 6); }, X1 - 0.1, 1.05, -5.6, RY1);
  const tag = (txt, col, x, y, z, ry, size = 0.7, rot = 0) => { const m = sign(size * txt.length * 0.6 + 0.2, size, (c, w, h) => { c.clearRect(0, 0, w, h); c.translate(w / 2, h / 2); c.rotate(rot); c.font = `bold ${Math.round(h * 0.7)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = col; c.shadowBlur = 8; c.fillStyle = col; c.fillText(txt, 0, 0); }, x, y, z, ry); m.material.transparent = true; m.material.depthWrite = false; return m; };
  tag('T-07', '#e8e0c8', X0 + 0.1, 1.0, -13.5, RY0); tag('\u2192 OUTFALL', '#d8d020', X1 - 0.1, 0.8, -12.5, RY1, 0.45); tag('ECHO', '#40a0d8', -52.5, 2.3, Z1 - 0.1, Math.PI, 0.9, -0.08);
  const scribble = (w, h, cols, x, y, z, ry) => { const m = sign(w, h, (c, W, H) => { c.clearRect(0, 0, W, H); c.lineCap = c.lineJoin = 'round'; // (abstract spray-paint loops in bright colours, drips under them)
      const strokes = Array.from({ length: 3 + Math.floor(rnd() * 3) }, () => { const pts = [[W * rand(0.08, 0.3), H * rand(0.3, 0.7)]]; for (let k = 0; k < 5; k++) pts.push([W * rand(0.1, 0.9), H * rand(0.15, 0.85)]); return pts; });
      for (const pass of [0, 1]) strokes.forEach((pts, i) => { c.strokeStyle = pass ? cols[i % cols.length] : 'rgba(20,10,30,0.85)'; c.lineWidth = H * (pass ? 0.05 : 0.08); c.beginPath(); c.moveTo(...pts[0]); for (let k = 1; k < pts.length - 1; k++) c.quadraticCurveTo(pts[k][0], pts[k][1], (pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2); c.stroke(); });
      for (let i = 0; i < 7; i++) { c.fillStyle = cols[i % cols.length]; const dx = W * rand(0.15, 0.85), dy = H * rand(0.5, 0.75); c.fillRect(dx, dy, H * 0.012, H * rand(0.1, 0.25)); } }, x, y, z, ry);
    m.material.transparent = true; m.material.depthWrite = false; m.material.emissive = new THREE.Color(0x221830); return m; };
  scribble(2.2, 1.3, ['#c040e0', '#40e0a0'], X0 + 0.1, 3.35, -16, RY0); scribble(2.6, 1.4, ['#ff4fa0', '#ffd040'], X0 + 0.1, 3.35, 2.5, RY0); scribble(2.2, 1.3, ['#6a8cff', '#ff6ad0'], X0 + 0.1, 3.35, 21, RY0);
  scribble(2.2, 1.2, ['#a060ff', '#50f0c0'], X1 - 0.1, 1.5, -2, RY1); scribble(2.0, 1.1, ['#ff6040', '#40c0ff'], X1 - 0.1, 1.25, 8.5, RY1);
  scribble(2.4, 1.4, ['#ff4fa0', '#a0ff40'], -55, 3.0, Z1 - 0.1, Math.PI); scribble(2.4, 1.3, ['#50f0c0', '#c040e0'], -54, 2.1, Z0 + 0.1, 0);
  sign(0.7, 0.95, (c, w, h) => { c.fillStyle = '#f2ece0'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6ac8f0'); g.addColorStop(1, '#f8e0b0'); c.fillStyle = g; c.fillRect(w * 0.08, h * 0.06, w * 0.84, h * 0.66); // (a faded landscape poster)
    c.fillStyle = '#ffe080'; c.beginPath(); c.arc(w * 0.7, h * 0.22, w * 0.08, 0, 7); c.fill(); c.fillStyle = '#4a6a8a'; c.beginPath(); c.moveTo(w * 0.08, h * 0.72); c.lineTo(w * 0.38, h * 0.28); c.lineTo(w * 0.6, h * 0.55); c.lineTo(w * 0.75, h * 0.4); c.lineTo(w * 0.92, h * 0.72); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w * 0.31, h * 0.38); c.lineTo(w * 0.38, h * 0.28); c.lineTo(w * 0.45, h * 0.38); c.fill(); c.fillStyle = '#3a8a5a'; c.fillRect(w * 0.08, h * 0.66, w * 0.84, h * 0.06); c.fillStyle = 'rgba(90,60,30,0.25)'; for (let i = 0; i < 40; i++) c.fillRect(rnd() * w, rnd() * h, 3, 3); }, X1 - 0.1, 1.4, 20.8, RY1);
  sign(0.6, 0.85, (c, w, h) => { c.fillStyle = '#20183a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { c.fillStyle = ['#ff4fa0', '#ffd040', '#40e0d0'][i % 3]; c.beginPath(); c.arc(w * rand(0.2, 0.8), h * rand(0.2, 0.7), w * rand(0.08, 0.22), 0, 7); c.fill(); } c.fillStyle = '#f2ece0'; c.fillRect(w * 0.15, h * 0.82, w * 0.7, h * 0.04); c.fillRect(w * 0.25, h * 0.89, w * 0.5, h * 0.03); }, -41.6, 1.7, Z1 - 0.1, Math.PI);
  tag('STAY LOW', '#e05030', X0 + 1.58, 1.2, 8, RY1, 0.5); tag('\u2715', '#e8e0c8', -40.2, 1.3, Z0 + 0.1, 0, 0.6);
  { const g = at(X0 + 1.8, Z1 - 2.2); group.add(g); const tm = [std({ color: 0x8a7e66, roughness: 1, side: THREE.DoubleSide }), std({ color: 0x5e5446, roughness: 1, side: THREE.DoubleSide }), std({ color: 0xb49a5a, roughness: 1 })]; // (the rats' nest)
    for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1.3, y = Math.max(0.03, (1.3 - r) * 0.3 * rnd()); const p = new THREE.Mesh(i % 3 === 2 ? new THREE.CylinderGeometry(0.01, 0.01, rand(0.2, 0.5), 4) : new THREE.PlaneGeometry(rand(0.12, 0.35), rand(0.06, 0.15)), tm[i % 3]); p.position.set(Math.cos(a) * r, y, Math.sin(a) * r); p.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); g.add(p); }
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tm[1]); mound.scale.y = 0.35; g.add(mound); }
  const ratHoles = [new THREE.Vector3(X0 + 0.05, 0.12, Z1 - 4.0), new THREE.Vector3(X0 + 0.05, 0.12, -14.8), new THREE.Vector3(X1 - 0.05, 0.12, -1.0), new THREE.Vector3(X1 - 0.05, 0.12, 12.8)];
  for (const h of ratHoles) { const m = add(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), h.x + Math.sign(XC - h.x) * 0.09, 0.13, h.z, h.x < XC ? RY0 : RY1); m.scale.y = 0.75; m.castShadow = false; }
  const spider = (() => { // (a web in the corner at the near end, its spider)
    const cx = X1 - 0.05, cz = Z0 + 0.05, cy = SPRING - 0.1, pts = [];
    const rim = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); rim.push(new THREE.Vector3(cx - Math.cos(a) * 2.2 * (0.9 + rnd() * 0.2), cy - Math.sin(a) * 2.0 * (0.9 + rnd() * 0.2), cz + 0.1 + rnd() * 0.05)); }
    const hub = new THREE.Vector3(cx - 0.8, cy - 0.7, cz + 0.4);
    for (const r of rim) pts.push(hub.x, hub.y, hub.z, r.x, r.y, r.z);
    for (let ring = 1; ring <= 7; ring++) { const k = ring / 8; for (let i = 0; i < rim.length - 1; i++) { const a = hub.clone().lerp(rim[i], k), b = hub.clone().lerp(rim[i + 1], k * (0.95 + rnd() * 0.1)); pts.push(a.x, a.y, a.z, b.x, b.y, b.z); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8ccc4, transparent: true, opacity: 0.5 })));
    const s = new THREE.Group(), body = std({ color: 0x241a12, roughness: 0.6 });
    const ab = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), body); ab.scale.set(1, 0.8, 1.25); ab.position.z = -0.07; s.add(ab);
    const legs = [];
    for (let i = 0; i < 8; i++) { const side = i < 4 ? 1 : -1, k = (i % 4) - 1.5; const leg = new THREE.Group(); leg.rotation.y = side * (Math.PI / 2 - k * 0.45); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.16, 4), body); l.rotation.z = -side * 1.1; l.position.x = side * 0.06; leg.add(l); s.add(leg); legs.push(leg); }
    s.position.copy(hub).add(new THREE.Vector3(0, 0, -0.03)); s.rotation.x = Math.PI / 2; group.add(s);
    return { s, legs, home: s.position.clone(), hide: new THREE.Vector3(cx - 0.1, cy - 0.1, cz + 0.1), run: 0, gone: false };
  })();
  for (const [x, z, s] of [[-53.0, -5.0, 2.2], [-38.6, 6.8, 1.6], [-52.2, 13.0, 1.8], [-38.9, -9.0, 1.3], [-54.2, 27.0, 1.5]]) { const m = add(new THREE.CircleGeometry(s / 2, 20), new THREE.MeshStandardMaterial({ color: 0x252a22, roughness: 0.04, metalness: 0.5, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), x, 0.014, z); m.rotation.x = -Math.PI / 2; m.scale.y = 0.65; m.castShadow = false; }

  // ======== 7. Life and motion: mist, drips, rings, rats, beetles, rubbish on the water ========
  const mistTex = canvasTex(128, 128, (x) => { for (let i = 0; i < 14; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 40); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.translate(20 + rnd() * 88, 20 + rnd() * 88); x.scale(1 + rnd(), 0.6 + rnd() * 0.5); x.fillStyle = g; x.fillRect(-40, -40, 80, 80); x.restore(); } });
  const mists = [];
  if (!lite) for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(rand(6, 9), rand(5, 8)), new THREE.MeshBasicMaterial({ map: mistTex, color: 0x9feee4, transparent: true, opacity: rand(0.1, 0.18), depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.rotation.z = rnd() * 6; m.position.set(rand(CH0 + 1, CH1 - 1), C.level + rand(0.25, 0.6), Z0 + (i / 12) * LEN); m.renderOrder = 5; group.add(m); mists.push({ m, y0: m.position.y - C.level, ph: rnd() * 6, sp: rand(0.25, 0.5) }); }
  if (!lite) for (const [x, y, z, s] of [[X0 + 2, 0.8, Z0 + 2, 6], [X1 - 2, 0.8, Z0 + 2, 6], [X0 + 2, 0.8, Z1 - 3, 7], [XC, 4.6, 14, 12]]) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x3a8a9a, transparent: true, opacity: 0.16, depthWrite: false })); sp.position.set(x, y, z); sp.scale.set(s, s * 0.5, 1); group.add(sp); }
  const dripFrom = [...grates.map((g) => [g.x, g.z, 0.6]), ...Array.from({ length: 10 }, () => [rand(X0 + 2, X1 - 2), rand(Z0 + 2, Z1 - 2), 0.2])];
  const dropGeo = new THREE.PlaneGeometry(0.015, 0.16), dropMat = new THREE.MeshBasicMaterial({ color: 0xd8e8e8, transparent: true, opacity: 0.75, depthWrite: false });
  const drops = Array.from({ length: lite ? 10 : 28 }, () => { const m = new THREE.Mesh(dropGeo, dropMat); m.visible = false; m.renderOrder = 5; group.add(m); return { m, vy: 0, live: false }; });
  const ringTex = canvasTex(64, 64, (x) => { x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.stroke(); x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2; x.beginPath(); x.arc(32, 32, 18, 0, Math.PI * 2); x.stroke(); });
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  const rings = Array.from({ length: 32 }, () => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: 0, depthWrite: false, color: 0xc8d8cc })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 5; group.add(m); return { m, t: 1, life: 1, s: 1 }; });
  const bubbles = Array.from({ length: lite ? 6 : 18 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xe8fffc, transparent: true, opacity: 0.8, depthWrite: false })); s.visible = false; s.renderOrder = 4; group.add(s); return { s, live: false, vy: 0 }; });
  let ringI = 0;
  const ring = (x, y, z, s = 1, life = 1.1) => { const r = rings[ringI++ % rings.length]; r.m.position.set(x, y + 0.012, z); r.t = 0; r.life = life; r.s = s; r.m.visible = true; };
  const ratMat = std({ color: 0x3a3029, roughness: 0.9 }), pink = std({ color: 0xc89088, roughness: 0.7 });
  const rats = Array.from({ length: lite ? 2 : 4 }, (_, i) => {
    const g = new THREE.Group(); group.add(g);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), ratMat); body.scale.set(0.06, 0.055, 0.12); body.position.y = 0.055; g.add(body);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 10), ratMat); head.rotation.x = Math.PI / 2; head.position.set(0, 0.06, 0.15); g.add(head);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), pink); e.position.set(s * 0.03, 0.1, 0.11); e.rotation.y = s * 0.4; g.add(e); }
    const tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.04, -0.1), new THREE.Vector3(0.03, 0.02, -0.2), new THREE.Vector3(-0.02, 0.01, -0.3), new THREE.Vector3(0.02, 0.01, -0.38)]), 12, 0.006, 4), pink); g.add(tail);
    const side = i % 2 ? 1 : -1, x = side < 0 ? X0 + 0.6 : X1 - 0.6;
    const r = { g, tail, x, dir: rnd() < 0.5 ? 1 : -1, pause: rand(0, 3), hidden: 0, flee: null, side };
    g.position.set(x, 0, rand(Z0 + 4, Z1 - 4)); return r;
  });
  const bugs = lite ? null : (() => { const n = 60, im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), std({ color: 0x1a120c, roughness: 0.4, metalness: 0.3 }), n); im.castShadow = false; im.frustumCulled = false; group.add(im); const list = [];
    for (let i = 0; i < n; i++) { const L = lamps[i % lamps.length], hx = L.pos.x + L.side * rand(0.4, 2.6), hz = L.pos.z + rand(-1.8, 1.8); list.push({ hx, hz, x: hx, z: hz, a: rnd() * 6, run: 0, vx: 0, vz: 0 }); }
    return { im, list, n }; })();
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(0.025, 0.012, 0.04), _p = new THREE.Vector3();
  const floats = [];
  { const mk = [
      () => { const g = can('#b02020'); g.children[0].position.y = 0; return g; },
      () => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.24, 12), std({ color: 0x9ad0d8, roughness: 0.15, transparent: true, opacity: 0.55 })); b.rotation.z = Math.PI / 2; g.add(b); return g; },
      () => { const g = new THREE.Group(); const l = new THREE.Mesh(new THREE.CircleGeometry(0.08, 6), std({ color: 0x6a5a28, roughness: 0.9, side: THREE.DoubleSide })); l.rotation.x = -Math.PI / 2; l.scale.set(1, 1.8, 1); g.add(l); return g; },
      () => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.1, 12, 1, true), std({ color: 0xf2f0e8, roughness: 0.6, side: THREE.DoubleSide })); c.rotation.z = Math.PI / 2 + 0.3; g.add(c); return g; },
      () => { const g = new THREE.Group(); const b = new THREE.Mesh(cyl(0.004, 0.03, 6), std({ color: 0xe8e0c8 })); b.rotation.z = Math.PI / 2; g.add(b); const f = new THREE.Mesh(cyl(0.0042, 0.012, 6), std({ color: 0xc08040 })); f.rotation.z = Math.PI / 2; f.position.x = -0.02; g.add(f); g.scale.setScalar(2.2); return g; },
      () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), std({ color: 0xd04090, roughness: 0.4, metalness: 0.4, flatShading: true }))); return g; },
      () => { const g = new THREE.Group(); const t = canvasTex(64, 32, (c, w, h) => { ['#f04040', '#f8f0e0', '#3080f0', '#f8d030', '#f8f0e0', '#40c060'].forEach((col, i) => { c.fillStyle = col; c.fillRect((i / 6) * w, 0, w / 6 + 1, h); }); }); // (a beach ball)
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), std({ map: t, roughness: 0.35 })); b.position.y = 0.11; g.add(b); return g; },
      () => { const g = new THREE.Group(); const b = new THREE.Mesh(box(1.1, 0.06, 0.2), M.wood); b.position.y = 0.01; g.add(b); return g; }, // (a plank)
      () => { const g = new THREE.Group(); const t = canvasTex(64, 16, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#f8f0e0' : '#ff7a30'; c.fillRect((i / 8) * w, 0, w / 8 + 1, h); } }); // (an inflatable ring)
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.09, 10, 20), std({ map: t, roughness: 0.3 })); r.rotation.x = Math.PI / 2; r.position.y = 0.03; g.add(r); return g; },
      () => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.16, 14), std({ color: 0xe8f4f8, roughness: 0.3, transparent: true, opacity: 0.8 })); const lid = new THREE.Mesh(cyl(0.062, 0.015, 14), std({ color: 0x40b070 })); lid.position.y = 0.08; c.add(lid); // (a takeaway cup, lid and straw)
        const st = new THREE.Mesh(cyl(0.006, 0.18, 6), std({ color: 0xf04080 })); st.position.set(0.02, 0.14, 0); st.rotation.z = 0.25; c.add(st); c.rotation.z = Math.PI / 2 - 0.2; c.position.y = 0.03; g.add(c); return g; },
    ];
    for (let i = 0; i < (lite ? 12 : 18); i++) { const g = mk[i % mk.length](); group.add(g); floats.push({ g, base: g.scale.x, x: rand(CH0 + 0.6, CH1 - 0.6), z: rand(Z0 + 2, GATE.z - 1), ph: rnd() * 6, spin: rand(-0.6, 0.6) }); }
  }

  // ---- the grade inside: cool, green, a vignette (an overlay, eased in and out) ----
  const grade = document.createElement('div');
  Object.assign(grade.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', background: 'radial-gradient(ellipse at center, rgba(170,240,240,0.0) 0%, rgba(90,170,200,0.12) 55%, rgba(12,30,60,0.55) 100%)', mixBlendMode: 'multiply' });
  grade.className = 'sofa-grade';
  const tint = document.createElement('div'); // (a soft-light teal wash over it: the colours pushed toward the painted cool-and-warm look)
  Object.assign(tint.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', background: 'linear-gradient(180deg, rgba(60,140,220,0.30), rgba(30,210,200,0.30))', mixBlendMode: 'soft-light' });
  if (canvas?.parentNode) { canvas.after(grade); canvas.after(tint); } else { document.body.appendChild(tint); document.body.appendChild(grade); }

  coll.updateMatrixWorld(true);
  solids.add(coll);
  group.traverse((o) => { if (o.isMesh || o.isPoints || o.isLineSegments || o.isSprite) o.userData.ghost = true; });

  // ======== reactions and feel ========
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3();
  let inK = 0, sentK = 0, landT = 0, wasGrounded = true, time = 0, dents = [], level = C.level, surgeK = 0, phase = 'calm', hissT = 0, pourT = 0, klax2 = false;
  const wade = new Map(), leaks = [];
  const inside = (p) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y < CEIL - 0.1;
  const inChannel = (p) => p.x > CH0 && p.x < CH1 && p.z > Z0 && p.z < Z1 && p.y < level + 0.4;
  const wet = (p) => inChannel(p) && p.y < level + 0.1;
  const startFlee = (rt) => { let best = null, bd = 1e9; for (const h of ratHoles) { if (Math.sign(h.x - XC) !== Math.sign(rt.x - XC)) continue; const d = Math.abs(h.z - rt.g.position.z); if (d < bd) { bd = d; best = h; } } rt.flee = best ?? ratHoles[0]; if (Math.random() < 0.7) play('ratSqueak', { volume: 0.45, rate: 0.9 + Math.random() * 0.3, pos: rt.g.position, camera: api.camera, wet: 0.6, echo: 0.4 }); };
  const scare = (p, r = 8) => {
    if (!spider.gone && p.distanceTo(spider.s.position) < r) { spider.gone = true; spider.run = 0; }
    for (const rt of rats) if (!rt.hidden && !rt.flee && Math.hypot(rt.g.position.x - p.x, rt.g.position.z - p.z) < r) startFlee(rt);
    if (bugs) for (const b of bugs.list) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < r * 0.6) { b.run = 2.5; const k = 3 / Math.max(0.3, d); b.vx = (b.x - p.x) * k; b.vz = (b.z - p.z) * k; } }
  };
  const spout = (effects, p, n, up, col = [0.82, 0.88, 0.84], size = 0.08) => { if (!effects?.smoke) return; for (let i = 0; i < n; i++) effects.smoke.spawn({ pos: new THREE.Vector3(p.x + rand(-0.2, 0.2), p.y + 0.05, p.z + rand(-0.2, 0.2)), vel: new THREE.Vector3(rand(-1, 1) * up * 0.4, rand(0.5, 1) * up, rand(-1, 1) * up * 0.4), drag: 1.2, gravity: 4.5,
    size, size1: size * 3, grow: 0.5, life: rand(0.5, 0.9), frame0: 2, frame1: 30, color: col, color1: col, alpha: 0.75, fadeIn: 0.02, fadeOut: 0.4, wind: 0, spin: rand(-2, 2) }); };
  const grit = (effects, x, z, n = 3) => { if (!effects?.smoke) return; const y = archY(x) - 0.1; for (let i = 0; i < n; i++) effects.smoke.spawn({ pos: new THREE.Vector3(x + rand(-1, 1), y, z + rand(-1, 1)), vel: new THREE.Vector3(rand(-0.1, 0.1), rand(-0.9, -0.4), rand(-0.1, 0.1)), drag: 0.8, gravity: 0.5,
    size: rand(0.12, 0.25), size1: rand(0.5, 0.9), grow: 0.4, life: rand(2, 3), frame0: 6, frame1: 50, color: [0.45, 0.43, 0.38], color1: [0.55, 0.53, 0.48], alpha: 0.35, fadeIn: 0.1, fadeOut: 0.5, wind: 0.2, spin: rand(-0.6, 0.6) }); };
  let lastEffects = null;
  const nearestPipe = (p) => { let best = null, bd = 1e9; for (const pp of pipes) { _a.subVectors(pp.b, pp.a); const t = THREE.MathUtils.clamp(_v.subVectors(p, pp.a).dot(_a) / _a.lengthSq(), 0, 1); _w.copy(pp.a).addScaledVector(_a, t); const d = _w.distanceTo(p) - pp.r; if (d < bd) { bd = d; best = { pp, at: _w.clone() }; } } return bd < 0.25 ? best : null; };
  const surgeNow = () => { // (the same on every player's game: the wall clock)
    const S = SURGE, t = (Date.now() / 1000) % S.period;
    if (t < S.warn) return { phase: 'warn', k: 0, t };
    const t2 = t - S.warn;
    if (t2 < S.rise) return { phase: 'rise', k: t2 / S.rise, t };
    if (t2 < S.rise + S.hold) return { phase: 'hold', k: 1, t };
    if (t2 < S.rise + S.hold + S.fall) return { phase: 'fall', k: 1 - (t2 - S.rise - S.hold) / S.fall, t };
    return { phase: 'calm', k: 0, t };
  };
  const gateAt = new THREE.Vector3((CH0 + CH1) / 2, 2.5, GATE.z);

  const api = {
    group, coll, boxes, inside,
    get level() { return level; }, get surge() { return surgeK; }, get phase() { return phase; },
    stepKind(p) { if (!inside(p)) return null; if (wet(p)) return 'water'; for (const t of tops) if (p.x > t.b.min.x - 0.1 && p.x < t.b.max.x + 0.1 && p.z > t.b.min.z - 0.1 && p.z < t.b.max.z + 0.1 && Math.abs(p.y - t.b.max.y) < 0.3) return t.kind; return p.y < 0.2 ? 'concrete' : null; },
    speedAt(p) { return wet(p) ? SOFA_IN.slow * (1 - 0.35 * surgeK) : 1; },
    gripAt(p) { if (!inside(p) || p.y > 0.45) return 1; if (wet(p)) return SOFA_IN.grip.water; const dx = Math.min(Math.abs(p.x - (CH0 - 0.35)), Math.abs(p.x - (CH1 + 0.35))); return dx < 0.55 && p.x > CH0 - 1 && p.x < CH1 + 1 ? SOFA_IN.grip.slime : 1; },
    driftAt(p) { if (surgeK < 0.3 || !wet(p) || p.z > GATE.z) return null; return { x: (XC - p.x) * 0.05, z: -SURGE.push * surgeK }; },
    shot(p) {
      if (!(p.x > X0 - 0.5 && p.x < X1 + 0.5 && p.z > Z0 - 0.5 && p.z < Z1 + 0.5 && p.y < CEIL + 0.3)) return;
      scare(p);
      if (p.x > CH0 && p.x < CH1 && p.y < level + 0.2) { // (into the water: a spout, rings, a splash)
        spout(lastEffects, _v.set(p.x, level, p.z), 6, 2.2); ring(p.x, level, p.z, 0.6, 0.9); ring(p.x, level, p.z, 1.2, 1.3);
        play('splash', { volume: 0.5, rate: 1.2 + Math.random() * 0.3, pos: p, camera: api.camera, wet: 0.6, echo: 0.4 }); return;
      }
      const hit = nearestPipe(p);
      if (hit && leaks.length < 8) { leaks.push({ at: p.clone(), n: _v.subVectors(p, hit.at).normalize().clone(), steam: hit.pp.steam }); play('pipeHiss', { volume: 0.5, rate: hit.pp.steam ? 1.3 : 0.8, pos: p, camera: api.camera, wet: 0.5, echo: 0.3 }); }
    },
    blast(p) {
      if (!(p.x > X0 - 4 && p.x < X1 + 4 && p.z > Z0 - 4 && p.z < Z1 + 4 && p.y < SEAT + 3)) return;
      scare(p, 40);
      for (let i = 0; i < 8; i++) grit(lastEffects, p.x + rand(-6, 6), p.z + rand(-6, 6), 2);
      if (p.x > CH0 - 1 && p.x < CH1 + 1 && p.y < 2) { spout(lastEffects, _v.set(p.x, level, p.z), 30, 6, [0.8, 0.86, 0.82], 0.18); for (let i = 0; i < 5; i++) ring(p.x + rand(-1, 1), level, p.z + rand(-1, 1), 2 + i * 1.2, 1.6); play('splash', { volume: 1, rate: 0.6, pos: p, camera: api.camera, wet: 0.7, echo: 0.5 }); }
      play('rumble', { volume: 0.7, rate: 1.2, pos: p, camera: api.camera, wet: 0.6, echo: 0.4 });
    },
    update(dt, o = {}) {
      time += dt; const cam = o.camera, hero = o.hero; api.camera = cam; lastEffects = o.effects ?? lastEffects;
      const hereNow = hero ? inside(hero) : false, nearNow = hero ? hero.x > X0 - 25 && hero.x < X1 + 25 && hero.z > Z0 - 25 && hero.z < Z1 + 25 : false;
      inK += ((hereNow ? 1 : 0) - inK) * Math.min(1, dt * 2.5);
      grade.style.opacity = inK.toFixed(3); tint.style.opacity = grade.style.opacity;
      // the surge on the clock (kept going when nobody's near: the water level is what anyone stands in)
      const S = surgeNow(), prev = phase; phase = S.phase; surgeK = S.k;
      level = C.level + (SURGE.level - C.level) * (S.k * S.k * (3 - 2 * S.k));
      if (Math.abs(inK - sentK) > 0.004 || (inK < 0.004 && sentK > 0)) { sentK = inK < 0.004 ? 0 : inK; setEnclosed(sentK); sofaAmbience(sentK, surgeK); } else if (sentK > 0) sofaAmbience(sentK, surgeK);
      if (!nearNow && inK < 0.01) return;
      if (phase === 'warn' && prev !== 'warn') play('klaxon', { volume: 0.8, pos: gateAt, camera: cam, wet: 0.7, echo: 0.6 });
      if (phase === 'warn' && S.t > 1.4 && !klax2) { klax2 = true; play('klaxon', { volume: 0.8, pos: gateAt, camera: cam, wet: 0.7, echo: 0.6 }); }
      if (phase !== 'warn') klax2 = false;
      if (phase === 'rise' && prev !== 'rise') play('surge', { volume: 1, pos: gateAt, camera: cam, wet: 0.6, echo: 0.5 });
      water.position.y = level; foam.position.y = level + 0.01; for (const L of lamps) L.glint.position.y = level + 0.015;
      const flow = C.flow + (SURGE.flow - C.flow) * surgeK;
      water.material.map.offset.y += flow * dt / 6; foam.material.map.offset.y += flow * 1.6 * dt / 8; foam.material.opacity = 0.45 + 0.45 * surgeK;
      for (const r of runnels) r.material.map.offset.x -= 0.4 * dt;
      fallTex.offset.y += dt * 1.6;
      gate.plate.position.y = -0.25 + 2.3 * Math.min(1, surgeK * 1.5); gate.gush.material.opacity = 0.7 * surgeK; gate.gush.position.y = level + 0.05;
      const warnOn = phase === 'warn' || phase === 'rise' || phase === 'hold';
      gate.lampMat.color.setHex(warnOn && Math.sin(time * 10) > 0 ? 0xff3020 : 0x401010);
      beacon.spin.rotation.y += dt * (warnOn ? 5 : 0); beacon.sweep.material.opacity = warnOn ? 0.35 : 0; beacon.halo.material.opacity = warnOn ? 0.7 + 0.3 * Math.sin(time * 12) : 0.25; beacon.floor.material.opacity = warnOn ? 0.18 + 0.1 * Math.sin(time * 10) : 0.03;
      // weight overhead: anyone on the seat over the tunnel brings grit down, the camera shaking a little
      const people = o.people ?? [];
      for (const p of people) { if (!(p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y > SEAT - 1.2 && p.y < SEAT + 2.5)) continue;
        let d = dents.find((q) => q.src === p); if (!d) { d = { src: p, px: p.x, pz: p.z, step: 0 }; dents.push(d); } d.live = true; d.step += Math.hypot(p.x - d.px, p.z - d.pz); d.px = p.x; d.pz = p.z;
        if (d.step > 1.4) { d.step = 0; grit(lastEffects, p.x, p.z, 2); if (hereNow && cam) { const dist = Math.hypot(cam.position.x - p.x, cam.position.z - p.z); if (dist < 9) o.shake?.(SOFA_IN.shake * (1 - dist / 9)); } if (Math.random() < 0.4) play('rumble', { volume: 0.25, rate: 1.6, pos: _w.set(p.x, archY(p.x), p.z), camera: cam, wet: 0.5, echo: 0.3 }); } }
      dents = dents.filter((d) => { const l = d.live; d.live = false; return l; });
      // people wading: rings and a little spray as they go
      for (const p of people) { if (!wet(p)) continue; const k = wade.get(p) ?? { t: 0, x: p.x, z: p.z }; const mv = Math.hypot(p.x - k.x, p.z - k.z); k.t -= dt; if (mv > 0.02 && k.t < 0) { k.t = 0.28; ring(p.x, level, p.z, 0.9 + mv * 2, 1.0); if (mv > 0.12) spout(lastEffects, _v.set(p.x, level, p.z), 2, 1.2, undefined, 0.05); } k.x = p.x; k.z = p.z; wade.set(p, k); }
      // drips
      for (const d of drops) {
        if (!d.live) { if (Math.random() < dt * (1.2 + 3 * surgeK) * 0.3) { const f = dripFrom[Math.floor(Math.random() * dripFrom.length)]; if (Math.random() > f[2] + 0.3) continue; d.live = true; d.m.visible = true; d.m.position.set(f[0] + rand(-0.6, 0.6), archY(f[0]) - 0.05, f[1] + rand(-0.5, 0.5)); d.vy = 0; } continue; }
        d.vy -= 9.8 * dt; d.m.position.y += d.vy * dt; if (cam) d.m.quaternion.copy(cam.quaternion);
        const inW = d.m.position.x > CH0 && d.m.position.x < CH1, floor = inW ? level : 0.02;
        if (d.m.position.y <= floor) { d.live = false; d.m.visible = false; ring(d.m.position.x, floor, d.m.position.z, inW ? 0.5 : 0.25, 0.8); if (hereNow && cam && cam.position.distanceTo(d.m.position) < 10 && Math.random() < 0.35) play('drip', { volume: 0.3, rate: 0.8 + Math.random() * 0.5, pos: d.m.position, camera: cam, wet: 0.7, echo: 0.6 }); }
      }
      for (const r of rings) if (r.m.visible) { r.t += dt; const k = r.t / r.life; if (k >= 1) { r.m.visible = false; continue; } const s = r.s * (0.2 + k * 1.2); r.m.scale.set(s, s, 1); r.m.material.opacity = 0.6 * (1 - k); }
      // leaks: spraying water (or steam) for the round
      for (const L of leaks) if (lastEffects?.smoke && Math.random() < dt * 30) { const v = L.n.clone().multiplyScalar(L.steam ? 2 : 4).add(_v.set(rand(-0.4, 0.4), rand(-0.2, 0.4), rand(-0.4, 0.4))); lastEffects.smoke.spawn({ pos: L.at.clone(), vel: v, drag: L.steam ? 1.6 : 0.6, gravity: L.steam ? -0.3 : 6, size: L.steam ? 0.15 : 0.05, size1: L.steam ? 1.0 : 0.15, grow: 0.5, life: L.steam ? 1.6 : 0.8, frame0: 4, frame1: 40, color: L.steam ? [0.9, 0.92, 0.92] : [0.75, 0.85, 0.85], color1: [0.9, 0.92, 0.92], alpha: L.steam ? 0.35 : 0.7, fadeIn: 0.03, fadeOut: 0.5, wind: 0.2, spin: rand(-1, 1) }); }
      hissT -= dt; if (hissT < 0 && leaks.length && cam) { hissT = 1.4; const L = leaks.reduce((a, b) => (a.at.distanceTo(cam.position) < b.at.distanceTo(cam.position) ? a : b)); if (L.at.distanceTo(cam.position) < 25) play('pipeHiss', { volume: 0.35, rate: L.steam ? 1.3 : 0.8, pos: L.at, camera: cam, wet: 0.5, echo: 0.3 }); }
      // the outfall's pour and the downpipes' trickle
      pourT -= dt; if (pourT < 0 && cam && hereNow) { pourT = 1.3; _v.set(X1 - 1.5, 0.3, OUT.z); for (const s of spills) if (s.distanceTo(cam.position) < _v.distanceTo(cam.position)) _v.copy(s); if (cam.position.distanceTo(_v) < 22) play('pipeHiss', { volume: 0.4, rate: 0.45, pos: _v, camera: cam, wet: 0.6, echo: 0.4 }); }
      fall.mist.material.opacity = 0.2 + 0.08 * Math.sin(time * 3);
      if (Math.random() < dt * 4) ring(X1 - 1.8 + rand(-0.4, 0.4), 0.02, OUT.z + rand(-0.4, 0.4), 0.6, 0.7);
      for (const f of pours) { const h = f.userData.top - level; f.scale.y = h; f.position.y = level + h / 2; }
      for (const s of spills) { if (Math.random() < dt * 5) ring(s.x + rand(-0.15, 0.15), level, s.z + rand(-0.15, 0.15), 0.7, 0.8); if (Math.random() < dt * 3) spout(lastEffects, _w.set(s.x, level, s.z), 1, 1.2, [0.85, 1, 0.97], 0.05); }
      for (const c of caustics) c.position.y = Math.min(c.position.y, level - 0.01);
      caustics[0].material.map.offset.set(time * 0.03, -time * 0.05); caustics[1].material.map.offset.set(-time * 0.025, -time * 0.08);
      for (const r of rims) { r.position.y = level + 0.014; r.material.map.offset.y -= flow * dt / 4; }
      // lamps: buzzing, a few flickering
      for (const L of lamps) { if (L.flick) { L.t -= dt; if (L.t < 0) { L.t = rand(2, 7); L.f = rand(0.2, 0.6); } if (L.f > 0) { L.f -= dt; L.k = Math.random() < 0.5 ? 0.15 : 1; } else L.k = 1; }
        const k = L.k * (0.95 + 0.05 * Math.sin(time * 100)); L.bulbMat.color.setRGB(k, 0.89 * k, 0.63 * k); L.halo.material.opacity = 0.6 * k; L.wash.material.opacity = 0.2 * k; L.fl.material.opacity = 0.3 * k; L.glint.material.opacity = 0.35 * k * (0.7 + 0.3 * Math.sin(time * 4 + L.pos.z)); L.glint.scale.x = 1 + 0.2 * Math.sin(time * 6 + L.pos.z); }
      // mist drifting down the channel; rubbish on the water
      for (const m of mists) { m.m.position.z -= m.sp * (1 + 3 * surgeK) * dt; if (m.m.position.z < Z0 + 2) m.m.position.z = Z1 - 2; m.m.position.y = level + m.y0 + Math.sin(time * 0.4 + m.ph) * 0.05; m.m.rotation.z += dt * 0.03; }
      for (const f of floats) { f.z -= flow * dt * (0.8 + 0.2 * Math.sin(f.ph)); if (f.z < Z0 + 1) { f.z = GATE.z - 1.2; f.x = rand(CH0 + 0.6, CH1 - 0.6); } const fade = Math.min(1, (f.z - Z0 - 1) / 2, (GATE.z - 0.8 - f.z) / 1.5); f.g.visible = fade > 0.05; f.g.scale.setScalar(f.base * Math.max(0.05, fade)); f.g.position.set(f.x + Math.sin(time * 0.5 + f.ph) * 0.3, level + 0.012 + Math.sin(time * 2 + f.ph) * 0.006, f.z); f.g.rotation.y += f.spin * dt; f.g.rotation.z = Math.sin(time * 1.3 + f.ph) * 0.1; }
      // rats: trot, stop and sniff, run for a hole when someone's near, come out again elsewhere
      for (const rt of rats) {
        if (rt.hidden > 0) { rt.hidden -= dt; if (rt.hidden <= 0) { const h = ratHoles[Math.floor(Math.random() * ratHoles.length)]; rt.x = h.x < XC ? X0 + 0.6 : X1 - 0.6; rt.g.position.set(rt.x, 0, h.z); rt.g.visible = true; rt.flee = null; rt.pause = 1; } continue; }
        const gp = rt.g.position;
        if (!rt.flee && hero && Math.hypot(hero.x - gp.x, hero.z - gp.z) < 6) startFlee(rt);
        if (rt.flee) { const dx = rt.flee.x - gp.x, dz = rt.flee.z - gp.z, d = Math.hypot(dx, dz); if (d < 0.25) { rt.hidden = rand(12, 25); rt.g.visible = false; continue; } const sp = Math.min(4.5 * dt, d); gp.x += (dx / d) * sp; gp.z += (dz / d) * sp; rt.g.rotation.y = Math.atan2(dx, dz); }
        else { rt.pause -= dt; if (rt.pause > 0) rt.g.rotation.y += Math.sin(time * 8) * dt * 0.5; else { gp.z += rt.dir * 1.2 * dt; rt.g.rotation.y = rt.dir > 0 ? 0 : Math.PI; gp.x = rt.x + Math.sin(time * 2 + rt.side) * 0.08; if (Math.random() < dt * 0.4) rt.pause = rand(0.8, 2.5); if (gp.z > Z1 - 3 || gp.z < Z0 + 3) rt.dir *= -1; } }
        rt.tail.rotation.y = Math.sin(time * 9) * 0.3;
      }
      // beetles round the lamps
      if (bugs && hereNow) { for (let i = 0; i < bugs.n; i++) { const b = bugs.list[i]; if (hero && b.run <= 0 && Math.hypot(hero.x - b.x, hero.z - b.z) < 2.2) { b.run = 2; const d = Math.max(0.3, Math.hypot(b.x - hero.x, b.z - hero.z)); b.vx = (b.x - hero.x) / d * 1.6; b.vz = (b.z - hero.z) / d * 1.6; }
          if (b.run > 0) { b.run -= dt; b.x += b.vx * dt; b.z += b.vz * dt; b.a = Math.atan2(b.vx, b.vz); } else { const dx = b.hx - b.x, dz = b.hz - b.z, d = Math.hypot(dx, dz); if (d > 0.05) { b.x += dx / d * 0.25 * dt; b.z += dz / d * 0.25 * dt; b.a = Math.atan2(dx, dz); } else b.a += Math.sin(time * 3 + i) * dt; }
          b.x = THREE.MathUtils.clamp(b.x, X0 + 0.3, X1 - 0.3); _m4.compose(_p.set(b.x, 0.012, b.z), _q.setFromEuler(_e.set(0, b.a, 0)), _s); bugs.im.setMatrixAt(i, _m4); }
        bugs.im.instanceMatrix.needsUpdate = true; }
      for (const v of valves) v.rotation.z += surgeK * dt * 2;
      if (fairy.halo) fairy.halo.opacity = 0.5 + 0.08 * Math.sin(time * 1.7);
      for (const b of bubbles) { // (bubbles rising off the bed, popping into a ring)
        if (!b.live) { if (Math.random() < dt * 0.6) { b.live = true; b.s.visible = true; b.s.position.set(rand(CH0 + 0.3, CH1 - 0.3), 0.04, THREE.MathUtils.clamp(hero ? hero.z + rand(-10, 10) : rand(Z0, Z1), Z0 + 1, GATE.z - 1)); b.vy = rand(0.15, 0.35); const sc = rand(0.04, 0.09); b.s.scale.set(sc, sc, 1); } continue; }
        b.s.position.y += b.vy * dt; b.s.position.x += Math.sin(time * 6 + b.vy * 40) * 0.003;
        if (b.s.position.y >= level) { b.live = false; b.s.visible = false; ring(b.s.position.x, level, b.s.position.z, 0.25, 0.6); } }
      // the spider
      if (!spider.gone && hero && hero.distanceTo(spider.s.position) < 5) spider.gone = true;
      if (spider.gone && spider.run < 1) { spider.run = Math.min(1, spider.run + dt * 0.9); spider.s.position.lerpVectors(spider.home, spider.hide, spider.run); spider.s.scale.setScalar(1 - 0.8 * spider.run); spider.legs.forEach((l, i) => { l.rotation.x = Math.sin(time * 40 + i * 1.7) * 0.5; }); }
      // the hero coming down into the water: a splash
      if (hereNow && o.heroGrounded !== undefined) {
        if (o.heroGrounded && !wasGrounded && landT <= 0 && wet(hero)) { play('splash', { volume: 0.6, rate: 0.9 + Math.random() * 0.2, pos: hero, camera: cam, wet: 0.6, echo: 0.4 }); spout(lastEffects, _v.set(hero.x, level, hero.z), 8, 2.5); ring(hero.x, level, hero.z, 2, 1.2); landT = 0.3; }
        wasGrounded = o.heroGrounded;
      }
      landT = Math.max(0, landT - dt);
    },
    reset() {
      spider.gone = false; spider.run = 0; spider.s.position.copy(spider.home); spider.s.scale.setScalar(1);
      leaks.length = 0; dents = [];
      for (const rt of rats) { rt.hidden = 0; rt.flee = null; rt.g.visible = true; }
      if (bugs) for (const b of bugs.list) { b.x = b.hx; b.z = b.hz; b.run = 0; }
    },
  };
  void kicks;
  return api;
}
