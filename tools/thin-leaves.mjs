// node tools/thin-leaves.mjs <in.glb> <out.glb> <mesh/material name> <keep fraction>
// Drops whole leaf cards (connected pieces), evenly, keeping the given fraction; the vertices left unused are removed.
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, prune } from '@gltf-transform/functions';
import { statSync } from 'node:fs';
const [src, out, name, keepS] = process.argv.slice(2), keep = +keepS;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  if (prim.getMaterial()?.getName() !== name) continue;
  const idx = prim.getIndices().getArray(), nv = prim.getAttribute('POSITION').getCount();
  const par = new Int32Array(nv).map((_, i) => i);
  const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); par[find(idx[t + 1])] = a; par[find(idx[t + 2])] = a; }
  // (a fixed, evenly spread choice: piece i kept when its hashed rank falls under the fraction)
  const rank = new Map(); let n = 0;
  for (let t = 0; t < idx.length; t += 3) { const r = find(idx[t]); if (!rank.has(r)) rank.set(r, n++); }
  const kept = (r) => (((rank.get(r) * 2654435761) >>> 0) / 2 ** 32) < keep;
  const outIdx = [];
  for (let t = 0; t < idx.length; t += 3) if (kept(find(idx[t]))) outIdx.push(idx[t], idx[t + 1], idx[t + 2]);
  prim.getIndices().setArray(new (idx.constructor)(outIdx));
  console.log(mesh.getName() || name, 'pieces', n, 'tris', idx.length / 3, '->', outIdx.length / 3);
  compactPrimitive(prim);
}
await doc.transform(prune());
await io.write(out, doc);
console.log(out, (statSync(src).size / 1e6).toFixed(2), '->', (statSync(out).size / 1e6).toFixed(2), 'MB');
