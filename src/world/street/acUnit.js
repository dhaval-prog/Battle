// A wall-mounted AC unit for the street (world/street/props.js hangs them between windows): a powder-coated casing
// with rounded edges, a fan guard of rings and spokes over dark blades, louvres down its side, a service-valve
// cover with copper stubs, a maker's badge plate (no maker), steel brackets under it. Built round its own origin at
// the back of its casing's middle (+z out from the wall, y up from its foot); geometry and materials shared.
//   makeWallAC({ w, h, d }) -> THREE.Group
import * as THREE from 'three';

let S = null;
function shared(w, h, d) {
  const key = [w, h, d].join();
  S ??= { mats: null, geos: new Map() };
  if (!S.mats) {
    const std = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    S.mats = { body: std(0xe9eae4, 0.45, 0.15), dark: std(0x2b3036, 0.6, 0.3), blade: std(0x4a535e, 0.4, 0.4), guard: std(0x1f2328, 0.4, 0.6), steel: std(0x8c939b, 0.35, 0.8), copper: std(0xc07a46, 0.3, 0.85), badge: std(0xc4c8cc, 0.25, 0.9), ink: new THREE.MeshBasicMaterial({ color: 0x262a33, side: THREE.BackSide }) };
  }
  if (!S.geos.has(key)) {
    const r = 0.03, fr = h * 0.36, cx = w * 0.12;
    const body = new THREE.Shape(); body.moveTo(-w / 2 + r, 0); body.lineTo(w / 2 - r, 0); body.quadraticCurveTo(w / 2, 0, w / 2, r); body.lineTo(w / 2, h - r); body.quadraticCurveTo(w / 2, h, w / 2 - r, h); body.lineTo(-w / 2 + r, h); body.quadraticCurveTo(-w / 2, h, -w / 2, h - r); body.lineTo(-w / 2, r); body.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
    const casing = new THREE.ExtrudeGeometry(body, { depth: d - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 }); casing.translate(0, 0, 0.02);
    const ring = (rr) => new THREE.TorusGeometry(rr, 0.006, 4, 32);
    const g = {
      casing, recess: new THREE.CylinderGeometry(fr + 0.02, fr + 0.02, 0.012, 32).rotateX(Math.PI / 2),
      hub: new THREE.CylinderGeometry(0.045, 0.045, 0.04, 16).rotateX(Math.PI / 2),
      blade: (() => { const b = new THREE.Shape(); b.moveTo(0, 0); b.quadraticCurveTo(fr * 0.5, fr * 0.35, fr * 0.92, fr * 0.1); b.quadraticCurveTo(fr * 0.55, -fr * 0.12, 0, 0); return new THREE.ShapeGeometry(b, 6); })(),
      rings: [0.3, 0.52, 0.74, 0.96].map((k) => ring(fr * k)), spoke: new THREE.BoxGeometry(fr * 2, 0.008, 0.008),
      louvre: new THREE.BoxGeometry(w * 0.26, 0.01, 0.025), valve: new THREE.BoxGeometry(0.03, h * 0.38, d * 0.55), stub: new THREE.CylinderGeometry(0.016, 0.016, 0.05, 10).rotateZ(Math.PI / 2),
      badge: new THREE.BoxGeometry(0.1, 0.03, 0.004), bracket: new THREE.BoxGeometry(0.04, 0.04, d + 0.12), brace: new THREE.BoxGeometry(0.03, 0.03, 0.2),
      fr, cx,
    };
    S.geos.set(key, g);
  }
  return { M: S.mats, G: S.geos.get(key) };
}

export function makeWallAC({ w = 0.82, h = 0.58, d = 0.3 } = {}) {
  const { M, G } = shared(w, h, d), g = new THREE.Group(); g.name = 'wall_ac';
  const add = (geo, mat, x, y, z, ink = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); if (ink) { const s = new THREE.Mesh(geo, M.ink); s.position.copy(m.position); s.scale.setScalar(1.03); s.position.y -= h * 0.015; g.add(s); } return m; };
  add(G.casing, M.body, 0, 0, 0, true);
  const fy = h / 2, fz = d + 0.006, fx = G.cx;
  add(G.recess, M.dark, fx, fy, fz - 0.004);
  // the fan: four blades round a hub (the group spins when it runs: userData.fan)
  const fan = new THREE.Group(); fan.position.set(fx, fy, fz + 0.002); g.add(fan);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(G.blade, M.blade); b.rotation.z = (i * Math.PI) / 2; fan.add(b); }
  const hub = new THREE.Mesh(G.hub, M.guard); fan.add(hub);
  g.userData.fan = fan;
  // the guard over it: rings and spokes
  for (const rg of G.rings) add(rg, M.guard, fx, fy, fz + 0.012);
  for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) add(G.spoke, M.guard, fx, fy, fz + 0.012).rotation.z = a;
  // louvres on the left of the front, the badge plate, the valve cover and copper stubs on the right side, brackets
  for (let k = 0; k < 9; k++) add(G.louvre, M.dark, -w * 0.29, h * 0.14 + k * h * 0.085, fz - 0.006).rotation.x = -0.5;
  add(G.badge, M.badge, -w * 0.29, h * 0.92, fz);
  add(G.valve, M.body, w / 2 + 0.015, h * 0.32, d * 0.45);
  for (const vy of [0.18, 0.32]) add(G.stub, M.copper, w / 2 + 0.045, h * vy, d * 0.55);
  for (const bx of [-w * 0.34, w * 0.34]) { add(G.bracket, M.steel, bx, -0.02, d / 2 - 0.04); const br = add(G.brace, M.steel, bx, -0.12, 0.08); br.rotation.x = -0.75; }
  g.traverse((o) => { o.userData.ghost = true; });
  return g;
}
