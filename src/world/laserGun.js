// The laser machine gun: a heavy two-handed gun. A fat yellow body with dark bands and rivets, a glass dome
// on top with a glowing red cell inside, a carry handle arching over it, a cage stock at the back, black
// ribbed hoses, blue lights under the body, and at the front a cage round a glowing blue coil and a thick
// ring with a red-hot mouth that the bolts come out of. Built from simple shapes, about 1 m long.
// Its frame is the held frame of the other guns (player/character.js): the right hand's grip at the origin,
// the barrel along +Z, the top +Y; marks: muzzle (where the bolts leave), gripL (the left hand, on the
// front grip), eye (behind its sights). userData.glow: the materials that light up when it fires
// (laserGlow(gun, k), 0 idle .. 1 just fired).
import * as THREE from 'three';

export const LASER_LOOK = {
  bolt: new THREE.Color(0xff3020), // the bolts' red
  coil: new THREE.Color(0x3aa8ff), // the coil's blue
};

let M = null;
function materials() {
  if (M) return M;
  M = {
    yellow: new THREE.MeshStandardMaterial({ color: 0xf0b512, roughness: 0.5, metalness: 0.15 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.55, metalness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8b9198, roughness: 0.35, metalness: 0.85 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.85 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false }),
  };
  return M;
}
// The sticker on the side: a black trefoil on yellow, with a stripe of writing.
let sticker = null;
function stickerTexture() {
  if (sticker) return sticker;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#f0b512'; x.fillRect(0, 0, 128, 64);
  x.fillStyle = '#111';
  const cx = 34, cy = 32;
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * (Math.PI * 2 / 3); x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 24, a - 0.52, a + 0.52); x.closePath(); x.fill(); }
  x.fillStyle = '#f0b512'; x.beginPath(); x.arc(cx, cy, 7, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#111'; x.beginPath(); x.arc(cx, cy, 4.5, 0, Math.PI * 2); x.fill();
  for (let i = 0; i < 5; i++) x.fillRect(68, 14 + i * 8, 20 + ((i * 37) % 36), 3);
  sticker = new THREE.CanvasTexture(c);
  sticker.colorSpace = THREE.SRGBColorSpace;
  return sticker;
}

const Z = new THREE.Vector3(0, 0, 1);
const alongZ = (g) => g.rotateX(Math.PI / 2); // (a cylinder's axis is Y: turned onto Z)

