// Cover on the field: low sandbag walls (crouch behind them, or vault over), oil drums and stacks
// of wooden crates, a few by every building and some out in the open. All solid.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const strip = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };

// One group's pieces in its own frame: { kind: [geometries] } and its half size (x, z).
function sandbags(rand) {
  const out = [], len = 4 + Math.floor(rand() * 3); // bags in the bottom row
  for (let layer = 0; layer < 5; layer++) {
    const n = len - (layer % 2), off = (layer % 2) * 0.27;
    for (let i = 0; i < n; i++) {
      // A filled bag: a squashed, low-poly pillow (56 triangles).
      const g = new THREE.SphereGeometry(0.5, 7, 4);
      g.scale(0.56, 0.2, 0.34);
      g.rotateY((rand() - 0.5) * 0.12);
      g.translate(-len * 0.27 + 0.27 + i * 0.54 + off, 0.085 + layer * 0.16, (rand() - 0.5) * 0.04);
      out.push(strip(g));
    }
  }
  return { parts: { bag: out }, half: [len * 0.27 + 0.05, 0.2] };
}
function drums(rand) {
  const out = { drumR: [], drumB: [] }, n = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const g = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14);
    g.translate((i % 2) * 0.62 - 0.3, 0.44, Math.floor(i / 2) * 0.62 - 0.3);
    (rand() < 0.5 ? out.drumR : out.drumB).push(strip(g));
  }
  return { parts: out, half: [0.65, 0.65] };
}
function crates(rand) {
  const out = [], s = 0.8;
  const spots = [[0, 0, 0], [0.82, 0, 0.05], [0.4, 0.8, 0.02]].slice(0, 1 + Math.floor(rand() * 3));
  for (const [x, y, z] of spots) {
    const g = new THREE.BoxGeometry(s, s, s);
    g.rotateY((rand() - 0.5) * 0.3);
    g.translate(x - 0.4, y + s / 2, z);
    out.push(strip(g));
  }
  return { parts: { crate: out }, half: [0.9, 0.5] };
}
const KINDS = [sandbags, sandbags, drums, crates];

export function clutterMaterials(crateMat) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
  for (let i = 0; i < 64; i += 4) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, i, 64, 1); } // the weave
  const cloth = new THREE.CanvasTexture(c);
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping;
  return {
    bag: new THREE.MeshStandardMaterial({ map: cloth, color: 0x9a8e6a, roughness: 1 }),
    drumR: new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.55, metalness: 0.5 }),
    drumB: new THREE.MeshStandardMaterial({ color: 0x2f4a5e, roughness: 0.55, metalness: 0.5 }),
    crate: crateMat,
  };
}

// Places groups round the footprints (and in the open), where `free(box)` says nothing is in the
// way. Returns { kind: [world geometries] }.
export function placeClutter(rand, footprints, area, free) {
  const out = {};
  const spots = [];
  for (const f of footprints) for (let k = 0; k < 2; k++) spots.push({ c: f, near: true });
  for (let k = 0; k < 16; k++) spots.push({ c: null });
  for (const s of spots) {
    const make = KINDS[Math.floor(rand() * KINDS.length)];
    const grp = make(rand);
    for (let tries = 0; tries < 20; tries++) {
      let x, z;
      if (s.c) { const a = rand() * Math.PI * 2, d = s.c.r + 1.5 + rand() * 4; x = s.c.x + Math.cos(a) * d; z = s.c.z + Math.sin(a) * d; }
      else { x = (rand() * 2 - 1) * area; z = (rand() * 2 - 1) * area; }
      const yaw = rand() * Math.PI * 2;
      const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
      const r = Math.hypot(grp.half[0], grp.half[1]) + 0.4;
      const box = new THREE.Box3(new THREE.Vector3(x - r, 0.05, z - r), new THREE.Vector3(x + r, 1.8, z + r));
      if (!free(box, x, z)) continue;
      for (const [kind, list] of Object.entries(grp.parts)) for (const g of list) (out[kind] ??= []).push(g.clone().applyMatrix4(m));
      break;
    }
  }
  for (const k of Object.keys(out)) out[k] = mergeGeometries(out[k]);
  return out;
}
