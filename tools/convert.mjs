// Usage: node tools/convert.mjs  (with `npx vite` running on :5173)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';
const mode = process.argv[2] ?? 'convert';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.text()));
await page.goto('http://localhost:5173/tools/convert.html');
await page.waitForFunction(() => window.ready);
if (mode === 'inspect') {
  for (const f of ['character', 'rifle_idle', 'rifle_run'])
    console.log(f, JSON.stringify(await page.evaluate((u) => window.inspect(u), `/raw/${f}.fbx`), null, 1));
} else {
  const b64 = await page.evaluate(() => window.convert({
    character: '/raw/character.fbx',
    clips: { idle: '/raw/rifle_idle.fbx', run: '/raw/rifle_run.fbx' },
    maxTex: 1024,
  }));
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/soldier.glb', buf);
  console.log('wrote public/models/soldier.glb', (buf.length / 1e6).toFixed(2), 'MB');
}
await browser.close();
