// Grass over the ground: patches of the "grass blade models" grass, each drawn as three crossed cards with a
// picture of it (public/textures/grass-card.png, tools/pack-grass-card.mjs), so there can be many of them.
//  - Everywhere inside the border except the brown ground: not on the forest's sand road (or its verges),
//    its steep stony banks, nor in the mud and puddles round the forest; thinner on the needles under the
//    forest's trees (chance); not in or right round the houses, not on the towers' pads.
//  - Each patch stands a little lower on a slope (towards the lowest ground under it), so its foot doesn't show.
//  - The ground is split into square cells, one instanced mesh each, so the camera only draws the cells in
//    view; cells further than `reach` are hidden (update(camera) each frame).
//  - The cards' normals point up, so they are lit like the ground they grow from.
import * as THREE from 'three';
import { HOUSES, houseRect, insideBorder, borderDistance, BORDER } from './layout.js';
import { wetness } from './props.js';

const CELL = 16;        // metres
const CARD = [1.0, 0.5]; // a patch's card, metres wide and tall (the grass fills 81% of its height: about 0.4 m)
const SINK = 0.07;          // metres the card's foot goes into the ground (no hard line where it meets a slope)

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// Three upright cards round the vertical axis, 60 degrees apart; foot at y 0.
function cardGeometry() {
  const [w, h] = CARD, pos = [], uv = [], nor = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, h, s, -c, h, -s);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) nor.push(0, 1, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class Grass {
  // ground(x, z): the ground's height; surface(x, z): what the forest floor is there ('sand' on the road) or
  // null outside the forest; avoid(x, z): true where none may grow (the towers' pads).
  // density: patches per square metre; reach: metres out to which cells are drawn.
  // chance(x, z): how likely a patch is there, 0..1 (thinner under the trees).
  constructor(scene, { ground, surface = () => null, chance = () => 1, avoid = () => false, lite = false, density = 1.8, reach = 60 }) {
    this.reach = reach;
    const tex = new THREE.TextureLoader().load(lite ? '/textures/grass-card-lite.png' : '/textures/grass-card.png');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
    const geo = cardGeometry();
    const houses = HOUSES.map((h) => houseRect(h, 1.2));
    const ok = (x, z) => insideBorder(x, z) && borderDistance(x, z) > 0.6
      && !houses.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)
      && surface(x, z) !== 'sand' && wetness(x, z) < 0.18 && !avoid(x, z);
    // The border's box, in cells.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of BORDER) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const r = rng(4242), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    this.group = new THREE.Group();
    this.group.name = 'grass';
    this.cells = [];
    const per = Math.round(CELL * CELL * density);
    let total = 0;
    for (let cz = Math.floor(z0 / CELL); cz * CELL < z1; cz++) for (let cx = Math.floor(x0 / CELL); cx * CELL < x1; cx++) {
      const at = [];
      for (let i = 0; i < per; i++) {
        const x = (cx + r()) * CELL, z = (cz + r()) * CELL, turn = r(), size = 0.7 + r() * 0.55, tint = r(), keep = r();
        if (!ok(x, z) || keep > chance(x, z)) continue;
        // The ground under its card: lowest point, and how steep (no grass on the stony banks).
        const d = CARD[0] * size * 0.4, y = ground(x, z), ys = [ground(x + d, z), ground(x - d, z), ground(x, z + d), ground(x, z - d)];
        const lo = Math.min(y, ...ys), hi = Math.max(y, ...ys);
        if ((hi - lo) / (2 * d) > 0.8) continue;
        at.push([x, Math.max(lo, y - 0.06), z, turn, size, tint]);
      }
      if (!at.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, at.length);
      at.forEach(([x, y, z, turn, size, tint], i) => {
        im.setMatrixAt(i, M.compose(P.set(x, y - SINK * size, z), Q.setFromAxisAngle(UP, turn * Math.PI * 2), S.set(size, size * (0.85 + tint * 0.3), size)));
        im.setColorAt(i, col.setRGB(1.0 + tint * 0.25, 0.92 + tint * 0.18, 0.62 + tint * 0.12)); // a little warmer than the picture, to sit with the ground
      });
      im.computeBoundingSphere();
      im.receiveShadow = true;
      im.userData.ghost = true;
      im.name = 'grass cell';
      this.group.add(im);
      this.cells.push({ im, x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL });
      total += at.length;
    }
    this.count = total;
    scene.add(this.group);
  }

  // Shows only the cells within reach of the camera.
  update(camera) {
    const p = camera.position, R = this.reach + CELL * 0.71;
    for (const c of this.cells) c.im.visible = Math.hypot(c.x - p.x, c.z - p.z) < R;
  }
}
