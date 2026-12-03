// Low-poly rifle built from simple shapes. Mixamo characters come without
// weapons, so this gets attached to the right-hand bone.
import * as THREE from 'three';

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

