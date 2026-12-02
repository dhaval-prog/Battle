// Procedural low-poly soldier. Built from simple shapes so it costs nothing to
// load and is easy to recolour per player (20 of these will be on the map).
//
// Units are metres. The character stands on y = 0 and faces +Z.
// Every joint is an Object3D "pivot" so the animator can rotate it.
import * as THREE from 'three';

export const SKINS = {
  olive: { cloth: 0x5b6b3a, clothDark: 0x3f4a28, vest: 0x7a6a45, helmet: 0x4b5530 },
  desert: { cloth: 0xb59a6a, clothDark: 0x8c7448, vest: 0x6f5e3c, helmet: 0x9a8156 },
  urban: { cloth: 0x6c7178, clothDark: 0x464a50, vest: 0x2f3236, helmet: 0x3a3e44 },
  red: { cloth: 0x8a2f2a, clothDark: 0x5e1f1c, vest: 0x3a2b22, helmet: 0x5e1f1c },
};

const SKIN_TONE = 0xc99a73;

function camoTexture(base, dark) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  g.fillStyle = hex(base);
  g.fillRect(0, 0, 128, 128);
  // Seeded so every soldier with the same skin looks the same.
  let s = base % 9973;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blobs = [hex(dark), '#2b2a20', hex(dark)];
  for (let i = 0; i < 40; i++) {
    g.fillStyle = blobs[i % blobs.length];
    g.beginPath();
    const x = rnd() * 128, y = rnd() * 128;
    g.ellipse(x, y, 6 + rnd() * 12, 4 + rnd() * 8, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, flatShading: true, ...extra });
}

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function pivot(parent, x, y, z, name) {
  const p = new THREE.Object3D();
  p.name = name;
  p.position.set(x, y, z);
  parent.add(p);
  return p;
}

// A limb segment hanging down (-Y) from its pivot.
function limb(parent, radius, length, material) {
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 3, 7);
  const m = mesh(geo, material, 0, -length / 2, 0);
  parent.add(m);
  return m;
}

export function buildRifle() {
  const rifle = new THREE.Group();
  rifle.name = 'rifle';
  const black = mat(0x1e1f21, { roughness: 0.6, metalness: 0.4 });
  const grey = mat(0x3a3c40, { roughness: 0.5, metalness: 0.5 });
  const wood = mat(0x6b4a2b);
  // The rifle points along +Z. Origin = pistol grip, where the right hand holds it.
  rifle.add(mesh(new THREE.BoxGeometry(0.06, 0.09, 0.42), black, 0, 0.06, 0.12)); // receiver
  rifle.add(mesh(new THREE.BoxGeometry(0.065, 0.075, 0.26), grey, 0, 0.055, 0.44)); // handguard
  const barrel = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.28, 6), black, 0, 0.065, 0.69);
  barrel.rotation.x = Math.PI / 2;
  rifle.add(barrel);
  rifle.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.06), black, 0, 0.065, 0.84)); // muzzle brake
  const mag = mesh(new THREE.BoxGeometry(0.045, 0.2, 0.08), black, 0, -0.06, 0.2);
  mag.rotation.x = 0.25;
  rifle.add(mag);
  const grip = mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), black, 0, -0.04, 0.0);
  grip.rotation.x = -0.3;
  rifle.add(grip);
  rifle.add(mesh(new THREE.BoxGeometry(0.05, 0.1, 0.26), wood, 0, 0.03, -0.2)); // stock
  rifle.add(mesh(new THREE.BoxGeometry(0.055, 0.13, 0.04), black, 0, 0.01, -0.33)); // butt pad
  const scope = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), black, 0, 0.13, 0.16);
  scope.rotation.x = Math.PI / 2;
  rifle.add(scope);
  rifle.add(mesh(new THREE.BoxGeometry(0.02, 0.03, 0.04), black, 0, 0.11, 0.16)); // scope mount
  // Markers: where bullets / flash spawn, and where each hand holds the gun
  // (wrist positions; the animator's arm IK reaches for these).
  pivot(rifle, 0, 0.065, 0.88, 'muzzle');
  pivot(rifle, 0, 0.0, -0.02, 'gripR');
  pivot(rifle, 0, 0.0, 0.42, 'gripL');
  return rifle;
}

