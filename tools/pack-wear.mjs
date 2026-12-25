// The Rookie's wearables, from Blender to the game: each one tools/pack-wear.py fitted and skinned
// (raw/bald/wear/<item>.glb and <item>.json) becomes public/models/wear/<item>.glb (pictures up to 1024) and
// <item>-lite.glb (512), with what the game needs in the file's extras: which body points it covers (hide) and
// its bones' names (bones: its JOINTS_0 count in that list). player/wear.js reads them. The body's shapes
// copied onto it (info.shapes: the Rookie's corrective and muscle shapes) become its morph targets, by name.
//   node tools/pack-wear.mjs raw/bald/wear [item ...]
//   node tools/ktx2.mjs public/models/wear/*.glb      (then: the pictures compressed on the graphics card)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, dedup } from '@gltf-transform/functions';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [dir, ...only] = process.argv.slice(2);
if (!dir) { console.error('usage: node tools/pack-wear.mjs raw/bald/wear [item ...]'); process.exit(1); }
const items = only.length ? only : readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const out = 'public/models/wear';
mkdirSync(out, { recursive: true });

// A picture made no bigger than max a side (Pillow), as a JPEG (colour) or PNG (with see-through parts).
const PY = `import sys, io
from PIL import Image
m = int(sys.argv[1]); im = Image.open(io.BytesIO(sys.stdin.buffer.read()))
if max(im.size) > m: im = im.resize((min(m, im.width), min(m, im.height)), Image.LANCZOS)
b = io.BytesIO()
if im.mode in ('RGBA', 'LA', 'P') and im.convert('RGBA').getextrema()[3][0] < 255: im.convert('RGBA').save(b, 'PNG', optimize=True)
else: im.convert('RGB').save(b, 'JPEG', quality=88)
sys.stdout.buffer.write(b.getvalue())`;
const shrink = (buf, max) => {
  const r = spawnSync('python3', ['-I', '-c', PY, String(max)], { input: Buffer.from(buf), maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(r.stdout);
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const item of items) {
  const info = JSON.parse(readFileSync(join(dir, item + '.json'), 'utf8'));
  for (const [suffix, max] of [['', 1024], ['-lite', 512]]) {
    const doc = await io.read(join(dir, item + '.glb'));
    const root = doc.getRoot();
    for (const n of root.listNodes()) if (n.getMesh()) n.setExtras({ kind: info.kind, hide: info.hide, bones: info.bones }); // (three: the mesh's userData)
    for (const t of root.listTextures()) {
      const img = t.getImage();
      if (!img) continue;
      const small = shrink(img, max);
      t.setImage(small).setMimeType(small[0] === 0x89 ? 'image/png' : 'image/jpeg');
    }
    // the weights as glTF's own four a point (JOINTS_0: a bone's place in the bones list, a byte; WEIGHTS_0: to
    // 1/255), or none if they all only hold what the game assumes anyway (the bones list's first, wholly)
    for (const m of root.listMeshes()) for (const pr of m.listPrimitives()) {
      const n = pr.getAttribute('POSITION').getCount(), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
      let any = false;
      for (let k = 0; k < 4; k++) {
        const ja = pr.getAttribute(`_J${k}`)?.getArray(), wa = pr.getAttribute(`_W${k}`)?.getArray();
        for (let i = 0; i < n; i++) {
          const j = ja ? Math.round(ja[i]) : 0, w = wa ? wa[i] : (k ? 0 : 1);
          J[i * 4 + k] = j; W[i * 4 + k] = Math.round(w * 255);
          if (j !== 0 || Math.abs(w - (k ? 0 : 1)) > 1e-3) any = true;
        }
        for (const nm of [`_J${k}`, `_W${k}`]) { const a = pr.getAttribute(nm); if (a) { pr.setAttribute(nm, null); a.dispose(); } }
      }
      if (!any) continue;
      for (let i = 0; i < n; i++) { // (the bytes still add up to 255)
        const o = i * 4, s = W[o] + W[o + 1] + W[o + 2] + W[o + 3];
        if (s !== 255) { let big = o; for (let c = 1; c < 4; c++) if (W[o + c] > W[big]) big = o + c; W[big] += 255 - s; }
      }
      const buf = root.listBuffers()[0];
      pr.setAttribute('JOINTS_0', doc.createAccessor('joints').setType('VEC4').setArray(J).setBuffer(buf));
      pr.setAttribute('WEIGHTS_0', doc.createAccessor('weights').setType('VEC4').setArray(W).setNormalized(true).setBuffer(buf));
    }
    // the shapes: each point's offset found by where it is (to 0.05 mm)
    const names = Object.keys(info.shapes ?? {});
    if (names.length) {
      const cell = (x) => Math.round(x * 20000), grid = new Map();
      for (const name of names) for (const [q, d] of info.shapes[name]) { const k = q.map(cell).join(','); (grid.get(k) || grid.set(k, []).get(k)).push([name, q, d]); }
      for (const m of root.listMeshes()) {
        for (const pr of m.listPrimitives()) {
          const P = pr.getAttribute('POSITION'), n = P.getCount(), arrs = Object.fromEntries(names.map((nm) => [nm, new Float32Array(n * 3)])), v = [0, 0, 0];
          for (let i = 0; i < n; i++) {
            P.getElement(i, v);
            const c = v.map(cell);
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
              for (const [nm, q, d] of grid.get([c[0] + dx, c[1] + dy, c[2] + dz].join(',')) ?? []) if (Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]) < 6e-5) arrs[nm].set(d, i * 3);
            }
          }
          for (const nm of names) pr.addTarget(doc.createPrimitiveTarget(nm).setAttribute('POSITION', doc.createAccessor(nm).setType('VEC3').setArray(arrs[nm]).setSparse(true).setBuffer(root.listBuffers()[0])));
        }
        m.setWeights(names.map(() => 0)).setExtras({ ...m.getExtras(), targetNames: names });
      }
    }
    await doc.transform(dedup(), prune(), weld());
    const file = join(out, item + suffix + '.glb');
    await io.write(file, doc);
    console.log(file, (readFileSync(file).length / 1024).toFixed(0), 'KB');
  }
}
