// Makes the grass card: a picture of the "grass blade models" patch (grass_blade_models_texture.glb,
// Anime_Assets release) from the side, on a see-through background, for the grass on the ground
// (world/grass.js draws each patch as three crossed cards with it).
//   node tools/pack-grass-card.mjs raw/anime/grass.glb
// Writes public/textures/grass-card.png (1024 x 512) and grass-card-lite.png (512 x 256), and prints the
// patch's size in its own units (the card's width : height).
// It is drawn flat (its colours only, no light or shade): the game lights the cards itself.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-grass-card.mjs <grass.glb>');
const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = 1024, H = 512;
const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(W, H); r.setClearColor(0, 0); r.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(r.domElement);
const g = (await new GLTFLoader().loadAsync('/grass.glb')).scene;
// Its colours only: each material swapped for an unlit one with the same colour map.
g.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ map: o.material.map, side: THREE.DoubleSide }); });
const s = new THREE.Scene(); s.add(g);
const b = new THREE.Box3().setFromObject(g), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
// From the side (looking along -z), the patch filling the picture's width (its foot at the bottom edge).
const w = size.x, h = w * H / W;
const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -10, 10);
cam.position.set(c.x, b.min.y, c.z + 5); cam.lookAt(c.x, b.min.y, c.z);
r.render(s, cam);
window.result = { png: r.domElement.toDataURL('image/png'), size: [size.x, size.y, size.z], fill: size.y / h };
</script></body></html>`;
const server = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let body = null, type = 'application/octet-stream';
  if (u === '/') { body = PAGE; type = 'text/html'; }
  else if (u === '/grass.glb') body = readFileSync(src);
  else if (u.startsWith('/node_modules/') && existsSync('.' + u)) { body = readFileSync('.' + u); type = 'text/javascript'; }
  if (body === null) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': type }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.result, null, { timeout: 600000 });
const r = await page.evaluate(() => window.result);
await browser.close(); server.close();
const png = Buffer.from(r.png.split(',')[1], 'base64');
writeFileSync('public/textures/grass-card.png', png);
// The lite copy, half size (Pillow).
const py = spawnSync('python3', ['-I', '-c', `import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())); im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
out = io.BytesIO(); im.save(out, 'PNG', optimize=True); sys.stdout.buffer.write(out.getvalue())`], { input: png, maxBuffer: 1 << 28 });
if (py.status !== 0) throw new Error(py.stderr.toString());
writeFileSync('public/textures/grass-card-lite.png', py.stdout);
console.log('patch size (units)', r.size.map((x) => x.toFixed(3)).join(' x '), 'height fills', (r.fill * 100).toFixed(0) + '% of the card');