export function makeLaserGun() {
  const m = materials();
  const g = new THREE.Group();
  g.name = 'laser';
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = g) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  const AY = 0.1; // the body's axis: this high over the grip
  // Glowing materials (their own, so each gun glows by itself).
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x1d5fae, emissive: LASER_LOOK.coil, emissiveIntensity: 1.2, roughness: 0.3 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x7a1408, emissive: 0xff4a1c, emissiveIntensity: 1.3, roughness: 0.4 });
  const cellMat = new THREE.MeshStandardMaterial({ color: 0x8a1a10, emissive: 0xff3a22, emissiveIntensity: 0.9, roughness: 0.3 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x1d5fae, emissive: 0x4ab8ff, emissiveIntensity: 1.4, roughness: 0.2 });
  const redLight = new THREE.MeshStandardMaterial({ color: 0x6a1010, emissive: 0xff2a1a, emissiveIntensity: 1.1, roughness: 0.3 });

  // Body: a fat yellow tube, rounded at the back, with dark bands.
  add(alongZ(new THREE.CylinderGeometry(0.072, 0.072, 0.5, 28)), m.yellow, 0, AY, 0.07);
  add(new THREE.SphereGeometry(0.072, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), m.yellow, 0, AY, -0.18);
  for (const z of [-0.12, 0.1, 0.3]) add(alongZ(new THREE.CylinderGeometry(0.077, 0.077, 0.025, 28)), m.dark, 0, AY, z);
  // Rivets along the bands.
  for (const z of [-0.12, 0.1, 0.3]) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.SphereGeometry(0.006, 6, 4), m.steel, Math.cos(a) * 0.079, AY + Math.sin(a) * 0.079, z); }
  // The sticker on both sides.
  for (const s of [-1, 1]) {
    const p = add(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshStandardMaterial({ map: stickerTexture(), roughness: 0.6 }), s * 0.0735, AY + 0.005, 0.2);
    p.rotation.y = s * Math.PI / 2;
    p.castShadow = false;
  }

  // Back: a cage stock of dark tubes, a yellow end plate.
  const rod = (a, b, r = 0.009, mat = m.dark) => {
    const d = new THREE.Vector3().subVectors(b, a), o = add(new THREE.CylinderGeometry(r, r, d.length(), 10), mat);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return o;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    rod(V(s * 0.04, AY + 0.05, -0.2), V(s * 0.04, AY + 0.05, -0.42));
    rod(V(s * 0.04, AY - 0.05, -0.2), V(s * 0.04, AY - 0.07, -0.42));
    rod(V(s * 0.04, AY + 0.05, -0.33), V(s * 0.04, AY - 0.06, -0.33));
  }
  add(new THREE.BoxGeometry(0.1, 0.16, 0.03), m.yellow, 0, AY - 0.01, -0.43);
  add(new THREE.BoxGeometry(0.105, 0.165, 0.012), m.rubber, 0, AY - 0.01, -0.448);

  // Grip under the back of the body (the right hand), and the trigger in its guard.
  const grip = add(new THREE.BoxGeometry(0.04, 0.13, 0.05), m.rubber, 0, -0.035, -0.015);
  grip.rotation.x = -0.25;
  add(new THREE.BoxGeometry(0.044, 0.02, 0.06), m.dark, 0, 0.03, 0.0);
  rod(V(0, 0.03, 0.05), V(0, -0.03, 0.06), 0.005);
  rod(V(0, -0.03, 0.06), V(0, -0.04, 0.0), 0.005);
  add(new THREE.BoxGeometry(0.008, 0.035, 0.008), m.steel, 0, 0.005, 0.032);

  // Front grip for the left hand: a short yellow post with a blue light at its foot; another light beside it.
  add(new THREE.CylinderGeometry(0.02, 0.022, 0.1, 14), m.yellow, 0, AY - 0.12, 0.26);
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 14), m.dark, 0, AY - 0.175, 0.26);
  add(new THREE.SphereGeometry(0.021, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lightMat, 0, AY - 0.185, 0.26);
  const pod = add(alongZ(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 14)), m.yellow, 0.06, AY - 0.06, 0.15);
  add(new THREE.SphereGeometry(0.019, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), lightMat, 0.06, AY - 0.06, 0.18);
  void pod;

  // Top: a steel base, a glass dome, the glowing red cell inside; a red light box beside it.
  add(new THREE.CylinderGeometry(0.055, 0.06, 0.025, 20), m.steel, 0, AY + 0.075, 0.02);
  const cell = add(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 16), cellMat, 0, AY + 0.115, 0.02);
  add(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 16), m.steel, 0, AY + 0.15, 0.02);
  add(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 22, 1, true), m.glass, 0, AY + 0.11, 0.02);
  add(new THREE.SphereGeometry(0.048, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.glass, 0, AY + 0.135, 0.02);
  add(new THREE.BoxGeometry(0.035, 0.03, 0.05), redLight, 0.055, AY + 0.075, 0.09);
  add(new THREE.BoxGeometry(0.04, 0.034, 0.055), m.dark, 0.055, AY + 0.06, 0.09);

  // Carry handle: from the back of the body up and over the dome, and down in front of it; black wrap on top.
  const handle = new THREE.CatmullRomCurve3([V(0, AY + 0.06, -0.24), V(0, AY + 0.17, -0.2), V(0, AY + 0.21, -0.08), V(0, AY + 0.21, 0.06), V(0, AY + 0.17, 0.14), V(0, AY + 0.07, 0.17)]);
  add(new THREE.TubeGeometry(handle, 30, 0.011, 10), m.dark);
  const wrap = new THREE.CatmullRomCurve3([V(0, AY + 0.205, -0.1), V(0, AY + 0.212, -0.02), V(0, AY + 0.212, 0.05)]);
  add(new THREE.TubeGeometry(wrap, 12, 0.016, 10), m.rubber);
  // Sights on the handle: a notch at the back, a post at the front.
  add(new THREE.BoxGeometry(0.03, 0.02, 0.008), m.dark, 0, AY + 0.225, -0.13);
  add(new THREE.BoxGeometry(0.006, 0.022, 0.006), m.steel, 0, AY + 0.228, 0.1);

  // Hoses: black and ribbed, from the back of the body round under it to the front.
  const hose = (pts) => {
    const c = new THREE.CatmullRomCurve3(pts);
    add(new THREE.TubeGeometry(c, 40, 0.011, 8), m.rubber);
    for (let i = 1; i < 14; i++) { const p = c.getPointAt(i / 14), t = c.getTangentAt(i / 14); const r = add(new THREE.TorusGeometry(0.0125, 0.003, 5, 12), m.rubber, p.x, p.y, p.z); r.quaternion.setFromUnitVectors(Z, t); }
  };
  hose([V(-0.07, AY + 0.03, -0.2), V(-0.1, AY - 0.03, -0.08), V(-0.09, AY - 0.06, 0.12), V(-0.075, AY - 0.02, 0.33)]);
  hose([V(0.07, AY + 0.03, -0.2), V(0.095, AY - 0.06, -0.05), V(0.085, AY - 0.04, 0.33)]);

  // Front: a steel collar, a cage of rods round a glowing blue coil, and the thick muzzle ring with its red mouth.
  add(alongZ(new THREE.CylinderGeometry(0.08, 0.08, 0.035, 28)), m.steel, 0, AY, 0.335);
  const coil = add(alongZ(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 20)), coilMat, 0, AY, 0.43);
  for (let i = 0; i < 7; i++) add(new THREE.TorusGeometry(0.05, 0.006, 6, 20), m.steel, 0, AY, 0.365 + i * 0.022);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; rod(V(Math.cos(a) * 0.072, AY + Math.sin(a) * 0.072, 0.35), V(Math.cos(a) * 0.072, AY + Math.sin(a) * 0.072, 0.52), 0.007); }
  add(alongZ(new THREE.CylinderGeometry(0.078, 0.078, 0.02, 28)), m.dark, 0, AY, 0.52);
  add(alongZ(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 28, 1, true)), m.steel, 0, AY, 0.57);
  add(new THREE.TorusGeometry(0.06, 0.013, 10, 28), m.dark, 0, AY, 0.61);
  const mouth = add(alongZ(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 24)), mouthMat, 0, AY, 0.575);
  coil.name = 'glow-coil'; mouth.name = 'glow-mouth'; cell.name = 'glow-cell'; // (left out of the cartoon look: they glow)
  g.traverse((o) => { if (o.isMesh && (o.material === lightMat || o.material === redLight)) o.name = 'glow-light'; });

  // Marks.
  const mark = (name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); g.add(o); };
  mark('muzzle', 0, AY, 0.62);
  mark('gripL', 0.005, AY - 0.13, 0.26);
  mark('eye', 0, AY + 0.245, -0.24);

  g.userData.glow = [
    { mat: coilMat, base: 1.2, add: 1.8 },
    { mat: mouthMat, base: 1.3, add: 2.5 },
    { mat: cellMat, base: 0.9, add: 0.8 },
  ];
  return g;
}

// Light the gun up as it fires: k 0 (idle) .. 1 (just fired).
export function laserGlow(gun, k) {
  for (const x of gun.userData.glow ?? []) x.mat.emissiveIntensity = x.base + x.add * k;
}
