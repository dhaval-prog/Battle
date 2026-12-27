// The TV unit's inside, made more of a place (main.js, once the room is in): its stairs get a hardwood nosing on
// every step and a black steel handrail along their open sides; each compartment warm wall lamps on its side
// panels and a framed picture on its back wall. Built in the room's own metres (the numbers
// below are tools/pack-room.mjs TVB's, after its tvLift), in one group scaled up with the room. Only seen: none of
// it stops anything (the stairs and boards under it already do), so the multiplayer server's map is the same.
import * as THREE from 'three';
import { FOREST_RULES } from './forestRules.js';

// TVB, as tools/pack-room.mjs builds it (room metres).
const TVB = (() => {
  const floor = 0.075, shelf = [0.287, 0.313], top = [0.525, 0.555], front = 1.96, back = 2.368, T = 0.025;
  const panels = [-1.25, -0.806, -0.363, 0.081, 0.525];
  const bays = [0, 1, 2, 3].map((i) => [panels[i] + T, panels[i + 1]]);
  const lower = bays.map(([zlo, zhi]) => ({ x0: 2.29, x1: 2.366, z0: zhi - 0.015, z1: zlo + 0.08, y0: floor, y1: shelf[1], n: 29, open: [-1] }));
  const upper = bays.map(([zlo, zhi]) => ({ x0: 1.965, x1: 2.045, z0: zlo + 0.02, z1: zhi - 0.08, y0: shelf[1], y1: top[1], n: 30, open: [-1, 1] }));
  const outside = [
    { x0: 2.19, x1: 2.275, z0: panels[0] - 0.095, z1: panels[0], y0: 0, y1: floor, n: 9, open: [] },
    { x0: 2.19, x1: 2.275, z0: panels[4] + T + 0.095, z1: panels[4] + T, y0: 0, y1: floor, n: 9, open: [] },
  ];
  return { floor, shelf, top, front, back, T, panels, bays, lower, upper, outside };
})();
const stepAt = (s, i) => { const dz = (s.z1 - s.z0) / s.n, a = s.z0 + dz * i, b = a + dz; return { za: Math.min(a, b), zb: Math.max(a, b), y: s.y0 + (s.y1 - s.y0) * (i + 1) / s.n }; };

// Sizes in room metres (about 24.5 game metres to one): the nosing (a rounded hardwood lip over each step's
// front, `over` past the riser), the rail (its posts every `every` steps, `h` high, the rail's and posts' radius).
export const TV_DECOR = {
  nosing: { h: 0.0018, d: 0.0034, over: 0.0009, color: 0x3a2516 },
  rail: { every: 6, h: 0.037, r: 0.0011, post: 0.0006, inset: 0.0016, color: 0x15171a, wood: 0x6b4126 },
  // the flights' build: a closed stringer along each open side (dark walnut, `h` deep under the step line, `t`
  // thick), a glass balustrade between the posts (`glass` its opacity) and a warm light under every second nosing.
  flight: { h: 0.012, t: 0.0018, color: 0x2b1a10, glass: 0.16, light: { w: 0.6, h: 0.0006, color: 0xffc98a, every: 2 } },
  lamp: { y: 0.16, w: 0.012, h: 0.018, glow: 0.05, color: 0xffc27a },
  frame: { w: 0.11, h: 0.075, border: 0.005 },
};

