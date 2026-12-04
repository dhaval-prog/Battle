// Packs the towers from the Map-Oldhouse1 release into the game, in metres, each standing on its own foot at
// the origin (the middle of its base), textures at 1024. Then compress them: node tools/ktx2.mjs public/models/*-tower.glb
// Usage: node tools/pack-towers.mjs <folder with radio_tower.glb, watch_tower_made_of_wood_low-poly.glb, water_tower.glb>
//  - radio-tower.glb: the red and white lattice mast, 30 m; its big square floor slab left out.
//  - watch-tower.glb: the wooden watch tower with stairs, at full size (platform about 10.2 m up, 13 m tall: wide stairs, room to stand under it).
//  - water-tower.glb: the old rusty tank on legs, 15 m.
import { join } from 'node:path';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, flatten } from '@gltf-transform/functions';
import sharp from 'sharp';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-towers.mjs <folder>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function shrink(root, size) {
  for (const tex of root.listTextures()) {
    const img = sharp(Buffer.from(tex.getImage()));
    const { width, height } = await img.metadata();
    const k = Math.min(1, size / Math.max(width, height));
    const out = img.resize(Math.round(width * k), Math.round(height * k));
    const st = await img.stats();
    const png = tex.getMimeType() === 'image/png' && st.channels.length === 4 && !st.isOpaque;
    tex.setImage(new Uint8Array(await (png ? out.png() : out.jpeg({ quality: 90 })).toBuffer())).setMimeType(png ? 'image/png' : 'image/jpeg');
  }
}

const TOWERS = [
  // [file in the release, file in the game, height in metres (null: scale), scale, nodes to leave out]
  ['radio_tower.glb', 'radio-tower.glb', 30, null, /^Floor/],
  ['watch_tower_made_of_wood_low-poly.glb', 'watch-tower.glb', null, 1, null],
  ['water_tower.glb', 'water-tower.glb', 15, null, null],
];

for (const [from, to, height, scale, drop] of TOWERS) {
  const doc = await io.read(join(src, from));
  const root = doc.getRoot(), scene = root.listScenes()[0];
  if (drop) for (const n of root.listNodes()) if (drop.test(n.getName())) n.dispose();
  await doc.transform(flatten(), prune());
  // One node over everything: scaled to size, its base's middle at the origin.
  const top = doc.createNode(to.replace('.glb', ''));
  for (const n of scene.listChildren()) { scene.removeChild(n); top.addChild(n); }
  scene.addChild(top);
  let b = getBounds(scene);
  const k = height ? height / (b.max[1] - b.min[1]) : scale;
  top.setScale([k, k, k]);
  b = getBounds(scene);
  top.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
  await shrink(root, 1024);
  await doc.transform(dedup(), prune());
  b = getBounds(scene);
  await io.write(join('public/models', to), doc);
  console.log(to, 'size', b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x '), 'm');
}
