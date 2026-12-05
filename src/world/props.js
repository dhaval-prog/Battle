// What stands along the road and round the edge of the map (models packed by tools/pack-props.mjs):
//  - Electric poles down the right-hand side of the forest's dirt road (going north, from the blue house to
//    the red one), each turned square to the line, with two sagging wires from pole to pole.
//  - A steel guard rail all along the border (layout.js), its face to the play area: the end of the map.
//  - Puddled ground (wet earth and puddles) in a band round the forest where its ground meets the pine trees.
import * as THREE from 'three';
import { loadTexture } from '../textures.js';
import { FOREST, HOUSES, ROAD, BORDER, houseRect, insideBorder, borderDistance } from './layout.js';

// --- Electric poles ------------------------------------------------------------------------------------------
const POLE_GAP = 22.5, POLE_SIDE = 4.2; // metres apart along the road, and out from its middle
const WIRE = { x: 0.42, y: 7.47, sag: 0.32, r: 0.011 }; // where the wires hang from (pole space), how much they sag

// Points along the road (world [x, z]) every `gap` metres from `from` to `to` metres along it, with the way it runs.
function alongRoad(gap, from, to) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < ROAD.length; i++) { const l = Math.hypot(ROAD[i][0] - ROAD[i - 1][0], ROAD[i][1] - ROAD[i - 1][1]); seg.push(l); total += l; }
  to = Math.min(to, total);
  const n = Math.max(1, Math.round((to - from) / gap)), out = [];
  for (let k = 0; k <= n; k++) {
    let s = from + ((to - from) * k) / n, i = 0;
    while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
    const [ax, az] = ROAD[i], [bx, bz] = ROAD[i + 1], t = s / seg[i];
    // The way it runs: smoothed over a few metres either side.
    const dir = new THREE.Vector2(bx - ax, bz - az).normalize();
    out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, dir });
  }
  return out;
}

// model: electric-pole.glb's scene. groundAt(x, z): the ground's height there.
export function placePoles(model, scene, solids, groundAt) {
  const pts = alongRoad(POLE_GAP, 3, 1e9);
  // Smooth the way it runs at each pole (half way between the ways in and out), then step out to its right.
  // Clear of the forest's trunks? (Nothing solid within about a metre at chest height.)
  const probe = new THREE.Vector3();
  const clear = (x, z) => [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([dx, dz]) => {
    probe.set(x + dx, groundAt(x + dx, z + dz), z + dz);
    const ox = probe.x, oz = probe.z;
    solids.push(probe);
    return Math.hypot(probe.x - ox, probe.z - oz) < 1e-3;
  });
  const poles = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const d = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize();
    const right = new THREE.Vector2(-d.y, d.x); // facing d (x, z), right is (-dz, dx)
    // Slide along the road (and a little further out) until it's clear of the trees.
    let x = p.x + right.x * POLE_SIDE, z = p.z + right.y * POLE_SIDE;
    search: for (const side of [POLE_SIDE, POLE_SIDE + 1.2, POLE_SIDE - 0.6]) for (const s of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]) {
      const cx = p.x + right.x * side + d.x * s, cz = p.z + right.y * side + d.y * s;
      if (clear(cx, cz)) { x = cx; z = cz; break search; }
    }
    return { x, z, y: groundAt(x, z), yaw: Math.atan2(d.x, d.y) }; // the pole's own z along the line
  });
  const mesh = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isMesh) mesh.push(o); });
  const group = new THREE.Group();
  group.name = 'electric poles';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  for (const o of mesh) {
    const im = new THREE.InstancedMesh(o.geometry, o.material, poles.length);
    poles.forEach((p, i) => im.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.yaw), one).multiply(o.matrixWorld))); // (the model's own scale: its positions are stored compressed)
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.ghost = true; // the posts below are what's solid
    group.add(im);
  }
  // Wires: a catenary-like sag between the same insulator on each pair of poles.
  const wires = [], W = (p, side) => new THREE.Vector3(side * WIRE.x, WIRE.y, 0).applyAxisAngle(UP, p.yaw).add(new THREE.Vector3(p.x, p.y, p.z));
  for (let i = 1; i < poles.length; i++) for (const side of [-1, 1]) {
    const a = W(poles[i - 1], side), b = W(poles[i], side), pts3 = [];
    for (let k = 0; k <= 16; k++) { const t = k / 16; pts3.push(a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - WIRE.sag * 4 * t * (1 - t) * (a.distanceTo(b) / POLE_GAP))); }
    wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 16, WIRE.r, 4, false));
  }
  if (wires.length) {
    const g = mergeGeometries(wires);
    const w = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6, metalness: 0.3 }));
    w.castShadow = true;
    w.userData.ghost = true;
    w.name = 'power lines';
    group.add(w);
  }
  scene.add(group);
  // Solid: the wooden pole itself (shots and you stop at it).
  const post = new THREE.CylinderGeometry(0.13, 0.16, 7.8, 8, 1, true).translate(0, 3.9, 0); // open (no top to land on)
  const posts = new THREE.Group();
  for (const p of poles) { const m = new THREE.Mesh(post); m.position.set(p.x, p.y, p.z); m.visible = false; posts.add(m); }
  posts.updateMatrixWorld(true);
  solids.add(posts);
  return poles;
}

