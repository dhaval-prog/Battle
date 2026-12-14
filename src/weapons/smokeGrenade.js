// The Red Smoke grenade: a canister about 0.15 m long. Crimson end caps with copper rings and a gold V on each
// end, a glass middle with a glowing pink crystal held by copper struts, and copper cables coiled round it from
// cap to cap. Built from simple shapes; its own frame has the canister along Y, origin at its centre (like the
// frag grenade's model, so the hand holds and throws it the same way).
import * as THREE from 'three';

export const SMOKE_CAN = { r: 0.034, len: 0.15 };

let mats = null;
function materials() {
  if (mats) return mats;
  mats = {
    red: new THREE.MeshStandardMaterial({ color: 0x9c1218, roughness: 0.38, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a0a0c, roughness: 0.6, metalness: 0.3 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc8703f, roughness: 0.28, metalness: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: 0.3, metalness: 0.9, emissive: 0x3a2000, emissiveIntensity: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xffd6e2, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xff4f86, emissive: 0xff1f63, emissiveIntensity: 1.6, roughness: 0.15, flatShading: true }),
    cable: new THREE.MeshStandardMaterial({ color: 0x7e1d16, roughness: 0.5, metalness: 0.5 }),
  };
  return mats;
}

// A cable coiled round the canister from y0 to y1 (turns: how many times round), at radius r.
function coil(r, y0, y1, turns, phase, thick) {
  const pts = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64, a = phase + t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, y0 + (y1 - y0) * t, Math.sin(a) * r));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, thick, 6, false);
}

export function makeSmokeGrenade() {
  const M = materials(), { r } = SMOKE_CAN;
  const g = new THREE.Group();
  g.name = 'smoke';
  const add = (geo, mat, y = 0, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };

  for (const s of [-1, 1]) {
    // The cap: crimson, with ridges, a copper ring at each edge and a dark face with a gold V.
    add(new THREE.CylinderGeometry(r, r, 0.042, 28), M.red, s * 0.054);
    for (const k of [0.4, 0.62]) add(new THREE.TorusGeometry(r + 0.0005, 0.0016, 6, 28), M.dark, s * (0.033 + k * 0.042), Math.PI / 2);
    add(new THREE.TorusGeometry(r + 0.001, 0.0035, 8, 28), M.copper, s * 0.033, Math.PI / 2);
    add(new THREE.TorusGeometry(r - 0.002, 0.0035, 8, 28), M.copper, s * 0.075, Math.PI / 2);
    add(new THREE.CylinderGeometry(r * 0.78, r * 0.85, 0.004, 24), M.dark, s * 0.077);
    // The V: two gold bars meeting at the bottom, on the end face.
    const v = new THREE.Group();
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.003, 0.034), M.gold);
      bar.position.set(side * 0.0065, 0, 0);
      bar.rotation.y = side * 0.38;
      v.add(bar);
    }
    v.position.y = s * 0.0795;
    if (s < 0) v.rotation.z = Math.PI;
    g.add(v);
    // A knob on the side of each cap.
    const knob = add(new THREE.CylinderGeometry(0.006, 0.007, 0.01, 10), M.copper, s * 0.058, 0);
    knob.rotation.z = Math.PI / 2;
    knob.position.x = r + 0.004;
  }
  // The middle: glass, the crystal inside, four copper struts.
  add(new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.066, 24, 1, true), M.glass);
  const crystal = add(new THREE.OctahedronGeometry(0.018, 0), M.crystal);
  crystal.scale.set(0.8, 1.55, 0.8);
  crystal.rotation.y = 0.5;
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.066, 6), M.copper);
    s.position.set(Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9);
    s.castShadow = true;
    g.add(s);
  }
  // The cables: coiled round the middle from cap to cap, and a tight coil round one cap.
  g.add(new THREE.Mesh(coil(r * 1.02, -0.034, 0.034, 1.1, 0.3, 0.0018), M.cable));
  g.add(new THREE.Mesh(coil(r * 1.02, -0.034, 0.034, 1.1, 3.4, 0.0018), M.copper));
  g.add(new THREE.Mesh(coil(r + 0.003, 0.045, 0.068, 3, 0, 0.0015), M.cable));
  // A short spout at the top end, where the smoke comes out.
  add(new THREE.CylinderGeometry(0.006, 0.008, 0.012, 10), M.copper, 0.083);
  g.userData.crystal = crystal;
  return g;
}
