// The TV unit's inside, made more of a place (main.js, once the room is in): its stairs get a hardwood nosing on
// every step and a black steel handrail along their open sides; each compartment a rug on its floor, warm wall
// lamps on its side panels and a framed picture on its back wall. Built in the room's own metres (the numbers
// below are tools/pack-room.mjs TVB's, after its tvLift), in one group scaled up with the room. Only seen: none of
// it stops anything (the stairs and boards under it already do), so the multiplayer server's map is the same.
import * as THREE from 'three';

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
  rail: { every: 6, h: 0.037, r: 0.00075, post: 0.0006, inset: 0.0016, color: 0x15171a },
  rug: { lift: 0.0004, margin: 0.03 },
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
  // Each compartment: a rug, two wall lamps, a picture. Lower storey: the stair along the back (x 2.29+), so the
  // rug lies in front of it; upper: the stair along the front (x up to 2.045), the rug behind it.
  const rugTex = [rugTexture(0), rugTexture(1), rugTexture(2)];
  const glowTex = glowTexture();
  TVB.bays.forEach(([zlo, zhi], bi) => {
    for (const [storey, y, x0, x1, xLamp] of [['lower', TVB.floor, 1.975, 2.275, 2.2], ['upper', TVB.shelf[1], 2.06, 2.355, 2.12]]) {
      const m = D.rug.margin, zA = zlo + m + (storey === 'lower' ? 0.09 : 0.02), zB = zhi - m - (storey === 'upper' ? 0.09 : 0.02);
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.02, zB - zA), new THREE.MeshStandardMaterial({ map: rugTex[(bi + (storey === 'upper' ? 1 : 0)) % 3], roughness: 0.95 }));
      rug.rotation.x = -Math.PI / 2; // (the plane's width across x, its height along z)
      rug.position.set((x0 + x1) / 2, y + D.rug.lift, (zA + zB) / 2); rug.receiveShadow = true;
      group.add(rug);
      // (wall lamps on both side panels, facing into the compartment, half way up the storey)
      for (const [z, nz] of [[zlo + 0.0006, 1], [zhi - 0.0006, -1]]) group.add(wallLamp(xLamp, y + D.lamp.y * (storey === 'lower' ? 0.9 : 0.8), z, nz, glowTex));
      // (a framed picture on the back wall)
      group.add(picture((zlo + zhi) / 2, y + (storey === 'lower' ? 0.13 : 0.12), bi * 2 + (storey === 'upper' ? 1 : 0)));
    }
  });
  scene.add(group);
  return group;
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

// Canvas textures: woven rugs (a border, a field and a pattern), simple prints (a landscape at dusk), a soft glow.
function rugTexture(kind) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384;
  const g = cv.getContext('2d');
  const pal = [['#7a2e2a', '#c9a46a', '#2c3e50', '#e8dcc4'], ['#2f4858', '#d9b38c', '#8c3b2e', '#efe6d2'], ['#4a5d3a', '#d8c08a', '#6b3a2e', '#ece2cc']][kind];
  g.fillStyle = pal[0]; g.fillRect(0, 0, 256, 384);
  g.strokeStyle = pal[1]; g.lineWidth = 14; g.strokeRect(14, 14, 228, 356);
  g.strokeStyle = pal[3]; g.lineWidth = 4; g.strokeRect(30, 30, 196, 324);
  g.fillStyle = pal[2];
  for (let y = 60; y < 340; y += 46) for (let x = 56; x < 220; x += 48) { g.beginPath(); g.moveTo(x, y - 16); g.lineTo(x + 16, y); g.lineTo(x, y + 16); g.lineTo(x - 16, y); g.closePath(); g.fill(); }
  g.fillStyle = pal[1];
  for (let y = 60; y < 340; y += 46) for (let x = 56; x < 220; x += 48) g.fillRect(x - 3, y - 3, 6, 6);
  // (fringe and wear)
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * 256, Math.random() * 384, 2, 2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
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
