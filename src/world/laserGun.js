// The laser machine gun: the energy cannon (public/models/energy-cannon.glb, packed by tools/pack-cannon.mjs).
// A heavy two-handed gun: a fat yellow tank with dark bands and rivets and a radiation sticker, a glass dome on
// top with a red crystal inside, a carry handle over it, canisters and straps on its sides, a rear frame with
// the grip, and at the front a cage round glowing coils and a muzzle ring with a red-hot window. About 1 m long.
// Its frame is the held frame of the other guns (player/character.js): the right hand's grip (the rear grip) at
// the origin, the barrel along +Z, the top +Y; marks: muzzle (where the bolts leave), gripL (the left hand, on the
// carry handle), eye (behind and above it). userData.glow: the materials that light up when it fires
// (laserGlow(gun, k), 0 idle .. 1 just fired). Its glowing meshes are named glow-* (no cartoon outline).
// loadLaserGun(loader) loads it once (main.js, while loading); makeLaserGun() gives a copy (an empty frame,
// filled in as soon as it has loaded, if asked for before).
import * as THREE from 'three';
export const LASER_LOOK = {
  bolt: new THREE.Color(0xff3020), // the bolts' red
  coil: new THREE.Color(0x3aa8ff), // the coil's blue
};

let template = null, loading = null;
const waiting = [];
export function loadLaserGun(loader) {
  loading ??= loader.loadAsync('/models/energy-cannon.glb').then((g) => {
    template = g.scene.getObjectByName('laser-model');
    template.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    for (const g of waiting.splice(0)) fill(g);
    return template;
  });
  return loading;
}

// How much each glowing material lights up when it fires: its own brightness, and that much more.
const GLOWS = { red_glow: [1.8, 2.6], blue_glow: [1.6, 2.0], heated_iron: [0.9, 1.4], dome_glass: [0.5, 0.6] };

function fill(g) {
  const m = template.clone(true);
  // Its own glowing materials (each gun heats up on its own).
  const own = new Map();
  m.traverse((o) => {
    if (!o.isMesh || !GLOWS[o.material.name]) return;
    if (!own.has(o.material)) own.set(o.material, o.material.clone());
    o.material = own.get(o.material);
  });
  g.userData.glow = [...own.values()].map((mat) => { const [base, add] = GLOWS[mat.name]; mat.emissiveIntensity = base; return { mat, base, add }; });
  g.add(m);
  g.userData.onReady?.(g);
}

// The marks, in the held frame (tools/pack-cannon.mjs prints them).
const MARKS = { muzzle: [0, 0.023, 0.96], gripL: [0.037, -0.197, 0.419], eye: [0, 0.481, -0.122] };

export function makeLaserGun() {
  const g = new THREE.Group();
  g.name = 'laser';
  for (const [name, p] of Object.entries(MARKS)) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); g.add(o); }
  g.userData.glow = [];
  if (template) fill(g);
  else waiting.push(g);
  return g;
}

// Light the gun up as it fires: k 0 (idle) .. 1 (just fired).
export function laserGlow(gun, k) {
  for (const x of gun.userData.glow ?? []) x.mat.emissiveIntensity = x.base + x.add * k;
}