export function buildTvUnitDecor({ scene, K }) {
  const D = TV_DECOR, group = new THREE.Group();
  group.name = 'tv_unit_decor';
  group.scale.setScalar(K);
  const stairs = [...TVB.lower, ...TVB.upper, ...TVB.outside];
  // Nosings: one per step, instanced.
  const nCount = stairs.reduce((a, s) => a + s.n, 0);
  const nos = new THREE.InstancedMesh(new THREE.CapsuleGeometry(D.nosing.h / 2, 1, 2, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: D.nosing.color, roughness: 0.45, metalness: 0.05 }), nCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), at = new THREE.Vector3();
  let k = 0;
  for (const s of stairs) {
    const up = Math.sign(s.z1 - s.z0), w = s.x1 - s.x0;
    for (let i = 0; i < s.n; i++) {
      const st = stepAt(s, i), zFront = up > 0 ? st.za : st.zb;
      at.set((s.x0 + s.x1) / 2, st.y - D.nosing.h / 2 + 0.0002, zFront - up * D.nosing.over + up * D.nosing.d / 2); // (its front edge `over` past the riser)
      sc.set(w - D.nosing.h, 1, D.nosing.d / D.nosing.h);
      m4.compose(at, q.identity(), sc); nos.setMatrixAt(k++, m4);
    }
  }
  nos.instanceMatrix.needsUpdate = true; nos.castShadow = true; nos.receiveShadow = true;
  group.add(nos);
  // Handrails: posts every few steps on each open side, a rail along their tops (and a newel post top and bottom).
  const steel = new THREE.MeshStandardMaterial({ color: D.rail.color, roughness: 0.35, metalness: 0.8 });
  const handWood = new THREE.MeshStandardMaterial({ color: D.rail.wood, roughness: 0.4, metalness: 0.05 }); // (an oiled oak handrail on the steel posts)
  const posts = [], rails = [];
  for (const s of stairs) for (const side of s.open) {
    const x = side < 0 ? s.x0 + D.rail.inset : s.x1 - D.rail.inset;
    const idx = []; for (let i = 0; i < s.n; i += D.rail.every) idx.push(i); if (idx.at(-1) !== s.n - 1) idx.push(s.n - 1);
    const tops = idx.map((i) => { const st = stepAt(s, i), z = (st.za + st.zb) / 2; posts.push([x, st.y, z]); return new THREE.Vector3(x, st.y + D.rail.h, z); });
    // (the rail runs on a little past the end posts, as a real one does)
    const a = tops[0], b = tops.at(-1), dir = b.clone().sub(a).normalize();
    rails.push([a.clone().addScaledVector(dir, -0.004), b.clone().addScaledVector(dir, 0.004)]);
  }
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(D.rail.post, D.rail.post, D.rail.h, 8).translate(0, D.rail.h / 2, 0), steel, posts.length);
  posts.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); post.setMatrixAt(i, m4); });
  post.instanceMatrix.needsUpdate = true; post.castShadow = true;
  group.add(post);
  for (const [a, b] of rails) {
    const len = a.distanceTo(b), mesh = new THREE.Mesh(new THREE.CylinderGeometry(D.rail.r, D.rail.r, len, 10), steel);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    mesh.castShadow = true; group.add(mesh);
  }
  buildFlights(group, stairs, D, m4);
  // Each compartment: two wall lamps and a picture.
  const glowTex = glowTexture();
  TVB.bays.forEach(([zlo, zhi], bi) => {
    for (const [storey, y, xLamp] of [['lower', TVB.floor, 2.2], ['upper', TVB.shelf[1], 2.12]]) {
      // (wall lamps on both side panels, facing into the compartment, half way up the storey)
      for (const [z, nz] of [[zlo + 0.0006, 1], [zhi - 0.0006, -1]]) group.add(wallLamp(xLamp, y + D.lamp.y * (storey === 'lower' ? 0.9 : 0.8), z, nz, glowTex));
      // (a framed picture on the back wall)
      group.add(picture((zlo + zhi) / 2, y + (storey === 'lower' ? 0.13 : 0.12), bi * 2 + (storey === 'upper' ? 1 : 0)));
    }
  });
  // (no cam-lock discs or shelf-pin holes: at this scale they read as black spots on the walls and in the air)
  scene.add(group);
  return group;
}

