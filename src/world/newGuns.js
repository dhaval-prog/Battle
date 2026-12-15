// The four guns built in code (no model files): the pump shotgun, the sniper rifle with its 4x scope, the
// shoulder rocket launcher and the slingshot. Textures are painted on canvases once (wood grain, worn steel,
// olive paint, tan stock stipple, leather, red shells), shared by every copy.
// Each model is in the held frame of the other guns (player/character.js): the right hand's grip at the origin,
// the barrel along +Z, the top +Y, metres; marks: muzzle (where the shot leaves), gripL (the left hand), eye
// (behind the sight, for aiming through it). The launcher and the slingshot are held their own way
// (weapons/heldPose.js): the launcher on the shoulder, the slingshot's frame in the left hand.
// makeNewGun(kind): a new copy ('shotgun' | 'sniper' | 'rocket' | 'sling'), named after its kind.
import * as THREE from 'three';

export const NEW_GUNS = ['shotgun', 'sniper', 'rocket', 'sling'];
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
const leatherTex = () => cv(256, 256, (x, w, hh) => { x.fillStyle = '#5a3a22'; x.fillRect(0, 0, w, hh); noise(x, w, hh, 15000, 0.3, '20,10,5'); noise(x, w, hh, 6000, 0.2, '140,100,70'); });
const stoneTex = () => cv(256, 256, (x, w, hh) => { x.fillStyle = '#8a8580'; x.fillRect(0, 0, w, hh); noise(x, w, hh, 20000, 0.5, '40,40,40'); noise(x, w, hh, 8000, 0.4, '200,200,195'); });
const STD = (o) => new THREE.MeshStandardMaterial(o);
const MAT = {};
function mats() {
  if (MAT.wood) return MAT;
  const wt = woodTex(); MAT.wood = new THREE.MeshPhysicalMaterial({ map: wt, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, bumpMap: wt, bumpScale: 0.6 });
  const wl = woodTex('#9a6a3c', '70,40,15', '200,150,90'); MAT.woodLight = new THREE.MeshPhysicalMaterial({ map: wl, roughness: 0.55, clearcoat: 0.25, bumpMap: wl, bumpScale: 0.6 });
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
  MAT.leather = STD({ map: leatherTex(), roughness: 0.75, bumpMap: leatherTex(), bumpScale: 0.5 });
  MAT.latex = new THREE.MeshPhysicalMaterial({ color: 0xd8a03a, roughness: 0.35, clearcoat: 0.6 }); // (no transmission: that costs a whole extra render of the scene every frame)
  MAT.stone = STD({ map: stoneTex(), roughness: 0.9 });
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

GUN.sling = () => { const M = mats(), G = new THREE.Group(); const wood = wTex(M.woodLight, [3, 3]);
  // the frame is in its own plane (x right, y up), handle down; its thickness along z
  const s = new THREE.Shape(); s.moveTo(-0.016, -0.11); s.lineTo(0.016, -0.11); s.lineTo(0.018, 0.0); s.quadraticCurveTo(0.06, 0.03, 0.065, 0.1); s.lineTo(0.045, 0.105); s.quadraticCurveTo(0.035, 0.045, 0.0, 0.03); s.quadraticCurveTo(-0.035, 0.045, -0.045, 0.105); s.lineTo(-0.065, 0.1); s.quadraticCurveTo(-0.06, 0.03, -0.018, 0.0); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 4, curveSegments: 18 }); geo.translate(0, 0, -0.007);
  add(G, geo, wood);
  for (let i = 0; i < 5; i++) add(G, new THREE.TorusGeometry(0.019, 0.0025, 6, 20), M.leather, [0, -0.09 + i * 0.012, 0], [Math.PI / 2, 0, 0]);
  mark(G, 'tipL', [-0.055, 0.1, 0]); mark(G, 'tipR', [0.055, 0.1, 0]);
  return G; };
