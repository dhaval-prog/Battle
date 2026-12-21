// Shrinks a rigged character to a triangle budget before pack-character.mjs (which keeps every triangle it's given):
//   node tools/simplify-skinned.mjs <in.glb> <out.glb> [triangles = 20000]
// Its own skeleton, skin weights, UVs and textures stay as they are; the mesh is welded and simplified by
// meshoptimizer (gltf-transform's simplify), then its animations are dropped (the game plays the soldier's).
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src, out, tris = '20000'] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node tools/simplify-skinned.mjs <in.glb> <out.glb> [triangles]');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const count = () => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const before = count();
for (const a of doc.getRoot().listAnimations()) a.dispose();
await MeshoptSimplifier.ready;
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, +tris / before), error: 0.01, lockBorder: false }), prune());
console.log(`${before} → ${count()} triangles`);
await io.write(out, doc);
