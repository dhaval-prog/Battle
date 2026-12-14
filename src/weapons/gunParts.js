// The moving parts of the guns in the player's hands, for the reloads and the recoil (weapons/gunAnim.js).
// The Thompson and the pistol are each one mesh: the parts are cut out of a copy of it (every triangle inside a
// box, in the mesh's own space), so they can move on their own while the rest stays put:
//  - Thompson: the drum (comes out and goes back in) and the cocking knob on top (the bolt: back and forward
//    with each shot, and pulled at the end of a reload).
//  - Pistol: the top of the body (the slide: back with each shot, locked back while it's empty) and the energy
//    cell in the butt (drops out, a new one in).
// The laser (the energy cannon, world/laserGun.js) is given two new ones in its own frame: a cooling vent's flap
// on its right side (opens on a hinge, steam pours out) and a glowing cell that slides in under it.
// splitGun(model, kind) -> { parts: { name: { obj, home } } } or null (not loaded yet); cached on the model.
import * as THREE from 'three';
import { toonRamp } from '../world/look.js';

// Boxes in the mesh's own space (x across, y up, z along the barrel; the meshes are stored -1..1).
const CUTS = {
  tommy: { mesh: 'tommy-mesh', parts: { mag: { y: [-9, 0.1], z: [-0.152, -0.033] }, bolt: { y: [0.17, 9], z: [-0.37, -0.3] } } },
  pistol: { mesh: 'pistol-mesh', parts: { slide: { y: [0.3, 9], z: [-0.64, 9] }, cell: { y: [-9, -0.27], z: [-1.2, -0.58] } } },
};

function cut(mesh, parts) {
  const geo = mesh.geometry, P = geo.attributes.position, idx = geo.index;
  if (!idx) return null;
  const inside = (b, v) => P.getY(v) >= b.y[0] && P.getY(v) <= b.y[1] && P.getZ(v) >= b.z[0] && P.getZ(v) <= b.z[1] && (!b.x || (P.getX(v) >= b.x[0] && P.getX(v) <= b.x[1]));
  const lists = Object.fromEntries(Object.keys(parts).map((k) => [k, []])), rest = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    let into = null;
    for (const [k, box] of Object.entries(parts)) if (inside(box, a) && inside(box, b) && inside(box, c)) { into = k; break; }
    (into ? lists[into] : rest).push(a, b, c);
  }
  const make = (list) => {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(geo.attributes)) g.setAttribute(k, v); // (the same vertices: only the triangles differ)
    g.setIndex(list);
    g.groups = [];
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  };
  // The mesh keeps the rest (a new geometry of its own: the other copies of the gun keep theirs whole).
  const outlines = mesh.children.filter((o) => o.userData.outline && o.geometry === geo);
  const main = make(rest);
  mesh.geometry = main;
  for (const o of outlines) o.geometry = main;
  const out = {};
  for (const [k, list] of Object.entries(lists)) {
    if (!list.length) continue;
    const pg = make(list);
    const m = new THREE.Mesh(pg, mesh.material);
    m.name = mesh.name + '-' + k;
    m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow;
    m.userData = { ...mesh.userData };
    for (const o of outlines) { const c = new THREE.Mesh(pg, o.material); c.userData = { ...o.userData }; c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); m.add(c); }
    // (a pivot in the gun's frame, where the mesh is: moved in metres along the gun's own axes)
    const pivot = new THREE.Group();
    pivot.name = 'part-' + k;
    pivot.position.copy(mesh.position); pivot.quaternion.copy(mesh.quaternion); pivot.scale.copy(mesh.scale);
    mesh.parent.add(pivot);
    pivot.add(m);
    out[k] = { obj: pivot, home: pivot.position.clone(), mesh: m };
  }
  return out;
}

// The laser's vent flap and cell, in the cannon's own frame (barrel +X, up +Y, its right side +Z).
function laserParts(gun) {
  const m = gun.getObjectByName('laser-model');
  if (!m) return null;
  const dark = new THREE.MeshToonMaterial({ color: 0x2b2f36, gradientMap: toonRamp() });
  const ink = new THREE.MeshBasicMaterial({ color: 0x14100c, side: THREE.BackSide });
  const hinge = new THREE.Group();
  hinge.name = 'part-vent';
  hinge.position.set(-0.16, 0.255, 0.186);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.012), dark);
  flap.position.set(0, -0.0375, 0.006);
  const flapInk = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.083, 0.02), ink);
  flap.add(flapInk);
  // (slats on the flap)
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.006, 0.006), dark); s.position.set(0, -0.022 + i * 0.022, 0.008); flap.add(s); }
  hinge.add(flap);
  m.add(hinge);
  // The cell: a glass tube of green light in a dark sleeve's ends, lying along the barrel.
  const cell = new THREE.Group();
  cell.name = 'part-cell';
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.6, 0.7), toneMapped: false }));
  glass.rotation.z = Math.PI / 2;
  cell.add(glass);
  for (const x of [-0.07, 0.07]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12), dark); cap.rotation.z = Math.PI / 2; cap.position.x = x; cell.add(cap); }
  const cellInk = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.17, 12), ink);
  cellInk.rotation.z = Math.PI / 2;
  cell.add(cellInk);
  const home = new THREE.Vector3(-0.16, 0.2, 0.17);
  cell.position.copy(home);
  cell.visible = false; // (inside, out of sight, but while it's changed)
  m.add(cell);
  return { vent: { obj: hinge, home: hinge.position.clone() }, cell: { obj: cell, home, glass } };
}

export function splitGun(model, kind) {
  if (!model) return null;
  if (model.userData.parts) return model.userData.parts;
  let parts = null;
  if (kind === 'laser') parts = laserParts(model);
  else if (CUTS[kind]) {
    const mesh = model.getObjectByName(CUTS[kind].mesh);
    parts = mesh?.isMesh ? cut(mesh, CUTS[kind].parts) : null;
  }
  if (parts) model.userData.parts = parts;
  return parts;
}
