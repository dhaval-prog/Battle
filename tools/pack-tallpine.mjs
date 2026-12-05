// Packs the "Towering Pine" (Towering_Pine_20260710_texture.glb, Anime_Assets release) for the forest's
// tall pines (world/tallpines.js): public/models/tall-pine.glb and tall-pine-lite.glb.
//   node tools/pack-tallpine.mjs raw/pine/towering.glb
// then compress the textures: node tools/ktx2.mjs public/models/tall-pine.glb public/models/tall-pine-lite.glb
//  - The source is one 940k-triangle mesh: it is welded and simplified (meshoptimizer) to a size that can
//    stand 80 times in the forest.
//  - Its foot (the middle of the trunk where it meets the ground) is put at the origin and it is scaled to
//    1 m tall: the game sizes each tree to the height of the pine it replaces.
//  - Colour and normal map kept (resized); the metal/roughness map and the emissive map dropped (a fully
//    rough, non-metal tree; nothing in it glows).
// Needs: npm i --no-save meshoptimizer, and Python 3 with Pillow.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { spawnSync } from 'node:child_process';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-tallpine.mjs <Towering_Pine.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// [file, triangles, texture size, normal map]
const UVW = 4; // how much the texture coordinates count
const OUT = [['tall-pine', 9000, 1024, true], ['tall-pine-lite', 3500, 512, false]];

const PY = `import sys, io
from PIL import Image
size = int(sys.argv[1])
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im = im.resize((size, size), Image.LANCZOS)
out = io.BytesIO(); im.save(out, 'JPEG', quality=90)
sys.stdout.buffer.write(out.getvalue())`;
const resize = (buf, size) => {
  const r = spawnSync('python3', ['-I', '-c', PY, String(size)], { input: Buffer.from(buf), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(r.stdout);
};

for (const [name, tris, size, normal] of OUT) {
  const doc = await io.read(src);
  const root = doc.getRoot();
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const count = () => (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount()) / 3;
  const before = count();
  await doc.transform(weld());
  // The tree is thousands of small pieces (needle clumps) with texture seams: Prune lets the simplifier
  // drop the tiniest pieces, Permissive lets it merge across seams, and weighing the texture coordinates
  // in keeps it from smearing the bark texture onto the needles (and back).
  const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
  // The model stands on a mossy patch of ground with seedlings: cut away (it would float or sink on the
  // forest's slopes). Kept: the trunk and its root flare (near the middle) and everything higher up.
  {
    let lo = Infinity, hi = -Infinity, mx = 0, mz = 0, k = 0;
    for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
    const H = hi - lo;
    for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > lo + 0.1 * H && pos[i + 1] < lo + 0.15 * H) { mx += pos[i]; mz += pos[i + 2]; k++; }
    mx /= k; mz /= k; // the trunk's middle, a little above the ground
    const I = prim.getIndices().getArray(), keep = [];
    for (let t = 0; t < I.length; t += 3) {
      let y = 0, r = 0;
      for (let c = 0; c < 3; c++) { const v = I[t + c] * 3; y += (pos[v + 1] - lo) / H / 3; r += Math.hypot(pos[v] - mx, pos[v + 2] - mz) / H / 3; }
      if (y < 0.02 || (y < 0.09 && r > 0.04 + 0.2 * y)) continue; // the patch, and seedlings on it
      keep.push(I[t], I[t + 1], I[t + 2]);
    }
    prim.getIndices().setArray(new Uint32Array(keep));
  }
  const uv = new Float32Array(prim.getAttribute('TEXCOORD_0').getArray());
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(prim.getIndices().getArray()), pos, 3, uv, 2, [UVW, UVW], null, tris * 3, 0.05, ['Prune', 'Permissive']);
  console.log('  simplify error', err.toFixed(4));
  prim.getIndices().setArray(new Uint32Array(idx));
  await doc.transform(compactPrimitive ? (d) => d.getRoot().listMeshes().forEach((me) => me.listPrimitives().forEach((p) => compactPrimitive(p))) : prune());

  // Foot at the origin, 1 m tall.
  const P = prim.getAttribute('POSITION'), a = P.getArray();
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
  const h = hi - lo;
  let sx = 0, sz = 0, n = 0; // the trunk's middle: vertices in the lowest 3%
  for (let i = 0; i < a.length; i += 3) if (a[i + 1] < lo + h * 0.03) { sx += a[i]; sz += a[i + 2]; n++; }
  const cx = sx / n, cz = sz / n;
  for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - cx) / h; a[i + 1] = (a[i + 1] - lo) / h; a[i + 2] = (a[i + 2] - cz) / h; }
  P.setArray(a);
  for (const node of root.listNodes()) node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  root.listNodes()[0].setName('tall-pine');
  root.listMeshes()[0].setName('tall-pine');

  const m = prim.getMaterial().setName('tall-pine').setMetallicFactor(0).setRoughnessFactor(0.95)
    .setMetallicRoughnessTexture(null).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  m.getBaseColorTexture().setImage(resize(m.getBaseColorTexture().getImage(), size)).setMimeType('image/jpeg');
  if (normal) m.getNormalTexture().setImage(resize(m.getNormalTexture().getImage(), size)).setMimeType('image/jpeg');
  else m.setNormalTexture(null);
  await doc.transform(prune(), dedup(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  await io.write(`public/models/${name}.glb`, doc);
  console.log(`public/models/${name}.glb: ${before} -> ${count()} triangles, foot (${cx.toFixed(3)}, ${cz.toFixed(3)}), source height ${h.toFixed(3)}`);
}