// bands from the fork tips to the pouch (world points)
GUN.shotgun = () => { const M = mats2(), G = new THREE.Group(); const wood = wTex(M.wood, [2.5, 5]);
  add(G, ext([[0.0, 0.0], [0.0, 0.04], [-0.06, 0.042], [-0.40, 0.02], [-0.415, 0.015], [-0.415, -0.125], [-0.40, -0.13], [-0.18, -0.065], [-0.075, -0.055], [-0.05, -0.12], [-0.005, -0.12], [0.01, -0.03]], 0.05, 0.013), wood);
  add(G, ext([[-0.415, 0.02], [-0.435, 0.02], [-0.435, -0.13], [-0.415, -0.13]], 0.05, 0.006), M.blackMatte);
  add(G, ext([[-0.01, 0.078], [0.22, 0.078], [0.24, 0.064], [0.24, -0.002], [0.04, -0.018], [-0.01, -0.008]], 0.06, 0.009), M.black);
  add(G, Bx(0.004, 0.028, 0.075), M.dark, [0.029, 0.045, 0.12]); add(G, Bx(0.004, 0.02, 0.06), M.black, [0.03, 0.065, 0.12]);
  add(G, new THREE.TorusGeometry(0.009, 0.004, 8, 16), M.black, [0, 0.095, 0.01]); add(G, Bx(0.012, 0.012, 0.02), M.black, [0, 0.083, 0.01]);
  add(G, new THREE.TorusGeometry(0.03, 0.005, 8, 20, Math.PI), M.black, [0, -0.016, 0.065], [0, Math.PI / 2, Math.PI]); add(G, Bx(0.006, 0.032, 0.008), M.gunmetal, [0, -0.028, 0.06], [0.3, 0, 0]);
  add(G, Cy(0.021, 0.63, 32), M.black, [0, 0.052, 0.545], X90);
  add(G, Cy(0.025, 0.03, 32), M.black, [0, 0.052, 0.86], X90); add(G, new THREE.CircleGeometry(0.014, 24), M.dark, [0, 0.052, 0.876]);
  add(G, Bx(0.006, 0.022, 0.012), M.black, [0, 0.078, 0.84]); add(G, new THREE.SphereGeometry(0.005, 10, 8), M.green, [0, 0.09, 0.836]);
  add(G, Cy(0.018, 0.4, 28), M.black, [0, 0.008, 0.43], X90); add(G, Cy(0.021, 0.04, 28), M.black, [0, 0.03, 0.64], X90); add(G, Bx(0.02, 0.05, 0.03), M.black, [0, 0.03, 0.64]);
  add(G, ext([[0.31, 0.038], [0.56, 0.038], [0.575, 0.025], [0.575, -0.028], [0.555, -0.042], [0.33, -0.042], [0.31, -0.025]], 0.066, 0.016), wTex(M.wood, [3, 4]));
  for (let i = 0; i < 5; i++) add(G, Bx(0.068, 0.004, 0.006), M.dark, [0, -0.044, 0.37 + i * 0.04]);
  mark(G, 'muzzle', [0, 0.052, 0.88]); mark(G, 'port', [0.03, 0.045, 0.12]); return G; };

GUN.rocket = () => { const M = mats2(), G = new THREE.Group(); const cy = 0.13;
  add(G, Cy(0.07, 0.82, 48), M.olive, [0, cy, 0.05], X90);
  add(G, lathe([[0.07, 0], [0.083, 0.06], [0.097, 0.13], [0.1, 0.145], [0.094, 0.15]], 48), M.olive, [0, cy, -0.36], [0, Math.PI, 0]);
  add(G, new THREE.CircleGeometry(0.09, 40), M.dark, [0, cy, -0.5], [0, Math.PI, 0]);
  add(G, lathe([[0.07, 0], [0.078, 0.06], [0.084, 0.11], [0.08, 0.115]], 48), M.olive, [0, cy, 0.46]);
  add(G, Cy(0.0725, 0.035, 48), M.yellow, [0, cy, 0.39], X90); add(G, Cy(0.0727, 0.008, 48), M.blackMatte, [0, cy, 0.367], X90); add(G, Cy(0.0727, 0.008, 48), M.blackMatte, [0, cy, 0.413], X90);
  for (const z of [-0.22, 0.12]) add(G, Cy(0.075, 0.03, 48), M.oliveDark, [0, cy, z], X90);
  add(G, lathe([[0.064, 0], [0.064, 0.03], [0.058, 0.07], [0.04, 0.11], [0.016, 0.135], [0.0, 0.14]], 40), M.gunmetal, [0, cy, 0.57]).name = 'warhead';
  add(G, Cy(0.0655, 0.018, 40), M.yellow, [0, cy, 0.585], X90).name = 'warhead2';
  add(G, new THREE.TorusGeometry(0.06, 0.011, 10, 24, Math.PI), M.blackMatte, [0, cy + 0.07, 0.03], [0, Math.PI / 2, 0]);
  add(G, ext([[0.0, 0.085], [0.06, 0.085], [0.055, 0.06], [0.035, -0.06], [-0.015, -0.068], [-0.01, 0.06]], 0.036, 0.008), M.blackMatte);
  add(G, new THREE.TorusGeometry(0.03, 0.005, 8, 20, Math.PI), M.blackMatte, [0, 0.03, 0.085], [0, Math.PI / 2, Math.PI]);
  add(G, ext([[0.0, 0.09], [0.05, 0.09], [0.045, -0.03], [0.0, -0.035]], 0.034, 0.008), M.blackMatte, [0, 0, 0.27]);
  add(G, ext([[-0.38, 0.07], [-0.12, 0.07], [-0.12, 0.04], [-0.38, 0.03]], 0.05, 0.01), M.blackMatte);
  add(G, Bx(0.04, 0.055, 0.12), M.oliveDark, [-0.085, cy + 0.04, 0.2]); add(G, Cy(0.016, 0.03, 24), M.blackMatte, [-0.085, cy + 0.045, 0.125], X90); add(G, new THREE.CircleGeometry(0.018, 24), M.lens, [-0.085, cy + 0.045, 0.261]);
  mark(G, 'muzzle', [0, cy, 0.72]); mark(G, 'back', [0, cy, -0.52]); mark(G, 'gripR', [0, 0.0, 0.0]); mark(G, 'gripF', [0, 0.02, 0.29]); return G; };

