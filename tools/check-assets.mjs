// Checks every model the game loads (public/models/**/*.glb) against its budget: file size, triangles, the largest
// texture, its size in the world (bounds, from the meshes' own min/max scaled by the nodes over them) and, for
// clip packs, the clips. Reads only each file's header and the image headers inside it: fast, no browser.
//
//   node tools/check-assets.mjs            a table of every model and any budget it breaks (exit 0)
//   node tools/check-assets.mjs --strict   the same, exit 1 if any breaks its budget (for CI / before a commit)
//   node tools/check-assets.mjs path.glb   just these files
//
// The budgets (KIND): by where a model lives and its name. See docs/CONTENT_PIPELINE.md for the import steps.
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, basename } from 'path';

const ROOT = new URL('..', import.meta.url).pathname;
const MODELS = join(ROOT, 'public/models');

// Budgets by kind. tex: the largest texture's longest side (px); tris: triangles; mb: file size; height: the model's
// height in metres, [min, max], when it's placed as it is (null: not checked).
export const KIND = {
  characterLite: { test: (f) => /-lite\.glb$/.test(f) && isCharacter(f), tex: 1024, tris: 40000, mb: 5.5, height: null },
  character: { test: (f) => isCharacter(f), tex: 2048, tris: 60000, mb: 12, height: null },
  clips: { test: (f) => /(anims|moves|jump|roll|prone|skydive|stairs|hang|cover|zip|unarmed)\.glb$/.test(f), tex: 0, tris: 0, mb: 8, height: null },
  lite: { test: (f) => /-(lite|far)\.glb$/.test(f), tex: 1024, tris: 40000, mb: 6, height: null },
  building: { test: (f) => /(houses|town|bldg|house|tower|corner|garage)/i.test(f), tex: 2048, tris: 150000, mb: 16, height: [2, 40] },
  map: { test: (f) => /(room|forest)\.glb$/.test(f), tex: 2048, tris: 400000, mb: 24, height: null },
  prop: { test: () => true, tex: 2048, tris: 80000, mb: 10, height: null },
};
function isCharacter(f) {
  const b = basename(f).replace(/-lite\.glb$/, '.glb');
  return /^(soldier|cyborg|chacha|chachi|clerk|explorer|islander|lady|papa|vera|rookie|bela)\.glb$/.test(b);
}
export const kindOf = (f) => Object.entries(KIND).find(([, k]) => k.test(f))[0];

// The JSON and binary chunks of a .glb.
export function readGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a glb');
  let o = 12, json = null, bin = null;
  while (o < buf.length) {
    const len = buf.readUInt32LE(o), type = buf.readUInt32LE(o + 4), data = buf.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    o += 8 + len;
  }
  return { json, bin };
}

