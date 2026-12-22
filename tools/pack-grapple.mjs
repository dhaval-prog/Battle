// Packs the grappling hook launcher (the project owner's Grapple_Gun.glb, a Meshy model: one mesh, 1.13 M
// triangles, 1.9 m long; the barrel along -X, the hook in its mouth, the top +Y) into public/models/grapple-gun.glb:
//   node tools/pack-grapple.mjs <Grapple_Gun.glb> [out]
//  - simplified to about 1.5% of its triangles (about 17 k); textures 1024 (colour, normal) and 512 (metal /
//    roughness), JPEG;
//  - the lettering printed on its body (another product's name) and the blue badges painted out of the colour
//    texture: on the receiver, light marks on the dark metal are flattened to the metal round them; the blue
//    badges (nothing else on it is blue), the light glyphs on them too, to the dark metal;
//  - in the game's held frame (world/ropeSwing.js HookLauncher): sized by K, the grip, where the right hand holds
//    it, at the origin; the barrel +Z, the top +Y, its right side -X. Two meshes over the same vertices: "grapple-body"
//    and "grapple-head" (the hook in the muzzle, every triangle ahead of the barrel's mouth: hidden while it's out on
//    the rope, and the flying hook is a copy of it). Empty nodes: "muzzle" (the barrel's mouth, where the rope comes
//    out: the head's foot) and "gripL" (where the left hand steadies it, under the barrel).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out = 'public/models/grapple-gun.glb'] = process.argv.slice(2);
if (!src) throw new Error('usage: node tools/pack-grapple.mjs <Grapple_Gun.glb> [out]');
// In the source (its own units): the palm on the pistol grip; the barrel's mouth; the left hand under the barrel.
const GRIP = [0.47, -0.14, 0], MUZZLE = [-0.4, 0.13, 0], GRIPL = [-0.12, -0.02, 0];
const HEAD_X = -0.4; // triangles wholly ahead of this (x below it): the hook
const LETTERS = { x: [-0.32, 0.22], y: [-0.06, 0.3] }; // the receiver, where the lettering is
const K = 0.4; // (0.76 m long: about the Thompson's size)
const tf = ([x, y, z]) => [(z - GRIP[2]) * K, (y - GRIP[1]) * K, -(x - GRIP[0]) * K]; // (a quarter turn about Y)

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const doc = await io.read(src);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.015, error: 0.002 }), dedup(), prune());
const root = doc.getRoot(), scene = root.listScenes()[0];
const node = root.listNodes().find((n) => n.getMesh());
const prim = node.getMesh().listPrimitives()[0];
const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0');
const idx = prim.getIndices().getArray();
const P = (i) => pos.getElement(i, []);
const mat = prim.getMaterial();

