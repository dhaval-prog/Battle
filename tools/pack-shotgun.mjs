// Packs the Love Shotgun (a cartoon double-barrel, its barrels hinged) as the game's fifth gun ('shotgun'):
//   node tools/pack-shotgun.mjs <LoveShotgun_LowPoly.glb>
// then compress the texture: node tools/ktx2.mjs public/models/shotgun.glb
// The source: barrel +X, top +Y, right side +Z, metres, its origin the barrels' hinge; two meshes, Body and
// Barrels. One node over them puts it in the game's held frame (the grip, where the right hand holds it, at the
// origin; the barrel +Z, the top +Y, its right side -X). Its barrels node is "barrels": turned about its own Z
// (negative: the muzzles drop) it breaks open for a reload (world/newGuns.js). Empty nodes under the top mark the
// muzzle (between the two barrels), each barrel's muzzle ("muzzleL", "muzzleR"), where the left hand holds it
// ("gripL", the fore-end) and the eye behind the sights ("eye").
// Needs Python 3 with Pillow (the texture kept at 1024).
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize } from '@gltf-transform/functions';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-shotgun.mjs <LoveShotgun_LowPoly.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();

// The right hand's palm on the pistol grip, in the source (from the pack's own Sentinel holding it).
const GRIP = [-0.08, -0.12, 0];
const MARKS = {
  muzzle: [0.363, 0.083, 0], muzzleL: [0.363, 0.083, -0.066], muzzleR: [0.363, 0.083, 0.066],
  gripL: [0.15, -0.05, 0], eye: [-0.3, 0.25, 0],
};
const k = 1; // (0.78 m long: about the Thompson's size)
const tf = ([x, y, z]) => [-(z - GRIP[2]) * k, (y - GRIP[1]) * k, (x - GRIP[0]) * k];

for (const a of root.listAnimations()) a.dispose();
const find = (n) => root.listNodes().find((o) => o.getName() === n);
find('Body').setName('shotgun-body');
find('Barrels').setName('barrels');

const scene = root.listScenes()[0];
const old = scene.listChildren()[0]; // LoveShotgun
const top = doc.createNode('shotgun');
const q = [0, -Math.SQRT1_2, 0, Math.SQRT1_2]; // -90 degrees about Y
const pivot = doc.createNode('shotgun-model').setRotation(q).setScale([k, k, k]).setTranslation(tf([0, 0, 0]));
scene.removeChild(old);
pivot.addChild(old);
top.addChild(pivot);
for (const [name, p] of Object.entries(MARKS)) top.addChild(doc.createNode(name).setTranslation(tf(p)));
scene.addChild(top);

const PY = `import sys, io
from PIL import Image
size = int(sys.argv[1])
im = Image.open(io.BytesIO(sys.stdin.buffer.read()))
im = im.convert('RGB').resize((size, size), Image.LANCZOS)
out = io.BytesIO(); im.save(out, 'PNG')
sys.stdout.buffer.write(out.getvalue())`;
for (const t of root.listTextures()) {
  const r = spawnSync('python3', ['-I', '-c', PY, '1024'], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  t.setImage(new Uint8Array(r.stdout)).setMimeType('image/png');
}
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) for (const sem of p.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(sem)) p.setAttribute(sem, null);
await doc.transform(prune({ keepLeaves: true }), dedup(), weld(), quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 10, quantizeTexcoord: 12 }));
await io.write('public/models/shotgun.glb', doc);
let tris = 0;
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
console.log(`shotgun.glb: ${tris} triangles; ` + Object.entries(MARKS).map(([n, p]) => `${n} ${tf(p).map((v) => v.toFixed(3)).join(' ')}`).join('; '));
