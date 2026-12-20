// Writes the map's collision for the multiplayer server (server/map/collision.bin; see src/net/mapdata.js)
// from the game itself: it opens the game in a headless browser, waits for the whole map to load, and packs
// what world/solids.js holds. Run it after any change to the map (houses, walls, trees, ascenders),
// then deploy the server again.
//
//   npm run dev                      (the game, on http://localhost:5173)
//   node tools/export-map.cjs [url]  (needs Playwright with Chromium: npm i -g playwright && npx playwright install chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const url = process.argv[2] || 'http://localhost:5173/';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  // (Performance graphics loads fastest; the collision is the same on every setting.)
  await p.addInitScript(() => localStorage.setItem('battle.settings', JSON.stringify({ graphics: 'low' })));
  await p.goto(url);
  await p.waitForSelector('#loading.hidden', { state: 'attached', timeout: 600000 });
  await p.evaluate(() => { const g = __game; g.renderer.render = () => {}; if (g.composer) g.composer.render = () => {}; });
  await p.evaluate(() => __game.loadWorld()); // (the map loads only when it's wanted: on Deploy)
  await p.waitForFunction(() => __game.loadMarks.world, null, { timeout: 600000, polling: 500 });
  const r = await p.evaluate(async () => {
    const m = await import('/src/net/mapdata.js');
    const s = __game.solids, t0 = performance.now();
    const bytes = m.packMap({ pos: s.pos, see: s.see, furn: s.furn, live: m.liveIds(s), paths: s.ascents ?? [] });
    const ms = performance.now() - t0;
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { b64: btoa(bin), hash: m.mapHash(bytes), ms, tris: new DataView(bytes.buffer).getUint32(4, true), paths: s.ascents?.length ?? 0 };
  });
  await b.close();
  const out = path.join(__dirname, '..', 'server', 'map', 'collision.bin');
  const buf = Buffer.from(r.b64, 'base64');
  fs.writeFileSync(out, buf);
  fs.writeFileSync(path.join(__dirname, '..', 'server', 'map', 'collision.json'), JSON.stringify({ hash: r.hash, triangles: r.tris, paths: r.paths, bytes: buf.length }, null, 2) + '\n');
  console.log(`${out}: ${r.tris} triangles, ${r.paths} climb paths, ${(buf.length / 1024).toFixed(0)} KB, fingerprint ${r.hash} (packed in ${r.ms.toFixed(0)} ms)`);
})().catch((e) => { console.error(e); process.exit(1); });
