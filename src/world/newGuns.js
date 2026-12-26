// The guns built in code (no model file): the sniper rifle with its scope, and the pump shotgun. Textures are painted on canvases once (wood grain, worn steel,
// olive paint, tan stock stipple, red shells), shared by every copy.
// Each model is in the held frame of the other guns (player/character.js): the right hand's grip at the origin,
// the barrel along +Z, the top +Y, metres; marks: muzzle (where the shot leaves), gripL (the left hand), eye
// (behind the sight, for aiming through it).
// makeNewGun(kind): a new copy ('sniper' | 'shotgun'), named after its kind.
// The shotgun (a pump-action 12 gauge) is built in code too (GUN.shotgun); its pump slides (pumpShotgun).
import * as THREE from 'three';

export const NEW_GUNS = ['sniper', 'shotgun', 'smg', 'toaster'];
export const shotgunReady = Promise.resolve(); // (built in code now: ready at once)
// ---- the guns from model files (public/models/guns-new/, packed by tools/pack-scans.mjs) ----------------
// The pistol (in the slime gun's place: still 'pistol' in the code) and the SMG. Each file has the gun on its
// side, the barrel along -X, about 1.9 long: it is turned barrel +Z, scaled by k and moved so the grip (where
// the right hand holds it, in the file's frame) is at the origin. The marks are in the held frame (metres).
const FILE_GUNS = {
  pistol: { url: '/models/guns-new/pistol.glb', k: 0.19, grip: [0.54, -0.05, 0],
    marks: { muzzle: [0, 0.091, 0.283], gripL: [0.02, -0.035, 0.01], eye: [0, 0.146, -0.06] } },
  smg: { url: '/models/guns-new/smg.glb', k: 0.3, grip: [0.49, 0.05, 0],
    marks: { muzzle: [0, 0.1, 0.43], gripL: [0, -0.03, 0.23], eye: [0, 0.17, -0.31], rail: [0, 0.135, 0.15] } },
  // The Toastanator (tools/: the edited model, decimated and packed by pack-scans): already in metres and the held
  // frame's scale, its pistol grip at the origin. Marks: the front slot the toast pops out of (muzzle), the left hand
  // under the front of the body, the eye over its top; the top slot (where a slice is dropped in, steam and smoke
  // rise), the power core's rings and its end.
  toaster: { url: '/models/guns-new/toaster.glb', k: 1, grip: [0, 0, 0],
    marks: { muzzle: [0, 0.16, 0.235], gripL: [0.008, 0.034, 0.16], eye: [0, 0.29, -0.2], topSlot: [0, 0.276, 0.1], core: [0.006, 0.2, -0.118], coreEnd: [0.006, 0.199, -0.274] } },
};
const fileModel = {};
let fileLoad = null;
// Loads both once; resolves when they're in (or failed: those guns are then empty, with their marks).
export function loadFileGuns(loader) {
  return (fileLoad ??= Promise.all(Object.entries(FILE_GUNS).map(([kind, F]) => loader.loadAsync(F.url).then((g) => {
    const G = new THREE.Group(), m = g.scene, [x, y, z] = F.grip;
    m.rotation.y = Math.PI / 2; m.scale.setScalar(F.k); m.position.set(-z * F.k, -y * F.k, x * F.k);
    m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    G.add(m);
    for (const [n, p] of Object.entries(F.marks)) mark(G, n, p);
    fileModel[kind] = G;
  }).catch(() => null))));
}
export const fileGunsReady = () => fileLoad ?? Promise.resolve();
export const hasFileGun = (kind) => !!fileModel[kind];
// A copy of the pistol's model (null until it's loaded).
export function makePistol() { if (!fileModel.pistol) return null; const g = fileModel.pistol.clone(); g.name = 'pistol'; return g; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function cv(w, hh, fn) { const c = document.createElement('canvas'); c.width = w; c.height = hh; fn(c.getContext('2d'), w, hh); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function noise(x, w, hh, n, a, col) { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${col},${a * rnd()})`; x.fillRect(rnd() * w, rnd() * hh, 1 + rnd() * 2, 1 + rnd() * 2); } }
// walnut wood: long grain along u, a few knots, varnish
const woodTex = (base = '#6b3a1e', dark = '50,22,8', light = '170,110,60') => cv(512, 128, (x, w, hh) => { x.fillStyle = base; x.fillRect(0, 0, w, hh);
  for (let i = 0; i < 140; i++) { const y0 = rnd() * hh, amp = 2 + rnd() * 6, f = 0.004 + rnd() * 0.01, ph = rnd() * 6; x.strokeStyle = `rgba(${rnd() < 0.7 ? dark : light},${0.12 + rnd() * 0.3})`; x.lineWidth = 0.6 + rnd() * 2.2; x.beginPath(); for (let u = 0; u <= w; u += 8) x.lineTo(u, y0 + Math.sin(u * f + ph) * amp + Math.sin(u * f * 3.1) * amp * 0.3); x.stroke(); }
  for (let k = 0; k < 2; k++) { const cx = rnd() * w, cy = rnd() * hh; for (let r = 18; r > 2; r -= 3) { x.strokeStyle = `rgba(${dark},.35)`; x.lineWidth = 1.5; x.beginPath(); x.ellipse(cx, cy, r * 2.2, r * 0.7, 0, 0, Math.PI * 2); x.stroke(); } }
  noise(x, w, hh, 4000, 0.15, dark); });
// gun metal: dark parkerized speckle with light scratches and edge wear
const metalTex = (base = '#2b2d31') => cv(512, 512, (x, w, hh) => { x.fillStyle = base; x.fillRect(0, 0, w, hh); noise(x, w, hh, 30000, 0.25, '0,0,0'); noise(x, w, hh, 12000, 0.12, '160,165,175');
  for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(200,205,215,${0.08 + rnd() * 0.25})`; x.lineWidth = 0.5 + rnd(); const a = rnd() * 6.28, l = 10 + rnd() * 60, sx = rnd() * w, sy = rnd() * hh; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke(); } });
