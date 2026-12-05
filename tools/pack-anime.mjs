// Packs three models from the Anime_Assets release for the game.
//   node tools/pack-anime.mjs <folder with Bush.glb and Wooden_Watchtower_texture.glb>
// then compress the textures: node tools/ktx2.mjs public/models/bushes*.glb public/models/watch-tower.glb
//  - bushes.glb / bushes-lite.glb: Bush.glb is one sheet of 31 plants (leafy bushes, grass clumps on moss,
//    mossy mounds, two long vines). It is split into its pieces (triangles that share corners); the vines and a
//    stray scrap are left out. Each piece is its own node, "bush-<n>", foot (the middle of its base) at the
//    origin, in metres (SCALE), simplified (meshoptimizer) to a size that can stand hundreds of times.
//  - The grass is drawn as crossed cards from a picture of it: tools/pack-grass-card.mjs.
//  - watch-tower.glb: the wooden watchtower with its stairs, TOWER m tall, foot at the origin; stairs on +x.
// Colour and normal maps kept (resized; the lite copies have no normal map); metal/roughness and emissive maps
// dropped (all plants and wood: rough, not metal, nothing glows).
// Needs: npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions, and Python 3 with Pillow.
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-anime.mjs <folder>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

const SCALE = 7;   // the bush sheet's units -> metres (a leafy bush about 2.8 m across, 2 m tall)
const TOWER = 12;  // the watchtower's height in metres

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
// One material: colour (and normal) map resized, rough and not metal.
function material(m, size, normal) {
  m.setMetallicFactor(0).setRoughnessFactor(0.95).setMetallicRoughnessTexture(null).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  m.getBaseColorTexture().setImage(resize(m.getBaseColorTexture().getImage(), size)).setMimeType('image/jpeg');
  if (normal && m.getNormalTexture()) m.getNormalTexture().setImage(resize(m.getNormalTexture().getImage(), size)).setMimeType('image/jpeg');
  else m.setNormalTexture(null);
}
// Simplifies indices (triangles of pos/uv) to about `tris`, keeping the texture apart: the uv counts in the error, so texture seams stay put.
function simplify(idx, pos, uv, tris, error = 0.05) {
  if (idx.length / 3 <= tris) return idx;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, uv, 2, [4, 4], null, tris * 3, error, ['Prune', 'Permissive']);
  return out;
}
// The triangles of one primitive, grouped into pieces that share corners: [[triangle index, ...], ...].
function pieces(pos, idx) {
  const n = pos.length / 3, key = new Map(), rep = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    let r = key.get(k); if (r === undefined) key.set(k, r = i); rep[i] = r;
  }
  const par = Int32Array.from({ length: n }, (_, i) => i);
  const f = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = f(rep[idx[t]]); par[f(rep[idx[t + 1]])] = a; par[f(rep[idx[t + 2]])] = a; }
  const groups = new Map();
  for (let t = 0; t < idx.length; t += 3) { const r = f(rep[idx[t]]); (groups.get(r) ?? groups.set(r, []).get(r)).push(t); }
  return [...groups.values()];
}
// A new primitive in doc from triangles (indices into the source arrays), moved so its foot is at the
// origin and scaled by k. Returns it.
function primitive(doc, mat, pos, nor, uv, idx, k) {
  const used = new Map(), P = [], N = [], U = [], I = [];
  for (const v of idx) {
    let j = used.get(v);
    if (j === undefined) { used.set(v, j = used.size); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); U.push(uv[v * 2], uv[v * 2 + 1]); }
    I.push(j);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - cx) * k; P[i + 1] = (P[i + 1] - y0) * k; P[i + 2] = (P[i + 2] - cz) * k; }
  const buf = doc.getRoot().listBuffers()[0];
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
  return doc.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))).setIndices(acc('SCALAR', new Uint32Array(I)));
}

// Reads a one-mesh model and returns its doc, material, and welded arrays.
async function open(file) {
  const doc = await io.read(join(src, file));
  await doc.transform(weld());
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  return {
    doc, prim, mat: prim.getMaterial(),
    pos: new Float32Array(prim.getAttribute('POSITION').getArray()), nor: new Float32Array(prim.getAttribute('NORMAL').getArray()),
    uv: new Float32Array(prim.getAttribute('TEXCOORD_0').getArray()), idx: new Uint32Array(prim.getIndices().getArray()),
  };
}
// Replaces the scene with one node per [name, primitive].
function rebuild(doc, parts) {
  const root = doc.getRoot(), scene = root.listScenes()[0];
  for (const n of root.listNodes()) n.dispose();
  for (const m of root.listMeshes()) m.dispose();
  for (const [name, prim] of parts) scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}
async function write(doc, file) {
  await doc.transform(prune(), dedup(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  await io.write(join('public/models', file), doc);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
  console.log(file, doc.getRoot().listNodes().length, 'nodes', tris, 'triangles');
}

// ---- bushes ---------------------------------------------------------------------------------------
for (const [file, share, tex, normal] of [['bushes.glb', 0.02, 1024, true], ['bushes-lite.glb', 0.008, 512, false]]) {
  const { doc, mat, pos, nor, uv, idx } = await open('Bush.glb');
  material(mat, tex, normal);
  const parts = [];
  for (const tris of pieces(pos, idx)) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const t of tris) for (let c = 0; c < 3; c++) { const v = idx[t + c] * 3; x0 = Math.min(x0, pos[v]); x1 = Math.max(x1, pos[v]); z0 = Math.min(z0, pos[v + 2]); z1 = Math.max(z1, pos[v + 2]); }
    const w = Math.max(x1 - x0, z1 - z0);
    if (tris.length < 1000 || w > 0.6) continue; // a stray scrap; the long vines
    const sub = new Uint32Array(tris.length * 3);
    tris.forEach((t, i) => { sub[i * 3] = idx[t]; sub[i * 3 + 1] = idx[t + 1]; sub[i * 3 + 2] = idx[t + 2]; });
    const target = Math.round(Math.min(1500 * share / 0.02, Math.max(120, tris.length * share)));
    parts.push({ cz: (z0 + z1) / 2, cx: (x0 + x1) / 2, prim: primitive(doc, mat, pos, nor, uv, simplify(sub, pos, uv, target), SCALE) });
  }
  parts.sort((a, b) => a.cz - b.cz || a.cx - b.cx);
  rebuild(doc, parts.map((p, i) => [`bush-${i}`, p.prim]));
  await write(doc, file);
}

// ---- watchtower -----------------------------------------------------------------------------------
{
  const { doc, mat, pos, nor, uv, idx } = await open('Wooden_Watchtower_texture.glb');
  material(mat, 1024, true);
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { y0 = Math.min(y0, pos[i]); y1 = Math.max(y1, pos[i]); }
  rebuild(doc, [['watch-tower', primitive(doc, mat, pos, nor, uv, idx, TOWER / (y1 - y0))]]);
  await write(doc, 'watch-tower.glb');
  const b = getBounds(doc.getRoot().listScenes()[0]);
  console.log('watch tower', b.min.map((v) => v.toFixed(2)), b.max.map((v) => v.toFixed(2)));
}
