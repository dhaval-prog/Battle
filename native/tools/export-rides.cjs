// Exports from the running web game what the native build places the way the game does: the ascenders
// (cable foot and top, the way to the platform, its deck height, where you step off), the zip-line (its two
// ends, its sag, where you get on), where the jetpack lies at the start, and where the loot crates stand (the
// marked spots and the snow peaks' own). Writes native/assets/world/rides.json.
//
//   npm run dev                                (the game, on http://localhost:5173)
//   node native/tools/export-rides.cjs [url]   (Playwright with Chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'assets', 'world', 'rides.json');

(async () => {
  const url = process.argv[2] || 'http://localhost:5173/';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() => localStorage.setItem('battle.settings', JSON.stringify({ graphics: 'low', bots: 3, cardSeen: true })));
  await p.goto(url);
  await p.waitForSelector('#loading.hidden', { state: 'attached', timeout: 600000 });
  await p.waitForFunction(() => __game.loadMarks.world && __game.ctl?.ascenders?.length && __game.lootBoxes, null, { timeout: 600000, polling: 500 });
  // (the crates are put out for a match: one started and left)
  await p.evaluate(() => { __game.setMode?.('play'); });
  await p.waitForFunction(() => __game.lootBoxes.boxes.length > 0 || true, null, { timeout: 30000 });
  const data = await p.evaluate(() => {
    const g = __game, v = (x) => x ? [x.x, x.y, x.z].map((n) => Math.round(n * 1000) / 1000) : null;
    const jet = g.gearDrops?.items?.find((i) => i.def?.kind === 'jetpack');
    return {
      ascenders: g.ctl.ascenders.map((a) => ({ foot: v(a.foot), top: v(a.top), dir: v(a.dir), deck: a.deck, exit: v(a.exit) })),
      ziplines: (g.ctl.ziplines ?? []).map((z) => ({ from: v(z.from), to: v(z.to), sag: z.sag, board: v(z.board), dir: v(z.dir), length: z.length })),
      jetpack: jet ? v(jet.ground?.position ?? jet.at) : null,
      crates: g.lootBoxes.boxes.map((b) => [...v(b.pos), Math.round(b.yaw * 1000) / 1000]),
    };
  });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
  console.log('wrote rides.json:', data.ascenders.length, 'ascenders,', data.ziplines.length, 'zip-lines,', data.crates.length, 'crates, jetpack', data.jetpack);
  await b.close();
})();
