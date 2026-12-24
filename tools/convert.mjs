// Converts the Mixamo FBX files in raw/ into public/models/soldier.glb.
// Usage: start `npx vite` (port 5173), then `node tools/convert.mjs [gun|grenade|prone|inspect]`.
// Animations: every .fbx in raw/anims/ (file name -> clip name, spaces -> _).
import { createRequire } from 'node:module';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const mode = process.argv[2] ?? 'convert'; // convert | gun | grenade | inspect | gear-inspect [urls] | bag | scope | scope4x | bandage | helmet | bag-hd | armor | gloves | armour-fit | shotgun
const KEEP = +(process.argv[3] ?? 0.2); // bag: share of triangles kept
const clips = {};
for (const f of (existsSync('raw/anims') ? readdirSync('raw/anims') : []).filter((f) => f.endsWith('.fbx')).sort()) {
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
  // M4 Super 90 by 8sianDude (Sketchfab, CC BY 4.0): the second gun, carried on the back. About 1 m long
  // (the loose 12-gauge shell left out).
  // Military Armor by Exactly (Sketchfab, CC BY 4.0): a plate carrier, fitted to the body in the game.
  // (armor / gloves: prepared into raw/gear/*-prep.glb, then `armour-fit` fits and rigs them to the
  // soldier and writes public/models/armour.glb.)
  armor: { url: '/raw/gear/military_armor.glb', size: 1, maxTex: 1024, name: 'armor', out: 'raw/gear/armor-prep.glb' },
  // Tactical Combat Gloves by Exactly (Sketchfab, CC BY 4.0): a pair, fitted and rigged to the hands in the game.
  gloves: { url: '/raw/gear/combat_gloves.glb', size: 1, maxTex: 1024, name: 'gloves', out: 'raw/gear/gloves-prep.glb' },
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.text()));
await page.goto('http://localhost:' + (process.env.PORT ?? 5173) + '/tools/convert.html');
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
  const out = a.out ?? `public/models/${mode}.glb`;
  writeFileSync(out, buf);
  console.log(`wrote ${out}`, (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'armour-fit') {
  // Body armour fitted and rigged to the soldier once, here (too slow to do on phones at load).
  const b64 = await page.evaluate((a) => window.fitArmour(a), { soldier: '/public/models/soldier.glb', vest: '/raw/gear/armor-prep.glb', gloves: '/raw/gear/gloves-prep.glb' });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/armour.glb', buf);
  console.log('wrote public/models/armour.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'prone') {
  // Prone clips (Prone.Animation.zip in the Map-Oldhouse1 release, unzipped into raw/prone/): skeleton + clips.
  const prone = {};
  for (const f of readdirSync('raw/prone').filter((f) => f.endsWith('.fbx')).sort()) {
    prone[f.replace(/\.fbx$/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')] = '/raw/prone/' + encodeURIComponent(f);
  }
  const b64 = await page.evaluate((a) => window.convertAnims(a), { clips: prone });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/prone.glb', buf);
  console.log('wrote public/models/prone.glb', Object.keys(prone).join(', '), (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'rifle2') {
  // The 60 fps rifle clips (Required.Animation.zip in the Animations release, unzipped into
  // raw/packs2/Required Animation/): public/models/rifle2.glb, swapped in for the soldier's own by name.
  // Only the rifle clips: Idle, Walking, Running, Jumping and Jumping Down are unarmed (the rifle hangs
  // loose), Rifle Jump has the jump's height baked in, and Crouch Walking doesn't match the other crouch
  // directions. File -> clip name in the game.
  const dir = 'raw/packs2/Required Animation';
  const USE = { 'Idle Aiming': 'idle_aiming', 'Firing Rifle-4': 'firing_rifle', 'Sprint Forward': 'sprint_forward',
    'Idle Crouching': 'idle_crouching', Reloading: 'reloading', 'Toss Grenade': 'toss_grenade', 'Jump Loop': 'jump_loop',
    'Strafe Left': 'strafe_aim_left', 'Strafe Right': 'strafe_aim_right', 'Run And Throw Grenade': 'run_throw_grenade' };
  const r2 = {};
  for (const [f, name] of Object.entries(USE)) r2[name] = '/' + dir.split('/').map(encodeURIComponent).join('/') + '/' + encodeURIComponent(f + '.fbx');
  const b64 = await page.evaluate((a) => window.convertAnims(a), { clips: r2 });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/rifle2.glb', buf);
  console.log('wrote public/models/rifle2.glb', Object.keys(r2).join(', '), (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'drop') {
  // The drop from the plane: skydiving and diving head first (a Meshy "All animation" FBX, the one without a
  // skin, put at raw/drop/anims.fbx), and the landing roll and flip (raw/drop/roll.fbx, its hips' moves kept
  // so it goes down to the ground): public/models/skydive.glb.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [
    { url: '/raw/drop/anims.fbx', pick: { Skydive: 'skydive', Skydive_2: 'skydive_2' } },
    { url: '/raw/drop/roll.fbx', pick: { Sprint_Roll_and_Flip: 'roll' }, hips: 102.55 },
  ] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/skydive.glb', buf);
  console.log('wrote public/models/skydive.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'roll') {
  // The standing and crouched forward rolls: a Mixamo "Running Dive Roll" (Running.Dive.Roll.fbx in the
  // Animations release, put at raw/roll/dive.fbx), its hips' height kept (the game takes their way forward off
  // and moves the body itself, by the clip's own pace: player/character.js DIVE_ROLL): public/models/roll.glb.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [{ url: '/raw/roll/dive.fbx', pick: { 'mixamo.com': 'dive_roll' }, hips: 102.55 }] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/roll.glb', buf);
  console.log('wrote public/models/roll.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'jump') {
  // Jumping on the sprint: a Mixamo "Running Jump" (Running_Jump.fbx, put at raw/jump/running_jump.fbx), its
  // hips' moves kept (the game takes their way forward off, keeps their height): public/models/jump.glb.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [{ url: '/raw/jump/running_jump.fbx', pick: { 'mixamo.com': 'run_jump' }, hips: 102.55, center: true }] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/jump.glb', buf);
  console.log('wrote public/models/jump.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'hang') {
  // Catching a ledge: a "Hang and Push with Foot" (bones mixamorig<Bone>, in metres; put at raw/hang/hang_push.fbx),
  // its hips' moves kept (scaled to the soldier): public/models/hang.glb.
  // Hanging on from the ledge (LEDGE), still: the project owner's "Grab Wall Midair Idle" (raw/hang/grab_wall.glb, a
  // model with its clip; bones mixamorig<Bone>, in metres), looping: `hang_idle`.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [
    { url: '/raw/hang/hang_push.fbx', pick: { Hang_and_Push_with_Foot: 'hang_push' }, hips: 102.55, center: true, rest: true },
    { url: '/raw/hang/grab_wall.glb', pick: { Grab_Wall_Midair_Idle: 'hang_idle' }, hips: 102.55, center: true },
  ] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/hang.glb', buf);
  console.log('wrote public/models/hang.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'climb') {
  // The mantle: a Mixamo "Sprint To Wall Climb" (put at raw/mantle/wall_climb.fbx: a sprint, a foot up the wall,
  // the hands onto a top 2.43 m up and over onto it), its hips' moves kept (the game moves the body along them,
  // fitted to the wall: character.js WALL_CLIMB): public/models/climb.glb.
  // (Now the project owner's "Sprint To Wall Climb-2", raw/mantle/wall_climb2.fbx: the same climb made on a body
  // with its hips at 1.0 m, not 1.03; scaled to the soldier it's the same path, so WALL_CLIMB's times hold.)
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [{ url: '/raw/mantle/wall_climb2.fbx', pick: { 'mixamo.com': 'wall_climb' }, hips: 102.55, center: true }] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/climb.glb', buf);
  console.log('wrote public/models/climb.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'zip') {
  // Riding the ascender (the zip line) up and down: a Mixamo "Rope Hang Idle" (bones mixamorig<Bone>, in metres;
  // put at raw/zip/rope_hang.fbx), hanging off both hands, its hips at the soldier's height at rest; and swinging
  // on the grappling rope: the project owner's Mixamo "Rope Swinging" (raw/zip/rope_swing.fbx, bones
  // mixamorig1<Bone>), the same way: public/models/zip.glb.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [
    { url: '/raw/zip/rope_hang.fbx', pick: { Rope_Hang_Idle: 'rope_hang' }, hips: 102.55, center: true, rest: true },
    { url: '/raw/zip/rope_swing.fbx', pick: { 'mixamo.com': 'rope_swing' }, hips: 102.55, center: true, rest: true },
  ] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/zip.glb', buf);
  console.log('wrote public/models/zip.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'moves') {
  // The project owner's Mixamo clips (raw/moves/, bones mixamorig1<Bone>, the hips 1.0 m up), the hips' moves kept
  // (the game takes their way along the ground off): crouch-walking left and right (`walk_crouching_left` and
  // `_right`, in place of the soldier's own), a jump while strafing left (`strafe_jump_left`; right: its mirror
  // image), the shouldered strafes (`strafe_aim_left` and `_right`, in place of rifle2's), the pistol's strafes
  // (`strafe_pistol_left`, `_right`) and going through a window (`window_vault`: the vault). public/models/moves.glb,
  // swapped in by name (main.js).
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [
    { url: '/raw/moves/crouch_strafe_left.fbx', pick: { 'mixamo.com': 'walk_crouching_left' }, hips: 102.55, center: true },
    { url: '/raw/moves/crouch_strafe_right.fbx', pick: { 'mixamo.com': 'walk_crouching_right' }, hips: 102.55, center: true },
    { url: '/raw/moves/strafe_left.fbx', pick: { 'mixamo.com': 'strafe_aim_left' }, hips: 102.55, center: true },
    { url: '/raw/moves/pistol_strafe_left.fbx', pick: { 'mixamo.com': 'strafe_pistol_left' }, hips: 102.55, center: true },
    { url: '/raw/moves/pistol_strafe_right.fbx', pick: { 'mixamo.com': 'strafe_pistol_right' }, hips: 102.55, center: true },
    { url: '/raw/moves/window.fbx', pick: { 'mixamo.com': 'window_vault' }, hips: 102.55, center: true },
    { url: '/raw/moves/strafe_jump_left.fbx', pick: { 'mixamo.com': 'strafe_jump_left' }, hips: 102.55, center: true },
    { url: '/raw/moves/strafe_right.fbx', pick: { 'mixamo.com': 'strafe_aim_right' }, hips: 102.55, center: true },
  ] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/moves.glb', buf);
  console.log('wrote public/models/moves.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'stairs') {
  // Running up stairs: a Mixamo "Running Up Stairs" (put at raw/stairs/run_up.fbx), its hips' moves kept (the game
  // takes the way forward off and the climb out of their height: character.js). Running down stairs plays
  // `stairs_down` the same way if a looping one is added here (a second pack, pick { 'mixamo.com': 'stairs_down' });
  // the "Descending Stairs" supplied (raw/stairs/down.fbx, 0.4 s) steps off into a deep crouch rather than running
  // on down, so it isn't used: running down stays on the run. Writes public/models/stairs.glb.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [
    { url: '/raw/stairs/run_up.fbx', pick: { 'mixamo.com': 'stairs_up' }, hips: 102.55, center: true },
  ] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/stairs.glb', buf);
  console.log('wrote public/models/stairs.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'unarmed') {
  // Running with nothing in the hands (a Mixamo "Running" FBX at raw/anims2/running.fbx, 6 m/s, hips kept):
  // public/models/unarmed.glb, played when no gun is held.
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs: [{ url: '/raw/anims2/running.fbx', pick: { 'mixamo.com': 'run_empty' }, hips: true }] });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/unarmed.glb', buf);
  console.log('wrote public/models/unarmed.glb', (buf.length / 1e6).toFixed(2), 'MB');
} else if (mode === 'cover') {
  // Taking cover and crouching behind it (Cover & Crouch Animation.zip, the project owner's Mixamo pack, unzipped
  // into raw/cover/: one clip in each file, bones mixamorig1<Bone>, the hips at the soldier's height): every file,
  // as cover_<file name> (e.g. "Right Cover Sneak W_ Rifle" -> cover_right_cover_sneak_w_rifle), the hips' moves
  // kept (the game takes their way along the ground off: player/character.js): public/models/cover.glb.
  // Left out: five files the same as another, only facing the other way (their bones' moves match to within
  // rounding).
  // (centre: one that starts off to one side of where it stands, moved back over it)
  // Turned round (turn): those made facing the wall, so that every clip has the wall behind the body as it faces
  // (the way the game turns it in cover: player/coverAnim.js).
  const SKIP = ['Cover To Stand-2', 'Cover To Stand-3', 'Crouched Sneaking Left-2', 'Crouched Sneaking Right-2', 'Right Cover Sneak-2'];
  const TURN = ['Stand To Cover', 'Stand To Cover-2', 'Left Cover Sneak', 'Taking Cover Rifle', 'Emerge From Cover'];
  const pick = {};
  for (const f of readdirSync('raw/cover').filter((f) => f.endsWith('.fbx') && !SKIP.includes(f.slice(0, -4))).sort()) pick[f] = 'cover_' + f.replace(/\.fbx$/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const packs = Object.entries(pick).map(([f, to]) => ({ url: '/raw/cover/' + encodeURIComponent(f), pick: { 'mixamo.com': to }, hips: 102.55, turn: TURN.includes(f.slice(0, -4)), center: f.startsWith('Left Cover Sneak Ideal') }));
  const b64 = await page.evaluate((a) => window.convertAnimPack(a), { packs });
  const buf = Buffer.from(b64, 'base64');
  writeFileSync('public/models/cover.glb', buf);
  console.log('wrote public/models/cover.glb', Object.values(pick).join(', '), (buf.length / 1e6).toFixed(2), 'MB');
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
