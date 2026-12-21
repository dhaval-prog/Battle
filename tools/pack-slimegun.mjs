// Packs the low-poly slime gun as the game's second gun (it takes the pistol's place: still 'pistol' in the code):
//   node tools/pack-slimegun.mjs <SlimeGun_LowPoly_Painted.glb>
// then compress the textures: node tools/ktx2.mjs public/models/pistol.glb
// The gun is put in the game's held frame (metres; the grip, where the right hand holds it, at the origin;
// the barrel +Z, the top +Y, its right side -X) by one node over the source's own parts, which are kept as
// they are (about 6,300 triangles, three materials). Empty nodes under the top mark the muzzle ("muzzle"),
// where the left hand holds it ("gripL") and the eye behind its sights ("eye").
//  - The slime tank (with its glass and the slime in it) is the node "pistol-tank": it drops out on a reload.
//  - The glowing slime parts are named "glow-..." so the cartoon look keeps their glow (player/character.js).
//  - The source's effect parts (FX) and its clips are left out: the game makes its own shot effects.
// Needs Python 3 with Pillow (textures resized to 1024).
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize } from '@gltf-transform/functions';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-slimegun.mjs <SlimeGun_LowPoly_Painted.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();

import { SLIME_GUN } from './slimegun-frame.mjs';
const { SIZE, LONG, GRIP } = SLIME_GUN; // (its length in the game and the source, and the grip: the held frame)
// Points in the source (barrel +X, top +Y, right side +Z), the scene's own space.
const MARKS = { muzzle: [0.378, 0, 0], gripL: [0.06, -0.12, 0.0], eye: [-0.62, 0.3, 0] };
const k = SIZE / LONG;
// Source -> held frame: a quarter turn about Y (barrel +X -> +Z, right side +Z -> -X), from the grip, scaled.
const tf = ([x, y, z]) => [-(z - GRIP[2]) * k, (y - GRIP[1]) * k, (x - GRIP[0]) * k];

for (const a of root.listAnimations()) a.dispose();
const find = (n) => root.listNodes().find((o) => o.getName() === n);
find('FX')?.listChildren().forEach((c) => c.dispose());
find('FX')?.dispose();
for (const n of ['Muzzle_Socket', 'Grip_Socket']) find(n)?.dispose();
find('Tank').setName('pistol-tank');
for (const n of root.listNodes()) {
  const m = n.getMesh();
  if (m && m.listPrimitives().every((p) => p.getMaterial()?.getName() === 'Slime')) n.setName('glow-' + n.getName());
}
find('Body').setName('pistol-mesh');

const scene = root.listScenes()[0];
const old = scene.listChildren()[0]; // SlimeGun
const top = doc.createNode('pistol');
const q = [0, -Math.SQRT1_2, 0, Math.SQRT1_2]; // -90 degrees about Y
const pivot = doc.createNode('pistol-model').setRotation(q).setScale([k, k, k]).setTranslation(tf([0, 0, 0]));
scene.removeChild(old);
pivot.addChild(old);
top.addChild(pivot);
for (const [name, p] of Object.entries(MARKS)) top.addChild(doc.createNode(name).setTranslation(tf(p)));
scene.addChild(top);

const PY = `import sys, io
from PIL import Image
size = int(sys.argv[1])
im = Image.open(io.BytesIO(sys.stdin.buffer.read()))
im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB').resize((size, size), Image.LANCZOS)
out = io.BytesIO(); im.save(out, 'PNG')
sys.stdout.buffer.write(out.getvalue())`;
for (const t of root.listTextures()) {
  const r = spawnSync('python3', ['-I', '-c', PY, '1024'], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  t.setImage(new Uint8Array(r.stdout)).setMimeType('image/png');
}
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) for (const sem of p.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(sem)) p.setAttribute(sem, null);
await doc.transform(prune({ keepLeaves: true }), dedup(), weld(), quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 10, quantizeTexcoord: 12 }) /* (not the positions: that would move the parts' nodes, which the clips animate) */);
await io.write('public/models/pistol.glb', doc);
let tris = 0;
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
console.log(`pistol.glb (slime gun): ${tris} triangles; ` + Object.entries(MARKS).map(([n, p]) => `${n} ${tf(p).map((v) => v.toFixed(3)).join(' ')}`).join('; '));
