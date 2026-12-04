// What lies on the forest floor, and what it is underfoot.
//  - Reads the forest's mask (tools/pack-forest.mjs): how far a point is from the middle of the road, how much
//    shade the trees give it.
//  - Scatters small things over the ground: stones (more on the road's verges and banks), pebbles along the
//    road, and sticks, pine cones and mounds of needles under the trees. Each kind is one instanced mesh.
//  - surface(x, z): sand on the road, needles under the trees, grass at the edges (for footsteps and dust).
import * as THREE from 'three';
import { chunkInstances } from './chunks.js';

const FAR = { pebbles: 40, 'pine cones': 45, sticks: 60, 'needle mounds': 70, stones: 90 }; // m
import { loadTexture } from '../textures.js';

const DIR = '/textures/ground/';

// A small seeded random, so every load scatters the same way.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 >>> 0) / 4294967296);
}

// A rough stone: a lumpy, flattened ball.
function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const P = g.attributes.position, v = new THREE.Vector3(), r = rng(7);
  const bumps = new Map();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const k = v.toArray().map((x) => x.toFixed(3)).join();
    if (!bumps.has(k)) bumps.set(k, 0.78 + r() * 0.42); // same corner, same bump (no cracks)
    v.multiplyScalar(bumps.get(k));
    P.setXYZ(i, v.x, v.y * 0.62, v.z);
  }
  g.computeVertexNormals();
  return g;
}
// A pine cone: an egg turned on a lathe, lying on its side.
function coneGeometry() {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(Math.sin(Math.PI * t) ** 0.8 * (0.9 - 0.3 * t) + 0.001, t * 2.6 - 1.3)); }
  const g = new THREE.LatheGeometry(pts, 7);
  g.rotateZ(Math.PI / 2);
  return g;
}

export class ForestFloor {
  // (x, z): where the forest's middle is in the world.
  constructor(x, z) {
    this.x = x; this.z = z;
    this.ready = this._load();
  }

  async _load() {
    this.fit = await (await fetch(DIR + 'forest-splat.json')).json();
    const img = new Image();
    img.src = DIR + 'forest-splat.png';
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    this.n = img.width;
    this.px = g.getImageData(0, 0, img.width, img.height).data;
    this.half = [this.fit.size[0] / 2, this.fit.size[1] / 2];
  }

  // Inside the forest?, metres from the middle of the road, shade (0-1+), metres from the forest's border.
  sample(x, z, out = {}) {
    const lx = x - this.x, lz = z - this.z;
    out.edge = this.half ? Math.min(this.half[0] - Math.abs(lx), this.half[1] - Math.abs(lz)) : -1;
    out.inside = out.edge > 0;
    out.road = Infinity; out.shade = 0;
    if (!out.inside || !this.px) return out;
    const { u, v } = this.fit;
    const U = u[0] * lx + u[1] * lz + u[2], V = v[0] * lx + v[1] * lz + v[2];
    const i = Math.min(this.n - 1, Math.max(0, Math.floor(U * this.n))), j = Math.min(this.n - 1, Math.max(0, Math.floor(V * this.n)));
    const o = (j * this.n + i) * 4;
    out.road = this.px[o] / 255 * this.fit.road;
    out.shade = this.px[o + 1] / 255 / 0.8;
    return out;
  }

  // What's underfoot at (x, z): 'sand' (the road), 'needles' (under the trees) or 'grass' (its edges), or null outside.
  surface(x, z) {
    const s = this.sample(x, z, this._s ??= {});
    if (!s.inside) return null;
    if (s.road < 2.3 && s.edge > 1.5) return 'sand';
    // The worn paths out to the towers (cover.js) are sand too.
    for (const l of this.paths ?? []) for (let k = 0; k < l.length; k += 2) if (Math.abs(l[k][0] - x) < 1 && Math.abs(l[k][1] - z) < 1) return 'sand';
    if (s.edge < 5) return 'grass';
    return 'needles';
  }

