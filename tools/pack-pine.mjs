// Packs the pine forest from the Map-Oldhouse1 release (pine-forest.zip) into public/models/pine-forest.glb
// and pine-forest-lite.glb. Usage: node tools/pack-pine.mjs <unzipped pine-forest folder>
//  - Drops its sky dome (the game has its own sky).
//  - Splits the pines into trunks (solid) and branch cards (extras.ghost: walked and shot through), by where
//    each triangle sits on the texture (bark on its left half, the branch on its right).
//  - Lifts the ground's dips to just above the field (the field is a plane at 0, which would cover them).
//  - lite: textures at half size and no normal map, for phones and Low graphics.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-pine.mjs <unzipped pine-forest folder>');
const file = join(src, 'source', readdirSync(join(src, 'source')).find((f) => f.endsWith('.glb')));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const FLOOR = 0.04, K = 0.3; // lowest ground; below K it's eased up towards FLOOR
const lift = (h) => (h >= K ? h : FLOOR + (K - FLOOR) * Math.exp((h - K) / (K - FLOOR)));

for (const lite of [false, true]) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const node = (n) => root.listNodes().find((x) => x.getName() === n);
  // No sky.
  const sky = node('obj2');
  sky.getMesh().dispose(); sky.dispose();
  for (const e of root.listExtensionsUsed()) if (e.extensionName === 'KHR_materials_unlit') e.dispose();

  // Pines: trunks and branch cards.
  const pine = node('pine1'), prim = pine.getMesh().listPrimitives()[0];
  const I = prim.getIndices(), UV = prim.getAttribute('TEXCOORD_0'), t = [];
  const bark = [], leaves = [];
  for (let i = 0; i < I.getCount(); i += 3) {
    let u = 0;
    for (let k = 0; k < 3; k++) u += UV.getElement(I.getScalar(i + k), t)[0] / 3;
    (u < 0.5 ? bark : leaves).push(I.getScalar(i), I.getScalar(i + 1), I.getScalar(i + 2));
  }
  const idx = (a) => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(a)).setBuffer(I.getBuffer());
  const leafPrim = prim.clone().setIndices(idx(leaves));
  prim.setIndices(idx(bark));
  pine.setName('pine-bark'); pine.getMesh().setName('pine-bark');
  const leafNode = doc.createNode('pine-leaves').setMesh(doc.createMesh('pine-leaves').addPrimitive(leafPrim)).setExtras({ ghost: true });
  root.listScenes()[0].addChild(leafNode);

  // Ground: dips lifted above the field.
  const ground = node('obj1');
  ground.setName('pine-ground'); ground.getMesh().setName('pine-ground');
  const GP = ground.getMesh().listPrimitives()[0].getAttribute('POSITION'), p = [];
  for (let i = 0; i < GP.getCount(); i++) { GP.getElement(i, p); p[1] = lift(p[1]); GP.setElement(i, p); }

  // Textures: lite ones at half size, and no normal map.
  const mat = prim.getMaterial();
  for (const m of root.listMaterials()) m.setName(m === mat ? 'pine' : 'pine ground');
  if (lite) {
    mat.getNormalTexture()?.dispose();
    for (const tex of root.listTextures()) {
      const img = sharp(Buffer.from(tex.getImage()));
      const { width, height } = await img.metadata();
      const out = img.resize(width / 2, height / 2);
      tex.setImage(new Uint8Array(await (tex.getMimeType() === 'image/png' ? out.png() : out.jpeg({ quality: 85 })).toBuffer()));
    }
  }
  await doc.transform(prune(), dedup(), quantize({ quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 12 }));
  const out = `public/models/pine-forest${lite ? '-lite' : ''}.glb`;
  await io.write(out, doc);
  console.log(out, 'trunk tris', bark.length / 3, 'card tris', leaves.length / 3);
}
