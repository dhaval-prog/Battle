// The soldier's animations alone: public/models/soldier.glb is loaded only for its clips (its body is never shown),
// so this keeps its skeleton (the bones the clips move, with their names and rest poses) and its animations, and
// drops the meshes, skin, materials and textures: about 0.5 MB instead of 5.6 (or 4.2 for soldier-lite.glb).
//   node tools/pack-anims.mjs            (public/models/soldier.glb -> public/models/soldier-anims.glb)
// Needs `npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';

const [src = 'public/models/soldier.glb', out = 'public/models/soldier-anims.glb'] = process.argv.slice(2);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
for (const m of root.listMeshes()) m.dispose();
for (const s of root.listSkins()) s.dispose();
for (const e of root.listExtensionsUsed()) if (!/meshopt/i.test(e.extensionName)) e.dispose(); // (no textures left)
// resample: keyframes that lie on the line between their neighbours dropped (to well under what shows);
// meshopt: the keyframes compressed (EXT_meshopt_compression; the game's loader decodes it, as for room.glb).
await doc.transform(prune({ propertyTypes: ['mesh', 'skin', 'material', 'texture', 'accessor', 'buffer'] }), dedup(), ...(process.env.RAW ? [] : [resample({ tolerance: 1e-4 }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' })])); // (RAW=1: neither, to compare)
await io.write(out, doc);
console.log(`${src} (${(statSync(src).size / 1e6).toFixed(2)} MB) -> ${out}: ${root.listAnimations().length} clips, ${root.listNodes().length} nodes, ${(statSync(out).size / 1e6).toFixed(2)} MB`);