// --- Guard rail ----------------------------------------------------------------------------------------------
const RAIL = { scale: 0.6, len: 10, sink: 0.41, inset: 0.45 }; // the model: a 10 m rail, its posts' feet at 0.41

// Points round the border, `step` metres apart (straight lines between, so corners are cut a little).
function chords(loop, step) {
  const out = [loop[0]];
  let [px, pz] = loop[0], i = 1;
  const N = loop.length;
  while (i <= N) {
    const [qx, qz] = loop[i % N];
    const d = Math.hypot(qx - px, qz - pz);
    if (d >= step) {
      // Where the circle of radius `step` round p crosses this edge.
      const [ax, az] = loop[(i - 1) % N], dx = qx - ax, dz = qz - az, fx = ax - px, fz = az - pz;
      const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - step * step;
      const t = (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A);
      px = ax + dx * t; pz = az + dz * t;
      out.push([px, pz]);
    } else i++;
  }
  // Close the loop: the last piece is shorter (it's scaled to fit).
  if (Math.hypot(out[out.length - 1][0] - loop[0][0], out[out.length - 1][1] - loop[0][1]) < step * 0.35) out.pop();
  out.push(loop[0]);
  return out;
}

// model: guardrail.glb's scene. groundAt(x, z): the ground's height there.
export function placeGuardrail(model, scene, solids, groundAt) {
  const L = RAIL.len * RAIL.scale;
  const pts = chords(BORDER, L);
  const mesh = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isMesh) mesh.push(o); });
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    // Inwards: whichever side of the line is inside the border.
    let nx = -dz, nz = dx;
    if (!insideBorder(mx + nx * 1.5, mz + nz * 1.5)) { nx = -nx; nz = -nz; }
    const x = mx + nx * RAIL.inset, z = mz + nz * RAIL.inset;
    segs.push({ x, z, y: Math.min(groundAt(x, z), 0.6), len, dx, dz, nx, nz });
  }
  const group = new THREE.Group();
  group.name = 'guard rail';
  const M = new THREE.Matrix4(), B = new THREE.Matrix4();
  for (const o of mesh) {
    const im = new THREE.InstancedMesh(o.geometry, o.material, segs.length);
    segs.forEach((s, i) => {
      // The model's rail runs along its z, its face on its -x side: z along the line, -x inwards.
      B.makeBasis(new THREE.Vector3(-s.nx, 0, -s.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(s.dx, 0, s.dz));
      B.scale(new THREE.Vector3(RAIL.scale, RAIL.scale, (RAIL.scale * s.len) / L * 1.01));
      B.setPosition(s.x, s.y - RAIL.sink * RAIL.scale, s.z);
      im.setMatrixAt(i, M.multiplyMatrices(B, o.matrixWorld));
    });
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    im.name = 'guard rail';
    group.add(im);
  }
  scene.add(group);
  // Solid (stops you and your shots), but you can see over it: a thin wall along each rail, 0.9 m high.
  const pos = [];
  for (const s of segs) {
    const h = s.len / 2, ax = s.x - s.dx * h, az = s.z - s.dz * h, bx = s.x + s.dx * h, bz = s.z + s.dz * h, y0 = s.y - 0.5, y1 = s.y + 0.9;
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  wall.visible = false;
  wall.name = 'guard rail wall';
  solids.add(wall);
  return segs.length;
}

// --- Puddled ground ------------------------------------------------------------------------------------------
const PUDDLE = { tile: 6, out: 9, in: 5, cell: 0.8 }; // texture's real size (m), how far past the forest's edge, grid size

function noise2(x, z) {
  return Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) * 0.5 + Math.sin(z * 0.27 + x * 0.11 + 1.7) * 0.35 + Math.sin(x * 0.83 - z * 0.71) * 0.15;
}

// ground(x, z): the ground's height there (the band follows it over the forest's edge).
// How wet the ground is at (x, z), 0..1 (the puddled ground): a band from the forest's edge outwards, its
// outer edge ragged; dry at the houses and past the border. (Also keeps the grass out of the mud.)
const _houses = HOUSES.map((h) => houseRect(h, 1.5));
export function wetness(x, z) {
  const fx0 = FOREST.x - FOREST.hx, fx1 = FOREST.x + FOREST.hx, fz0 = FOREST.z - FOREST.hz, fz1 = FOREST.z + FOREST.hz;
  const dx = Math.max(fx0 - x, 0, x - fx1), dz = Math.max(fz0 - z, 0, z - fz1), d = Math.hypot(dx, dz);
  const inside = x > fx0 && x < fx1 && z > fz0 && z < fz1 ? -Math.min(x - fx0, fx1 - x, z - fz0, fz1 - z) : d;
  const reach = PUDDLE.out + noise2(x, z) * 3.5;
  let a = THREE.MathUtils.smoothstep(inside, -PUDDLE.in, -PUDDLE.in + 2.5) * (1 - THREE.MathUtils.smoothstep(inside, reach - 3, reach));
  a *= 0.35 + 0.65 * THREE.MathUtils.smoothstep(noise2(x * 1.9 + 40, z * 1.9 - 13), -0.45, 0.25); // patchy
  for (const r of _houses) {
    const e = Math.max(r.x0 - x, 0, x - r.x1, r.z0 - z, 0, z - r.z1);
    a *= THREE.MathUtils.smoothstep(e, 0, 2.5);
  }
  if (!insideBorder(x, z)) return 0;
  return a * THREE.MathUtils.smoothstep(borderDistance(x, z), 0.3, 1.8);
}