const roughFrom = (amt = 0.6) => cv(256, 256, (x, w, hh) => { const v = Math.round(amt * 255); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, w, hh); noise(x, w, hh, 9000, 0.35, '255,255,255'); noise(x, w, hh, 9000, 0.35, '0,0,0'); });
// painted olive drab: mottled, scuffs to bare metal, a stencil
const paintTex = (base = '#4b5233', text = '') => cv(512, 256, (x, w, hh) => { x.fillStyle = base; x.fillRect(0, 0, w, hh);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '30,34,18' : '110,115,80'},${0.05 + rnd() * 0.08})`; x.beginPath(); x.ellipse(rnd() * w, rnd() * hh, 10 + rnd() * 40, 6 + rnd() * 20, rnd() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(150,150,140,${0.3 + rnd() * 0.5})`; x.beginPath(); x.ellipse(rnd() * w, rnd() * hh, 1 + rnd() * 6, 1 + rnd() * 3, rnd() * 3, 0, 7); x.fill(); }
  noise(x, w, hh, 20000, 0.12, '0,0,0');
  if (text) { x.save(); x.font = 'bold 44px "Courier New", monospace'; x.fillStyle = 'rgba(230,220,170,.85)'; for (const [i, t] of text.split('|').entries()) x.fillText(t, 380, 210 + i * 54); x.restore(); } });
