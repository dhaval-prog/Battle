// Joins a model's duplicate vertices (ones the same in every attribute: position, normal, texture
// coordinates, bones and weights), and indexes its triangles. Some exports store every triangle's corners
// apart (3 vertices a triangle); welded, the file is smaller, loads faster, and each vertex is skinned
// once a frame instead of up to six times. It looks exactly the same.
//   node tools/weld-glb.mjs public/models/soldier.glb [more.glb ...]   (each file is rewritten in place)
// Needs `npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions`
// (and ktx2-encoder for models with KTX2 textures, which are kept as they are).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld } from '@gltf-transform/functions';
import { statSync } from 'node:fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const file of process.argv.slice(2)) {
  const before = statSync(file).size;
  const doc = await io.read(file);
  const count = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getAttribute('POSITION').getCount(), 0);
  const v0 = count();
  await doc.transform(weld());
  const v1 = count();
  await io.write(file, doc);
  console.log(`${file}: ${v0} -> ${v1} vertices, ${(before / 1e6).toFixed(2)} -> ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}
