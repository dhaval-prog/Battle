// A parked step-through scooter (world/street/props.js puts them by the kerbs), built as a model rather than
// boxes: a rounded rear cowl over the engine, a curved leg shield, a floorboard with a rubber mat, a stitched seat
// with a chrome grab rail, tyres on alloy rims with hub caps, a front fender over the wheel, a fork up to a cowled
// headset with a glowing headlamp, handlebars with grips and levers, mirrors on stalks, a tail light and plate, a
// chrome exhaust, a side stand it leans on; a delivery top box on some. Only seen (as before: nothing stopped
// anyone); world/kickables.js tips it over when someone runs into it. Geometry and materials shared by all.
//   makeScooter(colour [r, g, b] 0..1, { box }) -> THREE.Group (its origin on the ground under its middle; +z its front)
import * as THREE from 'three';

export const SCOOTER = { wheel: { r: 0.22, tyre: 0.055, rim: 0.135 }, front: 0.6, rear: -0.58, lean: 0.09, width: 0.36 };

let S = null;
function shared() {
  if (S) return S;
  const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const mats = {
    tyre: std(0x161618, 0.85, 0), rim: std(0xb8bcc2, 0.28, 0.9), chrome: std(0xe2e6ea, 0.12, 1), dark: std(0x232528, 0.5, 0.4),
    seat: std(0x1c1b1d, 0.62, 0.05), stitch: std(0x6a6662, 0.7, 0), mat: std(0x2a2a2c, 0.9, 0), plate: std(0xf2f0e6, 0.5, 0.1),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false }), tail: new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa532, toneMapped: false }), glass: std(0x9ab0bf, 0.05, 0.6),
    ink: new THREE.MeshBasicMaterial({ color: 0x262a33, side: THREE.BackSide }),
  };
  const paints = new Map();
  const paint = (c) => { const k = c.join(); if (!paints.has(k)) paints.set(k, std(new THREE.Color(...c), 0.3, 0.25, { envMapIntensity: 1.2 })); return paints.get(k); };
  // a side profile (z forward, y up) extruded across x, its edges rounded by a bevel
  const extrude = (pts, width, bevel = 0.035) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.length === 4) sh.quadraticCurveTo(p[0], p[1], p[2], p[3]); else sh.lineTo(p[0], p[1]); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2); // (the shape's x is our z; its depth across our x)
    return g;
  };
  const W = SCOOTER.wheel;
  const geo = {
    // the rear cowl: high and round over the engine, tapering to the tail
    cowl: extrude([[-0.86, 0.42], [-0.9, 0.58, -0.74, 0.7], [-0.1, 0.7], [0.04, 0.66, 0.02, 0.5], [-0.02, 0.3], [-0.5, 0.26, -0.7, 0.32], [-0.86, 0.42]], 0.4, 0.05),
    floor: extrude([[-0.08, 0.2], [0.46, 0.2], [0.48, 0.27], [-0.06, 0.27]], 0.34, 0.02),
    shield: extrude([[0.4, 0.22], [0.52, 0.22], [0.6, 0.62, 0.64, 0.98], [0.56, 0.99], [0.5, 0.6, 0.42, 0.3]], 0.42, 0.03),
    seat: extrude([[-0.74, 0.7], [-0.78, 0.82, -0.6, 0.84], [-0.18, 0.82], [-0.06, 0.8, -0.06, 0.72], [-0.06, 0.7]], 0.3, 0.04),
    mat: new THREE.BoxGeometry(0.28, 0.008, 0.46),
    tyre: new THREE.TorusGeometry(W.r - W.tyre, W.tyre, 10, 24).rotateY(Math.PI / 2),
    rim: new THREE.CylinderGeometry(W.rim, W.rim, 0.07, 20).rotateZ(Math.PI / 2),
    hub: new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12).rotateZ(Math.PI / 2),
    fender: new THREE.TorusGeometry(W.r + 0.025, 0.05, 6, 16, Math.PI * 0.95).rotateY(Math.PI / 2),
    fork: new THREE.CylinderGeometry(0.018, 0.022, 0.62, 8),
    head: (() => { const g = new THREE.SphereGeometry(0.11, 16, 12); g.scale(1.25, 0.7, 1); return g; })(),
    lamp: new THREE.CylinderGeometry(0.055, 0.06, 0.03, 16).rotateX(Math.PI / 2),
    bar: new THREE.CylinderGeometry(0.014, 0.014, 0.64, 8).rotateZ(Math.PI / 2),
    grip: new THREE.CylinderGeometry(0.022, 0.022, 0.11, 10).rotateZ(Math.PI / 2),
    lever: new THREE.BoxGeometry(0.12, 0.008, 0.012),
    stalk: new THREE.CylinderGeometry(0.007, 0.007, 0.2, 6),
    mirror: (() => { const g = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14).rotateX(Math.PI / 2); g.scale(1.3, 1, 1); return g; })(),
    rail: new THREE.TorusGeometry(0.13, 0.012, 6, 14, Math.PI).rotateX(-Math.PI / 2),
    tail: new THREE.BoxGeometry(0.14, 0.04, 0.02), plate: new THREE.BoxGeometry(0.16, 0.09, 0.01), blink: new THREE.SphereGeometry(0.022, 8, 6),
    exhaust: new THREE.CylinderGeometry(0.035, 0.03, 0.42, 10).rotateX(Math.PI / 2), tip: new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10).rotateX(Math.PI / 2),
    stand: new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6),
    box: (() => { const g = new THREE.BoxGeometry(0.36, 0.3, 0.36, 2, 2, 2); const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.92 + 0.08 * (1 - Math.max(Math.abs(v.x) / 0.18, Math.abs(v.z) / 0.18) ** 6); p.setXYZ(i, v.x * k, v.y, v.z * k); } g.computeVertexNormals(); return g; })(),
    lid: new THREE.BoxGeometry(0.365, 0.012, 0.365),
  };
  S = { mats, paint, geo };
  return S;
}