const polyTex = (base = '#1d1e20', d1 = '0,0,0', d2 = '90,90,95', a = 0.35) => cv(256, 256, (x, w, hh) => { x.fillStyle = base; x.fillRect(0, 0, w, hh); for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? d1 : d2},${a})`; x.beginPath(); x.arc(rnd() * w, rnd() * hh, 0.8 + rnd() * 1.3, 0, 7); x.fill(); } });
const tanTex = () => polyTex('#8a7652', '110,92,62', '160,140,105', 0.25);
const shellTex = () => cv(256, 128, (x, w, hh) => { x.fillStyle = '#a3201b'; x.fillRect(0, 0, w, hh); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, rnd() * hh, w, 1); } x.fillStyle = 'rgba(0,0,0,.2)'; x.font = 'bold 22px sans-serif'; x.fillText('12 GA', 90, 70); });
const STD = (o) => new THREE.MeshStandardMaterial(o);
const MAT = {};
function mats() {
  if (MAT.wood) return MAT;
  const wt = woodTex(); MAT.wood = new THREE.MeshPhysicalMaterial({ map: wt, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, bumpMap: wt, bumpScale: 0.6 });
  const mt = metalTex(); MAT.steel = STD({ map: mt, color: 0xffffff, metalness: 0.85, roughness: 0.42, roughnessMap: roughFrom(0.55), bumpMap: mt, bumpScale: 0.2 });
  MAT.blued = STD({ map: metalTex('#1c1f26'), metalness: 0.9, roughness: 0.3, roughnessMap: roughFrom(0.4) });
  MAT.alu = STD({ map: metalTex('#4a4d52'), metalness: 0.75, roughness: 0.38 });
  MAT.brass = STD({ color: 0xc89a3a, metalness: 1, roughness: 0.28 });
  MAT.poly = STD({ map: polyTex(), roughness: 0.82, metalness: 0.05 });
  MAT.rubber = STD({ map: polyTex('#141414'), roughness: 0.95 });
  MAT.tan = STD({ map: tanTex(), roughness: 0.8, bumpMap: tanTex(), bumpScale: 0.4 });
  MAT.shell = STD({ map: shellTex(), roughness: 0.5 });
  MAT.paint = STD({ map: paintTex('#4b5233', 'RKT 84MM HEAT|LOT 7-26  ▲'), roughness: 0.7, metalness: 0.25 });
  MAT.paintPlain = STD({ map: paintTex('#4b5233'), roughness: 0.7, metalness: 0.25 });
  MAT.warhead = STD({ map: paintTex('#3c4128'), roughness: 0.6, metalness: 0.3 });
  MAT.yellow = STD({ color: 0xd8b02a, roughness: 0.6 });
  MAT.lens = new THREE.MeshPhysicalMaterial({ color: 0x1a2a55, metalness: 0.2, roughness: 0.05, clearcoat: 1, emissive: 0x0a1630, emissiveIntensity: 0.6 });
  MAT.redLens = STD({ color: 0x601010, emissive: 0xff2a10, emissiveIntensity: 0.7, roughness: 0.1 });
  MAT.dark = STD({ color: 0x050505, roughness: 1 });
  return MAT;
}
function add(parent, geom, mat, pos = [0, 0, 0], rot = [0, 0, 0]) { const m = new THREE.Mesh(geom, mat); m.position.fromArray(pos); m.rotation.fromArray(rot); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
const Bx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const Cy = (r, l, s = 24, r2 = r) => new THREE.CylinderGeometry(r2, r, l, s); // along Y; r2 = top (+Y)
const X90 = [Math.PI / 2, 0, 0];
// A side profile [[z, y], ...] extruded across the gun (x), bevelled, centred on x = 0. UVs: u along the gun (metres).
function ext(pts, width, bevel = 0.006, holes = []) { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))); for (const hp of holes) s.holes.push(new THREE.Path(hp.map(([z, y]) => new THREE.Vector2(z, y))));
  const geo = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 16 });
  geo.rotateY(-Math.PI / 2); geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0); geo.computeVertexNormals(); return geo; }
const lathe = (pts, seg = 32) => { const g2 = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g2.rotateX(Math.PI / 2); return g2; }; // profile [[radius, along]] → along +Z
function mark(G, name, pos) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(pos); G.add(o); return o; }
function wTex(mat, rep) { const m = mat.clone(); if (m.map) { m.map = m.map.clone(); m.map.repeat.set(...rep); m.map.needsUpdate = true; } return m; }
// ---- v2: stylised clean look (glossy black steel, warm varnished wood, smooth olive paint) ----
const MAT2 = {};
function mats2() { if (MAT2.black) return MAT2; const M = mats();
  MAT2.black = new THREE.MeshPhysicalMaterial({ color: 0x1c1d21, metalness: 0.55, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  MAT2.blackMatte = STD({ color: 0x18191b, roughness: 0.7 });
  const wt = cv(512, 128, (x, w, hh) => { x.fillStyle = '#7a4321'; x.fillRect(0, 0, w, hh); for (let i = 0; i < 70; i++) { const y0 = rnd() * hh, amp = 1 + rnd() * 3, f = 0.002 + rnd() * 0.004, ph = rnd() * 6; x.strokeStyle = `rgba(${rnd() < 0.75 ? '60,26,10' : '170,105,55'},${0.12 + rnd() * 0.22})`; x.lineWidth = 0.8 + rnd() * 2; x.beginPath(); for (let u = 0; u <= w; u += 8) x.lineTo(u, y0 + Math.sin(u * f + ph) * amp); x.stroke(); } }); MAT2.wood = new THREE.MeshPhysicalMaterial({ map: wt, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const ol = cv(512, 256, (x, w, hh) => { x.fillStyle = '#74804a'; x.fillRect(0, 0, w, hh); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '60,68,35' : '140,150,100'},.05)`; x.beginPath(); x.ellipse(rnd() * w, rnd() * hh, 20 + rnd() * 50, 10 + rnd() * 20, rnd() * 3, 0, 7); x.fill(); } });
  MAT2.olive = new THREE.MeshPhysicalMaterial({ map: ol, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  MAT2.oliveDark = new THREE.MeshPhysicalMaterial({ color: 0x4f5833, roughness: 0.5, clearcoat: 0.2 });
  MAT2.yellow = new THREE.MeshPhysicalMaterial({ color: 0xe8c22a, roughness: 0.4, clearcoat: 0.3 });
  MAT2.gunmetal = new THREE.MeshPhysicalMaterial({ color: 0x5a5f66, metalness: 0.7, roughness: 0.3, clearcoat: 0.3 });
  MAT2.green = STD({ color: 0x40ff70, emissive: 0x20ff50, emissiveIntensity: 1 });
  MAT2.lens = M.lens; MAT2.dark = M.dark; MAT2.brass = M.brass; MAT2.shell = M.shell; return MAT2; }

const GUN = {};
GUN.sniper = () => { const M = mats(), G = new THREE.Group();
  add(G, ext([[0.36, 0.025], [0.36, -0.02], [0.08, -0.03], [0.05, -0.125], [-0.005, -0.13], [-0.02, -0.05], [-0.1, -0.05], [-0.42, -0.095], [-0.435, -0.095], [-0.435, 0.055], [-0.415, 0.07], [-0.16, 0.068], [-0.12, 0.035], [-0.04, 0.025]], 0.05, 0.008, [[[-0.03, -0.015], [-0.095, -0.015], [-0.095, -0.04], [-0.035, -0.04]]]), M.tan);
  add(G, Bx(0.052, 0.15, 0.018), M.rubber, [0, -0.02, -0.445]);
  add(G, Cy(0.022, 0.24), M.steel, [0, 0.045, 0.09], X90);
  add(G, Cy(0.005, 0.05, 10), M.steel, [0.03, 0.045, 0.0], [0, 0, Math.PI / 2]); add(G, new THREE.SphereGeometry(0.01, 14, 10), M.blued, [0.056, 0.045, 0.0]);
  const brl = add(G, Cy(0.013, 0.66, 24, 0.0165), M.blued, [0, 0.048, 0.54], X90);
  add(G, Bx(0.034, 0.03, 0.075), M.steel, [0, 0.048, 0.905]); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) add(G, Bx(0.002, 0.016, 0.01), M.dark, [s * 0.0172, 0.048, 0.88 + i * 0.022]);
  add(G, Cy(0.0155, 0.28), M.blued, [0, 0.118, 0.08], X90);
  add(G, lathe([[0.0155, 0], [0.027, 0.06], [0.027, 0.08], [0.024, 0.085]]), M.blued, [0, 0.118, 0.17]).name = 'bell'; // (grown, with a gold band, when an 8x is fitted: fitSniper8)
  add(G, lathe([[0.016, 0], [0.022, 0.03], [0.022, 0.065], [0.02, 0.07]]), M.rubber, [0, 0.118, -0.13]);
  add(G, Cy(0.012, 0.03), M.alu, [0, 0.145, 0.08]); add(G, Cy(0.012, 0.03), M.alu, [0.03, 0.118, 0.08], [0, 0, Math.PI / 2]);
  for (const z of [0.0, 0.15]) { add(G, new THREE.TorusGeometry(0.018, 0.004, 8, 20), M.blued, [0, 0.118, z]); add(G, Bx(0.02, 0.05, 0.015), M.blued, [0, 0.085, z]); }
  add(G, new THREE.CircleGeometry(0.024, 32), M.lens, [0, 0.118, 0.256]);
  add(G, new THREE.CircleGeometry(0.018, 24), M.lens, [0, 0.118, -0.131], [0, Math.PI, 0]);
  for (const s of [-1, 1]) add(G, Cy(0.005, 0.24, 10), M.alu, [s * 0.012, 0.012, 0.42], [Math.PI / 2 - 0.05, 0, 0]);
  add(G, Bx(0.04, 0.02, 0.04), M.alu, [0, 0.02, 0.32]);
  mark(G, 'muzzle', [0, 0.048, 0.945]); mark(G, 'lens', [0, 0.118, 0.26]); mark(G, 'eye', [0, 0.118, -0.2]); return G; };

