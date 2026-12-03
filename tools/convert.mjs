// Converts the Mixamo FBX files in raw/ into public/models/soldier.glb.
// Usage: start `npx vite` (port 5173), then `node tools/convert.mjs [inspect]`.
// Animations: every .fbx in raw/anims/ (file name -> clip name, spaces -> _).
import { createRequire } from 'node:module';
import { readdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const mode = process.argv[2] ?? 'convert';
const clips = {};
for (const f of readdirSync('raw/anims').filter((f) => f.endsWith('.fbx')).sort()) {
  clips[f.replace(/\.fbx$/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')] = '/raw/anims/' + encodeURIComponent(f);
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.text()));
await page.goto('http://localhost:5173/tools/convert.html');
await page.waitForFunction(() => window.ready);
if (mode === 'inspect') {
  console.log(JSON.stringify(await page.evaluate((u) => window.inspect(u), '/raw/character.fbx'), null, 1));
} else {
  console.log(Object.keys(clips).length, 'clips:', Object.keys(clips).join(', '));
  const b64 = await page.evaluate((clips) => window.convert({ character: '/raw/character.fbx', clips, maxTex: 1024 }), clips);
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/soldier.glb', buf);
  console.log('wrote public/models/soldier.glb', (buf.length / 1e6).toFixed(2), 'MB');
}
await browser.close();
