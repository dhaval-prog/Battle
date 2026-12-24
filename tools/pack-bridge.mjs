// The town's bridge between the two houses' terraces (world/town.js BRIDGE): a stone arch bridge (the project
// owner's Stone_Bridge.glb, 2.5 million faces, its span along x, about 1.9 long). Its flared ends are cut off
// past |x| > CUT (where it meets the houses' walls, in the game), then it goes through tools/pack-scans.mjs like
// the houses:
//   node tools/pack-bridge.mjs raw/bridge/Stone_Bridge.glb          (-> raw/bridge/cut/stonebridge.glb)
//   node tools/pack-scans.mjs raw/bridge/cut houses 40000 1024       (seen: public/models/houses/stonebridge.glb)
//   node tools/pack-scans.mjs raw/bridge/cut houses/col 2500 16 0.006 (solid: public/models/houses/col/)
import { mkdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';

const CUT = 0.66;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const P = prim.getAttribute('POSITION'), I = prim.getIndices(), idx = I.getArray(), keep = [], a = [0, 0, 0];
  for (let t = 0; t < idx.length; t += 3) {
    let x = 0; for (let k = 0; k < 3; k++) { P.getElement(idx[t + k], a); x += a[0] / 3; }
    if (Math.abs(x) <= CUT) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  I.setArray(new Uint32Array(keep));
  console.log('faces', idx.length / 3, '->', keep.length / 3);
}
await doc.transform(prune());
mkdirSync('raw/bridge/cut', { recursive: true });
await io.write('raw/bridge/cut/stonebridge.glb', doc);
