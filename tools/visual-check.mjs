// Screenshot comparisons that catch visual breakage: node tools/visual-check.mjs [url] [--update] [--dir .visual]
// Renders a fixed set of views (VIEWS: the home screen, then the match from your start spot, looking four ways)
// the same way each time: the same random numbers (Math.random seeded), no CPU soldiers, you standing
// still. Small differences from frame to frame (the idle breathing, dust) stay under the threshold. Each is compared with its baseline, pixel by pixel in the browser itself (no
// extra packages): a view fails when more than VISUAL.maxShare of its pixels differ by more than VISUAL.tol (0..255,
// largest channel). For each failure a picture of the differences (in red) is written next to it, -diff.png.
// The first run, or --update, writes the baselines. They're kept out of git (.visual/ is ignored): make them on
// the machine that checks, from a build you trust, then check every change against them.
import { createRequire } from 'node:module';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const url = (args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const UPDATE = args.includes('--update'), DIR = opt('dir', '.visual');
export const VISUAL = { tol: 40, maxShare: 0.006, size: { width: 960, height: 540 } };
const { chromium } = createRequire(import.meta.url)('playwright');

// Each view: where you stand (on the table top, in the middle of the room) and which way the camera looks, set
// again right before each shot, so the spawn spot and anything that moved you don't matter. Your character is
// hidden: its idle motion is never at the same point twice (these shots check the map and the HUD).
const SPOT = [-7.6, 58.1, 65.8];
const VIEWS = [
  { name: 'home', home: true },
  { name: 'hud', look: [Math.PI, -0.1] },
  { name: 'room-left', look: [Math.PI + 1.3, -0.15] },
  { name: 'room-right', look: [Math.PI - 1.4, -0.2] },
  { name: 'room-down', look: [0, -0.6] },
];

mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: VISUAL.size, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  // the canvas keeps its last frame (for this check only): otherwise a screenshot can catch it just cleared, blank
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, o) { return get.call(this, type, /webgl/.test(type) ? { ...o, preserveDrawingBuffer: true } : o); };
  // the same random numbers each run (mulberry32), and the settings fixed
  let s = 0x9e3779b9; Math.random = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  localStorage.setItem('battle.settings', JSON.stringify({ cardSeen: true, graphics: 'medium', mode: 'solo', bots: 0, stats: false, timeOfDay: 'afternoon', motion: 'reduced', damageNumbers: false }));
});
const page = await ctx.newPage(), errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.getByText('Deploy', { exact: false }).first().waitFor({ timeout: 900000 });
await page.waitForTimeout(4000);

const shots = {};
const take = async (name) => { shots[name] = await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' }); };
await take('home');
await page.evaluate(() => document.querySelector('[data-a="deploy"]').click());
await page.waitForFunction(() => document.body.classList.contains('playing') && window.__game?.loadMarks?.world, null, { timeout: 900000 });
await page.evaluate(() => window.__game.endDrop?.(true));
await page.waitForTimeout(3000);
for (const v of VIEWS.filter((x) => !x.home)) {
  // put you there and keep you there while the camera, shadows and fade-ins settle. Shot live, with the game running.
  await page.evaluate(([spot, look]) => {
    const G = window.__game, place = () => { G.hero.root.position.set(...spot); G.ctl.vel.x = G.ctl.vel.z = 0; if ('vy' in G.ctl) G.ctl.vy = 0; G.setLook(...look); G.hero.root.visible = false; };
    place(); clearInterval(window.__visHold); window.__visHold = setInterval(place, 50);
  }, [SPOT, v.look]);
  await page.waitForTimeout(1500);
  await take(v.name);
}
await page.evaluate(() => clearInterval(window.__visHold));

// Compare, in a blank page: both pictures drawn on canvases, the pixels counted.
const cmp = await browser.newPage();
await cmp.setContent('<html><body></body></html>');
const results = [];
for (const [name, png] of Object.entries(shots)) {
  const base = join(DIR, name + '.png'), now = join(DIR, name + '-now.png');
  writeFileSync(now, png);
  if (UPDATE || !existsSync(base)) { writeFileSync(base, png); results.push({ name, status: 'baseline written' }); continue; }
  const r = await cmp.evaluate(async ([a, b, tol]) => {
    const img = async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return i; };
    const [A, B] = await Promise.all([img(a), img(b)]);
    if (A.width !== B.width || A.height !== B.height) return { size: `${A.width}x${A.height} vs ${B.width}x${B.height}` };
    const c = new OffscreenCanvas(A.width, A.height), g = c.getContext('2d');
    g.drawImage(A, 0, 0); const da = g.getImageData(0, 0, A.width, A.height).data;
    g.drawImage(B, 0, 0); const db = g.getImageData(0, 0, A.width, A.height);
    let n = 0; const d = db.data;
    for (let i = 0; i < d.length; i += 4) {
      const diff = Math.max(Math.abs(da[i] - d[i]), Math.abs(da[i + 1] - d[i + 1]), Math.abs(da[i + 2] - d[i + 2]));
      if (diff > tol) { n++; d[i] = 255; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 255; } else { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; d[i] = d[i + 1] = d[i + 2] = y * 0.35 + 160; }
    }
    g.putImageData(db, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' }), buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { share: n / (A.width * A.height), diff: btoa(s) };
  }, [readFileSync(base).toString('base64'), png.toString('base64'), VISUAL.tol]);
  if (r.size) { results.push({ name, status: 'FAIL', note: 'size changed: ' + r.size }); continue; }
  const bad = r.share > VISUAL.maxShare;
  if (bad) writeFileSync(join(DIR, name + '-diff.png'), Buffer.from(r.diff, 'base64'));
  results.push({ name, status: bad ? 'FAIL' : 'ok', note: (r.share * 100).toFixed(2) + '% of pixels differ' });
}
await browser.close();
for (const r of results) console.log(`${r.status.padEnd(16)} ${r.name}${r.note ? '  (' + r.note + ')' : ''}`);
if (errors.length) console.log('page errors:\n  ' + errors.join('\n  '));
const failed = results.some((r) => r.status === 'FAIL') || errors.length;
console.log(failed ? `\nFAILED (pictures in ${DIR}/)` : '\nno visual changes');
process.exit(failed ? 1 : 0);