// Marks for the hands and the eye, per gun (the muzzles are marked in the makers).
const MARKS = {
  shotgun: { gripL: [0, 0.0, 0.44], eye: [0, 0.115, 0.56] },
  sniper: { gripL: [0, 0.0, 0.3], eye: [0, 0.118, -0.02] }, // (the eye at the scope itself: with 4x and the rifle hidden, nothing of the hands in the view)
  rocket: { gripL: [0, 0.02, 0.29], eye: [-0.085, 0.175, -0.04] },
  sling: { gripL: [0, 0, 0.3], eye: [0, 0.1, -0.2] },
};
export function makeNewGun(kind) {
  let G = GUN[kind]();
  if (kind === 'rocket' || kind === 'sling') { // (moved as a whole by its hold: weapons/heldPose.js)
    const outer = new THREE.Group(); G.name = 'body'; outer.add(G);
    for (const [n, p] of Object.entries(MARKS[kind])) if (!G.getObjectByName(n)) mark(kind === 'rocket' ? G : outer, n, p);
    if (kind === 'sling') { // the frame standing up, its fork ahead (when not held: on the ground, on the back)
      G.rotation.set(Math.PI / 2, 0, 0); G.position.set(0, 0.02, 0.05);
      if (!outer.getObjectByName('muzzle')) mark(outer, 'muzzle', [0, 0.02, 0.16]);
      const b = slingBands(G); b.group = new THREE.Group(); b.group.name = 'bands'; b.group.visible = false;
      b.group.add(...b.bands, b.pouch, b.stone); outer.add(b.group); outer.userData.bands = b;
    }
    G = outer;
  }
  G.name = kind;
  for (const [n, p] of Object.entries(MARKS[kind])) if (!G.getObjectByName(n)) mark(G, n, p);
  G.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return G;
}
// The slingshot's bands from its fork tips to the pouch (a world point), as two meshes (made once, moved each frame).
export function slingBands(frame) {
  const M = mats(), out = [];
  for (const n of ['tipL', 'tipR']) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0042, 1, 8), M.latex); m.userData.tip = frame.getObjectByName(n); out.push(m); }
  const pouch = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), M.leather); pouch.scale.set(1.4, 0.8, 0.6);
  const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.014, 1), M.stone);
  return { bands: out, pouch, stone };
}
const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
// Stretch the bands (in their parent's frame: pass world points converted by the caller) from the tips to `at`.
export function setBands(b, at, parent) {
  for (const m of b.bands) {
    m.userData.tip.getWorldPosition(_a); parent.worldToLocal(_a);
    _d.copy(at).sub(_a); const len = Math.max(0.001, _d.length());
    m.position.copy(_a).addScaledVector(_d, 0.5); m.scale.set(1, len, 1); m.quaternion.setFromUnitVectors(_up, _d.normalize());
  }
  b.pouch.position.copy(at); b.stone.position.copy(at);
}
export const stoneMaterial = () => mats().stone;
export const shellMaterials = () => ({ shell: mats().shell, brass: mats().brass });
export const rocketMaterials = () => ({ ...mats2() , warhead: mats2().gunmetal });

