// node tools/simplify-char.mjs <in.glb> <out.glb> Body=40000 Face=19000 [unlock:Body,Face]
// Per-mesh triangle targets; skin, UVs and textures kept (weld + meshoptimizer simplify).
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplifyPrimitive, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
await MeshoptSimplifier.ready;
const [src, out, ...targets] = process.argv.slice(2);
const want = Object.fromEntries(targets.filter((t) => t.includes('=')).map((t) => t.split('=')).map(([k, v]) => [k, +v]));
const unlock = new Set((targets.find((t) => t.startsWith('unlock:')) ?? 'unlock:').slice(7).split(',').filter(Boolean));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const tris = (p) => (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
await doc.transform(weld());
for (const mesh of doc.getRoot().listMeshes()) {
  const goal = want[mesh.getName()];
  if (!goal) continue;
  for (const prim of mesh.listPrimitives()) {
    const before = tris(prim);
    if (before <= goal) continue;
    // (a little more error allowed each try until the goal is met)
    let err = 0.002;
    for (let k = 0; k < 8; k++, err *= 2) {
      const copy = prim.clone();
      simplifyPrimitive(copy, { simplifier: MeshoptSimplifier, ratio: goal / before, error: err, lockBorder: !unlock.has(mesh.getName()) });
      if (tris(copy) <= goal * 1.02 || k === 7) { mesh.swap(prim, copy); prim.dispose(); console.log(mesh.getName(), before, '->', tris(copy), 'tris, error', err); break; }
      copy.dispose();
    }
  }
}
await doc.transform(prune());
await io.write(out, doc);
console.log(out, (statSync(src).size / 1e6).toFixed(2), '->', (statSync(out).size / 1e6).toFixed(2), 'MB');
