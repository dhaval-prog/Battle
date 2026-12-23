// The smoke grenade: a white-painted steel canister about 0.15 m long (as real ones are), a black stencilled band
// ("SMOKE  WHITE"), a dull steel top with its emission holes, a safety lever (the spoon) down its side and the pull
// ring. Its own frame has the canister along Y, origin at its centre (like the sticky grenade's model, so the hand
// holds and throws it the same way). The smoke pours out of the top (fx/redSmoke.js SPOUT).
import * as THREE from 'three';

export const SMOKE_CAN = { r: 0.031, len: 0.15 };

let mats = null;
function materials() {
  if (mats) return mats;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#ecebe6'; x.fillRect(0, 0, 256, 64);
  x.fillStyle = '#121212'; x.fillRect(0, 18, 256, 28);
  x.fillStyle = '#ecebe6'; x.font = 'bold 20px "Courier New", monospace'; x.fillText('SMOKE  WHITE  HC', 12, 39); x.fillText('SMOKE', 200, 39);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(90,80,70,${Math.random() * 0.12})`; x.fillRect(Math.random() * 256, Math.random() * 64, 1 + Math.random() * 2, 1); } // (scuffs)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  mats = {
    paint: new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.55, metalness: 0.15 }),
    band: new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.15 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.4, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 }),
  };
  return mats;
}

export function makeSmokeGrenade() {
  const M = materials(), { r } = SMOKE_CAN;
  const g = new THREE.Group();
  g.name = 'smoke';
  const add = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(r, r, 0.12, 28), M.paint, -0.01);
  add(new THREE.CylinderGeometry(r + 0.0004, r + 0.0004, 0.034, 28, 1, true), M.band, 0.005);
  add(new THREE.CylinderGeometry(r * 0.98, r, 0.006, 28), M.steel, -0.072); // the base rim
  add(new THREE.CylinderGeometry(r * 0.94, r, 0.008, 28), M.steel, 0.054); // the top, crimped on
  add(new THREE.CylinderGeometry(r * 0.88, r * 0.94, 0.004, 28), M.steel, 0.06);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4, h = add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.002, 10), M.dark, 0.0625); h.position.x = Math.cos(a) * r * 0.5; h.position.z = Math.sin(a) * r * 0.5; } // emission holes
  add(new THREE.CylinderGeometry(0.009, 0.011, 0.016, 14), M.steel, 0.07); // the fuse well
  // the spoon: a bent steel strip down the side, and the pull ring through the fuse
  const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.085, 0.0025), M.steel); spoon.position.set(0, 0.03, r + 0.003); spoon.rotation.x = -0.06; spoon.castShadow = true; g.add(spoon);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.0025, 0.03), M.steel); top.position.set(0, 0.075, r - 0.012); g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0013, 6, 20), M.steel); ring.position.set(0.016, 0.075, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
  return g;
}