export function buildSoldier(skinName = 'olive') {
  const skin = SKINS[skinName] ?? SKINS.olive;
  const camo = camoTexture(skin.cloth, skin.clothDark);
  const cloth = mat(0xffffff, { map: camo });
  const clothPlain = mat(skin.clothDark);
  const vestM = mat(skin.vest);
  const skinM = mat(SKIN_TONE);
  const bootM = mat(0x23201c);
  const helmetM = mat(skin.helmet);
  const strapM = mat(0x2a2620);
  const glovesM = mat(0x2b2b2b);

  const root = new THREE.Group();
  root.name = 'soldier';
  const j = {}; // joints

  // ---- hips / legs -------------------------------------------------------
  j.hips = pivot(root, 0, 0.95, 0, 'hips');
  j.hips.add(mesh(new THREE.BoxGeometry(0.34, 0.18, 0.2), cloth, 0, 0, 0));
  j.hips.add(mesh(new THREE.BoxGeometry(0.36, 0.05, 0.22), strapM, 0, 0.07, 0)); // belt

  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    const hip = (j['hip' + side] = pivot(j.hips, 0.1 * s, -0.06, 0, 'hip' + side));
    limb(hip, 0.085, 0.46, cloth);
    // thigh pocket
    hip.add(mesh(new THREE.BoxGeometry(0.05, 0.12, 0.1), clothPlain, 0.08 * s, -0.24, 0.0));
    const knee = (j['knee' + side] = pivot(hip, 0, -0.44, 0, 'knee' + side));
    limb(knee, 0.07, 0.42, cloth);
    knee.add(mesh(new THREE.BoxGeometry(0.13, 0.1, 0.06), clothPlain, 0, -0.03, 0.06)); // knee pad
    const ankle = (j['ankle' + side] = pivot(knee, 0, -0.41, 0, 'ankle' + side));
    ankle.add(mesh(new THREE.BoxGeometry(0.12, 0.1, 0.26), bootM, 0, -0.04, 0.05));
    ankle.add(mesh(new THREE.BoxGeometry(0.11, 0.08, 0.12), bootM, 0, 0.04, 0.0));
  }

  // ---- torso ---------------------------------------------------------------
  j.spine = pivot(j.hips, 0, 0.08, 0, 'spine');
  j.chest = pivot(j.spine, 0, 0.22, 0, 'chest');
  j.spine.add(mesh(new THREE.BoxGeometry(0.32, 0.24, 0.19), cloth, 0, 0.1, 0)); // belly
  j.chest.add(mesh(new THREE.BoxGeometry(0.42, 0.32, 0.23), cloth, 0, 0.12, 0)); // chest
  // plate carrier + pouches
  j.chest.add(mesh(new THREE.BoxGeometry(0.4, 0.34, 0.27), vestM, 0, 0.08, 0.005));
  for (let i = -1; i <= 1; i++) {
    j.chest.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.05), vestM, i * 0.12, -0.02, 0.15));
  }
  j.chest.add(mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), strapM, 0.12, 0.17, 0.14)); // radio
  // backpack
  j.chest.add(mesh(new THREE.BoxGeometry(0.34, 0.4, 0.16), clothPlain, 0, 0.06, -0.2));
  const roll = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8), strapM, 0, 0.3, -0.2);
  roll.rotation.z = Math.PI / 2;
  j.chest.add(roll);

  // ---- neck / head -----------------------------------------------------------
  j.neck = pivot(j.chest, 0, 0.3, 0, 'neck');
  j.neck.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 7), skinM, 0, 0.04, 0));
  j.head = pivot(j.neck, 0, 0.1, 0, 'head');
  const headMesh = mesh(new THREE.SphereGeometry(0.115, 9, 7), skinM, 0, 0.1, 0.01);
  headMesh.scale.set(0.95, 1.08, 1);
  j.head.add(headMesh);
  // helmet (upper half sphere + rim)
  const helmet = mesh(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), helmetM, 0, 0.13, 0);
  j.head.add(helmet);
  const rim = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.025, 10), helmetM, 0, 0.13, 0);
  j.head.add(rim);
  // goggles band + lenses
  j.head.add(mesh(new THREE.BoxGeometry(0.2, 0.04, 0.05), strapM, 0, 0.15, 0.11));
  const lensM = mat(0x88a6b8, { roughness: 0.2, metalness: 0.6 });
  j.head.add(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), lensM, 0.04, 0.15, 0.135));
  j.head.add(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), lensM, -0.04, 0.15, 0.135));
  // eyes + face scarf
  const eyeM = mat(0x111111);
  j.head.add(mesh(new THREE.BoxGeometry(0.025, 0.018, 0.01), eyeM, 0.04, 0.1, 0.12));
  j.head.add(mesh(new THREE.BoxGeometry(0.025, 0.018, 0.01), eyeM, -0.04, 0.1, 0.12));
  j.head.add(mesh(new THREE.BoxGeometry(0.2, 0.08, 0.18), clothPlain, 0, 0.03, 0.04)); // scarf

  // ---- arms --------------------------------------------------------------
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    const sh = (j['shoulder' + side] = pivot(j.chest, 0.25 * s, 0.24, 0, 'shoulder' + side));
    sh.add(mesh(new THREE.SphereGeometry(0.075, 7, 5), vestM, 0, 0, 0)); // shoulder pad
    limb(sh, 0.06, 0.3, cloth);
    const el = (j['elbow' + side] = pivot(sh, 0, -0.29, 0, 'elbow' + side));
    limb(el, 0.052, 0.27, cloth);
    const hand = (j['hand' + side] = pivot(el, 0, -0.28, 0, 'hand' + side));
    hand.add(mesh(new THREE.BoxGeometry(0.07, 0.09, 0.08), glovesM, 0, -0.03, 0));
  }

  // ---- weapon --------------------------------------------------------------
  // The rifle hangs off the chest so the aim follows the upper body; the
  // animator bends the arms so the hands sit on the grip and handguard.
  j.weaponMount = pivot(j.chest, -0.1, 0.1, 0.26, 'weaponMount');
  const rifle = buildRifle();
  j.weaponMount.add(rifle);
  j.rifle = rifle;
  j.muzzle = rifle.getObjectByName('muzzle');

  // Slung position on the back (used when unarmed).
  j.slingMount = pivot(j.chest, 0, 0.1, -0.3, 'slingMount');

  root.userData.joints = j;
  root.userData.skin = skinName;
  return root;
}

// Collect the rest rotation of every joint so the animator can blend from it.
export function restPose(joints) {
  const pose = {};
  for (const [k, o] of Object.entries(joints)) {
    if (o && o.rotation) pose[k] = o.rotation.clone();
  }
  return pose;
}
