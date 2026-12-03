// Renders the explosion fire/smoke flipbooks into public/fx/*.webp.
// Usage: start `npx vite` (port 5173), then `node tools/flipbook.mjs`.
// Needs Python 3 with Pillow for the WebP encoding.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const SIZE = 1024, GRID = 8;
mkdirSync('public/fx', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:5173/tools/flipbook.html');
await page.waitForFunction(() => window.ready);
for (const kind of ['fire', 'smoke']) {
  const t0 = Date.now();
  const b64 = await page.evaluate(([k, s, g]) => window.render(k, s, g), [kind, SIZE, GRID]);
  const raw = `raw/${kind}.rgba`;
  writeFileSync(raw, Buffer.from(b64, 'base64'));
  // RGBA rows come bottom-up from WebGL: flip, then save as WebP.
  execFileSync('python3', ['-c', `
from PIL import Image
im = Image.frombytes('RGBA', (${SIZE}, ${SIZE}), open('${raw}', 'rb').read()).transpose(Image.FLIP_TOP_BOTTOM)
im.save('public/fx/${kind}.webp', quality=88, method=6)
im.save('raw/${kind}.png')
`]);
  console.log(kind, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
await browser.close();
