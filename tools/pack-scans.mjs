// Packs scanned / generated models (one textured mesh each, up to millions of faces) for the game: welded and
// simplified to about `tris` faces (no further than the shape allows), its textures (colour, metal-roughness,
// normal) cut to `size` px, positions and UVs quantized, meshopt-compressed. Each <Name>.glb in the folder is
// written as <out>/<name>.glb (lower case). The model's own scale and which way it lies are kept: the game fits it.
//   node tools/pack-scans.mjs <folder> containers [tris=6000] [size=1024]   (Container2..5.glb: world/container.js)
//   node tools/pack-scans.mjs <folder> barriers 3000 512                     (the barriers: world/coverProps.js)
//   node tools/pack-scans.mjs <folder> houses 20000 1024; node tools/pack-scans.mjs <folder> houses/col 1500 16 0.05
//                                                     (the houses, and their collision: world/houses.js)
import { join, basename } from 'node:path';
import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplifyPrimitive, weldPrimitive, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [src, outName, trisArg = '6000', sizeArg = '1024', errArg = '0.01'] = process.argv.slice(2); // (err: how far the shape may move, a share of its size)
if (!src || !outName) throw new Error('usage: node tools/pack-scans.mjs <folder> <out name> [tris] [size]');
const TRIS = +trisArg, SIZE = +sizeArg, OUT = join('public/models', outName);
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;

for (const file of readdirSync(src).filter((f) => /\.glb$/i.test(f)).sort()) {
  const doc = await io.read(join(src, file)), root = doc.getRoot();
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const before = prim.getIndices().getCount() / 3;
    weldPrimitive(prim, { tolerance: 0.0001 });
    if (before > TRIS) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: TRIS / before, error: +errArg });
    console.log(file, Math.round(before), '->', prim.getIndices().getCount() / 3, 'faces');
  }
  // The textures: smaller; the colour as JPEG, the others too (none has see-through parts).
  for (const tex of root.listTextures()) {
    const img = sharp(Buffer.from(tex.getImage())), { width, height } = await img.metadata();
    const k = Math.min(1, SIZE / Math.max(width, height));
    tex.setImage(new Uint8Array(await img.resize(Math.round(width * k), Math.round(height * k)).jpeg({ quality: 82 }).toBuffer())).setMimeType('image/jpeg');
  }
  for (const m of root.listMaterials()) m.setDoubleSided(false); // (closed boxes: the inside never shows)
  await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = join(OUT, basename(file).toLowerCase());
  await io.write(out, doc);
  console.log(' ', out, (statSync(out).size / 1e6).toFixed(2), 'MB');
}