// The shotgun: a pump-action 12 gauge as it really is (built in code, no model file): 95 cm long, a 47 cm barrel
// with a bead at the muzzle, a 5-shell tube under it, a ribbed fore-end (the pump: 'pump', slid back and forward by
// pumpShotgun), a steel receiver with its ejection port, a walnut stock with a rubber pad. Held like a rifle: the
// right hand on the wrist of the stock, the left on the pump, the butt in the shoulder.
GUN.shotgun = () => { const M = mats(), G = new THREE.Group();
  // the stock: wrist at the grip (origin), down and back to the butt
  add(G, ext([[0.012, 0.03], [0.012, -0.03], [-0.06, -0.045], [-0.38, -0.105], [-0.395, -0.105], [-0.395, 0.04], [-0.37, 0.045], [-0.08, 0.04], [-0.03, 0.046]], 0.042, 0.007), M.wood);
  add(G, Bx(0.044, 0.152, 0.02), M.rubber, [0, -0.032, -0.405]); // recoil pad
  // the receiver
  add(G, ext([[0.012, 0.052], [0.012, -0.012], [0.2, -0.012], [0.2, 0.068], [0.03, 0.068], [0.012, 0.06]], 0.034, 0.004), M.steel);
  add(G, Bx(0.002, 0.024, 0.06), M.dark, [0.0175, 0.048, 0.11]); // ejection port (right side)
  add(G, Bx(0.006, 0.006, 0.012), M.blued, [-0.018, 0.026, 0.14]); // the slide release
  // the trigger and its guard
  add(G, ext([[0.03, -0.012], [0.03, -0.045], [0.1, -0.05], [0.115, -0.012], [0.105, -0.012], [0.093, -0.04], [0.04, -0.037], [0.04, -0.012]], 0.008, 0.001), M.blued);
  add(G, Bx(0.006, 0.026, 0.006), M.blued, [0, -0.025, 0.07], [0.25, 0, 0]);
  // the barrel, its bead, and the magazine tube under it
  add(G, Cy(0.0115, 0.47, 24), M.blued, [0, 0.052, 0.435], X90);
  add(G, Cy(0.0125, 0.03, 24), M.blued, [0, 0.052, 0.655], X90); // muzzle band
  add(G, Bx(0.008, 0.005, 0.47), M.blued, [0, 0.0655, 0.435]); // the rib along the barrel's top, level with the receiver's
  add(G, new THREE.SphereGeometry(0.0032, 10, 8), M.brass, [0, 0.0712, 0.664]); // the bead, on the rib at the muzzle
  add(G, Cy(0.0105, 0.33, 20), M.blued, [0, 0.022, 0.365], X90);
  add(G, Cy(0.0118, 0.02, 20), M.steel, [0, 0.022, 0.54], X90); // the tube's cap
  add(G, Bx(0.012, 0.02, 0.016), M.blued, [0, 0.036, 0.53]); // barrel clamp
  // the pump: a ribbed fore-end round the tube (slides back 8 cm to cycle)
  const pump = new THREE.Group(); pump.name = 'pump'; G.add(pump);
  add(pump, Cy(0.021, 0.17, 20), M.wood, [0, 0.026, 0.33], X90);
  for (let i = 0; i < 7; i++) add(pump, Cy(0.0218, 0.006, 20), M.wood, [0, 0.026, 0.262 + i * 0.022], X90);
  mark(G, 'muzzle', [0, 0.052, 0.672]); return G; };