// The flights made to look built rather than boxed (seen only): a stringer down each open side, following the steps'
// slope with its top edge on the nosings and its foot on the floor; a glass panel in the balustrade over it, held in
// the posts; a slim warm light strip tucked under every second nosing, lighting the riser below it.
function buildFlights(group, stairs, D, m4) {
  const F = D.flight, wood = new THREE.MeshStandardMaterial({ color: F.color, roughness: 0.55, metalness: 0.05 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.05, metalness: 0.1, transparent: true, opacity: F.glass, depthWrite: false, side: THREE.DoubleSide });
  const along = (s, x, lift, deep, thick, mat) => {
    const a = stepAt(s, 0), b = stepAt(s, s.n - 1), up = Math.sign(s.z1 - s.z0);
    const za = up > 0 ? a.za : a.zb, zb = up > 0 ? b.zb : b.za, ya = s.y0, yb = b.y;
    const len = Math.hypot(zb - za, yb - ya), ang = Math.atan2(yb - ya, (zb - za) * up);
    const m = new THREE.Mesh(new THREE.BoxGeometry(thick, deep, len), mat);
    m.position.set(x, (ya + yb) / 2 + lift, (za + zb) / 2); m.rotation.x = -ang * up; return m;
  };
  for (const s of stairs) for (const side of s.open) {
    const x = side < 0 ? s.x0 - F.t / 2 : s.x1 + F.t / 2;
    const st = along(s, x, -F.h / 2 + 0.0015, F.h, F.t, wood); st.castShadow = true; st.receiveShadow = true; group.add(st);
    if (s.n > 12) { const gl = along(s, side < 0 ? s.x0 + D.rail.inset : s.x1 - D.rail.inset, D.rail.h / 2 + 0.002, D.rail.h - 0.004, 0.0004, glass); gl.renderOrder = 2; group.add(gl); }
  }
  // the step lights: a warm strip under the nosing of every second step (emissive, no real light: cheap)
  const L = F.light, list = [];
  for (const s of stairs) if (s.n > 12) { const up = Math.sign(s.z1 - s.z0); for (let i = 1; i < s.n; i += L.every) { const st = stepAt(s, i), zf = up > 0 ? st.za : st.zb; list.push([(s.x0 + s.x1) / 2, st.y - D.nosing.h - L.h, zf + up * 0.0004, (s.x1 - s.x0) * L.w]); } }
  const strip = new THREE.InstancedMesh(new THREE.BoxGeometry(1, L.h, 0.0006), new THREE.MeshBasicMaterial({ color: L.color, toneMapped: false }), list.length);
  list.forEach(([x, y, z, w], i) => { m4.makeScale(w, 1, 1).setPosition(x, y, z); strip.setMatrixAt(i, m4); });
  strip.instanceMatrix.needsUpdate = true; group.add(strip);
}

// A brass wall lamp with a warm frosted shade, and its glow on the wall round it.
function wallLamp(x, y, z, nz, glowTex) {
  const D = TV_DECOR.lamp, g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.0012, 16), new THREE.MeshStandardMaterial({ color: 0xb08a4a, roughness: 0.35, metalness: 0.85 }));
  plate.rotation.x = Math.PI / 2;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.008, 8), plate.material);
  arm.rotation.x = Math.PI / 2; arm.position.z = nz * 0.004;
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(D.w * 0.32, D.w * 0.5, D.h * 0.7, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: D.color, emissiveIntensity: 1.6, roughness: 0.6, side: THREE.DoubleSide }));
  shade.position.set(0, 0.002, nz * 0.009);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: D.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(D.glow, D.glow, 1); glow.position.set(0, 0.004, nz * 0.006);
  g.add(plate, arm, shade, glow); g.position.set(x, y, z);
  return g;
}
// A framed print on the unit's back wall (its inside face at x 2.368).
function picture(z, y, seed) {
  const D = TV_DECOR.frame, g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.003, D.h + D.border * 2, D.w + D.border * 2), new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.5 }));
  const art = new THREE.Mesh(new THREE.PlaneGeometry(D.w, D.h), new THREE.MeshStandardMaterial({ map: artTexture(seed), roughness: 0.8 }));
  art.rotation.y = -Math.PI / 2; art.position.x = -0.0017;
  g.add(frame, art); g.position.set(2.366, y, z);
  return g;
}