// The colour texture, cleaned: rasterize the receiver's triangles into a mask in its UV space.
const base = mat.getBaseColorTexture();
const img = sharp(Buffer.from(base.getImage()));
const { width: W, height: H } = await img.metadata();
const px = new Uint8Array(await img.removeAlpha().raw().toBuffer());
const mask = new Uint8Array(W * H);
for (let t = 0; t < idx.length; t += 3) {
  const v = [idx[t], idx[t + 1], idx[t + 2]];
  const c = [0, 1, 2].map((j) => (P(v[0])[j] + P(v[1])[j] + P(v[2])[j]) / 3);
  if (c[0] < LETTERS.x[0] || c[0] > LETTERS.x[1] || c[1] < LETTERS.y[0] || c[1] > LETTERS.y[1]) continue;
  const q = v.map((i) => { const u = uv.getElement(i, []); return [u[0] * W, u[1] * H]; });
  const x0 = Math.max(0, Math.floor(Math.min(q[0][0], q[1][0], q[2][0])) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0][0], q[1][0], q[2][0])) + 1);
  const y0 = Math.max(0, Math.floor(Math.min(q[0][1], q[1][1], q[2][1])) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1])) + 1);
  const d = (q[1][1] - q[2][1]) * (q[0][0] - q[2][0]) + (q[2][0] - q[1][0]) * (q[0][1] - q[2][1]);
  if (Math.abs(d) < 1e-9) continue;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const a = ((q[1][1] - q[2][1]) * (x - q[2][0]) + (q[2][0] - q[1][0]) * (y - q[2][1])) / d;
    const b = ((q[2][1] - q[0][1]) * (x - q[2][0]) + (q[0][0] - q[2][0]) * (y - q[2][1])) / d;
    if (a >= -0.05 && b >= -0.05 && a + b <= 1.05) mask[y * W + x] = 1;
  }
}
const lum = (i) => 0.3 * px[i * 3] + 0.59 * px[i * 3 + 1] + 0.11 * px[i * 3 + 2];
const L = []; for (let i = 0; i < W * H; i++) if (mask[i]) L.push(lum(i));
L.sort((a, b) => a - b);
const metal = L[Math.floor(L.length * 0.4)] ?? 50, cut = metal + 38;
let fixed = 0;
// (the metal round a light mark: the median of the dark texels near it, in the mask)
const near = (x, y) => {
  const s = [];
  for (let r = 3; r <= 24 && s.length < 12; r += 3) for (let dy = -r; dy <= r; dy += r) for (let dx = -r; dx <= r; dx += r) {
    const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const j = yy * W + xx; if (mask[j] && lum(j) < cut) s.push(j);
  }
  if (!s.length) return null;
  s.sort((a, b) => lum(a) - lum(b)); return s[s.length >> 1];
};
// (the badges: every blue texel, and the light glyph inside each, within BADGE texels of the blue)
const BADGE = 10, blue = new Uint8Array(W * H), badge = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) if (px[i * 3 + 2] > px[i * 3] + 30 && px[i * 3 + 2] > px[i * 3 + 1] + 10) blue[i] = 1;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!blue[y * W + x]) continue;
  for (let dy = -BADGE; dy <= BADGE; dy++) for (let dx = -BADGE; dx <= BADGE; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) badge[yy * W + xx] = 1; }
}
const out8 = px.slice();
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
  let j = -1;
  if (blue[i] || (badge[i] && lum(i) > cut)) j = -2; // (a badge, anywhere: to the dark metal)
  else if (mask[i] && lum(i) > cut) j = near(x, y) ?? -2;
  if (j === -1) continue;
  fixed++;
  if (j === -2) { out8[i * 3] = out8[i * 3 + 1] = out8[i * 3 + 2] = metal; continue; }
  out8[i * 3] = px[j * 3]; out8[i * 3 + 1] = px[j * 3 + 1]; out8[i * 3 + 2] = px[j * 3 + 2];
}
base.setImage(new Uint8Array(await sharp(Buffer.from(out8), { raw: { width: W, height: H, channels: 3 } }).resize(1024, 1024).jpeg({ quality: 85 }).toBuffer())).setMimeType('image/jpeg');
for (const [tex, size, q] of [[mat.getNormalTexture(), 1024, 90], [mat.getMetallicRoughnessTexture(), 512, 85]]) {
  if (!tex) continue;
  tex.setImage(new Uint8Array(await sharp(Buffer.from(tex.getImage())).resize(size, size).removeAlpha().jpeg({ quality: q }).toBuffer())).setMimeType('image/jpeg');
}

// Into the held frame: the vertices themselves (no node transforms), the normals turned with them.
const headTris = [], bodyTris = [];
for (let t = 0; t < idx.length; t += 3) {
  const ahead = [0, 1, 2].every((j) => P(idx[t + j])[0] < HEAD_X);
  (ahead ? headTris : bodyTris).push(idx[t], idx[t + 1], idx[t + 2]);
}
const pa = pos.getArray().slice(), na = nor ? nor.getArray().slice() : null;
for (let i = 0; i < pa.length; i += 3) {
  const p = tf([pa[i], pa[i + 1], pa[i + 2]]); pa[i] = p[0]; pa[i + 1] = p[1]; pa[i + 2] = p[2];
  if (na) { const x = na[i], z = na[i + 2]; na[i] = z; na[i + 2] = -x; }
}
pos.setArray(pa); if (nor) nor.setArray(na);
const tangent = prim.getAttribute('TANGENT'); if (tangent) prim.setAttribute('TANGENT', null);
const IdxType = idx.constructor;
prim.getIndices().setArray(new IdxType(bodyTris));
const headPrim = doc.createPrimitive().setMaterial(mat).setIndices(doc.createAccessor().setType('SCALAR').setArray(new IdxType(headTris)).setBuffer(prim.getIndices().getBuffer()));
for (const s of prim.listSemantics()) headPrim.setAttribute(s, prim.getAttribute(s));
for (const n of scene.listChildren()) scene.removeChild(n);
const top = doc.createNode('grapple-gun');
const body = doc.createNode('grapple-body').setMesh(node.getMesh().setName('grapple-body'));
const head = doc.createNode('grapple-head').setMesh(doc.createMesh('grapple-head').addPrimitive(headPrim));
top.addChild(body).addChild(head)
  .addChild(doc.createNode('muzzle').setTranslation(tf(MUZZLE)))
  .addChild(doc.createNode('gripL').setTranslation(tf(GRIPL)));
scene.addChild(top);
node.dispose();
await doc.transform(prune({ keepLeaves: true }));
await io.write(out, doc);
console.log('wrote', out, 'body', bodyTris.length / 3, 'head', headTris.length / 3, 'triangles; texels painted', fixed, 'metal', metal.toFixed(0));