// ---- scopes found in loot boxes (fitted to the Thompson, the shotgun and the sniper) ------------------------
// makeScope(mag): 2 (a holo sight), 4 or 8 (a tube scope), in the guns' frame: the lens end along +Z, the mount's
// foot at y = 0, centred along z. Marks: eye (behind it, on its line of sight) and lens (its front glass, for
// the glint). A coloured band says which it is (SCOPE_COLOUR), the same colour as its glow on the ground.
export const SCOPE_MAGS = [2, 4, 8];
export const SCOPE_COLOUR = { 2: 0x2ec4b6, 4: 0xa855f7, 8: 0xf5b70a };
// Which scopes fit which gun (the sniper has its own 4x: an 8x makes it a 4-8x).
export const SCOPE_FITS = { tommy: [2, 4, 8], shotgun: [2, 4, 8], sniper: [8] };
export const scopeFits = (gun, mag) => !!SCOPE_FITS[gun]?.includes(mag);
const bandMat = {};
const band = (mag) => (bandMat[mag] ??= new THREE.MeshPhysicalMaterial({ color: SCOPE_COLOUR[mag], roughness: 0.35, clearcoat: 0.6, emissive: SCOPE_COLOUR[mag], emissiveIntensity: 0.25 }));
export function makeScope(mag) {
  const M = mats2(), G = new THREE.Group();
  G.name = 'scope' + mag;
  if (mag === 2) {
    add(G, Bx(0.03, 0.008, 0.075), M.blackMatte, [0, 0.004, 0]); // the foot on the rail
    add(G, Bx(0.032, 0.02, 0.042), M.black, [0, 0.018, -0.014]); // the housing (battery, emitter)
    add(G, Bx(0.0325, 0.006, 0.02), band(mag), [0, 0.018, -0.03]);
    for (const s of [-1, 1]) add(G, Bx(0.0045, 0.042, 0.014), M.black, [s * 0.0165, 0.029, 0.021]); // the hood round the glass
    add(G, Bx(0.037, 0.005, 0.016), M.black, [0, 0.051, 0.021]);
    const glass = add(G, new THREE.PlaneGeometry(0.028, 0.036), new THREE.MeshPhysicalMaterial({ color: 0x8fd9ff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }), [0, 0.031, 0.021]);
    glass.castShadow = false;
    mark(G, 'eye', [0, 0.031, -0.19]); mark(G, 'lens', [0, 0.031, 0.03]); // (the red dot itself is drawn over the view: main.js #sight)
    return G;
  }
  const L = mag === 8 ? 0.2 : 0.15, h = 0.036, ro = mag === 8 ? 0.027 : 0.021;
  add(G, Cy(0.0135, L * 0.62, 28), M.black, [0, h, 0], X90); // the tube
  add(G, lathe([[0.0135, 0], [ro, L * 0.18], [ro, L * 0.26], [ro - 0.002, L * 0.27]]), M.black, [0, h, L * 0.3]); // the objective bell
  add(G, lathe([[0.0135, 0], [0.017, -L * 0.12], [0.017, -L * 0.2], [0.0155, -L * 0.21]]), M.blackMatte, [0, h, -L * 0.3]); // the eyepiece
  add(G, Cy(0.0145, 0.014, 28), band(mag), [0, h, -L * 0.36], X90); // its colour band
  add(G, Cy(0.008, 0.012), M.gunmetal, [0, h + 0.017, 0.0]); add(G, Cy(0.008, 0.012), M.gunmetal, [0.017, h, 0.0], [0, 0, Math.PI / 2]); // turrets
  for (const z of [-L * 0.18, L * 0.18]) { add(G, new THREE.TorusGeometry(0.015, 0.0035, 8, 20), M.black, [0, h, z]); add(G, Bx(0.016, h - 0.006, 0.012), M.black, [0, (h - 0.006) / 2, z]); }
  add(G, Bx(0.022, 0.005, L * 0.55), M.blackMatte, [0, 0.0025, 0]); // the base along the rail
  add(G, new THREE.CircleGeometry(ro - 0.003, 32), M.lens, [0, h, L * 0.57 + 0.001]);
  add(G, new THREE.CircleGeometry(0.0145, 24), M.lens, [0, h, -L * 0.51 - 0.001], [0, Math.PI, 0]);
  mark(G, 'eye', [0, h, -L * 0.51 - 0.05]); mark(G, 'lens', [0, h, L * 0.58]);
  return G;
}
// The sniper's own scope made a 4-8x (an 8x scope found: on = true): its objective grows, a gold band on the tube.
export function fitSniper8(gun, on) {
  const bell = gun.getObjectByName('bell');
  if (bell) { bell.scale.set(on ? 1.25 : 1, on ? 1.25 : 1, on ? 1.3 : 1); }
  let b = gun.getObjectByName('band8');
  if (on && !b) { b = add(gun.getObjectByName('body') ?? gun, Cy(0.0168, 0.02, 28), band(8), [0, 0.118, -0.06], X90); b.name = 'band8'; }
  if (b) b.visible = on;
}
