// Packs the forest from the Map-Oldhouse1 release (a-forest-3-with-a-road-at-night-for-game.zip)
// into public/models/forest.glb and forest-lite.glb. Usage: node tools/pack-forest.mjs <unzipped folder>
// It bakes the FBX in headless Chromium with three.js (tools/pack-forest.html).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, quantize } from '@gltf-transform/functions';
const { chromium } = createRequire(import.meta.url)('playwright');

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-forest.mjs <unzipped forest folder>');
const fbx = join(src, 'source', readdirSync(join(src, 'source')).find((f) => f.endsWith('.fbx')));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const server = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let file = null;
  if (u === '/forest/forest.fbx') file = fbx;
  else if (u.startsWith('/forest/')) { // textures the FBX names (a .jpg may ship as .jpeg)
    const name = u.slice(8).split('/').pop();
    file = [name, name.replace(/\.jpg$/, '.jpeg')].map((f) => join(src, 'textures', f)).find(existsSync);
  } else if (u === '/' || u === '/pack-forest.html') file = 'tools/pack-forest.html';
  else if (u.startsWith('/node_modules/')) file = '.' + u;
  if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
let failed = null;
page.on('pageerror', (e) => { failed = e.message; });
// forest.glb for desktops; forest-lite.glb for phones and Low graphics (1024 textures, no normal maps:
// a quarter of the texture memory, so the phone's GPU doesn't run out and drop textures).
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, q] of [['forest', ''], ['forest-lite', '?lite']]) {
  failed = null;
  await page.goto(`http://localhost:${port}/pack-forest.html${q}`);
  for (let t = 0; !(await page.evaluate(() => !!window.result)); t++) {
    if (failed || t > 600) { console.error('failed:', failed || 'timeout'); await browser.close(); server.close(); process.exit(1); }
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  const r = await page.evaluate(() => window.result);
  // Smaller vertices (KHR_mesh_quantization) and no duplicates.
  const doc = await io.readBinary(new Uint8Array(Buffer.from(r.b64, 'base64')));
  await doc.transform(dedup(), quantize({ quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 12 }));
  if (!q) {
    writeFileSync('public/textures/ground/forest-splat.png', Buffer.from(r.splat, 'base64'));
    // How the forest's own (x, z) in metres maps onto the mask: u = a x + b z + c (and v), for the game's scatter and footsteps.
    writeFileSync('public/textures/ground/forest-splat.json', JSON.stringify({ u: r.fit.u.map((x) => +x.toPrecision(6)), v: r.fit.v.map((x) => +x.toPrecision(6)), size: r.size.map((x) => +x.toFixed(2)), road: 12 }) + '\n');
    console.log('uv fit', r.fit);
  }
  const out = `public/models/${name}.glb`;
  writeFileSync(out, await io.writeBinary(doc));
  console.log(out, 'triangles', r.info, 'size (m)', r.size.map((x) => x.toFixed(1)).join(' x '), 'bytes', readFileSync(out).length);
}
await browser.close();
server.close();
