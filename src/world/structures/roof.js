// The middle-left wing's roof terrace, laid out (WING_ROOF): it's where the bridge from BLDG 4 and the deck meet,
// so it reads as a lived-on Korean rooftop: a solar water heater and a black water tank on a stand along the south
// parapet, styrofoam boxes of vegetables along the east one, a plastic table with stools under a parasol, a
// clothes-drying rack, a satellite dish on the parapet and vent pipes; and a sandbag wall facing the bridge (cover
// for whoever holds the roof).
// Wing metres from its middle (x east, z south), on its roof (y = the terrace's top). Solid: the heater, the tank,
// the vegetable boxes, the table and the sandbags.
//   buildWingRoof({ M, x, z, y, hx, hz }) -> { group, outline }
import * as THREE from 'three';
import { Builder, place, seeded } from '../street/build.js';
import { parasol, plasticTable, sandbags, styroBox } from './furniture.js';

export const WING_ROOF = {
  heater: { at: [1.4, 5.62], w: 2.3, d: 0.9 },
  tank: [3.45, 5.45],
  boxes: { x: 3.85, z: [-2.6, -1.9, -1.2, -0.5, 0.2] },
  table: [1.3, 1.4],
  rack: [0.9, -1.4],
  sandbags: { at: [1.9, -3.4], len: 2.2 },
  dish: [-2.6, -6.35],
  vents: [[0.4, 3.6], [2.6, 3.2]],
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildWingRoof({ M, x: bx, z: bz, y: Y, h: parapet }) {
  const R = WING_ROOF, rnd = seeded(97), B = new Builder(), S = new Builder();
  const at = (lx, lz, yaw = 0) => place(bx + lx, Y, bz + lz, yaw);
  const col = (c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);
  const reset = () => { B.at(new THREE.Matrix4()); S.at(new THREE.Matrix4()); };
  // solar water heater: a steel frame, a tilted panel of tubes facing south, the tank across its top
  {
    const H = R.heater, m = at(H.at[0], H.at[1]);
    B.at(m); S.at(m);
    col([0.7, 0.72, 0.72]);
    for (const x of [-H.w / 2, H.w / 2 - 0.04]) { B.box(x, 0, -H.d / 2, x + 0.04, 1.25, -H.d / 2 + 0.04); B.box(x, 0, H.d / 2 - 0.04, x + 0.04, 0.35, H.d / 2); }
    // the tube panel: a tilted slab of dark glass tubes
    const tilt = new THREE.Matrix4().makeRotationX(-0.95).setPosition(0, 0.35, H.d / 2 - 0.05);
    B.at(m.clone().multiply(tilt));
    for (let x = -H.w / 2 + 0.06; x < H.w / 2 - 0.05; x += 0.09) { col([0.12, 0.14, 0.18]); B.cyl(x + 0.035, 0, 0.032, 0, 1.15, 6); }
    col([0.72, 0.74, 0.74]).box(-H.w / 2, -0.03, -0.06, H.w / 2, 0.03, 0.06);
    B.at(m);
    col([0.82, 0.84, 0.84]); B.tube([V(-H.w / 2, 1.3, -H.d / 2 + 0.15), V(H.w / 2, 1.3, -H.d / 2 + 0.15)], 0.2, 10);
    col([0.5, 0.5, 0.5]); B.tube([V(H.w / 2 - 0.1, 1.2, -H.d / 2 + 0.1), V(H.w / 2 - 0.1, 0.05, -H.d / 2 + 0.1), V(H.w / 2 + 0.3, 0.05, -H.d / 2 + 0.1)], 0.02, 4);
    S.box(-H.w / 2, 0, -H.d / 2, H.w / 2, 1.5, H.d / 2);
    reset();
  }
  // the black water tank on its stand
  {
    const [tx, tz] = R.tank, m = at(tx, tz);
    B.at(m);
    col([0.55, 0.56, 0.56]); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.box(a * 0.4 - 0.03, 0, c * 0.4 - 0.03, a * 0.4 + 0.03, 0.45, c * 0.4 + 0.03);
    B.box(-0.46, 0.42, -0.46, 0.46, 0.47, 0.46);
    col([0.12, 0.12, 0.13]); B.cyl(0, 0, 0.5, 0.47, 1.55, 14); B.cyl(0, 0, 0.18, 1.55, 1.65, 10);
    for (const y of [0.75, 1.05, 1.35]) col([0.16, 0.16, 0.17]).cyl(0, 0, 0.515, y, y + 0.04, 14, { open: true });
    S.at(m).cyl(0, 0, 0.5, 0, 1.65, 8);
    reset();
  }
  // styrofoam vegetable boxes along the east parapet
  for (const z of R.boxes.z) { styroBox(B, at(R.boxes.x, z, Math.PI / 2 + (rnd() - 0.5) * 0.15), rnd); S.at(at(R.boxes.x, z, Math.PI / 2)).box(-0.3, 0, -0.2, 0.3, 0.3, 0.2); reset(); }
  // the table and parasol
  { const [x, z] = R.table; plasticTable(B, at(x, z, 0.3), rnd, [0.3, 0.55, 0.35]); parasol(B, at(x, z), 1.15); S.at(at(x, z, 0.3)).box(-0.4, 0, -0.4, 0.4, 0.72, 0.4); reset(); }
  // the drying rack with clothes
  {
    const [x, z] = R.rack, m = at(x, z, 0.2);
    B.at(m);
    col([0.82, 0.82, 0.8]);
    for (const s of [-1, 1]) { B.tube([V(-0.8, 0, s * 0.35), V(-0.8, 1.15, 0), V(-0.8, 0, -s * 0.35)].slice(0, 2), 0.012, 4); B.tube([V(0.8, 0, s * 0.35), V(0.8, 1.15, 0)], 0.012, 4); }
    for (const s of [-0.22, 0, 0.22]) B.tube([V(-0.8, 1.0 + (s ? -0.1 : 0.15), s), V(0.8, 1.0 + (s ? -0.1 : 0.15), s)], 0.008, 3);
    const cloth = [[0.92, 0.92, 0.9], [0.35, 0.42, 0.6], [0.9, 0.7, 0.75], [0.6, 0.75, 0.6]];
    for (let i = 0; i < 6; i++) {
      const s = [-0.22, 0.22][i % 2], u = -0.7 + i * 0.26, w = 0.2 + rnd() * 0.1, h = 0.35 + rnd() * 0.3, c = cloth[i % cloth.length];
      col(c); const y = 0.9; B.quad(V(u, y - h, s), V(u + w, y - h, s), V(u + w, y, s), V(u, y, s)); B.quad(V(u + w, y - h, s), V(u, y - h, s), V(u, y, s), V(u + w, y, s));
    }
    reset();
  }
  // sandbags facing the bridge (north)
  { const [x, z] = R.sandbags.at, s = sandbags(B, at(x, z, 0), R.sandbags.len, 5, rnd); reset(); S.box(bx + x - s[0] / 2, Y, bz + z - s[1] / 2, bx + x + s[0] / 2, Y + s[2], bz + z + s[1] / 2); }
  // the satellite dish on the parapet, vent pipes
  {
    const [x, z] = R.dish, top = 0.06 + parapet + 0.12, m = place(bx + x, top, bz + z, 0.6);
    B.at(m); col([0.6, 0.6, 0.6]).box(-0.03, 0, -0.03, 0.03, 0.45, 0.03);
    const dish = new THREE.Matrix4().makeRotationX(-0.6).setPosition(0, 0.5, 0.05);
    B.at(m.clone().multiply(dish)); col([0.88, 0.88, 0.86]); B.cyl(0, 0, 0.38, 0, 0.05, 14);
    col([0.3, 0.3, 0.3]).box(-0.015, 0.05, -0.015, 0.015, 0.4, 0.015);
    reset();
    for (const [vx, vz] of R.vents) { col([0.62, 0.62, 0.6]); B.cyl(bx + vx, bz + vz, 0.07, Y, Y + 0.7, 8); B.cyl(bx + vx, bz + vz, 0.11, Y + 0.7, Y + 0.76, 8); }
  }
  const group = new THREE.Group(); group.name = 'town_wing_roof';
  const seen = new THREE.Mesh(B.geometry(), M.plain); seen.name = 'town_wing_roof_seen';
  seen.userData.ghost = true; seen.userData.kit = true; seen.castShadow = seen.receiveShadow = true;
  const solid = new THREE.Mesh(S.geometry(), M.hidden); solid.visible = false; solid.name = 'town_wing_roof_solid';
  group.add(seen, solid);
  return { group, outline: [seen] };
}
