// Converts the Mixamo FBX files in raw/ into public/models/soldier.glb.
// Usage: start `npx vite` (port 5173), then `node tools/convert.mjs [gun|grenade|inspect]`.
// Animations: every .fbx in raw/anims/ (file name -> clip name, spaces -> _).
import { createRequire } from 'node:module';
import { readdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const mode = process.argv[2] ?? 'convert'; // convert | gun | grenade | inspect | gear-inspect [urls] | bag | scope | scope4x | bandage | helmet | bag-hd | swat
const KEEP = +(process.argv[3] ?? 0.2); // bag: share of triangles kept
const clips = {};
for (const f of readdirSync('raw/anims').filter((f) => f.endsWith('.fbx')).sort()) {
  clips[f.replace(/\.fbx$/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')] = '/raw/anims/' + encodeURIComponent(f);
}

// Props for the character (largest side in metres, texture size).
const GEAR = {
  // Hunting Bag by Harrison Sikora (Sketchfab Standard licence): about 38 cm tall, simplified for phones.
  bag: { url: '/raw/gear/hunting_bag.glb', size: 0.38, maxTex: 1024, name: 'bag', keep: KEEP, parts: [2] }, // the bag body only (no long strap, knife or side pouches)
  // High graphics on desktops: twice the detail and 2048 textures (phones keep the plain bag).
  'bag-hd': { url: '/raw/gear/hunting_bag.glb', size: 0.38, maxTex: 2048, name: 'bag', keep: 0.5, parts: [2] },
  // Aimpoint Reddot Scope by assassin_47 (Sketchfab, CC BY 4.0): about 12 cm long.
  scope: { url: '/raw/gear/aimpoint_reddot_scope.glb', size: 0.12, maxTex: 512, name: 'scope' },
  // Scope by Dries Deryckere (Sketchfab, CC BY 4.0): a 4x scope, about 16 cm long.
  scope4x: { url: '/raw/gear/scope4x.glb', size: 0.16, maxTex: 1024, name: 'scope4x' },
  // Bandage Roll by Tactical_Gamer (Sketchfab, CC BY 4.0): about 7.5 cm.
  bandage: { url: '/raw/gear/bandage_roll.glb', size: 0.075, maxTex: 512, name: 'bandage' },
  // Recon Helmet by McCarthy3D (Sketchfab, CC BY 4.0): sized to the head in the game.
  helmet: { url: '/raw/gear/recon_helmet.glb', size: 0.3, maxTex: 1024, name: 'helmet' },
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.text()));
await page.goto('http://localhost:5173/tools/convert.html');
await page.waitForFunction(() => window.ready);
if (mode === 'gun') {
  // Toon M416 by faroface (Sketchfab, CC BY 4.0). Points in metres from the centre.
  const b64 = await page.evaluate((a) => window.convertGun(a), {
    url: '/raw/gun/toon_m416.glb', length: 0.85, maxTex: 1024,
    grip: [0, -0.0274, -0.128], muzzle: [0, 0.0731, 0.422],
  });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/m416.glb', buf);
  console.log('wrote public/models/m416.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'grenade') {
  // MK2 Grenade by Pixel (Sketchfab, CC BY 4.0). A real Mk2 is ~11.5 cm tall.
  const b64 = await page.evaluate((a) => window.convertProp(a), { url: '/raw/gun/mk2_grenade.glb', size: 0.115, maxTex: 512, name: 'grenade' });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/grenade.glb', buf);
  console.log('wrote public/models/grenade.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'gear-inspect') {
  for (const u of (process.argv[3] ? process.argv[3].split(',') : ['/raw/gear/hunting_bag.glb', '/raw/gear/aimpoint_reddot_scope.glb'])) console.log(u, JSON.stringify(await page.evaluate((u) => window.gearInspect(u), u), null, 1));
} else if (GEAR[mode]) {
  const a = GEAR[mode];
  const b64 = await page.evaluate((a) => window.convertGear(a), a);
  const buf = Buffer.from(b64, 'base64');
  writeFileSync(`public/models/${mode}.glb`, buf);
  console.log(`wrote public/models/${mode}.glb`, (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'swat') {
  // S.W.A.T. Operator by Mateusz Woliński (Sketchfab, CC BY 4.0), with the soldier's animations.
  // swat-hd: desktops on High (2048 textures); swat: phones on High (1024, an iPhone's memory
  // can't take the 2048 set); swat-lite: Low.
  for (const [file, maxTex] of [['swat-hd.glb', 2048], ['swat.glb', 1024], ['swat-lite.glb', 512]]) {
    const b64 = await page.evaluate((a) => window.convertChar(a), { url: '/raw/chars/swat.glb', clipsFrom: '/models/soldier-lite.glb', maxTex, drop: ['^part_2_low'] });
    const buf = Buffer.from(b64, 'base64');
    writeFileSync('public/models/' + file, buf);
    console.log('wrote public/models/' + file, (buf.length / 1e6).toFixed(2), 'MB');
  }
} else if (mode === 'inspect') {
  console.log(JSON.stringify(await page.evaluate((u) => window.inspect(u), '/raw/character.fbx'), null, 1));
} else {
  console.log(Object.keys(clips).length, 'clips:', Object.keys(clips).join(', '));
  // High graphics (2048px textures) and low graphics (1024px) versions.
  for (const [file, maxTex] of [['soldier.glb', 2048], ['soldier-lite.glb', 1024]]) {
    const b64 = await page.evaluate((a) => window.convert(a), { character: '/raw/character.fbx', clips, maxTex, orm: '/raw/orm.jpg' });
    const buf = Buffer.from(b64, 'base64');
    writeFileSync('public/models/' + file, buf);
    console.log('wrote public/models/' + file, (buf.length / 1e6).toFixed(2), 'MB');
  }
}
await browser.close();