export function makeScooter(colour, { box = false } = {}) {
  const { mats: M, paint, geo: G } = shared(), W = SCOOTER.wheel, body = paint(colour);
  const root = new THREE.Group(), g = new THREE.Group(); root.name = 'scooter'; root.add(g);
  g.rotation.z = SCOOTER.lean; // (leaning on its side stand, as a parked one does)
  const add = (geo, mat, x = 0, y = 0, z = 0, ink = false) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
    if (ink) { const s = new THREE.Mesh(geo, M.ink); s.position.copy(m.position); s.scale.setScalar(1.035); g.add(s); }
    return m;
  };
  // wheels: tyre, rim, hub cap
  for (const z of [SCOOTER.rear, SCOOTER.front]) { add(G.tyre, M.tyre, 0, W.r, z, true); add(G.rim, M.rim, 0, W.r, z); add(G.hub, M.chrome, 0, W.r, z); }
  // body: rear cowl, floorboard with its mat, leg shield, front fender, seat
  add(G.cowl, body, 0, 0, 0, true); add(G.floor, M.dark, 0, 0, 0); add(G.mat, M.mat, 0, 0.275, 0.2);
  add(G.shield, body, 0, 0, 0, true);
  const fe = add(G.fender, body, 0, W.r, SCOOTER.front); fe.rotation.x = -0.15;
  add(G.seat, M.seat, 0, 0, 0, true); add(new THREE.BoxGeometry(0.31, 0.006, 0.5), M.stitch, 0, 0.765, -0.42);
  // fork, headset cowl, headlamp, bars, grips, levers, mirrors
  for (const x of [-0.07, 0.07]) { const f = add(G.fork, M.chrome, x, W.r + 0.31, SCOOTER.front - 0.03); f.rotation.x = -0.28; }
  add(G.head, body, 0, 1.0, 0.58, true); add(G.lamp, M.lamp, 0, 1.0, 0.7); add(G.lamp, M.chrome, 0, 1.0, 0.685).scale.setScalar(1.12);
  add(G.bar, M.chrome, 0, 1.06, 0.52);
  for (const s of [-1, 1]) {
    add(G.grip, M.tyre, s * 0.3, 1.06, 0.52); add(G.lever, M.dark, s * 0.24, 1.07, 0.56).rotation.y = s * 0.25;
    const st = add(G.stalk, M.dark, s * 0.2, 1.15, 0.5); st.rotation.z = -s * 0.35;
    add(G.mirror, M.glass, s * 0.25, 1.25, 0.49, true); add(G.blink, M.amber, s * 0.16, 0.97, 0.66);
  }
  // the back: grab rail, tail light, plate, blinkers; the exhaust; the side stand
  add(G.rail, M.chrome, 0, 0.83, -0.72);
  add(G.tail, M.tail, 0, 0.6, -0.89); add(G.plate, M.plate, 0, 0.46, -0.88);
  for (const s of [-1, 1]) add(G.blink, M.amber, s * 0.13, 0.62, -0.87);
  add(G.exhaust, M.chrome, 0.17, 0.2, -0.5); add(G.tip, M.dark, 0.17, 0.2, -0.73);
  const sd = add(G.stand, M.dark, 0.16, 0.12, -0.12); sd.rotation.z = 0.45;
  // a delivery top box on some
  if (box) { add(G.box, M.plate, 0, 1.0, -0.62, true); add(G.lid, M.dark, 0, 1.06, -0.62); add(new THREE.BoxGeometry(0.37, 0.05, 0.37), body, 0, 0.92, -0.62); }
  g.traverse((o) => { o.userData.ghost = true; });
  return root;
}