// The pump slid back by t (0 forward, 1 fully back: 8 cm), as it is cycled after a shot and through a reload.
export function pumpShotgun(g, t) { const p = g?.getObjectByName('pump'); if (p) p.position.z = -0.08 * Math.max(0, Math.min(1, t)); }
// Marks for the hands and the eye, per gun (the muzzles are marked in the makers).
const MARKS = {
  smg: FILE_GUNS.smg.marks, pistol: FILE_GUNS.pistol.marks, toaster: FILE_GUNS.toaster.marks,
  shotgun: { gripL: [0, 0.01, 0.33], eye: [0, 0.081, -0.3] }, // (the left hand under the pump; the eye down the rib to the bead, just over the receiver)
  sniper: { gripL: [0, 0.0, 0.3], eye: [0, 0.118, -0.02] }, // (the eye at the scope itself: with 4x and the rifle hidden, nothing of the hands in the view)
};
export function makeNewGun(kind) {
  const G = kind in FILE_GUNS ? fileModel[kind]?.clone() ?? new THREE.Group() : GUN[kind]();
  G.name = kind;
  for (const [n, p] of Object.entries(MARKS[kind])) if (!G.getObjectByName(n)) mark(G, n, p);
  G.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return G;
}
export const shellMaterials = () => ({ shell: mats().shell, brass: mats().brass });

