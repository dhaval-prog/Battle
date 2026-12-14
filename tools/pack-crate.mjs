// Packs the supply crate (the loot box, world/lootbox.js) into public/models/supply-crate.glb.
// Usage: node tools/pack-crate.mjs <Supply_Crate.glb> [out]
//  - 1.37 M triangles simplified to about 27 k; textures 1024 (colour, normal) and 512 (metal / roughness), JPEG.
//  - split in two at the lid's seam (0.2 above the model's middle): "base" and "lid" (every triangle wholly above
//    the seam), both with the floor at y = 0, so the game can hinge the lid along its back edge.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out = 'public/models/supply-crate.glb'] = process.argv.slice(2);
if (!src) throw new Error('usage: node tools/pack-crate.mjs <Supply_Crate.glb> [out]');
const SEAM = 0.2; // model units, from its middle
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const doc = await io.read(src);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.02, error: 0.0015 }), dedup(), prune());
const mat = doc.getRoot().listMaterials()[0];
for (const [tex, size, q] of [[mat.getBaseColorTexture(), 1024, 85], [mat.getNormalTexture(), 1024, 90], [mat.getMetallicRoughnessTexture(), 512, 85]]) {
  if (!tex) continue;
  tex.setImage(new Uint8Array(await sharp(Buffer.from(tex.getImage())).resize(size, size).removeAlpha().jpeg({ quality: q }).toBuffer())).setMimeType('image/jpeg');
}
// The split: base and lid share the vertices, each with its own triangles.
const root = doc.getRoot(), scene = root.listScenes()[0];
const node = root.listNodes().find((n) => n.getMesh());
const prim = node.getMesh().listPrimitives()[0];
const pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray();
const y = (i) => pos.getElement(i, [])[1];
let floor = Infinity;
for (let i = 0; i < pos.getCount(); i++) floor = Math.min(floor, y(i));
const base = [], lid = [];
for (let t = 0; t < idx.length; t += 3) (Math.min(y(idx[t]), y(idx[t + 1]), y(idx[t + 2])) > SEAM - 0.004 ? lid : base).push(idx[t], idx[t + 1], idx[t + 2]);
for (const [name, list] of [['base', base], ['lid', lid]]) {
  const p = prim.clone().setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list)).setBuffer(prim.getIndices().getBuffer()));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)).setTranslation([0, -floor, 0]));
}
node.dispose();
await doc.transform(prune(), dedup());
await io.write(out, doc);
console.log(`${out}: base ${base.length / 3} + lid ${lid.length / 3} triangles; the seam ${(SEAM - floor).toFixed(3)} above the floor`);
