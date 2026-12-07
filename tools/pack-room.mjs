// Packs the room map (raw/map/room.glb: the play mat and tile floor room, in metres, the tile floor 4.8 m
// square round 0, walls 2.8 m) into public/models/room.glb. The game scales it up (main.js ROOM).
//  - glass: a plain see-through pane (no transmission: that costs a whole extra render of the scene).
//  - the extensions three.js doesn't need here (bump, specular, sheen) left out; textures as they are
//    (tools/ktx2.mjs compresses them afterwards).
// Usage: node tools/pack-room.mjs [raw/map/room.glb] && KTX2_MODE=color node tools/ktx2.mjs public/models/room.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';

const src = process.argv[2] ?? 'raw/map/room.glb', out = process.argv[3] ?? 'public/models/room.glb';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
for (const m of root.listMaterials()) {
  for (const e of m.listExtensions()) if (!/clearcoat|unlit/.test(e.extensionName)) m.setExtension(e.extensionName, null);
  if (m.getName() === 'glass') m.setBaseColorFactor([0.85, 0.92, 0.95, 0.22]).setRoughnessFactor(0.05);
}
for (const e of root.listExtensionsUsed()) if (/transmission|volume|sheen|specular|bump/.test(e.extensionName)) e.dispose();
await doc.transform(dedup(), prune());
await io.write(out, doc);
console.log(out, 'written');