// An embedded image's width and height from its header (PNG, JPEG, WebP, KTX2), or null.
export function imageSize(b) {
  if (!b || b.length < 32) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)]; // PNG
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: the first start-of-frame
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1], len = b.readUInt16BE(o + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(o + 7), b.readUInt16BE(o + 5)];
      o += 2 + len;
    }
    return null;
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const f = b.toString('ascii', 12, 16);
    if (f === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (f === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (f === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  }
  if (b[0] === 0xab && b.toString('ascii', 1, 7) === 'KTX 20') return [b.readUInt32LE(20), b.readUInt32LE(24)]; // KTX2
  return null;
}

// What's in a model: triangles, textures (largest side), bounds (m), clips.
export function inspect(buf) {
  const { json: J, bin } = readGlb(buf);
  let tris = 0;
  const meshTris = (J.meshes ?? []).map((m) => m.primitives.reduce((s, p) => {
    const mode = p.mode ?? 4, n = p.indices !== undefined ? J.accessors[p.indices].count : J.accessors[p.attributes.POSITION]?.count ?? 0;
    return s + (mode === 4 ? n / 3 : 0);
  }, 0));
  // Bounds: each mesh's POSITION min/max through its node's world matrix (translation and scale; rotations about y
  // and the usual ±90° about x for Z-up exports are handled by taking the box's corners through the full matrix).
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i + j * 4] += a[i + k * 4] * b[k + j * 4]; return r; };
  const local = (n) => {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
  };
  const walk = (i, parent, seen = new Set()) => {
    if (seen.has(i)) return; seen.add(i);
    const n = J.nodes[i], M = mul(parent, local(n));
    if (n.mesh !== undefined) {
      tris += meshTris[n.mesh];
      for (const p of J.meshes[n.mesh].primitives) {
        const a = J.accessors[p.attributes.POSITION];
        if (!a?.min) continue;
        for (let c = 0; c < 8; c++) {
          const v = [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], c & 4 ? a.max[2] : a.min[2]];
          for (let k = 0; k < 3; k++) {
            const w = M[k] * v[0] + M[k + 4] * v[1] + M[k + 8] * v[2] + M[k + 12];
            box.min[k] = Math.min(box.min[k], w); box.max[k] = Math.max(box.max[k], w);
          }
        }
      }
    }
    for (const ch of n.children ?? []) walk(ch, M, seen);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of J.scenes?.[J.scene ?? 0]?.nodes ?? []) walk(r, I);
  const tex = (J.images ?? []).map((im) => {
    if (im.bufferView === undefined || !bin) return null;
    const v = J.bufferViews[im.bufferView];
    return imageSize(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  });
  const biggest = Math.max(0, ...tex.filter(Boolean).map(([w, h]) => Math.max(w, h)));
  const clips = (J.animations ?? []).map((a) => {
    let d = 0; for (const s of a.samplers) d = Math.max(d, J.accessors[s.input].max?.[0] ?? 0);
    return [a.name, +d.toFixed(2)];
  });
  const size = box.min[0] === Infinity ? null : box.max.map((v, k) => +(v - box.min[k]).toFixed(2));
  return { tris: Math.round(tris), textures: tex.length, biggest, size, clips, skinned: (J.skins ?? []).length > 0 };
}

// What breaks the model's budget: a list of plain sentences (empty: within budget).
export function problems(file, info, bytes) {
  const k = KIND[kindOf(file)], out = [];
  if (bytes / 1e6 > k.mb) out.push(`file ${(bytes / 1e6).toFixed(1)} MB > ${k.mb} MB`);
  if (k.tris && info.tris > k.tris) out.push(`${info.tris} triangles > ${k.tris}`);
  if (!k.tris && info.tris > 0) out.push(`clip pack carries ${info.tris} triangles of mesh (clips only, please)`);
  if (k.tex && info.biggest > k.tex) out.push(`texture ${info.biggest}px > ${k.tex}px`);
  if (!k.tex && info.textures > 0) out.push(`clip pack carries ${info.textures} textures`);
  if (k.height && info.size && info.size[1] < 1000 && (info.size[1] < k.height[0] || info.size[1] > k.height[1])) out.push(`${info.size[1]} m tall, outside ${k.height[0]}-${k.height[1]} m (scale?)`);
  if (info.biggest && (info.biggest & (info.biggest - 1))) out.push(`texture ${info.biggest}px is not a power of two (mipmaps)`);
  if (/clips/.test(kindOf(file)) && info.clips.some(([, d]) => d === 0)) out.push('a clip with no length');
  return out;
}

function* glbs(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* glbs(p);
    else if (n.endsWith('.glb')) yield p;
  }
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const args = process.argv.slice(2), strict = args.includes('--strict');
  const files = args.filter((a) => !a.startsWith('--'));
  let bad = 0;
  for (const f of files.length ? files : [...glbs(MODELS)]) {
    const buf = readFileSync(f), rel = relative(ROOT, f);
    let info;
    try { info = inspect(buf); } catch (e) { console.log(`✗ ${rel}: ${e.message}`); bad++; continue; }
    const p = problems(rel, info, buf.length);
    if (p.length) bad++;
    const size = info.size ? info.size.join('×') + ' m' : '-';
    console.log(`${p.length ? '✗' : '✓'} ${rel.padEnd(52)} ${kindOf(rel).padEnd(13)} ${(buf.length / 1e6).toFixed(1).padStart(5)} MB ${String(info.tris).padStart(7)} tris  tex ${String(info.biggest || '-').padStart(4)}  ${size}${info.clips.length ? `  ${info.clips.length} clips` : ''}`);
    for (const s of p) console.log(`    ${s}`);
    if (info.size && Math.max(...info.size) > 1000) console.log('    (in its source units, over 1 km as it is: the game scales it when it loads; check it in game)');
  }
  console.log(bad ? `\n${bad} model(s) over budget` : '\nall within budget');
  if (strict && bad) process.exit(1);
}
