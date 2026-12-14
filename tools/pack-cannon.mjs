// Packs the energy cannon (the laser machine gun's model) for the game:
//   node tools/pack-cannon.mjs <energy-cannon.glb>   ->  public/models/energy-cannon.glb
// The source: 216 parts (tank, bands and rivets, barrel, coils and cage, glowing muzzle, glass dome with a red
// crystal, canisters, straps, a rear frame with its grip, a carry handle on top, three feet), its barrel along
// +X, top +Y, standing on its feet at y 0, about 1.09 m long. Here:
//  - the parts are joined by material (216 draws -> one per material), and each joined mesh named after it;
//    the glowing ones are named glow-* (left out of the cartoon look, and lit up when it fires: world/laserGun.js);
//  - it goes under a node "laser" in the game's held frame (player/character.js, tools/pack-guns.mjs): the
//    right hand's grip (the carry handle on top) at the origin, the barrel along +Z, the top +Y, its right side -X,
//    scaled to SIZE m long; empty nodes mark the muzzle, the left hand's hold (on the lamp's bracket) and the eye;
//  - the three radiation stickers are put where they show (in the source they sit under the side canisters and
//    under the dome's neck): rebuilt as curved patches on the tank, on each side above the vent and up on the
//    left of the front, under the lamp;
//  - the paint texture is kept at full size (its scratches, chips and rust streaks), the rest compressed (meshopt; the game's loader decodes it).
// Needs: npm i --no-save meshoptimizer (and @gltf-transform/*, Python 3 with Pillow).
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { join, flatten, weld, dedup, prune, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-cannon.mjs <energy-cannon.glb>');
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const SIZE = 1.0; // m long
// Points on the source (its own metres, barrel +X): the right hand's grip, and the marks.
const GRIP = [-0.232, 0.545, 0.093]; // the middle of the wrapped carry handle on top (it hangs below the hand, carried low)
const MARKS = {
  muzzle: [0.56, 0.24, 0], // the mouth of the muzzle ring
  gripL: [0.02, 0.545, -0.005], // the left hand on the red lamp's angled bracket (the second handle on top)
  eye: [-0.56, 1.2, 0.148], // over the right shoulder (the gun hangs at the hips): above and behind the carry handle
};
const GLOW = { red_glow: 'glow-red', blue_glow: 'glow-blue', heated_iron: 'glow-heat', dome_glass: 'glow-dome', radiation_decal: 'glow-decal' }; // (decal and glass: no outline either)

const PY = `import sys, io
from PIL import Image
size = int(sys.argv[1])
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.thumbnail((size, size), Image.LANCZOS)
out = io.BytesIO(); im.save(out, 'JPEG', quality=88)
sys.stdout.buffer.write(out.getvalue())`;
const toJpeg = (buf, size) => {
  const r = spawnSync('python3', ['-I', '-c', PY, String(size)], { input: Buffer.from(buf), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(r.stdout);
};

const doc = await io.read(src);
const root = doc.getRoot();
const scene = root.listScenes()[0];

// ---- the stickers -----------------------------------------------------------------------------------------
// The tank is round about the line y AXIS_Y, z 0 (along x): its radius along x, from its own points.
const AXIS_Y = 0.24;
const worldPoints = (node) => {
  const m = node.getWorldMatrix(), pos = node.getMesh().listPrimitives()[0].getAttribute('POSITION'), out = [], v = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, v);
    out.push([m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]);
  }
  return out;
};
const byName = (n) => root.listNodes().find((x) => x.getName() === n);
const prof = new Map(); // x bin (5 mm) -> radius
for (const n of ['tank_body', 'tank_front', 'tank_rear_cap']) for (const [x, y, z] of worldPoints(byName(n))) {
  const b = Math.round(x / 0.005), r = Math.hypot(y - AXIS_Y, z);
  prof.set(b, Math.max(prof.get(b) ?? 0, r));
}
const ring = [...prof].sort((a, b) => a[0] - b[0]).map(([b, r]) => [b * 0.005, r]);
const radius = (x) => { // (between the nearest rings)
  const i = ring.findIndex(([rx]) => rx >= x);
  if (i <= 0) return ring[Math.max(i, 0)][1];
  const [x0, r0] = ring[i - 1], [x1, r1] = ring[i];
  return r0 + (r1 - r0) * (x - x0) / (x1 - x0);
};
// A sticker: size m square, centred at x on the direction `ang` round the axis (0: +z, the right side; pi/2: up;
// pi: -z), u along the barrel (flip: the other way, so the left side's reads the right way round), v down.
const STICKERS = {
  radiation_decal_R: { x: -0.145, ang: 0.36, size: 0.08, flip: false },
  radiation_decal_L: { x: -0.145, ang: Math.PI - 0.36, size: 0.08, flip: true },
  radiation_decal_top: { x: 0.075, ang: Math.PI / 2 + 0.55, size: 0.085, flip: true }, // (up on the left of the front, clear of the lamp)
};
for (const [name, d] of Object.entries(STICKERS)) {
  const node = byName(name), prim = node.getMesh().listPrimitives()[0], N = 10;
  const P = [], Nn = [], UV = [], I = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const s = i / N - 0.5, t = j / N - 0.5; // s across (image right), t down
    let x, a;
    if (d.top) { x = d.x - t * d.size; a = d.ang - s * d.size / radius(d.x); } // (seen from behind: up is forward, right is +z)
    else { x = d.x + (d.flip ? -s : s) * d.size; a = d.ang + (d.flip ? 1 : -1) * t * d.size / radius(d.x); }
    const r = radius(x) + 0.0025, ny = Math.sin(a), nz = Math.cos(a);
    P.push(x, AXIS_Y + r * ny, r * nz); Nn.push(0, ny, nz); UV.push(i / N, j / N);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * (N + 1) + i, w = q + 1, e = q + N + 1, f = e + 1;
    // (facing out)
    if (d.top || d.flip) I.push(q, e, w, w, e, f); else I.push(q, w, e, w, f, e);
  }
  const buf = root.listBuffers()[0];
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf));
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(Nn)).setBuffer(buf));
  prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(UV)).setBuffer(buf));
  for (const s of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) prim.setAttribute(s, null);
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(I)).setBuffer(buf));
  // (in the source's own frame: straight under the scene)
  for (const p of node.listParents()) if (p.propertyType === 'Node') p.removeChild(node);
  node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  scene.addChild(node);
  prim.getMaterial().setDoubleSided(true); // (either way round)
}
await doc.transform(flatten(), join({ keepNamed: false }), weld(), dedup(), prune());
// Name each mesh after its material.
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const mat = mesh.listPrimitives()[0].getMaterial()?.getName() ?? 'part';
  const name = GLOW[mat] ?? mat;
  node.setName(name); mesh.setName(name);
}
// The held frame: (x, y, z) -> (-z, y, x) (a quarter turn about Y: +X onto +Z), from the grip, scaled.
const k = SIZE / 1.091;
const tf = ([x, y, z]) => [-(z - GRIP[2]) * k, (y - GRIP[1]) * k, (x - GRIP[0]) * k];
const top = doc.createNode('laser');
const body = doc.createNode('laser-model').setRotation([0, -Math.SQRT1_2, 0, Math.SQRT1_2]).setScale([k, k, k]).setTranslation(tf([0, 0, 0]));
for (const n of scene.listChildren()) { scene.removeChild(n); body.addChild(n); }
top.addChild(body);
for (const [name, p] of Object.entries(MARKS)) top.addChild(doc.createNode(name).setTranslation(tf(p)));
scene.addChild(top);
// The paint: a JPEG at full size (the decal keeps its PNG: it needs its see-through parts).
for (const m of root.listMaterials()) {
  const t = m.getBaseColorTexture();
  if (t && m.getName() === 'yellow_paint') t.setImage(toJpeg(t.getImage(), 1024)).setMimeType('image/jpeg');
}
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write('public/models/energy-cannon.glb', doc);
const tris = root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
console.log(`energy-cannon.glb: ${root.listMeshes().length} meshes (${root.listMeshes().map((m) => m.getName()).join(', ')}), ${tris} triangles; ` +
  Object.entries(MARKS).map(([n, p]) => `${n} ${tf(p).map((v) => v.toFixed(3)).join(' ')}`).join('; '));