export function layPuddles(scene, ground, { lite = false, renderer } = {}) {
  const fx0 = FOREST.x - FOREST.hx, fx1 = FOREST.x + FOREST.hx, fz0 = FOREST.z - FOREST.hz, fz1 = FOREST.z + FOREST.hz;
  const wet = wetness;
  // A grid over the band, only the cells that are wet somewhere.
  const C = PUDDLE.cell, X0 = fx0 - PUDDLE.out - 5, X1 = fx1 + PUDDLE.out + 5, Z0 = fz0 - PUDDLE.out - 5, Z1 = fz1 + PUDDLE.out + 5;
  const NX = Math.ceil((X1 - X0) / C), NZ = Math.ceil((Z1 - Z0) / C);
  const A = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + i * C, z = Z0 + j * C;
    // Skip the forest's middle quickly.
    A[j * (NX + 1) + i] = x > fx0 + PUDDLE.in && x < fx1 - PUDDLE.in && z > fz0 + PUDDLE.in && z < fz1 - PUDDLE.in ? 0 : wet(x, z);
  }
  const pos = [], col = [], uv = [], idx = [], map = new Map();
  const vert = (i, j) => {
    const k = j * (NX + 1) + i;
    if (map.has(k)) return map.get(k);
    const x = X0 + i * C, z = Z0 + j * C;
    pos.push(x, Math.max(0, ground(x, z)) + 0.04, z); uv.push(x / PUDDLE.tile, -z / PUDDLE.tile); col.push(1, 1, 1, A[k]);
    map.set(k, pos.length / 3 - 1);
    return pos.length / 3 - 1;
  };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = A[j * (NX + 1) + i], b = A[j * (NX + 1) + i + 1], c = A[(j + 1) * (NX + 1) + i], d = A[(j + 1) * (NX + 1) + i + 1];
    if (a + b + c + d < 0.004) continue;
    const v0 = vert(i, j), v1 = vert(i + 1, j), v2 = vert(i, j + 1), v3 = vert(i + 1, j + 1);
    idx.push(v0, v2, v1, v1, v2, v3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const aniso = renderer ? Math.min(lite ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const tex = (f, srgb) => { const t = loadTexture('/textures/ground/' + f.replace(/\.jpg$/, '.ktx2'), renderer); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const mat = new THREE.MeshStandardMaterial({
    map: tex('puddle_color.jpg', true), roughnessMap: tex('puddle_rough.jpg'), roughness: 1, metalness: 0,
    normalMap: lite ? null : tex('puddle_normal.jpg'), aoMap: lite ? null : tex('puddle_ao.jpg'),
    color: 0xa89f92, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    envMapIntensity: 0.0,
  });
  // Stylized: the colour map only sets where the water is; mud and water are flat colours.
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      // Cartoon mud: flat warm brown, and the water in it a flat dark blue-green (no sky glare).
      // Crisp edges, like a painted shape.
      // Water only in the wettest middle of the band; mud round it.
      float wetK = smoothstep(0.55, 0.62, 1.0 - smoothstep(0.15, 0.6, roughnessFactor)) * smoothstep(0.8, 0.86, vColor.a);
      diffuseColor.rgb = mix(vec3(0.055, 0.032, 0.013), vec3(0.01, 0.035, 0.045), wetK);
      diffuseColor.a = smoothstep(0.4, 0.5, diffuseColor.a);
      roughnessFactor = 1.0;`);
  };
  mat.customProgramCacheKey = () => 'puddles';
  const m = new THREE.Mesh(g, mat);
  m.name = 'puddled ground';
  m.receiveShadow = true;
  m.renderOrder = -1;
  m.userData.ghost = true;
  scene.add(m);
  return m;
}

// Several geometries (same attributes) into one.
function mergeGeometries(list) {
  const out = new THREE.BufferGeometry(), names = Object.keys(list[0].attributes);
  for (const n of names) {
    const size = list[0].attributes[n].itemSize, arr = [];
    for (const g of list) arr.push(...g.attributes[n].array);
    out.setAttribute(n, new THREE.Float32BufferAttribute(arr, size));
  }
  const idx = [];
  let base = 0;
  for (const g of list) { for (const i of g.index.array) idx.push(i + base); base += g.attributes.position.count; }
  out.setIndex(idx);
  return out;
}
