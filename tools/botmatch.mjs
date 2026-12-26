// A whole match played by the CPU soldiers, as a test: node tools/botmatch.mjs [url] [--matches N] [--mode royale|team]
// Opens the game in headless Chromium (Playwright, as installed with the browser), deploys into a match and lets
// it run, many ticks at a time without drawing, with you kept alive and out of the way (your health topped up, not
// moving or shooting), so it's the bots that play it out: they land, loot, fight, follow the zone, die. Fails (exit
// 1) if the page throws, a match doesn't end within the time allowed, nobody gets killed, a soldier ends up below
// the ground or flung off the map, or the game logic per tick goes over the phone budget's normal-speed figure
// with margin. Prints a line per match: how long, kills, who was left, logic ms per tick.
// Start the game first (npm run dev), then: node tools/botmatch.mjs http://localhost:5173
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:5173/';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const MATCHES = +opt('matches', 1), MODE = opt('mode', 'royale');
const LIMIT = { gameSecs: +opt('secs', 900), logicMs: 12 }; // (logic: a generous ceiling for this machine, unthrottled)
const { chromium } = createRequire(import.meta.url)('playwright');

const fails = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (let m = 0; m < MATCHES; m++) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 360 } });
  await ctx.addInitScript((mode) => localStorage.setItem('battle.settings', JSON.stringify({ cardSeen: true, graphics: 'low', mode, stats: false, teamStart: 'ground' })), MODE);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 400)));
  await page.goto(url);
  await page.getByText('Deploy', { exact: false }).first().waitFor({ timeout: 900000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => document.querySelector('[data-a="deploy"]').click());
  await page.waitForFunction(() => document.body.classList.contains('playing') && window.__game?.loadMarks?.world, null, { timeout: 900000 });
  await page.evaluate(() => window.__game.endDrop?.(true));
  const res = { secs: 0, ms: [], over: false };
  // In chunks of 10 game seconds, so the page stays responsive and the run can be followed.
  while (res.secs < LIMIT.gameSecs && !res.over) {
    const r = await page.evaluate(() => {
      const G = window.__game, out = { bad: [] };
      const t0 = performance.now();
      for (let i = 0; i < 600; i++) {
        G.vitals.hp = 1e6; G.ctl.input.fire = false; // (you: alive, still, not shooting)
        if (G.ctl.dead) break;
        G.step(1 / 60, 1, false);
      }
      out.ms = (performance.now() - t0) / 600;
      const s = G.teamState();
      out.alive = s.bots.filter((b) => b[2] !== 'X').length;
      out.feed = s.feed.length;
      out.over = !!document.getElementById('results') || !!s.over || out.alive <= (s.zone ? 1 : 0); // (a battle royale: down to the last bot, who can't finish you off)
      for (const e of G.enemies) {
        if (e.dead) continue;
        const p = e.root.position, floor = G.solids.groundAt?.(p.x, p.z, p.y + 2) ?? 0;
        if (!Number.isFinite(p.x + p.y + p.z) || Math.abs(p.x) > 2000 || Math.abs(p.z) > 2000 || p.y < floor - 3) out.bad.push(`${e.name} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
      }
      out.kills = G.enemies.filter((e) => e.dead).length;
      out.meDead = G.ctl.dead;
      return out;
    });
    res.secs += 10; res.ms.push(r.ms); res.over = r.over; res.alive = r.alive; res.kills = r.kills;
    if (r.bad.length) fails.push(`match ${m + 1}: off the map / under the floor: ${r.bad.join('; ')}`);
    if (r.meDead) { fails.push(`match ${m + 1}: you died (kept alive on purpose)`); break; }
    process.stdout.write(`\r  match ${m + 1}: ${res.secs}s, ${r.alive} left, ${r.kills} down, ${r.ms.toFixed(1)} ms/tick   `);
  }
  const med = res.ms.sort((a, b) => a - b)[Math.floor(res.ms.length / 2)] ?? 0;
  console.log(`\nmatch ${m + 1} (${MODE}): ${res.over ? 'ended' : 'NOT ended'} after ${res.secs} game s, ${res.kills} down, ${res.alive} left, logic ${med.toFixed(2)} ms/tick (median)`);
  if (!res.over) fails.push(`match ${m + 1}: not over within ${LIMIT.gameSecs} game s`);
  if (!res.kills) fails.push(`match ${m + 1}: nobody was killed`);
  if (med > LIMIT.logicMs) fails.push(`match ${m + 1}: logic ${med.toFixed(1)} ms/tick (over ${LIMIT.logicMs})`);
  if (errors.length) fails.push(`match ${m + 1}: page errors:\n    ${[...new Set(errors)].join('\n    ')}`);
  await ctx.close();
}
await browser.close();
if (fails.length) { console.log('\nFAILED\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('\nall matches played through');
