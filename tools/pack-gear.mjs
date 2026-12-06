// Packs a helmet or a piece of body armour (a Meshy-style model: one mesh, hundreds of thousands of
// triangles, 2048+ textures) into a small model the game can drop on the ground and put on the player:
//   node tools/pack-gear.mjs raw/gear-src/Helmet1.glb public/models/gear/helmet1.glb [triangles]
// then compress the textures: node tools/ktx2.mjs public/models/gear/helmet1.glb
// The mesh is simplified (meshoptimizer, keeping its UVs), centred on x/z with its bottom at y = 0, and
// its textures shrunk to 1024 px (JPEG). Its size is left as it is: the game fits it to the body.
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions,
// and Python 3 with Pillow.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, compactPrimitive, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [src, out, tris] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node tools/pack-gear.mjs <in.glb> <out.glb> [triangles]');
const TRIS = +(tris || 8000), SIZE = +(process.env.TEX || 1024);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

const doc = await io.read(src);
const root = doc.getRoot();
await doc.transform(weld());
let total = 0;
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  for (const s of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) prim.setAttribute(s, null);
  const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
  const uvA = prim.getAttribute('TEXCOORD_0');
  const idx0 = new Uint32Array(prim.getIndices().getArray());
  const share = TRIS * 3 * (idx0.length / Math.max(1, root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + p.getIndices().getCount(), 0), 0)));
  const [idx, err] = uvA
    ? MeshoptSimplifier.simplifyWithAttributes(idx0, pos, 3, new Float32Array(uvA.getArray()), 2, [2, 2], null, Math.floor(share / 3) * 3, 0.06, ['Permissive', 'Prune'])
    : MeshoptSimplifier.simplify(idx0, pos, 3, Math.floor(share / 3) * 3, 0.06, ['Permissive', 'Prune']);
  prim.getIndices().setArray(new Uint32Array(idx));
  compactPrimitive(prim);
  total += idx.length / 3;
  console.log('simplified to', idx.length / 3, 'triangles, error', err.toFixed(5));
}

// The whole thing in the scene's space (node transforms baked), centred, bottom at y = 0.
const scene = root.listScenes()[0];
const nodes = [];
scene.traverse((n) => { if (n.getMesh()) nodes.push(n); });
let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
const world = new Map();
for (const n of nodes) {
  const m = n.getWorldMatrix();
  for (const prim of n.getMesh().listPrimitives()) {
    const a = prim.getAttribute('POSITION'), P = a.getArray().slice();
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14];
      P[i] = X; P[i + 1] = Y; P[i + 2] = Z;
      min = [Math.min(min[0], X), Math.min(min[1], Y), Math.min(min[2], Z)];
      max = [Math.max(max[0], X), Math.max(max[1], Y), Math.max(max[2], Z)];
    }
    world.set(prim, P);
    const N = prim.getAttribute('NORMAL');
    if (N) {
      const Q = N.getArray().slice();
      for (let i = 0; i < Q.length; i += 3) {
        const x = Q[i], y = Q[i + 1], z = Q[i + 2];
        const X = m[0] * x + m[4] * y + m[8] * z, Y = m[1] * x + m[5] * y + m[9] * z, Z = m[2] * x + m[6] * y + m[10] * z, l = Math.hypot(X, Y, Z) || 1;
        Q[i] = X / l; Q[i + 1] = Y / l; Q[i + 2] = Z / l;
      }
      N.setArray(Q);
    }
  }
}
const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
for (const [prim, P] of world) {
  for (let i = 0; i < P.length; i += 3) { P[i] -= cx; P[i + 1] -= min[1]; P[i + 2] -= cz; }
  prim.getAttribute('POSITION').setArray(P);
}
for (const n of nodes) n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
for (const n of root.listNodes()) if (!n.getMesh()) n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);

// Textures shrunk (JPEG), by Pillow.
const PY = `import sys, io
from PIL import Image
size = int(sys.argv[1])
im = Image.open(io.BytesIO(sys.stdin.buffer.read()))
im.thumbnail((size, size), Image.LANCZOS)
out = io.BytesIO()
im.convert('RGB').save(out, 'JPEG', quality=90)
sys.stdout.buffer.write(out.getvalue())`;
for (const t of root.listTextures()) {
  const r = spawnSync('python3', ['-I', '-c', PY, String(SIZE)], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  t.setImage(new Uint8Array(r.stdout)).setMimeType('image/jpeg');
}
await doc.transform(dedup(), prune());
mkdirSync(dirname(out), { recursive: true });
await io.write(out, doc);
console.log(`wrote ${out}: ${total} triangles, size ${(max[0] - min[0]).toFixed(3)} x ${(max[1] - min[1]).toFixed(3)} x ${(max[2] - min[2]).toFixed(3)}`);
