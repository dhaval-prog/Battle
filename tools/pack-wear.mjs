// The Rookie's wearables, from Blender to the game: each one tools/pack-wear.py fitted and skinned
// (raw/bald/wear/<item>.glb and <item>.json) becomes public/models/wear/<item>.glb (pictures up to 1024) and
// <item>-lite.glb (512), with what the game needs in the file's extras: which body points it covers (hide) and
// its bones' names (bones: its _J0.._J3 attributes count in that list). player/wear.js reads them.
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
    // (weights that only hold what the game assumes anyway are left out: the hair's, all on the head)
    for (const m of root.listMeshes()) for (const pr of m.listPrimitives()) for (const k of [0, 1, 2, 3]) for (const [name, def] of [[`_J${k}`, 0], [`_W${k}`, k ? 0 : 1]]) {
      const a = pr.getAttribute(name);
      if (a && a.getArray().every((x) => x === def)) { pr.setAttribute(name, null); a.dispose(); }
    }
    await doc.transform(dedup(), prune(), weld());
    const file = join(out, item + suffix + '.glb');
    await io.write(file, doc);
    console.log(file, (readFileSync(file).length / 1024).toFixed(0), 'KB');
  }
}
