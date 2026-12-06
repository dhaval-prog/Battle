// Packs the drop-plane model (a Meshy export) for the match-start sky drop.
// Usage: node tools/pack-drop.mjs <plane.glb>
//  - plane.glb: ~2.4M tris -> ~40k, textures at 1024 (colour, normal; metal-rough at 512).
// It keeps its own axes and unit size (about 2 across); the game scales and turns it.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [planeSrc] = process.argv.slice(2);
if (!planeSrc) throw new Error('usage: node tools/pack-drop.mjs <plane.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

async function pack(src, out, tris, size) {
  const doc = await io.read(src);
  const root = doc.getRoot();
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    weldPrimitive(prim, {});
    const n = prim.getIndices().getCount() / 3;
    simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: tris / n, error: 0.01 });
  }
  const m = root.listMaterials()[0];
  const small = new Set([m.getMetallicRoughnessTexture()]);
  for (const tex of root.listTextures()) {
    const s = small.has(tex) ? size / 2 : size;
    const isNormal = tex === m.getNormalTexture();
    const img = sharp(Buffer.from(tex.getImage())).resize(s, s);
    tex.setImage(new Uint8Array(await (isNormal ? img.png({ compressionLevel: 9, palette: false }) : img.jpeg({ quality: 82 })).toBuffer()))
      .setMimeType(isNormal ? 'image/png' : 'image/jpeg');
  }
  await doc.transform(prune(), dedup(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  let t = 0; for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) t += p.getIndices().getCount() / 3;
  await io.write(out, doc);
  console.log(out, 'tris', t);
}

await pack(planeSrc, 'public/models/drop-plane.glb', 40000, 1024);
