// Packs the room map (raw/map/room.glb: the play mat and tile floor room, in metres, the tile floor 4.8 m
// square round 0, walls 2.8 m, with two sofas along the back and left walls, a TV unit with a TV and a remote
// on the right) into public/models/room.glb. The game scales it up (main.js ROOM).
//  - glass: a plain see-through pane (no transmission: that costs a whole extra render of the scene).
//  - the sofas' fur: the export stacks 20 alpha-cut shells over each sofa part (about 4.5 million
//    triangles, too much for a phone); FUR.keep of them are kept (cut-offs spread over the same range),
//    simplified, and each shell's "hidden" part (an unlit stand-in for the faces without fur) is dropped.
//    The sofa parts themselves are simplified to SOFA.ratio.
//  - the extensions three.js doesn't need here (bump, specular) left out, sheen kept on the sofa fabric;
//    textures as they are (tools/ktx2.mjs compresses them afterwards).
// Usage: node tools/pack-room.mjs [raw/map/room.glb] && KTX2_MODE=color node tools/ktx2.mjs public/models/room.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const FUR = { keep: [3, 9, 15, 19], ratio: 0.35, error: 0.002 };
const SOFA = { ratio: 0.3, error: 0.002 };
const src = process.argv[2] ?? 'raw/map/room.glb', out = process.argv[3] ?? 'public/models/room.glb';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
await MeshoptSimplifier.ready;
const tris = () => root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
const before = tris();
for (const n of root.listNodes()) {
  const name = n.getName(), mesh = n.getMesh();
  if (!mesh || !/^sofa_/.test(name)) continue;
  const shell = name.match(/_fur_shell_(\d+)$/);
  if (shell && !FUR.keep.includes(+shell[1])) { n.dispose(); continue; }
  for (const p of mesh.listPrimitives()) {
    if (p.getMaterial()?.getName() === 'hidden') { mesh.removePrimitive(p); p.dispose(); continue; }
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ...(shell ? FUR : SOFA), lockBorder: false });
  }
}
// The kept shells' cut-offs spread over the range the 20 covered (thin at the base, sparse at the tips).
const cut = (i) => 0.2275 + (0.75 - 0.2275) * i / 19;
FUR.keep.forEach((s, i) => {
  const m = root.listMaterials().find((x) => x.getName() === `sofa_fur_shell_${s}`);
  m?.setAlphaCutoff(cut(Math.round(i * 19 / (FUR.keep.length - 1))));
});
for (const m of root.listMaterials()) {
  for (const e of m.listExtensions()) if (!/clearcoat|unlit|sheen/.test(e.extensionName) || (/sheen/.test(e.extensionName) && m.getName() !== 'sofa_fabric')) m.setExtension(e.extensionName, null);
  if (m.getName() === 'glass') m.setBaseColorFactor([0.85, 0.92, 0.95, 0.22]).setRoughnessFactor(0.05);
}
for (const e of root.listExtensionsUsed()) if (/transmission|volume|specular|bump/.test(e.extensionName)) e.dispose();
await doc.transform(dedup(), prune());
console.log('triangles', Math.round(before), '->', Math.round(tris()));
await io.write(out, doc);
console.log(out, 'written');