// ---- scopes found in loot boxes (fitted to the Thompson and the sniper) ------------------------
// makeScope(mag): 4 or 8 (a tube scope), in the guns' frame: the lens end along +Z, the mount's
// foot at y = 0, centred along z. Marks: eye (behind it, on its line of sight) and lens (its front glass, for
// the glint). A coloured band says which it is (SCOPE_COLOUR), the same colour as its glow on the ground.
export const SCOPE_MAGS = [2, 4, 8];
export const SCOPE_COLOUR = { 2: 0x3ddc84, 4: 0xa855f7, 8: 0xf5b70a };
// Which scopes fit which gun (the sniper has its own 4x: an 8x makes it a 4-8x).
export const SCOPE_FITS = { sniper: [8] }; // (only the sniper takes a scope, the 8x; the Thompson, the SMG and the pistol none)
export const scopeFits = (gun, mag) => !!SCOPE_FITS[gun]?.includes(mag);
const bandMat = {};
const band = (mag) => (bandMat[mag] ??= new THREE.MeshPhysicalMaterial({ color: SCOPE_COLOUR[mag], roughness: 0.35, clearcoat: 0.6, emissive: SCOPE_COLOUR[mag], emissiveIntensity: 0.25 }));
export function makeScope(mag) {
  const M = mats2(), G = new THREE.Group();
  G.name = 'scope' + mag;
  const L = mag === 8 ? 0.2 : mag === 2 ? 0.12 : 0.15, h = 0.036, ro = mag === 8 ? 0.027 : mag === 2 ? 0.019 : 0.021;
  add(G, Cy(0.0135, L * 0.62, 28), M.black, [0, h, 0], X90); // the tube
  add(G, lathe([[0.0135, 0], [ro, L * 0.18], [ro, L * 0.26], [ro - 0.002, L * 0.27]]), M.black, [0, h, L * 0.3]); // the objective bell
  add(G, lathe([[0.0135, 0], [0.017, -L * 0.12], [0.017, -L * 0.2], [0.0155, -L * 0.21]]), M.blackMatte, [0, h, -L * 0.3]); // the eyepiece
  add(G, Cy(0.0145, 0.014, 28), band(mag), [0, h, -L * 0.36], X90); // its colour band
  add(G, Cy(ro + 0.0012, 0.012, 28), band(mag), [0, h, L * 0.52], X90); // and a ring round the objective, seen from far off
  add(G, Cy(0.008, 0.012), M.gunmetal, [0, h + 0.017, 0.0]); add(G, Cy(0.008, 0.012), M.gunmetal, [0.017, h, 0.0], [0, 0, Math.PI / 2]); // turrets
  for (const z of [-L * 0.18, L * 0.18]) { add(G, new THREE.TorusGeometry(0.015, 0.0035, 8, 20), M.black, [0, h, z]); add(G, Bx(0.016, h - 0.006, 0.012), M.black, [0, (h - 0.006) / 2, z]); }
  add(G, Bx(0.022, 0.005, L * 0.55), M.blackMatte, [0, 0.0025, 0]); // the base along the rail
  add(G, new THREE.CircleGeometry(ro - 0.003, 32), M.lens, [0, h, L * 0.57 + 0.001]);
  add(G, new THREE.CircleGeometry(0.0145, 24), M.lens, [0, h, -L * 0.51 - 0.001], [0, Math.PI, 0]);
  mark(G, 'eye', [0, h, -L * 0.51 - 0.05]); mark(G, 'lens', [0, h, L * 0.58]);
  return G;
}
// The sniper's own scope made a 4-8x (an 8x scope found: on = true): its objective grows, a gold band on the tube.
// Made plain to see from behind or the side: a much bigger objective with a sunshade, gold rings at both ends.
export function fitSniper8(gun, on) {
  const bell = gun.getObjectByName('bell');
  if (bell) { bell.scale.set(on ? 1.55 : 1, on ? 1.55 : 1, on ? 1.35 : 1); }
  let b = gun.getObjectByName('band8');
  if (on && !b) {
    const host = gun.getObjectByName('body') ?? gun, M = mats();
    b = new THREE.Group(); b.name = 'band8'; host.add(b);
    add(b, Cy(0.0175, 0.03, 28), band(8), [0, 0.118, -0.06], X90); // gold band by the eyepiece
    add(b, new THREE.CylinderGeometry(0.043, 0.043, 0.075, 32, 1, true), M.blued, [0, 0.118, 0.32], X90).material.side = THREE.DoubleSide; // the sunshade
    add(b, Cy(0.0445, 0.018, 32), band(8), [0, 0.118, 0.35], X90); // gold ring on it
  }
  if (b) b.visible = on;
  const lens = gun.getObjectByName('lens'); if (lens) lens.position.z = on ? 0.36 : 0.26; // (the glint: off its front)
}