// Canvas textures: simple prints (a landscape at dusk), a soft glow.
function artTexture(seed) {
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 128;
  const g = cv.getContext('2d'), hues = [18, 200, 280, 35, 160, 330, 50, 220][seed % 8];
  const sky = g.createLinearGradient(0, 0, 0, 128); sky.addColorStop(0, `hsl(${hues},45%,30%)`); sky.addColorStop(1, `hsl(${(hues + 30) % 360},70%,70%)`);
  g.fillStyle = sky; g.fillRect(0, 0, 192, 128);
  g.fillStyle = `hsl(${(hues + 40) % 360},80%,85%)`; g.beginPath(); g.arc(60 + (seed * 23) % 80, 70, 14, 0, Math.PI * 2); g.fill();
  for (let l = 0; l < 3; l++) {
    g.fillStyle = `hsl(${(hues + 200) % 360},${25 + l * 8}%,${30 - l * 8}%)`; g.beginPath(); g.moveTo(0, 128);
    for (let x = 0; x <= 192; x += 16) g.lineTo(x, 80 + l * 14 + Math.sin(x * 0.04 + seed + l) * 10);
    g.lineTo(192, 128); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function glowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

// The lower compartments' open fronts boarded up half way (buildTvPlanks): rows of light, thin boards (in the TV
// unit's own wood: tvUnitWood) across
// each one from its floor up (`up` of the way to the shelf), every board in short pieces of different lengths, the
// joints staggered row to row. Each piece is solid and breaks on its own (world/forestBreak.js, kind 'plank': one
// bullet knocks a piece out, a hole to see and shoot through; a grenade blows out what's near it), online too (the
// server keeps their health with the forest's: server/src/forest.js). Sizes in game metres.
export const TV_PLANKS = { up: 0.5, row: 0.3, gap: 0.025, thick: 0.07, len: [0.7, 1.15], joint: 0.008, inset: 0.05 };
export function buildTvPlanks({ scene, solids, K, wood = null }) {
  const P = TV_PLANKS, F = TVB.front * K + P.inset + P.thick / 2;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // (the same boards every time: the server's table)
  const pieces = [];
  for (const [zlo, zhi] of TVB.bays) {
    const y0 = TVB.floor * K, y1 = (TVB.floor + (TVB.shelf[0] - TVB.floor) * P.up) * K, z0 = zlo * K, z1 = zhi * K;
    const rows = Math.max(1, Math.round((y1 - y0) / P.row)), rh = (y1 - y0) / rows;
    for (let r = 0; r < rows; r++) {
      const yb = y0 + r * rh, h = rh - P.gap, x = F + (rnd() - 0.5) * 0.012;
      let z = z0;
      // (the first piece of a row cut shorter by a random amount: the joints staggered)
      let first = true;
      while (z1 - z > 0.05) {
        let len = P.len[0] + rnd() * (P.len[1] - P.len[0]);
        if (first) { len *= 0.35 + rnd() * 0.65; first = false; }
        if (z1 - (z + len) < P.len[0] * 0.5) len = z1 - z; // (no sliver at the end)
        pieces.push({ x, y: yb + P.gap / 2 + h / 2, z: z + len / 2, h, len: len - P.joint, tone: rnd() });
        z += len;
      }
    }
  }
  // The look: the TV unit's own wood (`wood`: its texture, its tint, its toon ramp, from the room: main.js), drawn at
  // the same size on the boards as on the unit (TV_WOOD.perM texture repeats a metre), in a few copies each showing
  // another stretch of the grain (so the pieces side by side aren't all the same); else plain pine.
  const geo = new THREE.BoxGeometry(1, 1, 1), W = TV_WOOD, typLen = (P.len[0] + P.len[1]) / 2;
  const mats = [];
  for (let v = 0; v < W.copies; v++) {
    if (wood?.map) {
      const map = wood.map.clone();
      map.repeat.set(typLen * W.perM, (TV_PLANKS.row - TV_PLANKS.gap) * W.perM); map.offset.set(v * 0.37, v * 0.29);
      map.needsUpdate = true;
      mats.push(new THREE.MeshToonMaterial({ name: 'tv_planks', map, color: wood.color.clone(), gradientMap: wood.gradientMap ?? null }));
    } else mats.push(new THREE.MeshStandardMaterial({ map: pineTexture(), roughness: 0.82 }));
  }
  const counts = new Array(W.copies).fill(0);
  pieces.forEach((pc, i) => { pc.v = i % W.copies; pc.idx = counts[pc.v]++; });
  const insts = mats.map((m, v) => {
    const inst = new THREE.InstancedMesh(geo, m, counts[v]);
    inst.name = 'tv_planks'; inst.castShadow = true; inst.receiveShadow = true;
    return inst;
  });
  const proxies = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  const items = pieces.map((pc) => {
    const pos = new THREE.Vector3(pc.x, pc.y, pc.z), sc = new THREE.Vector3(P.thick, pc.h, pc.len), inst = insts[pc.v];
    m4.compose(pos, q, sc); inst.setMatrixAt(pc.idx, m4);
    // (each board a shade lighter or darker, as cut from different boards)
    const k = 1 + (pc.tone - 0.5) * W.vary;
    inst.setColorAt(pc.idx, wood?.map ? c.setRGB(k, k * (1 - (pc.tone - 0.5) * 0.04), k * (1 - (pc.tone - 0.5) * 0.08)) : c.setHSL(0.085 + pc.tone * 0.02, 0.45 + pc.tone * 0.12, 0.6 + (pc.tone - 0.5) * 0.12));
    const box = new THREE.Mesh(geo); box.position.copy(pos); box.scale.copy(sc); proxies.add(box);
    return { kind: 'plank', hp: FOREST_RULES.hp.plank, pos, r: pc.len / 2, h: pc.h, meshes: [inst], idx: pc.idx, mat: m4.toArray(), box };
  });
  for (const inst of insts) { inst.instanceMatrix.needsUpdate = true; inst.instanceColor.needsUpdate = true; scene.add(inst); }
  solids.add(proxies); // (one go: every piece's faces, each its own range)
  for (const it of items) { const r = solids.ranges.get(it.box); it.faces = r ? [r] : []; delete it.box; }
  return { meshes: insts, items };
}
// The boards in the TV unit's wood: its texture repeats this often a game metre (the unit's UVs: 10.5 a room
// metre), `copies` copies of the grain, each board's shade varied by up to `vary`.
export const TV_WOOD = { perM: 0.43, copies: 3, vary: 0.12 };
// The TV unit's wood as the room has it (its side panels' material, after toonify): the texture, the toon ramp and
// its tint, the baked vertex colour of its fronts on the lower storey (room-local: x under 2, y under 0.3).
export function tvUnitWood(room) {
  const o = room.getObjectByName('tv_unit_tv_unit_wood_side');
  const m = o && [].concat(o.material)[0];
  if (!m?.map) return null;
  const P = o.geometry.attributes.position, C = o.geometry.attributes.color, sum = [0, 0, 0];
  let n = 0;
  if (C) for (let i = 0; i < C.count; i++) if (P.getX(i) < 2.0 && P.getY(i) < 0.3) { sum[0] += C.getX(i); sum[1] += C.getY(i); sum[2] += C.getZ(i); n++; }
  const color = m.color.clone();
  if (n) color.multiply(new THREE.Color(sum[0] / n, sum[1] / n, sum[2] / n));
  return { map: m.map, color, gradientMap: m.gradientMap };
}
// Light, planed pine: pale, a fine grain along it.
function pineTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 64);
  let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) { const y = r() * 64; g.strokeStyle = `rgba(150,95,45,${0.06 + r() * 0.12})`; g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 2.5); g.stroke(); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,80,40,${r() * 0.05})`; g.fillRect(r() * 256, r() * 64, 6 + r() * 20, 1); } // (fine streaks)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
