// GLB (float positions/uv/normals, 32- or 16-bit indices, one mesh) -> simplify.cpp input; normalised: foot at the origin, 1 tall.
//   node tools/simplify/glb2bin.cjs in.glb out.bin
const fs = require('fs');
const b = fs.readFileSync(process.argv[2]); const len = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + len)); const bin = b.slice(20 + len + 8);
const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  const off = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
  if (a.componentType === 5123) return Uint32Array.from(new Uint16Array(bin.buffer.slice(off, off + a.count * n * 2))); // 16-bit indices (a packed model)
  const C = a.componentType === 5126 ? Float32Array : Uint32Array; return new C(bin.buffer.slice(off, off + a.count * n * 4)); };
const pr = j.meshes[0].primitives[0];
const P = acc(pr.attributes.POSITION), U = acc(pr.attributes.TEXCOORD_0), N = acc(pr.attributes.NORMAL), I = acc(pr.indices);
let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
const h = hi - lo; let sx = 0, sz = 0, n = 0;
for (let i = 0; i < P.length; i += 3) if (P[i + 1] < lo + h * 0.03) { sx += P[i]; sz += P[i + 2]; n++; }
const cx = sx / n, cz = sz / n;
for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - cx) / h; P[i + 1] = (P[i + 1] - lo) / h; P[i + 2] = (P[i + 2] - cz) / h; }
const hd = Buffer.alloc(8); hd.writeUInt32LE(P.length / 3, 0); hd.writeUInt32LE(I.length, 4);
fs.writeFileSync(process.argv[3], Buffer.concat([hd, Buffer.from(P.buffer), Buffer.from(U.buffer), Buffer.from(N.buffer), Buffer.from(I.buffer)]));
console.log('verts', P.length / 3, 'tris', I.length / 3, 'source height', h.toFixed(3), 'foot', cx.toFixed(3), cz.toFixed(3));