  // Scatter the small things; ground(x, z) gives the height of the ground there.
  // avoid(x, z): true where nothing should lie (round the towers).
  scatter(scene, ground, { lite = false, density, avoid = null } = {}) {
    const tex = (f) => { const t = loadTexture(DIR + f.replace(/\.jpg$/, '.ktx2')); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    const stony = tex('stony-512.jpg'), needles = tex('needles-512.jpg');
    const k = density ?? (lite ? 0.35 : 1); // how many of each (Low 35%, Medium 60%)
    const kinds = [
      // name, geometry, material, how many, where (accept chance), size [min, max], scale (x, y, z), sink, shadows
      { name: 'stones', geo: stoneGeometry(), mat: new THREE.MeshStandardMaterial({ map: stony, color: 0xb8b0a2, roughness: 0.95 }), n: 650,
        where: (s) => (s.road < 1.6 ? 0.03 : s.road < 3.4 ? 0.9 : 0.25), size: [0.06, 0.34], scale: [1, 1, 1], sink: 0.5, shadow: true },
      { name: 'pebbles', geo: stoneGeometry(), mat: new THREE.MeshStandardMaterial({ map: stony, color: 0xcfc4b0, roughness: 0.9 }), n: 1500,
        where: (s) => (s.road < 3 ? 1 : 0.04), size: [0.018, 0.055], scale: [1, 1, 1], sink: 0.35 },
      { name: 'sticks', geo: new THREE.CylinderGeometry(0.5, 0.6, 1, 5).rotateZ(Math.PI / 2), mat: new THREE.MeshStandardMaterial({ color: 0x4f3d2c, roughness: 0.95 }), n: 650,
        where: (s) => (s.road < 2.6 ? 0.05 : 0.15 + Math.min(1, s.shade) * 0.85), size: [0.3, 1.2], scale: [1, 0.028, 0.028], sink: 0, tilt: 0.12 },
      { name: 'pine cones', geo: coneGeometry(), mat: new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.9 }), n: 1100,
        where: (s) => (s.road < 2.4 ? 0.02 : Math.min(1, s.shade * 1.2)), size: [0.035, 0.05], scale: [1, 1, 1], sink: 0.1 },
      { name: 'needle mounds', geo: new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat: new THREE.MeshStandardMaterial({ map: needles, color: 0x6f5c48, roughness: 1 }), n: 380,
        where: (s) => (s.road < 2.8 ? 0 : Math.min(1, s.shade * 1.1)), size: [0.2, 0.45], scale: [1, 0.09, 0.8], sink: 0.55 },
    ];
    const r = rng(1234), s = {}, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    this.meshes = [];
    for (const kd of kinds) {
      const want = Math.round(kd.n * k);
      const im = new THREE.InstancedMesh(kd.geo, kd.mat, want);
      im.name = kd.name;
      let placed = 0;
      for (let tries = 0; placed < want && tries < want * 30; tries++) {
        const x = this.x + (r() * 2 - 1) * (this.half[0] - 1), z = this.z + (r() * 2 - 1) * (this.half[1] - 1);
        this.sample(x, z, s);
        if (s.edge < 2 || r() > kd.where(s) || avoid?.(x, z)) continue;
        const size = kd.size[0] + (kd.size[1] - kd.size[0]) * r() ** 2;
        sc.set(kd.scale[0], kd.scale[1], kd.scale[2]).multiplyScalar(size);
        if (kd.name === 'sticks') sc.y = sc.z = size * 0.028 + 0.006;
        const y = ground(x, z);
        p.set(x, y - sc.y * kd.sink + (kd.name === 'sticks' ? sc.y * 0.5 : 0), z);
        q.setFromEuler(e.set((r() - 0.5) * (kd.tilt ?? 0.3), r() * Math.PI * 2, (r() - 0.5) * (kd.tilt ?? 0.3)));
        im.setMatrixAt(placed, m.compose(p, q, sc));
        im.setColorAt(placed, col.setScalar(0.75 + r() * 0.4));
        placed++;
      }
      im.count = placed;
      im.castShadow = !!kd.shadow;
      im.receiveShadow = true;
      scene.add(im);
      // In squares, so only those in view are drawn; the small things not beyond where they'd show.
      this.meshes.push(...chunkInstances(im, { cell: 24, hideBeyond: FAR[kd.name] ?? Infinity }));
    }
    return this.meshes;
  }
}
