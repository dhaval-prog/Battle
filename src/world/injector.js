// The medical injector that heals (in place of a bandage): a white pistol-grip body with a red cross on each
// side, a green vial of medicine on top slanting back, a clear green barrel at the front with a short needle,
// and a D-shaped grip underneath. Built from simple shapes, about 0.2 m long.
// Its own frame (metres): the needle points along +Z, the vial is up (+Y); INJECTOR.tip is the needle's
// point and INJECTOR.grip where the hand holds it. The vial's medicine drains as it is pressed in:
// setDose(group, 0..1) (1 full, 0 empty).
import * as THREE from 'three';

export const INJECTOR = {
  tip: new THREE.Vector3(0, 0, 0.128),
  grip: new THREE.Vector3(0, -0.052, -0.03),
};

const DOSE = new WeakMap();
let mats = null;
function materials() {
  if (mats) return mats;
  mats = {
    white: new THREE.MeshStandardMaterial({ color: 0xf1f3f4, roughness: 0.35, metalness: 0.05 }),
    grey: new THREE.MeshStandardMaterial({ color: 0x8f969c, roughness: 0.3, metalness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.55, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: 0xd8232a, roughness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x8ff5d0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false }),
    steel: new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.15, metalness: 0.95 }),
  };
  return mats;
}
// The medicine: its own material for each injector (it glows a little, and drains).
const medicine = () => new THREE.MeshStandardMaterial({ color: 0x27e39a, emissive: 0x0e8c5c, emissiveIntensity: 0.55, roughness: 0.25, transparent: true, opacity: 0.88 });

const along = (g, axis) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()));

export function makeInjector() {
  const M = materials();
  const g = new THREE.Group();
  g.name = 'injector';
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const Z = new THREE.Vector3(0, 0, 1);

  // Body: a white tube along Z, rounded at the back, a grey cap.
  add(along(new THREE.CylinderGeometry(0.021, 0.021, 0.085, 20), Z), M.white, 0, 0, 0.0);
  add(new THREE.SphereGeometry(0.021, 20, 12), M.white, 0, 0, -0.0425);
  add(along(new THREE.CylinderGeometry(0.0225, 0.0225, 0.008, 20), Z), M.grey, 0, 0, 0.044);
  // Red crosses on both sides.
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.002, 0.007, 0.022), M.red, s * 0.021, 0, 0.004);
    add(new THREE.BoxGeometry(0.002, 0.022, 0.007), M.red, s * 0.021, 0, 0.004);
  }
  // Front: a clear barrel with the medicine showing and dark rings, a grey nose, the needle.
  add(along(new THREE.CylinderGeometry(0.015, 0.015, 0.042, 18, 1, true), Z), M.glass, 0, 0, 0.069);
  const front = add(along(new THREE.CylinderGeometry(0.011, 0.011, 0.04, 14), Z), medicine(), 0, 0, 0.069);
  for (const z of [0.056, 0.069, 0.082]) add(new THREE.TorusGeometry(0.0152, 0.0016, 6, 18), M.dark, 0, 0, z); // (a torus is round Z already)
  add(along(new THREE.CylinderGeometry(0.005, 0.0135, 0.012, 16), Z), M.grey, 0, 0, 0.096);
  add(along(new THREE.CylinderGeometry(0.0008, 0.0011, 0.026, 8), Z), M.steel, 0, 0, 0.115);

  // Vial: on top at the back, slanting up and back; a white collar, clear glass, the medicine inside.
  const up = new THREE.Vector3(0, 0.8, -0.6).normalize();
  const base = new THREE.Vector3(0, 0.016, -0.012);
  const vialAt = (d) => base.clone().addScaledVector(up, d);
  const collar = add(along(new THREE.CylinderGeometry(0.019, 0.02, 0.016, 18), up), M.white);
  collar.position.copy(vialAt(0.008));
  const glass = add(along(new THREE.CylinderGeometry(0.019, 0.019, 0.07, 20, 1, true), up), M.glass);
  glass.position.copy(vialAt(0.051));
  const top = add(along(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 20), up), M.glass);
  top.position.copy(vialAt(0.087));
  // The medicine: a cylinder from the collar up, scaled down along the vial as it drains.
  const medGeo = new THREE.CylinderGeometry(0.0165, 0.0165, 0.064, 18).translate(0, 0.032, 0);
  const med = new THREE.Mesh(medGeo, medicine());
  const holder = new THREE.Group();
  holder.position.copy(vialAt(0.018));
  holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  holder.add(med);
  g.add(holder);

  // Grip: a D-shaped handle under the back (down from the body, forward, and up again), and a trigger.
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.014, -0.036), new THREE.Vector3(0, -0.05, -0.044), new THREE.Vector3(0, -0.082, -0.036),
    new THREE.Vector3(0, -0.088, -0.012), new THREE.Vector3(0, -0.072, 0.012), new THREE.Vector3(0, -0.04, 0.02), new THREE.Vector3(0, -0.016, 0.018),
  ]);
  add(new THREE.TubeGeometry(path, 24, 0.0085, 10), M.white);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.06, -0.04), new THREE.Vector3(0, -0.075, -0.034), new THREE.Vector3(0, -0.082, -0.022)]), 8, 0.009, 8), M.dark);
  add(new THREE.BoxGeometry(0.006, 0.016, 0.006), M.dark, 0, -0.026, 0.006);

  DOSE.set(g, { med, front }); // (not in userData: that is copied as JSON when cloned)
  return g;
}

// 1: full, 0: empty (the vial's medicine goes down, the barrel's stays until it's nearly done).
export function setDose(g, k) {
  const d = DOSE.get(g);
  if (!d) return;
  d.med.scale.y = Math.max(0.02, k);
  d.med.visible = k > 0.01;
  d.front.visible = k > 0.03;
}
