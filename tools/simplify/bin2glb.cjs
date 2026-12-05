// simplify.cpp output + JPEG textures -> a plain GLB (one mesh 'tall-pine', double-sided, rough, non-metal).
//   node tools/simplify/bin2glb.cjs mesh.bin out.glb color.jpg [normal.jpg]
const fs = require('fs');
const [, , inBin, out, colorJpg, normalJpg] = process.argv;
const b = fs.readFileSync(inBin), nv = b.readUInt32LE(0), ni = b.readUInt32LE(4);
let o = 8; const take = (n, C) => { const a = new C(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * 4)); o += n * 4; return a; };
const P = take(nv * 3, Float32Array), U = take(nv * 2, Float32Array), N = take(nv * 3, Float32Array), I = take(ni, Uint32Array);
for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
const idx = nv < 65536 ? Uint16Array.from(I) : I;
const parts = [], views = [];
let off = 0;
const pad4 = (buf) => { const p = (4 - (buf.length % 4)) % 4; return p ? Buffer.concat([buf, Buffer.alloc(p)]) : buf; };
const addView = (buf, target) => { const bb = pad4(Buffer.from(buf)); views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) }); parts.push(bb); off += bb.length; return views.length - 1; };
const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
const vP = addView(Buffer.from(P.buffer), 34962), vN = addView(Buffer.from(N.buffer), 34962), vU = addView(Buffer.from(U.buffer), 34962), vI = addView(Buffer.from(idx.buffer), 34963);
const images = [], textures = [];
for (const f of [colorJpg, normalJpg].filter(Boolean)) { images.push({ mimeType: 'image/jpeg', bufferView: addView(fs.readFileSync(f)) }); textures.push({ source: images.length - 1, sampler: 0 }); }
const mat = { name: 'tall-pine', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.95 } };
if (normalJpg) mat.normalTexture = { index: 1 };
const json = {
  asset: { version: '2.0', generator: 'Battle tools/simplify' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'tall-pine', mesh: 0 }],
  meshes: [{ name: 'tall-pine', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  materials: [mat], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], images, textures,
  accessors: [
    { bufferView: vP, componentType: 5126, count: nv, type: 'VEC3', min, max },
    { bufferView: vN, componentType: 5126, count: nv, type: 'VEC3' },
    { bufferView: vU, componentType: 5126, count: nv, type: 'VEC2' },
    { bufferView: vI, componentType: idx instanceof Uint16Array ? 5123 : 5125, count: ni, type: 'SCALAR' },
  ],
  bufferViews: views, buffers: [{ byteLength: off }],
};
const jb = pad4(Buffer.from(JSON.stringify(json)).toString().padEnd(0) && Buffer.from(JSON.stringify(json)));
const jpad = Buffer.concat([Buffer.from(JSON.stringify(json)), Buffer.alloc((4 - (Buffer.byteLength(JSON.stringify(json)) % 4)) % 4, 0x20)]);
const binb = Buffer.concat(parts);
const hdr = Buffer.alloc(12); hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(12 + 8 + jpad.length + 8 + binb.length, 8);
const ch = (len, type) => { const c = Buffer.alloc(8); c.writeUInt32LE(len, 0); c.writeUInt32LE(type, 4); return c; };
fs.writeFileSync(out, Buffer.concat([hdr, ch(jpad.length, 0x4e4f534a), jpad, ch(binb.length, 0x004e4942), binb]));
console.log(out, nv, 'verts', ni / 3, 'tris', (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
