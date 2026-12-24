// Cuts one straight flight out of a scanned staircase (raw/: Stone stair.glb, an L-shaped stair with a landing:
// the flight down off the landing's front is kept) and packs it for the game as public/models/stairs/flight.glb:
// turned so it goes up towards +z from z = 0, its middle on x = 0, its foot on y = 0; welded, simplified to about
// `tris` faces, textures cut to `size` px (JPEG), quantized and meshopt-compressed. world/stoneStairs.js fits it
// to each flight in the game (stretched across and along, repeated up long ones).
//   node tools/cut-flight.mjs "<Stone stair.glb>" [tris=2500] [size=1024]
import { mkdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplifyPrimitive, weldPrimitive, compactPrimitive, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [src, trisArg = '2500', sizeArg = '1024'] = process.argv.slice(2);
if (!src) throw new Error('usage: node tools/cut-flight.mjs <stair.glb> [tris] [size]');
// The flight in the scan's own space (x and z across and along; it goes up towards -z, onto the landing at z = 0).
const KEEP = { x: [-0.93, -0.29], z: [-0.004, 0.62] };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const doc = await io.read(src), root = doc.getRoot();
for (const n of root.listNodes()) { n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]); }
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), Tg = prim.getAttribute('TANGENT'), I = prim.getIndices();
  // Keep the triangles whose middle is in the flight.
  const keep = [], a = [], b = [], c = [];
  for (let t = 0; t < I.getCount(); t += 3) {
    const i0 = I.getScalar(t), i1 = I.getScalar(t + 1), i2 = I.getScalar(t + 2);
    P.getElement(i0, a); P.getElement(i1, b); P.getElement(i2, c);
    const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3;
    if (x > KEEP.x[0] && x < KEEP.x[1] && z > KEEP.z[0] && z < KEEP.z[1]) keep.push(i0, i1, i2);
  }
  const before = I.getCount() / 3;
  I.setArray(new Uint32Array(keep));
  compactPrimitive(prim);
  // Turned half round (so it goes up towards +z), its foot's middle at the origin.
  const P2 = prim.getAttribute('POSITION'), N2 = prim.getAttribute('NORMAL'), T2 = prim.getAttribute('TANGENT');
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], e = [];
  for (let i = 0; i < P2.getCount(); i++) { P2.getElement(i, e); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], e[k]); mx[k] = Math.max(mx[k], e[k]); } }
  const cx = (mn[0] + mx[0]) / 2;
  for (let i = 0; i < P2.getCount(); i++) { P2.getElement(i, e); P2.setElement(i, [-(e[0] - cx), e[1] - mn[1], mx[2] - e[2]]); }
  if (N2) for (let i = 0; i < N2.getCount(); i++) { N2.getElement(i, e); N2.setElement(i, [-e[0], e[1], -e[2]]); }
  if (T2) for (let i = 0; i < T2.getCount(); i++) { T2.getElement(i, e); T2.setElement(i, [-e[0], e[1], -e[2], e[3]]); }
  const cut = prim.getIndices().getCount() / 3;
  weldPrimitive(prim, { tolerance: 0.0001 });
  simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: +trisArg / cut, error: 0.004 });
  console.log(Math.round(before), 'faces ->', cut, 'in the flight ->', prim.getIndices().getCount() / 3, 'faces; size', (mx[0] - mn[0]).toFixed(3), (mx[1] - mn[1]).toFixed(3), (mx[2] - mn[2]).toFixed(3));
}
for (const tex of root.listTextures()) {
  const img = sharp(Buffer.from(tex.getImage())), { width, height } = await img.metadata(), k = Math.min(1, +sizeArg / Math.max(width, height));
  tex.setImage(new Uint8Array(await img.resize(Math.round(width * k), Math.round(height * k)).jpeg({ quality: 82 }).toBuffer())).setMimeType('image/jpeg');
}
for (const m of root.listMaterials()) m.setDoubleSided(false);
await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
mkdirSync('public/models/stairs', { recursive: true });
const out = 'public/models/stairs/flight.glb';
await io.write(out, doc);
console.log(out, (statSync(out).size / 1e6).toFixed(2), 'MB');
