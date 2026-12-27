// A kit building's meshes, from what kit/assemble.js made (world/town.js keeps it as town.kits[i].out), and what's
// drawn of it from where the camera is:
//  - shell (walls, big trims, roof): always; casts the sun's shadows;
//  - detail (frames, sills, door leaves, the awning, outside decals): within KIT_LOD.detail m;
//  - inside (rooms, props, lamps): when the camera is inside the building, or within KIT_LOD.inside m of it
//    (close enough to see in through its windows and doors); never casts shadows (the roof shades it anyway).
//  - far (the fake rooms behind the windows: kit/materials.js FAKE_ROOM): whenever the inside isn't drawn;
//  - the glass (kit/glass.js): always.
// All seen only (ghost: nothing collides with them; the building's collision is world/town.js's hidden boxes).
import * as THREE from 'three';
import { kitMaterials } from './materials.js';
import { buildGlass } from './glass.js';

export const KIT_LOD = { detail: 55, inside: 26, pad: 0.6 };

export function buildKitMeshes(entry, { lite = false } = {}) {
  const M = kitMaterials({ lite }), group = new THREE.Group(), parts = {}, outline = [];
  group.name = 'kit_' + entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  group.position.set(entry.x, entry.y, entry.z);
  group.userData.ghost = true;
  for (const [part, slots] of Object.entries(entry.out.parts)) {
    const g = new THREE.Group(); g.name = part; g.userData.ghost = true; parts[part] = g; group.add(g);
    for (const [slot, geo] of Object.entries(slots)) {
      const mat = part === 'inside' && slot === 'trim' ? M.trimIn : M[slot];
      const m = new THREE.Mesh(geo, mat);
      m.name = `${group.name}_${part}_${slot}`; m.userData.ghost = true;
      m.castShadow = part === 'shell' && slot !== 'roof' || part === 'detail' && slot === 'trim';
      m.receiveShadow = slot !== 'lamp' && slot !== 'decal' && part !== 'far';
      if (slot === 'decal') m.renderOrder = 2;
      if (part === 'shell' && (slot === 'wall' || slot === 'trim')) outline.push(m);
      g.add(m);
    }
  }
  // the parapet's sections that break (world/townBreak.js 'parapet'): each its own meshes, hidden when it breaks
  const parapets = (entry.out.parapets ?? []).map((slots, i) => {
    const g = new THREE.Group(); g.name = `${group.name}_parapet_${i}`; g.userData.ghost = true; group.add(g);
    for (const [slot, geo] of Object.entries(slots)) { const m = new THREE.Mesh(geo, M[slot]); m.name = `${g.name}_${slot}`; m.userData.ghost = true; m.castShadow = m.receiveShadow = true; g.add(m); outline.push(m); }
    return g;
  });
  // the furniture that breaks (world/townBreak.js 'furniture': its range hidden when it does), drawn with the inside
  let furn = null;
  if (entry.out.furnGeo && parts.inside) { furn = new THREE.Mesh(entry.out.furnGeo, M.trimIn); furn.name = `${group.name}_furn`; furn.userData.ghost = true; furn.receiveShadow = true; parts.inside.add(furn); }
  group.updateMatrixWorld(true);
  const box = new THREE.Box3(); for (const m of parts.shell?.children ?? []) box.union(m.geometry.boundingBox.clone().translate(group.position));
  const inBox = box.clone().expandByScalar(KIT_LOD.pad), centre = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const contains = (p) => inBox.containsPoint(p);
  // the distance from a point to the building's box (0 inside), across the ground
  const dist = (p) => Math.hypot(Math.max(0, Math.abs(p.x - centre.x) - half.x), Math.max(0, Math.abs(p.z - centre.z) - half.z));
  const update = (camera) => {
    const p = camera.position, d = dist(p);
    if (parts.detail) parts.detail.visible = d < KIT_LOD.detail;
    if (parts.inside) parts.inside.visible = contains(p) || d < KIT_LOD.inside;
    if (parts.far) parts.far.visible = !parts.inside?.visible;
  };
  const k = { name: entry.name, group, parts, parapets, furn, outline, contains, update, box, materials: M, out: entry.out };
  k.glass = buildGlass(k, entry);
  return k;
}
