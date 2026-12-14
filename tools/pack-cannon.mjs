// Packs the energy cannon (the laser machine gun's model) for the game:
//   node tools/pack-cannon.mjs <energy-cannon.glb>   ->  public/models/energy-cannon.glb
// The source: 216 parts (tank, bands and rivets, barrel, coils and cage, glowing muzzle, glass dome with a red
// crystal, canisters, straps, a rear frame with its grip, a carry handle on top, three feet), its barrel along
// +X, top +Y, standing on its feet at y 0, about 1.09 m long. Here:
//  - the parts are joined by material (216 draws -> one per material), and each joined mesh named after it;
//    the glowing ones are named glow-* (left out of the cartoon look, and lit up when it fires: world/laserGun.js);
//  - it goes under a node "laser" in the game's held frame (player/character.js, tools/pack-guns.mjs): the
//    right hand's grip (the rear grip) at the origin, the barrel along +Z, the top +Y, its right side -X,
//    scaled to SIZE m long; empty nodes mark the muzzle, the left hand's hold (under the tank) and the eye;
//  - the paint texture is resized, the rest compressed (meshopt; the game's loader decodes it).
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
const GRIP = [-0.487, 0.215, 0]; // the rear grip, at the back of the frame
const MARKS = {
  muzzle: [0.56, 0.24, 0], // the mouth of the muzzle ring
  gripL: [-0.03, 0.0, -0.04], // the left hand under the front of the tank (a forward grip)
  eye: [-0.62, 0.74, 0], // behind and above the handle, looking along the barrel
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
// The paint: a 512 px JPEG (the decal keeps its PNG: it needs its see-through parts).
for (const m of root.listMaterials()) {
  const t = m.getBaseColorTexture();
  if (t && m.getName() === 'yellow_paint') t.setImage(toJpeg(t.getImage(), 512)).setMimeType('image/jpeg');
}
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write('public/models/energy-cannon.glb', doc);
const tris = root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
console.log(`energy-cannon.glb: ${root.listMeshes().length} meshes (${root.listMeshes().map((m) => m.getName()).join(', ')}), ${tris} triangles; ` +
  Object.entries(MARKS).map(([n, p]) => `${n} ${tf(p).map((v) => v.toFixed(3)).join(' ')}`).join('; '));
