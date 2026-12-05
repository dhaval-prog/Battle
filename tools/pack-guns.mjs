// Packs the guns and the grenade from the "Gun" release for the game:
//   node tools/pack-guns.mjs <folder with Thompson_Submachine_Gun_20261108_texture.glb, Plasma_pistol.glb, Grenade.glb>
// then compress the textures: node tools/ktx2.mjs public/models/tommy.glb public/models/pistol.glb public/models/grenade.glb
//  - tommy.glb: the Thompson submachine gun (the main gun), 85 cm long.
//  - pistol.glb: the plasma pistol (the second gun), 34 cm long.
//  - grenade.glb: the round bomb with its fuse, 12 cm across.
// A gun is in the game's held frame: in metres, the pistol grip (where the right hand holds it) at the
// origin, the barrel along +Z, its top +Y (its right side -X). Empty nodes under it mark the muzzle
// ("muzzle"), where the left hand holds it ("gripL") and the eye behind its sights ("eye"); the Thompson
// also marks the top of its receiver, where the scopes sit ("rail"). Each source model is one mesh with
// its barrel along -X: it is simplified (meshoptimizer) and turned and scaled into that frame.
// Colour, normal and metal/roughness maps kept (resized); the -lite copies are not made (the guns are small).
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions, and Python 3 with Pillow.
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-guns.mjs <folder>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// Each model: source file, output name, triangles, texture size, how long it is in metres (its longest
// side), and points measured on the source (its own units, barrel along -X): the grip, and the marks.
const MODELS = [
  {
    file: 'Thompson_Submachine_Gun_20261108_texture.glb', name: 'tommy', tris: 26000, tex: 1024, size: 0.85,
    grip: [0.30, -0.083, 0], // the rear pistol grip, a hand's width under the receiver
    marks: { muzzle: [-0.96, 0.144, 0], gripL: [-0.22, -0.06, 0.012], eye: [0.52, 0.27, 0], rail: [0.05, 0.169, 0] },
  },
  {
    file: 'Plasma_pistol.glb', name: 'pistol', tris: 30000, tex: 1024, size: 0.34,
    grip: [0.72, -0.2, 0],
    marks: { muzzle: [-0.95, 0.19, 0], gripL: [0.74, -0.27, 0.16], eye: [1.25, 0.6, 0] },
  },
  { file: 'Grenade.glb', name: 'grenade', tris: 9000, tex: 512, size: 0.12, centre: true },
];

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

for (const M of MODELS) {
  const doc = await io.read(join(src, M.file));
  const root = doc.getRoot();
  await doc.transform(weld());
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
  const nor = new Float32Array(prim.getAttribute('NORMAL').getArray());
  const uv = new Float32Array(prim.getAttribute('TEXCOORD_0').getArray());
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(prim.getIndices().getArray()), pos, 3, uv, 2, [2, 2], null, M.tris * 3, 0.01, []);
  // Only the corners still in use, turned and scaled into the held frame.
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[i + a]); hi[a] = Math.max(hi[a], pos[i + a]); }
  const k = M.size / Math.max(...hi.map((h, a) => h - lo[a]));
  const g = M.centre ? lo.map((l, a) => (l + hi[a]) / 2) : M.grip;
  // Barrel -X -> +Z: (x, y, z) -> (z, y, -x) (a quarter turn about Y), from the grip, scaled.
  const tf = (x, y, z) => [(z - g[2]) * k, (y - g[1]) * k, -(x - g[0]) * k];
  const used = new Map(), P = [], N = [], U = [], I = [];
  for (const v of idx) {
    let j = used.get(v);
    if (j === undefined) {
      used.set(v, (j = used.size));
      P.push(...tf(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
      N.push(nor[v * 3 + 2], nor[v * 3 + 1], -nor[v * 3]);
      U.push(uv[v * 2], uv[v * 2 + 1]);
    }
    I.push(j);
  }
  const buf = root.listBuffers()[0];
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
  for (const sem of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(sem)) prim.setAttribute(sem, null);
  prim.setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))).setIndices(acc('SCALAR', new Uint32Array(I)));
  // The scene: <name> (the held frame) holding the mesh and the marks.
  const scene = root.listScenes()[0];
  const mesh = root.listMeshes()[0].setName(M.name);
  for (const n of root.listNodes()) n.dispose();
  const top = doc.createNode(M.name);
  top.addChild(doc.createNode(M.name + '-mesh').setMesh(mesh));
  for (const [mark, p] of Object.entries(M.marks ?? {})) top.addChild(doc.createNode(mark).setTranslation(tf(...p)));
  scene.addChild(top);
  // Materials: textures resized, nothing glows.
  for (const m of root.listMaterials()) {
    m.setName(M.name).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
    for (const t of [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture()]) if (t) t.setImage(resize(t.getImage(), M.tex)).setMimeType('image/jpeg');
  }
  await doc.transform(prune({ keepLeaves: true }), dedup(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  await io.write(join('public/models', M.name + '.glb'), doc);
  const marks = Object.entries(M.marks ?? {}).map(([n, p]) => `${n} ${tf(...p).map((v) => v.toFixed(3)).join(' ')}`).join('; ');
  console.log(`${M.name}.glb: ${I.length / 3} triangles (error ${err.toFixed(4)}), ${(k * 100).toFixed(2)} cm per unit; ${marks}`);
}
