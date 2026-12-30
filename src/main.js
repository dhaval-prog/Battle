// The soldier on an empty field: browse every animation in the viewer, or
// tap "Walk around" to control them (keyboard + mouse, or touch on phones).
import { timeNow } from './world/timeInit.js'; // (first: the time of day into the look before anything reads it)
import { paperWash, watercolourHouses, ART } from './world/artStyle.js';
import './ui/artStyle.css'; // (the menus in the same watercolour: after styles.css and home.css)
import { fixLoops } from './player/gaitFit.js';
import './assetv.js'; // (first: every file's URL gets its fingerprint, before anything loads)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ktx2Loader } from './textures.js';
import { createGearDrops, loadGear, ON_GROUND } from './world/gearDrops.js';
import { LOOT_BOX, createLootBoxes } from './world/lootbox.js';
import { buildContainers, containerTextures } from './world/container.js';
import { buildStreet } from './world/street/index.js';
import { buildSkylinePrint } from './world/backdrop.js';
import { LIGHTS } from './world/timeOfDay.js';
import { buildCoverProps, coverPropTextures, loadBarrierModels } from './world/coverProps.js';
import { loadHouseModels, houseTextures } from './world/houses.js';
import { insideTextures } from './world/houseInside.js';
import { loadStoneStairs, stoneStairTextures, stoneFlight, stoneCopies } from './world/stoneStairs.js';
import { MIRRORED } from './player/coverAnim.js';
import { mirrorClip } from './player/mirrorClip.js';
import { buildRoomForest, FOREST_CONTAINERS } from './world/roomForest.js';
import { buildTown } from './world/town.js';
import { buildWatercolourTown, paints } from './world/wcBuilding.js';
import { buildKitMeshes } from './world/kit/building.js';
import { updateGreenery } from './world/greenery.js';
import { createForestBreak } from './world/forestBreak.js';
import { townBreakables, townKinds } from './world/townBreak.js';
import { KICK } from './world/kickables.js';
import { WALL_UNITS } from './world/wallUnits.js';
import { terraceLife } from './world/structures/terrace.js';
import { findWallHole, cutMeshes, restoreMeshes } from './world/wallHole.js';
const WALLED = new Set(['house', 'station', 'tower']); // (the town's pieces a grenade blows holes in)
import { FOREST_RULES } from './world/forestRules.js';
import { Scenery } from './world/scenery.js';
import { Occlusion } from './world/occlusion.js';
import { breathe } from './breathe.js';
import { buildBridge, BRIDGES } from './world/bridge.js';
import { BlastMarks } from './fx/blastMarks.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createField } from './world/field.js';
import { toonify, outlineShell, applyLook, rimLight } from './world/look.js';
import { buildTvUnitDecor, buildTvPlanks, tvUnitWood } from './world/tvUnitDecor.js';
import { decorateRoom } from './world/decor.js';
import { roomLook } from './world/roomLook.js';
import { buildRoomClutter } from './world/roomClutter.js';
import { buildSofaInterior } from './world/sofaInterior.js';
import { buildForestLife } from './world/forestLife.js';
import { Footprints } from './fx/footprints.js';
import { Flag } from './world/flag.js';
import { Ascender, DAVIT_RISE } from './world/ascender.js';
import { createTouchControls } from './ui/touch.js';
import { lookCurve } from './ui/touchmath.js';
import { Solids } from './world/solids.js';
import { Shards } from './fx/shards.js';
import { KitGlass } from './world/kit/glass.js';
import { createIndoor } from './world/interior/indoor.js';
import { KIT_LAYOUTS } from './world/kit/layouts.js';
import { addProbeFields, setProbeField, probeLit, tickProbes, sampleProbe } from './world/kit/probes.js';
import { Character } from './player/character.js';
import { PlayerController, deathClip, LEDGE, MOUNT } from './player/controller.js';
import { Enemy } from './ai/enemy.js';
import { detail, DETAIL, LIGHT } from './player/soldierlod.js';
import { flashLights } from './fx/flashlights.js';
import { TEAMS, TEAM_SIZES, TEAM, NAMES, armbands, teamTag, pickTarget, standing, botLineup, canSee, ROUNDS, roundTimeout, matchResult, ROYALE, ROYALE_NAMES, zoneAt, zoneCircles, royaleStanding } from './ai/teams.js';
import { TACTICS, planSquad } from './ai/tactics.js';
import { NavGrid, solidsSampler } from './ai/navgrid.js';
import { mergeVertices, deinterleaveGeometry, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { capTextures, freeImagesAfterUpload, reloadOnContextLoss } from './memory.js';
import { prepareProneClips } from './player/prone.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SceneAOPass } from './fx/ao.js';
import { bakeAO, BAKED } from './fx/bakedAO.js';
import { SUN, sunTick } from './fx/sunLit.js';
import { GodRaysPass } from './fx/godRays.js';
import { buildShafts } from './fx/shafts.js';
import { kickDust, DUST_OF } from './fx/moveDust.js';
import { Ambient } from './fx/ambient.js';
import { HeatHazePass } from './fx/heatHaze.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { settings, saveSettings, SCOPE_MATCH, weakPhone } from './settings.js';
import { Particles } from './fx/particles.js';
import { GpuTimer } from './gfx/gpuTimer.js';
import { migrate, migrateTouch, stepDown, stepUp, tierFor, effectiveProfile, profileSettings, scoreDevice, deviceInfo as gfxDeviceInfo, PROFILE_NAMES } from './gfx/profiles.js';
import { createSettingsMenu } from './ui/settingsMenu.js';
import { applyLayout } from './ui/layout.js';
import { createHud } from './ui/hud.js';
import { createHudPro } from './ui/hudPro.js';
import { Vitals, blastDamage, blastCover, MAX_HP, GUN_AMMO } from './player/vitals.js';
import { MELEE, isBehind, meleeDamage } from './player/melee.js';
import { PerformanceManager, perfOverlay } from './perf/PerformanceManager.js';
import { BENCH, benchStep, frameStats, deviceInfo, benchReport } from './perf/bench.js';
import { Online, newRoomCode, stateAt } from './net/online.js';
import { RemotePlayer } from './net/remote.js';
import { GUN, HEAD_MULT, POSTURE, MAX_PLAYERS, BODIES, MODES, MIN_START, HEAL, TOAST, toastFire, toastHeat, toastDamage, toastSlap, bodyHit, packToast, unpackToast, TOAST_FLY } from './net/protocol.js';
import { scanQR, roomFrom } from './ui/qr.js';
import { showResults } from './ui/results.js';
import { Replay } from './fx/replay.js';
import { MP_SERVER, IN_APP, WEB_URL } from './net/config.js';
import { showHome } from './ui/home.js';
import { charName, familyOf } from './ui/characters.js';
import { fixLook, randomLook, packLook, unpackLook, allowLook, STARS, unlockedBetween } from './player/look.js';
import { deployWipe } from './ui/deployWipe.js';
import { actionsOf, held, keyLabel, keysOf, keyName, openKeysEditor } from './ui/keybinds.js';
import { packMap, liveIds, mapHash } from './net/mapdata.js';
import { CameraHeight, HEIGHT, Shoulder, TOO_CLOSE } from './player/camera.js';
import { characterMeshes } from './player/fitprofile.js';
import { boneKey } from './player/fitgear.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Effects, unlockAudio } from './fx/explosion.js';
import { createRipple } from './fx/ripple.js';
import { createSpeedBlur } from './fx/speedBlur.js';
import { play, skySound, soundLog, forestSound, deafen, toasterHum } from './fx/audio.js';
import { SkyDrop, DROP } from './world/skydrop.js';
import { SkyFx } from './fx/skyfx.js';
import { Grenades, setSolids as grenadeSolids } from './weapons/grenades.js';
import { RedSmoke } from './fx/redSmoke.js';
import { Trajectory } from './weapons/trajectory.js';
import { BARREL_HEAT, GunFx, HIT_GLOW } from './weapons/gunfx.js';
import { SLAP, GunAnim } from './weapons/gunAnim.js';
import { NEW_GUNS, scopeFits, loadFileGuns, makePistol, hasFileGun } from './world/newGuns.js';
import { createSense } from './ui/sense.js';
import { createCaptions } from './ui/captions.js';
import { createTelemetry } from './net/telemetry.js';
import { applyPalette } from './ui/palette.js';
import { assistTarget, assistTurn } from './player/aimAssist.js';
import { HitFx } from './fx/hits.js';
import { startCrashLog } from './crashlog.js';
import { SPREAD, MORE } from './world/spread.js';
import { HIT_STYLE, GUN_STYLE } from './fx/style.js';

const canvas = document.getElementById('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);
// Graphics profiles (Settings > Graphics: Auto, Ultra, Balanced, Performance; gfx/profiles.js). The old saved
// levels become profiles once (migrate); the first time, Auto picks one from what the browser says about the
// device (scoreDevice: memory, cores, graphics chip; a phone with little memory gets Performance with the least
// memory). settings.graphics is then the set of models and textures the profile loads with (tierFor).
const deviceRec = () => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  const r = scoreDevice(gfxDeviceInfo(gl, { touch: isTouch, weakPhone: weakPhone() }));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  settings.gfxRec = { profile: r.profile, lite: r.lite, score: r.score };
  return r;
};
let gfxFirst = migrate(settings, deviceRec) && settings.profile === 'auto';
if (migrateTouch(settings, { touch: isTouch, recommend: deviceRec })) gfxFirst = true;
// If the last load never finished (a phone tab that ran out of memory is silently reloaded), start a step
// lower this time (Ultra -> Balanced -> Performance -> Performance with the least memory) and say so.
// The same if the page was in a match, on screen, and was never left (a phone that runs out of memory mid-match
// kills the tab, and the browser reloads it): PLAY_KEY is set while a match is on screen and cleared when the
// match ends, the page is hidden or closed.
// The same again if the phone dropped the graphics in a match (LOST_KEY, set when it happens: the game restarts
// then, memory.js reloadOnContextLoss), so it doesn't happen again and again.
const LOAD_KEY = 'battle.loading', PLAY_KEY = 'battle.playing', LOST_KEY = 'battle.gfxlost';
let fellBack = null, fellWhy = 'the last load did not finish';
const lostMidMatch = !!localStorage.getItem(LOST_KEY);
const crashedMidMatch = !!localStorage.getItem(PLAY_KEY) || lostMidMatch;
localStorage.removeItem(PLAY_KEY); localStorage.removeItem(LOST_KEY);
if ((localStorage.getItem(LOAD_KEY) || crashedMidMatch) && stepDown(settings)) {
  fellBack = PROFILE_NAMES[effectiveProfile(settings)] + (settings.gfxLite ? ' (least memory)' : '');
  gfxFirst = false;
  if (crashedMidMatch && !localStorage.getItem(LOAD_KEY)) fellWhy = lostMidMatch ? 'the phone reset the graphics during the last match' : 'the game was closed by the phone during the last match';
}
settings.graphics = tierFor(effectiveProfile(settings), settings.gfxLite);
saveSettings();
localStorage.setItem(LOAD_KEY, String(Date.now()));
// Very Low (VLOW): Low's models and textures, and then less, for phones with little memory (iPhone 11 class): no
// shadows, plain (Lambert) shading on the room and the scenery, textures at most 512 pixels a side, a lower
// resolution, the soldiers in their light versions without outlines, fewer small things on the ground and in the air.
// A soldier's casings only where they can be seen: a centimetre of brass past this is nothing on screen, and each one
// is a fall, a bounce and a floor query every frame.
const CASING_NEAR = 25;
const nearCam = (p) => camera.position.distanceToSquared(p) < CASING_NEAR * CASING_NEAR;
// The window's size, kept here and changed only on a resize: reading window.innerWidth / innerHeight can make the
// browser lay the page out again on the spot, and they were read several times a frame (the crosshair, the dot, the
// ammo arc, the markers). These shadow the window's own in this file. (Registered before any other resize handler.)
let innerWidth = window.innerWidth, innerHeight = window.innerHeight;
const _readView = () => { innerWidth = window.innerWidth; innerHeight = window.innerHeight; };
addEventListener('resize', _readView); addEventListener('orientationchange', _readView);
window.visualViewport?.addEventListener('resize', _readView);
const VLOW = settings.graphics === 'verylow';
const GFX = settings.graphics === 'low' || VLOW ? 'low' : settings.graphics === 'medium' ? 'medium' : 'high';
const HIGH = GFX === 'high', MEDIUM = GFX === 'medium';
// Very Low: every CPU soldier but the one you watch in its light version, without the outline or a shadow,
// animated every 2nd frame from 6 m and every 3rd from 14 m, and lighter still: a fifth of the triangles, 8000 at
// most (player/soldierlod.js).
if (VLOW) { Object.assign(DETAIL, { low: 0, mid: 6, far: 14, outline: 0, shadow: 0, shadows: 0 }); Object.assign(LIGHT, { share: 0.2, most: 8000 }); }
// Live blur behind the HUD (CSS backdrop-filter: the scope's surround, the sight picker, the buttons) is redrawn over
// the whole 3D view each frame: costly on a phone's graphics chip. On phones and below High graphics it is a plain
// darkening instead (styles.css, body.litefx).
document.body.classList.toggle('litefx', matchMedia('(pointer: coarse)').matches || GFX !== 'high');
const FULL = GFX !== 'low'; // the full textures and models (they stay compressed, KTX2)
// The player's body: the cyborg, made your own on the home screen's Customize character (player/look.js: robot or
// human limbs and their finish; otherwise always the original; saved as settings.look; the CPU soldiers get looks at random). It plays the
// soldier's animations (tools/pack-character.mjs: public/models/soldier.glb is loaded for its clips only; its body is
// never shown). The CPU soldiers wear the player's body; online, each player is seen in the body they picked.
// (Picked on the home screen: a card, or one of the Cyborg card's styles (Classic, Detailed), settings.character; until the character has started
// loading it can change in place, after that the page loads again with the new one: pickCharacter.)
let BODY = BODIES.includes(settings.character) ? settings.character : BODIES[0];
// (limbs: the robot or human limbs swapped only on the original Cyborg, the model player/lookLimbs.js is made for: on the
// Cyborg Boy, Crimson Cruzeiro and Sentinel it cut their shins at the knee and hung a mirrored one in the
// wrong place. They keep their own arms and legs.)
// (REAL: bodies shown as they came, the model's own materials with no cartoon outline: Vera, at the owner's wish)
const REAL = new Set(['vera', 'clerk', 'chacha', 'chachi', 'lady', 'hiker']);
// (GUN_FIT: a body whose hands dwarf the guns, drawn bigger and in its palm: Character's gunFit. Theo's cartoon hands.)
const GUN_FIT = { hiker: { scale: 1.3, palm: [0, 0.1, 0.035] } };
const bodyLook = (b, outfit = randomLook()) => ({ sheen: 0, style: REAL.has(b) ? 'real' : 'outline', outfit, limbs: b === 'cyborg', gunFit: GUN_FIT[b] ?? null });
// Your look as you made it, less anything not unlocked yet (stars: awardStars).
const myLook = () => allowLook(settings.look, settings.stars | 0);
// Stars: a round won is 1, a match won 3 (a team match, a battle royale, first place online); they open the
// rarer choices in Customize character. What a match opened shows on its results card.
let newUnlocks = [], stars0 = 0;
function earnStars(n) {
  const a = settings.stars | 0, b = a + n;
  settings.stars = b;
  saveSettings();
  newUnlocks.push(...unlockedBetween(a, b));
  charSel?.customizer?.setStars?.(b);
}
function rewardCard(won) {
  const opened = newUnlocks.splice(0);
  const s = settings.stars | 0, got = s - stars0;
  stars0 = s;
  return { stars: s, got, won, unlocks: opened.map((u) => `${u.field.name}: ${u.option.name}`) };
}
// Your portrait (the HUD, the deploy card, the results): your character's face drawn into a small picture,
// again whenever the look changes.
let portraitUrl = null, portraitDirty = true;
const PORTRAIT_SIZE = 128;
function drawPortrait() {
  if (!hero?.bones?.Head) return;
  portraitDirty = false;
  const pcam = drawPortrait.cam ??= new THREE.PerspectiveCamera(24, 1, 0.05, 20);
  const rt = drawPortrait.rt ??= new THREE.WebGLRenderTarget(PORTRAIT_SIZE, PORTRAIT_SIZE, { samples: 4 });
  hero.model.updateMatrixWorld(true);
  const head = hero.bones.Head.getWorldPosition(new THREE.Vector3());
  const ry = hero.root.rotation.y, h = head.y - hero.root.position.y;
  const at = new THREE.Vector3(head.x, head.y + h * 0.03, head.z);
  pcam.position.set(at.x + Math.sin(ry + 0.35) * h * 0.55, at.y + h * 0.02, at.z + Math.cos(ry + 0.35) * h * 0.55);
  pcam.lookAt(at);
  const was = renderer.getRenderTarget(), bg = scene.background;
  scene.background = new THREE.Color(0x1d2a38);
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(scene, pcam);
  const px = new Uint8Array(PORTRAIT_SIZE * PORTRAIT_SIZE * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE, px);
  renderer.setRenderTarget(was);
  scene.background = bg;
  const cv = document.createElement('canvas');
  cv.width = cv.height = PORTRAIT_SIZE;
  const cx = cv.getContext('2d'), img = cx.createImageData(PORTRAIT_SIZE, PORTRAIT_SIZE);
  for (let y = 0; y < PORTRAIT_SIZE; y++) img.data.set(px.subarray((PORTRAIT_SIZE - 1 - y) * PORTRAIT_SIZE * 4, (PORTRAIT_SIZE - y) * PORTRAIT_SIZE * 4), y * PORTRAIT_SIZE * 4);
  cx.putImageData(img, 0, 0);
  portraitUrl = cv.toDataURL('image/png');
  const pe = document.querySelector('#home .hm-me img'); if (pe) pe.src = portraitUrl;
}
const bodyUrl = (b) => `/models/${b}${FULL ? '' : '-lite'}.glb`;
// The characters' meshes come with every triangle's corners stored apart (3 vertices a triangle, none
// shared): join the ones that are the same in every way (position, normal, texture, bones, weights), so
// each is skinned once a frame instead of up to six times. It looks exactly the same.
const joinVertices = (root) => root?.traverse((o) => {
  if (!o.isSkinnedMesh || o.geometry.index) return;
  deinterleaveGeometry(o.geometry); // (mergeVertices can't read interleaved attributes)
  o.geometry = mergeVertices(o.geometry);
});
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !VLOW && (FULL || !isTouch), powerPreference: VLOW ? 'low-power' : 'default' });
// compileAsync, as three.js has it, but safe when a material is thrown away before its shader is ready (a fallen
// soldier's, a loot box's): three's own waits on a program that's gone and throws from its timer. Same steps: compile
// gathers and starts the shaders, then the materials are checked every 10 ms until each is ready (or gone).
renderer.compileAsync = function (scene, cam, target = null) {
  const mats = this.compile(scene, cam, target), props = this.properties;
  return new Promise((resolve) => {
    const check = () => {
      for (const m of mats) { const p = props.get(m).currentProgram; if (!p || p.isReady()) mats.delete(m); }
      if (!mats.size) resolve(scene); else setTimeout(check, 10);
    };
    if (this.extensions.get('KHR_parallel_shader_compile') !== null) check(); else setTimeout(check, 10);
  });
};
// Where the scene is really drawn: into the composer's picture when there is one (the screen effects, or the
// smoothing pass phones use), else the screen. A shader is made for one or the other (the colours and the tone
// mapping are done in it only when drawing straight to the screen), so the warm-ups compile for this one: compiled
// for the screen while the game draws into the composer, every shader was made twice, ~250 more right after the
// map loaded, which a phone (iPhone 11, iPad) can't take: Safari dropped the page and it came back on the home screen.
const drawTarget = () => (composer ? composer.readBuffer : null);
const onTarget = (fn) => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(drawTarget()); try { return fn(); } finally { renderer.setRenderTarget(was); } };
// The view's size: its own box on the page (styles.css #game), not the window's, which an iPad can report short.
const viewSize = () => [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight];
// The profile's settings during play (gfx/profiles.js profileSettings: resolution, shadows, screen effects,
// detail distances, particles); applyProfile (below) changes them without reloading.
let LIVE = profileSettings(effectiveProfile(settings), { touch: isTouch });
if (VLOW) LIVE.post = false; // (the least memory: no screen effects until the next launch on a fuller profile)
// Pixels drawn per screen pixel, at most, and to start with: the profile's (gfx/profiles.js: Ultra on a phone 1.5,
// desktop 2; Balanced 1.5 and 1.75, starting at 1.25 and 1.5; Performance 1); the PerformanceManager (below) moves
// it to hold the frame rate. The least memory (Very Low tier): 1 at most, starting at 0.85 (an iPhone 11's
// 896 x 414 view: 762 x 352 pixels drawn).
const dprFor = (L) => { const max = Math.min(devicePixelRatio, VLOW ? 1 : L.dprMax); return { max, start: Math.min(max, VLOW ? 0.85 : L.dpr) }; };
const DPR_MAX = dprFor(LIVE).max;
renderer.setPixelRatio(dprFor(LIVE).start);
renderer.setSize(...viewSize(), false);
freeImagesAfterUpload(); // pictures: let the page's copy go once they're on the graphics card (memory.js)
if (VLOW) capTextures(isTouch ? 256 : 512); // Very Low: 512 at most, a quarter of the memory again; on a phone or tablet 256 (a quarter again: iPhone 11 and iPad Safari close the page when it runs out)
else if (isTouch) capTextures(1024); // phones: no texture over 1024 pixels a side on the graphics card (memory.js)
reloadOnContextLoss(canvas, () => { try { if (mode === 'play') localStorage.setItem(LOST_KEY, '1'); } catch { /* (lost while still loading) */ } toast('Graphics were reset by the phone: restarting…'); });
// The crash report (crashlog.js): what the game was doing, noted every second; shown on the home screen if the phone
// closed the page in the middle of it.
const crashLog = startCrashLog(() => {
  const sky = ctl?.sky?.phase, inf = renderer.info, lm = loadMarks;
  const alt = hero && sky ? ` at ${Math.round(hero.root.position.y)} m` : '';
  const what = mode === 'play' ? (sky ? { plane: 'in the plane', fall: 'falling', chute: 'under the parachute', roll: 'landing' }[sky] ?? sky : ctl?.dead ? 'dead' : 'playing on the ground') + alt
    : gameP ? 'loading the game' : 'home screen';
  const mem = performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 1e6)} MB page memory` : null;
  return {
    active: mode === 'play' || (!!gameP && !lm.world),
    what, mem,
    loaded: lm.world ? `all (in ${Math.round(lm.world)} s)` : lm.playable ? `playable, still loading the rest (${Math.round(lm.playable)} s)` : 'not yet',
    gfx: `${settings.graphics} / ${profileNow}`,
    px: `${renderer.domElement.width}x${renderer.domElement.height}`,
    prog: inf.programs?.length, tex: inf.memory.textures, geo: inf.memory.geometries,
    dev: `${navigator.platform} ${screen.width}x${screen.height}@${devicePixelRatio} touch ${navigator.maxTouchPoints}`,
  };
}, canvas);
renderer.shadowMap.enabled = !VLOW; // (Very Low: no shadow pass, which draws the scene a second time)
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
flashLights.attach(scene); // (the CPU soldiers' shared muzzle-flash lights: in from the start, so no material is compiled again for them)
const camera = new THREE.PerspectiveCamera(55, viewSize()[0] / viewSize()[1], 0.1, 1500);
// Portrait phones are narrow: widen the view so the whole player fits.
const baseFov = () => (camera.aspect < 1 ? 72 : 55);
const fitFov = () => { camera.fov = baseFov(); camera.updateProjectionMatrix(); };
fitFov();

// The plain grey field (world/field.js): no sky, sun or haze; no environment reflections either.
const field = createField(scene, { shadowSize: LIVE.shadow, shadowExtent: HIGH && !isTouch ? 26 : FULL ? 20 : 15 });
// Soft studio reflections (no visible sky: the background stays grey), so metal such as the cyborg's chrome
// arm and leg has something to mirror; the cartoon materials don't use them.
{
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  scene.environmentIntensity = 0.7;
}

// High graphics: ambient occlusion (soft shading in creases, under arms,
// where feet meet the ground). Rendered through a composer with MSAA.
// composer: what draws the frame when the renderer doesn't draw it straight: the screen effects (postFx, Ultra:
// built the first time they're wanted, kept after) or, with no smoothing from the graphics card, a smoothing pass
// (fxaaFx).
let composer = null, postFx = null, fxaaFx = null;
let ripple = null; // explosion shockwave distortion (High only)
let speedBlur = null; // the picture's edges smeared on the sprint (High only: fx/speedBlur.js)
let aoPass = null, bloomPass = null, godRays = null, shafts = null, haze = null; // (shafts: fx/shafts.js; haze: fx/heatHaze.js) // (turned off by the PerformanceManager when frames are slow)
function buildPost() {
  const rt = new THREE.WebGLRenderTarget(...viewSize(), { type: THREE.HalfFloatType, samples: 4 });
  const c = postFx = new EffectComposer(renderer, rt);
  // The scene and its ambient occlusion in one (fx/ao.js SceneAOPass: from the scene's own depth, at half size,
  // easing off where it's sunlit and far off; overlays, smoke and particles drawn after it: no occlusion from or on them).
  const ao = aoPass = new SceneAOPass(scene, camera, ...viewSize());
  const aoQuality = () => (!settings.ao || settings.ao === 'auto' ? (isTouch ? 'low' : 'high') : settings.ao);
  ao.setQuality(aoQuality());
  addEventListener('battle:ao', () => { ao.setQuality(aoQuality()); bakedK(); }); // (Settings › Ambient occlusion)
  c.addPass(ao);
  // Sunlight streaming past the edges of what's in front of the sun (fx/godRays.js; from the same depth).
  c.addPass(godRays = new GodRaysPass(camera, ao));
  // The air shimmering over a blast's heat and a hot barrel (fx/heatHaze.js).
  c.addPass(haze = new HeatHazePass(camera));
  // Bloom: only very bright things glow (fire, muzzle flash, tracers).
  c.addPass(bloomPass = new UnrealBloomPass(new THREE.Vector2(...viewSize()), 0.5, 0.4, 1.4));
  ripple = createRipple();
  c.addPass(ripple.pass);
  speedBlur = createSpeedBlur();
  c.addPass(speedBlur.pass);
  c.addPass(new OutputPass());
}
// No smoothing from the graphics card (Performance on a phone): a cheap smoothing pass over the finished picture
// (FXAA) instead, so edges and hair don't show stair-steps.
function buildFxaa() {
  const c = new EffectComposer(renderer);
  c.addPass(new RenderPass(scene, camera));
  c.addPass(new OutputPass());
  c.addPass(new FXAAPass());
  return c;
}
function pickComposer() {
  if (LIVE.post && !postFx) buildPost();
  composer = LIVE.post ? postFx : !renderer.getContextAttributes()?.antialias ? (fxaaFx ??= buildFxaa()) : null;
  // Live blur behind the HUD (CSS backdrop-filter) is redrawn over the whole view each frame: on phones and
  // without the screen effects it is a plain darkening instead (styles.css, body.litefx).
  document.body.classList.toggle('litefx', matchMedia('(pointer: coarse)').matches || !LIVE.post);
}
pickComposer();

// The PerformanceManager (perf/PerformanceManager.js): frame times are measured while playing, and when
// they're slow the resolution, then the quality level, come down a step at a time (and back up when there's
// time to spare), on every profile. Quality levels, lowest first; the profile starts on its top one:
//  0: 512 shadow map; 1: 1024 (or the profile's, if smaller); 2: the profile's own, High: bloom;
//  3 (High only): ambient occlusion too.
// (the top level's shadow map is the profile's: gfx/profiles.js; a phone: 1024 over its smaller shadow area,
// world/field.js cover, is as sharp as 2048 over the room, at a quarter of the memory)
const qualityTable = () => [
  { shadow: 512 },
  { shadow: Math.min(1024, LIVE.shadow) },
  { shadow: LIVE.shadow, bloom: true },
  { shadow: LIVE.shadow, bloom: true, ao: true },
];
let QUALITY = qualityTable();
// The baked shade (fx/bakedAO.js) at half with the screen-space occlusion on (it'd double it), full without.
function bakedK() { BAKED.k.value = aoPass && aoPass.aoOn && aoPass.quality !== 'off' ? 0.5 : 1; }
function applyQuality(level) {
  const q = QUALITY[level];
  const sh = field.sun.shadow;
  if (sh.mapSize.x !== q.shadow) { sh.mapSize.setScalar(q.shadow); sh.map?.dispose(); sh.map = null; }
  if (aoPass) aoPass.aoOn = !!q.ao; // (the scene's still drawn by it: only the occlusion goes)
  bakedK();
  if (bloomPass) bloomPass.enabled = !!q.bloom;
  if (godRays) godRays.enabled = !!q.bloom;
  if (haze) haze.enabled = !!q.bloom; // (Balanced and Performance: no screen effects at all)
}
const perf = new PerformanceManager({
  renderer,
  setDpr(d) {
    renderer.setPixelRatio(d);
    renderer.setSize(...viewSize(), false);
    for (const c of [postFx, fxaaFx]) { c?.setPixelRatio(d); c?.setSize(...viewSize()); }
  },
  applyQuality,
  dpr: renderer.getPixelRatio(), dprMax: DPR_MAX, dprFloor: VLOW ? 0.75 : 1, dprMin: Math.min(VLOW ? 0.6 : 0.75, renderer.getPixelRatio()),
  // Ultra starts with ambient occlusion (at half size, from the scene's own depth, it's cheap: fx/ao.js); it's
  // the first thing dropped when frames slow. Balanced tops out at its own shadows, Performance at 1024 ones.
  level: LIVE.levels, maxLevel: LIVE.levels,
});
applyQuality(perf.level);
// Settings > Resolution: 'auto' leaves the resolution to the PerformanceManager (above); a fixed one ('native':
// the screen's own pixels, or a picture height in pixels, on the screen's shorter side) holds it there (only the
// quality levels still step down if frames slow).
const AUTO_RES = { dpr: perf.dpr, dprMin: perf.dprMin, dprFloor: perf.dprFloor, dprMax: perf.dprMax };
const RES_HEIGHTS = [540, 720, 900, 1080, 1440, 2160];
const shortSide = () => Math.max(1, Math.min(...viewSize()));
function resolutionDpr(r) {
  if (r === 'native') return devicePixelRatio;
  return Math.min(devicePixelRatio, Math.max(0.25, r / shortSide()));
}
function resolutionOptions() {
  const sz = (d) => { const [w, h] = viewSize(); return `${Math.round(w * d)}×${Math.round(h * d)}`; };
  const native = shortSide() * devicePixelRatio;
  return [
    { value: 'auto', name: 'Auto', size: 'Adjusts itself to hold a smooth frame rate (recommended)' },
    ...RES_HEIGHTS.filter((h) => h < native - 20).map((h) => ({ value: h, name: `${h}p`, size: sz(resolutionDpr(h)) })),
    { value: 'native', name: 'Full screen sharpness', size: `${sz(devicePixelRatio)}: every pixel of the screen; the hardest work` },
  ];
}
function applyResolution() {
  const r = settings.resolution;
  if (r === 'auto' || r == null) {
    Object.assign(perf, { dprMin: AUTO_RES.dprMin, dprFloor: AUTO_RES.dprFloor, dprMax: AUTO_RES.dprMax });
    perf.setResolution(AUTO_RES.dpr, 'auto'); // (from where the profile starts; it moves from there)
  } else {
    const d = resolutionDpr(r);
    Object.assign(perf, { dprMin: d, dprFloor: d, dprMax: d });
    perf.setResolution(d, 'fixed');
  }
}
if (settings.resolution !== 'auto') applyResolution();

// ---- Graphics profiles during play (gfx/profiles.js; docs/GRAPHICS-PROFILES.md) ----
// applyProfile(name): the profile's resolution, shadows (map size, the area round the player, what casts them),
// screen effects, detail distances, particles and other characters' animation rates, applied now, mid-match,
// with nothing reloaded. Only the models and textures (settings.graphics, the tier) wait for the next launch.
// What the PerformanceManager does on top of it: the resolution and quality steps as before; when the frames
// are held up by the processor rather than the graphics chip (GPU time measured where the browser allows it:
// gfx/gpuTimer.js), the processor's work first (cpuLevel: other characters animated less often from nearer,
// fewer particles, trees handed over to their pictures sooner); and with Auto, when even its lowest step is too
// slow for 30 s, the next lighter profile (and back up after 2 minutes to spare, once a match, never mid-fight).
const BOT_BASE = { mid: DETAIL.mid, far: DETAIL.far };
const CPU_STEPS = [{ bots: 1, particles: 1, lod: 1 }, { bots: 0.75, particles: 0.8, lod: 0.85 }, { bots: 0.55, particles: 0.6, lod: 0.7 }];
let profileNow = effectiveProfile(settings);
function applyCpu() {
  const c = CPU_STEPS[perf.cpuLevel] ?? CPU_STEPS[0];
  const b = VLOW ? BOT_BASE : LIVE.bots;
  DETAIL.mid = Math.round(b.mid * c.bots); DETAIL.far = Math.round(b.far * c.bots);
  Particles.density = LIVE.particles * c.particles;
  lodNow = LIVE.lod * c.lod;
}
let lodNow = 1;
// Shadow casters: 'all', or 'actors' (only characters and what they hold cast; the scenery's own shadows go).
// castShadow is the object's own switch: no shader changes, nothing compiled again.
const isActor = (o) => { for (let p = o; p; p = p.parent) if (p.userData.actor) return true; return false; };
function applyCasters() {
  const all = LIVE.casters === 'all';
  scene.traverse((o) => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    if (o.userData.cs0 === undefined) { if (!o.castShadow) return; o.userData.cs0 = true; }
    o.castShadow = all || isActor(o);
  });
}
function applyProfile(name, why = 'chosen') {
  profileNow = name;
  LIVE = profileSettings(name, { touch: isTouch });
  if (VLOW) LIVE.post = false;
  pickComposer();
  const d = renderer.getPixelRatio();
  for (const c of [postFx, fxaaFx]) { c?.setPixelRatio(d); c?.setSize(...viewSize()); }
  QUALITY = qualityTable();
  const r = dprFor(LIVE);
  Object.assign(AUTO_RES, { dpr: r.start, dprMax: r.max, dprFloor: VLOW ? 0.75 : Math.min(1, r.start), dprMin: Math.min(VLOW ? 0.6 : 0.75, r.start) });
  perf.maxLevel = LIVE.levels;
  applyResolution();
  perf.setLevel(LIVE.levels, `${name} (${why})`);
  field.around?.(LIVE.around);
  applyCpu();
  applyCasters();
  dispatchEvent(new CustomEvent('battle:gfxstate'));
}
perf.applyCpu = applyCpu;
perf.qualityFixed = settings.gfxAdapt === false;
// Fights: no profile steps up in the 10 s after you fired or were hurt (a hitch then would cost you).
let lastFight = -1e9;
const fightNow = () => { lastFight = performance.now(); };
let autoUpDone = false; // (stepped up once this match)
perf.onFloor = () => {
  if (settings.profile !== 'auto' || settings.gfxAdapt === false || mode !== 'play') return;
  const was = profileNow, to = stepDown(settings, { lite: false });
  if (!to || to === was) return;
  saveSettings();
  applyProfile(to, 'too slow');
  toast(`Graphics: ${PROFILE_NAMES[to]}, to keep it smooth (Auto).`);
};
perf.onCeiling = () => {
  if (settings.profile !== 'auto' || settings.gfxAdapt === false || mode !== 'play' || autoUpDone) return;
  if (performance.now() - lastFight < 10000) return;
  const to = stepUp(settings);
  if (!to) return;
  autoUpDone = true;
  saveSettings();
  applyProfile(to, 'time to spare');
};
// Settings › Graphics (ui/settingsMenu.js): a new profile, or Adjust automatically on or off.
addEventListener('battle:profile', () => {
  perf.qualityFixed = settings.gfxAdapt === false;
  if (settings.profile === 'auto' && !settings.autoPick) settings.autoPick = settings.gfxRec?.profile ?? 'balanced';
  saveSettings();
  const to = effectiveProfile(settings);
  if (to !== profileNow) applyProfile(to);
  else dispatchEvent(new CustomEvent('battle:gfxstate'));
});
// What Settings › Graphics shows: the profile in use, Auto's pick, the frame rate, and whether the models and
// textures wait for the next launch.
const gpuTimer = new GpuTimer(renderer);
function gfxState() {
  const avg = perf.average();
  const tierNext = tierFor(effectiveProfile(settings), settings.gfxLite);
  return {
    active: PROFILE_NAMES[profileNow], recommended: settings.gfxRec?.profile ?? null,
    fps: avg ? Math.round(1000 / avg) : null, low1: perf.n > 60 ? Math.round(1000 / perf.percentile(0.99)) : null,
    cpu: perf.cpuMs, gpu: gpuTimer.ok ? perf.gpuMs : null, bound: perf.bound(),
    nextLaunch: tierNext !== settings.graphics, lite: VLOW,
  };
}
applyCpu();
renderer.info.autoReset = false;
// The device test (?bench, perf/bench.js): the readout is on for it too.
const BENCH_ON = new URLSearchParams(location.search).has('bench');
// The home screen (ui/home.js): the game's own view with a panel at the top left, shown as the app opens (while the
// game loads: the character alone on its stage, homeStage; the map loads on Deploy, loadWorld) and on leaving a match. Customize character dresses the player in the game as it changes (setLook,
// saved in settings.look); Deploy starts play (once loaded). DEPLOY_KEY (an old reload into play) skips the home
// screen once and goes straight in.
const DEPLOY_KEY = 'battle.deploy', ONLINE_KEY = 'battle.online';
const quickDeploy = sessionStorage.getItem(DEPLOY_KEY) === '1';
sessionStorage.removeItem(DEPLOY_KEY);
// Play online on another character: saved, reloaded, then straight back to the lobby of a new room.
const onlineNext = sessionStorage.getItem(ONLINE_KEY) === '1';
sessionStorage.removeItem(ONLINE_KEY);
// ?room=CODE in the address (an invite link) joins that room: in the lobby on the character screen.
const ROOM_AT_START = (new URLSearchParams(location.search).get('room') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase() || null;
let matchMode = 'time'; // (the lobby's Match Type)
let charSel = null, resolveDeploy = null, pendingRoom = ROOM_AT_START ?? (onlineNext ? newRoomCode() : null);
const deployed = BENCH_ON ? null : quickDeploy ? Promise.resolve() : new Promise((resolve) => {
  resolveDeploy = resolve;
  if (openCharSelect() && pendingRoom) charSel.lobby({ link: '', text: 'Connecting…' });
});
if (deployed && !quickDeploy) document.getElementById('loading').classList.add('hidden'); // (the home screen at once: nothing to wait for)
// Into play from the character screen (Deploy, or the lobby's countdown).
function goPlay() {
  resolveDeploy?.();
  if (hero && mode !== 'play') setMode('play');
}
// Deploy: a quick wipe and a "DEPLOYING" card in the character screen's style (ui/deployWipe.js); the match
// starts under it and shows once it's running.
function deployIn(kind) {
  if (document.getElementById('deployWipe')) return;
  loadWorld(); // (the character and the map: loading from now, under the card)
  const name = charName(BODY).toUpperCase();
  deployWipe({
    sub: `${name}  ·  THE ROOM  ·  ${kind}`,
    portrait: portraitUrl,
    covered: () => { charSel?.close(); goPlay(); },
    ready: () => mode === 'play',
    progress: loadProgress, // (the character and the map loading: the bar follows them)
  });
}
// How far the character and the map have loaded, 0..1 (the deploy card's bar).
const loadProgress = () => Math.min(heroProgress, 0.3 * heroProgress + 0.7 * worldProgress);
function openCharSelect() {
  if (charSel?.isConnected && !charSel.classList.contains('hm-out')) return charSel;
  charSel = showHome({
    character: BODY,
    onCharacter: pickCharacter,
    styles: settings.charStyle, // (the Cyborg card's last style)
    lite: GFX === 'low', // (Detailed marked heavier)
    look: myLook(),
    stars: settings.stars | 0,
    slots: settings.lookSlots,
    onLook: setLook,
    onSlots: (sl) => { settings.lookSlots = sl; saveSettings(); },
    onCustomize: (on) => { if (on) loadGame(); showcase = on ? { t: 0 } : null; hero?.pose(on ? 'show' : null); if (!on) viewerHome(); }, // (the character loads for it)
    mode: matchMode,
    onMode: (k) => { matchMode = k; },
    onOnline() { goOnline(newRoomCode()); },
    onScan: scanRoom,
    onJoin: joinRoom,
    onReady: () => online?.send({ t: 'start' }), // (the server checks it's the owner, with enough players in)
    onInvite: inviteRoom,
    onLeave: leaveOnline,
    onDeploy() { deployIn('SOLO'); return 'keep'; },
  });
  return charSel;
}
// The character picked on the home screen: before anything of it has loaded, the body to load; after, saved and
// the page loads again (straight back to the home screen) with it.
function pickCharacter(key) {
  if (!BODIES.includes(key) || key === settings.character) return;
  settings.character = key;
  const fam = familyOf(key);
  if (fam.styles) settings.charStyle = { ...settings.charStyle, [fam.key]: key };
  saveSettings();
  if (!gameP) { BODY = key; portraitDirty = true; return; }
  location.reload();
}
// A new look from Customize character: saved, and the player wears it now (online, others see it from the next room).
function setLook(look) {
  settings.look = fixLook(look);
  saveSettings();
  hero?.setOutfit(myLook());
  portraitDirty = true;
}
const inLobby = () => !!(charSel?.isConnected && charSel.classList.contains('hm-inlobby') && !charSel.classList.contains('hm-out'));
// When loading reached each stage (s since the page was opened), for the device test's report.
const loadMarks = { playable: null, world: null, nav: null };
const overlay = BENCH_ON || new URLSearchParams(location.search).has('perf') || localStorage.getItem('perfOverlay') === '1'
  ? perfOverlay(perf, renderer) : null;

// (The soft dark spot under each character's feet: Character's own contact shadow, fx/bakedAO.js.)

// Soft light from the camera side so the player's front is never in shadow.
const fill = new THREE.DirectionalLight(0xffffff, 1.1);
scene.add(fill, fill.target);
applyLook({ scene, renderer, fill }); // (the late-afternoon light: world/look.js)

// ---- viewer camera ---------------------------------------------------------------
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.minDistance = 1.2;
orbit.maxDistance = 25;
orbit.maxPolarAngle = Math.PI / 2 - 0.03;

// ---- animation browser groups -------------------------------------------------------
const GROUPS = [
  ['Idle', /^idle/],
  ['Walk', /^(walk_(?!crouching)|strafe_aim)/],
  ['Run', /^run_/],
  ['Sprint', /^sprint_/],
  ['Crouch', /crouching/],
  ['Jump', /^jump/],
  ['Prone', /prone/],
  ['Combat', /^(?!prone|throw).*(firing|reload|grenade|hit)/],
  ['Turn', /^(?!prone).*turn/],
  ['Death', /^death/],
];
const pretty = (n) => n.replace(/_/g, ' ').replace(/\bfrom the\b/, 'from').replace('crouching ', 'crouch ');

let hero = null; // Character
let ctl = null; // PlayerController
let mode = 'viewer';
let viewerClip = 'idle';

function buildBrowser() {
  const groupsEl = document.getElementById('groups');
  const clipsEl = document.getElementById('clips');
  const names = Object.keys(hero.clips);
  const showGroup = (label) => {
    groupsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.textContent === label));
    const re = GROUPS.find((g) => g[0] === label)[1];
    clipsEl.innerHTML = '';
    for (const n of names.filter((n) => re.test(n)).sort()) {
      const b = document.createElement('button');
      b.textContent = pretty(n);
      b.dataset.clip = n;
      b.classList.toggle('active', n === viewerClip);
      b.onclick = () => previewClip(n);
      clipsEl.appendChild(b);
    }
  };
  for (const [label, re] of GROUPS) {
    if (!names.some((n) => re.test(n))) continue;
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => showGroup(label);
    groupsEl.appendChild(b);
  }
  showGroup('Idle');
}

function previewClip(name) {
  viewerClip = name;
  // Deaths / one-off moves play once and hold the last frame; tap again to replay.
  const once = /^death|reload|grenade|hit|jump_(up|down)|turn|to_prone/.test(name) && !/prone_(left|right)_turn/.test(name);
  hero.play(name, { fade: 0.2, once, restart: true });
  hero.rifleTo(/grenade/.test(name) ? 'left' : 'right');
  // Viewer: plain animation, except the left hand stays on the rifle's grip.
  Object.assign(hero.aimTarget, { yaw: 0, pitch: 0, head: 0, ik: /reload|grenade|death|hit/.test(name) ? 0 : 1 });
  hero.stanceTarget = 0;
  hero.leanTarget = 0;
  hero.aimDir = null;
  document.querySelectorAll('#clips button').forEach((b) => b.classList.toggle('active', b.dataset.clip === name));
}

// Models' textures are KTX2 (tools/ktx2.mjs): they stay compressed on the graphics card, so a phone
// can hold the full-size ones. The transcoder (public/basis/) turns them into whatever this GPU reads.
const loader = new GLTFLoader().setKTX2Loader(ktx2Loader(renderer)).setMeshoptDecoder(MeshoptDecoder); // (the room's geometry is meshopt-compressed)
// The guns and the grenade are loaded twice (in the hands, and as loot: world/gearDrops.js): their files are
// fetched once, each load a fresh copy from the same bytes.
// And no model's glass refracts (transmission: the 4x scope's lens): one such material in view has three.js draw
// the whole scene a second time, every frame, to see through it. Plain see-through glass looks the same at its size.
{
  const ONCE = /\/models\/(tommy|pistol|grenade)\.glb$/, bytes = new Map(), load = loader.loadAsync.bind(loader);
  const plainGlass = (g) => {
    g?.scene?.traverse((o) => {
      for (const m of o.material ? [].concat(o.material) : []) {
        if (!(m.transmission > 0)) continue;
        m.opacity = Math.min(m.opacity, 0.35 + 0.4 * (1 - m.transmission)); m.transparent = true; m.depthWrite = false;
        m.transmission = 0; m.roughness = Math.min(m.roughness, 0.1); m.needsUpdate = true;
      }
    });
    return g;
  };
  loader.loadAsync = (url, onProgress) => {
    if (!ONCE.test(url)) return load(url, onProgress).then(plainGlass);
    if (!bytes.has(url)) bytes.set(url, fetch(THREE.DefaultLoadingManager.resolveURL(url)).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }));
    return bytes.get(url).then((b) => loader.parseAsync(b.slice(0), url.replace(/[^/]*$/, ''))).then(plainGlass);
  };
}
// The drop at the start of a match (world/skydrop.js): the plane.
const skyDrop = new SkyDrop(scene, loader);
const skyFx = new SkyFx(scene); // clouds and wind streaks rushing past in a fast fall
const setPct = (e) => {
  // Compressed downloads don't say their size: show how much has arrived instead.
  document.getElementById('loadPct').textContent = e.total ? Math.round((e.loaded / e.total) * 100) + '%' : (e.loaded / 1e6).toFixed(1) + ' MB';
};
// A short message at the top of the screen.
function toast(text, ms = 7000) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, ms);
}
const effects = new Effects(scene);
const redSmoke = new RedSmoke(scene, effects.smoke.uniforms.map.value, { get solids() { return solids; } }); // (the Red Smoke grenade's cloud: fx/redSmoke.js)
effects.extras.world = { get solids() { return solids; } }; // (the blast's dust ring, scorch and fragments meet the furniture)
effects.onShockwave = (pos) => ripple?.trigger(pos);
effects.onBlast = (pos) => blastFeel(pos);
const gunFx = new GunFx(scene, effects);
gunFx.onHit = (p, dir, kind) => sofaIn?.shot(p, dir, kind); // (a bullet's hit: inside the sofa, springs twang and fibres fall)
const footprints = new Footprints(scene); // (prints left after walking through dust, a scorch or the Red Smoke's residue)
// What a bullet hit, for its hit (fx/impacts.js): the face's normal (towards the shooter) and the surface:
// the sofas' fabric, the TV unit's wood, the floor or a wall.
const _sfFrom = new THREE.Vector3();
gunFx.surfaceAt = (p, dir) => {
  if (!dir) return null;
  const t = solids.ray(_sfFrom.copy(p).addScaledVector(dir, -0.25), dir, 0.5, 'shot');
  if (t === Infinity) { const g = roomForest?.surfaceAt(p); return { normal: new THREE.Vector3(0, 1, 0), kind: g ? (g === 'grass' ? 'grass' : 'dirt') : 'floor' }; }
  const normal = solids.lastNormal.clone();
  if (normal.dot(dir) > 0) normal.negate();
  let kind = normal.y > 0.7 && p.y < 0.2 ? 'floor' : 'wall';
  if (solids.furn[solids.lastId]) {
    const f = fades.find((g) => g.box.containsPoint(p));
    kind = f && /^sofa/.test(f.key) ? 'fabric' : 'wood';
  }
  const fk = roomForest?.kindOf(solids.lastId); // (the forest's trunks, stumps and log are wood; its rocks stone)
  if (fk) kind = fk === 'wood' ? 'wood' : 'stone';
  else if (solids.metal[solids.lastId]) kind = 'metal';
  else if (normal.y > 0.7 && !solids.furn[solids.lastId]) { const g = roomForest?.surfaceAt(p); if (g) kind = g === 'grass' ? 'grass' : 'dirt'; } // (the forest floor: soil and needles, or grass)
  return { normal, kind };
};
gunFx.floorAt = (x, z, y) => solids.groundAt(x, z, y);
gunFx.groundKind = (p) => surfaceAt(p); // (what a casing lands on: its clink, its bounce, its roll)
// Life in the air (fx/ambient.js): leaves falling in the forest, embers and ash over a blast, dust stirred up indoors.
const ambient = new Ambient(scene, { inForest: () => !!(hero && roomForest?.surfaceAt(hero.root.position)), floorAt: (x, z, y) => solids.groundAt(x, z, y), quality: VLOW ? 'low' : 'high' });
// What a grenade does to the furniture: a scorched hole and debris, the TV's screen shattered (fx/blastMarks.js).
const blastMarks = new BlastMarks(scene, { get solids() { return solids; }, impacts: gunFx.impacts, surfaceAt: gunFx.surfaceAt,
  pieces: () => fades.flatMap((f) => f.meshes.map((mesh, i) => ({ mesh, material: f.plain[i] })).filter((p) => !p.mesh.userData.tvScreen && !p.mesh.userData.outline)) });
// And to a building's wall: a hole through it (world/wallHole.js; the server cuts the same: server/src/forest.js
// hole), cut in its collision and its model; whole again with the furniture (clear).
const wallHoles = new Set(); // (the buildings' groups with holes cut)
{
  const blast = blastMarks.blast.bind(blastMarks), clear = blastMarks.clear.bind(blastMarks);
  blastMarks.blast = (at, quiet = false) => { blast(at, quiet); wallHole(at); roomClutter?.blast(at); if (!quiet) indoor?.blast(at, 1, !indoorRemote); };
  blastMarks.clear = () => { clear(); roomClutter?.reset(); indoor?.reset(); for (const g of wallHoles) restoreMeshes(g); wallHoles.clear(); forestBreak?.dropFaces?.(); };
}
function wallHole(at) {
  if (!forestBreak?.owner || !solids) return;
  const owner = (id) => { const it = forestBreak.owner(id); return it && WALLED.has(it.kind) ? it : null; };
  const h = findWallHole(solids, at, owner);
  if (!h) return;
  const it = h.owner;
  forestBreak.addFaces(it.i, solids.punch(h.planes, h.c, h.r + 0.3, (id) => solids.kind[id] === 0 && owner(id) === it));
  it.mesh.updateMatrixWorld(true);
  if (cutMeshes(it.mesh, h.planes)) wallHoles.add(it.mesh);
  townK?.hole?.(it, h.c, h.n, h.r);
}
const hitFx = new HitFx(gunFx.pops, document.body, gunFx.smoke); // (how someone shows a hit: fx/hits.js)
const sense = createSense(camera); // (hits on you, gunfire and footsteps round you: ui/sense.js)
const captions = createCaptions(document.body, () => !!settings.captions); // (Settings › Sound captions)
// Anonymous stats and crash reports (net/telemetry.js; Settings › Share anonymous stats): to the multiplayer server.
let matchSecs = 0;
const tel = createTelemetry({
  server: new URLSearchParams(location.search).get('server') || MP_SERVER || '',
  enabled: () => settings.stats !== false && !navigator.webdriver,
  context: () => ({
    dev: { gfx: settings.graphics },
    perf: { dpr: Math.round(renderer.getPixelRatio() * 100) / 100, q: settings.graphics },
    match: mode === 'play' && ctl ? { mode: online ? 'online' : settings.mode, secs: Math.round(matchSecs), alive: !ctl.dead, place: royale?.place || null } : null,
  }),
});
applyPalette(settings.colorBlind ?? 'off'); // (Settings › Colour-blind mode: ui/palette.js)
document.body.classList.toggle('calm', settings.motion === 'reduced'); // (Settings › Motion › Reduced: the menus' and HUD's movement cut short too, styles.css .calm)
let grenades = null;
let heldGrenade = null;
let roomLookFx = null, roomClutter = null, sofaIn = null, pendingTunnel = null, forestLife = null, pendingWoods = null; // (forestLife: the forest's weather, wildlife, cabin, platforms, stream, fire and traps: world/forestLife.js)
 const sofaZips = [], forestMovers = []; // (sofaIn: the left sofa's insides dressed, world/sofaInterior.js)
let _sofaLook = null; // (the furniture's worn materials and moving curtains, world/roomLook.js; the room's clutter, world/roomClutter.js)

// The map: the room (ROOM, below) on the flat field (world/field.js). Other models placed on it go in MAP:
// [model, x, y, z, facing in degrees (as the coordinates readout shows it), boxes in the model's own space
// whose faces are taken out (a closed door left open), flag colour].
// Each is solid (walls stop you and shots, floors are walked on; glass breaks).
const MAP = [];
// The room (models/room.glb, from tools/pack-room.mjs): a play mat on a tile floor, walls 2.8 m high in its own
// metres, made big enough that a character (about 1.75 m) stands 0.132 m against them: scale 1.75 / 0.132. (It was
// 0.22 m; the characters were made 46% shorter against the map, then 40% shorter again, CHARACTER_SIZE, by making
// the room bigger round them, so they still move, climb and shoot as they always did: steps, ledges, jumps, the camera, the server's
// checks are all in a character's own metres.) You play
// on its tile floor (half: its half size, in the room's metres, a 4.8 m square round the middle), so the bounds
// keep you off the open side and the balcony past the glass door. Its ceiling is only seen, not solid: taken
// away while anyone is in the sky (the drop comes in from above), and nobody flies up into it (roof).
const CHARACTER_SIZE = 0.54 * 0.6; // a character's height against the map, from what it was (46% shorter, then 40% more)
const ROOM_GROW = 1 / CHARACTER_SIZE; // the room that much bigger round them (as net/protocol.js ROOM_GROW, for the online spawns)
const ROOM = { url: '/models/room.glb', bytes: 5.9e6, scale: (1.75 / 0.22) * ROOM_GROW, half: 2.4, ceiling: 2.8, ext: SPREAD.ext, cut: 1.6 };
// (ext: the room made longer at the front by that much (room metres; a row of floor tiles each 0.8), to fit the
// town in the middle with the forest round its front (2.4 since the town was spread out front to back and the
// forest moved down: world/spread.js; it was 0.8): the shell's walls, skirting, ceiling and floor past `cut`
// moved out that far, the side walls stretched; the furniture stays where it was. The room is then 117.8 m
// across and 137.5 m from the back wall to the front: ROOM_BOX.)
const ROOM_K = ROOM.scale / 5; // (the start, the soldiers' homes and the loot spread out with the room: set for 5x)
const ROOM_BOUNDS = ROOM.half * ROOM.scale - 0.35, ROOM_TOP = ROOM.ceiling * ROOM.scale;
const ROOM_EXT = ROOM.ext * ROOM.scale; // (the room's extra length at the front, game m)
const ROOM_BOX = { x0: -ROOM_BOUNDS, x1: ROOM_BOUNDS, z0: -ROOM_BOUNDS, z1: ROOM_BOUNDS + ROOM_EXT }; // (where you can go)
const ROOM_MID = ROOM_EXT / 2, ROOM_HZ = ROOM_BOUNDS + ROOM_MID; // (the room's middle along z, and its half length)
// A spot anywhere in the room, k of the way from its middle to its walls: [x, z].
const roomSpot = (k) => [rand(-k, k) * ROOM_BOUNDS, ROOM_MID + rand(-k, k) * ROOM_HZ];
const ROOM_ROOF = ROOM_TOP - 3; // (feet: the head and the camera stay under the ceiling)
const CAM_TOP = ROOM_TOP - 0.4; // (the camera, in play)
// The plane flies at the height of the curtain rod (2.48 m in the room's metres), wall to wall, its run kept
// short of the beam along the top of the back wall (its underside lower than the plane's top).
const PLANE_RUN = { alt: 2.48 * ROOM.scale, back: 1.95 * ROOM.scale - 0.4, speed: DROP.speed * ROOM_GROW }; // (as quick a ride over the bigger room)
// The drop's fall at this speed (SKY in player/controller.js): about 4.5 s from the plane spread out, 2.5 s
// in a full dive, so it's seen and reads as a body falling through the room, not dropping like a stone; the
// glide across keeps its old reach (ROOM_GLIDE), so you can still steer to anywhere in the room.
const ROOM_SKY = 0.2 * ROOM_GROW, ROOM_GLIDE = 0.35 * ROOM_GROW;
// Seen only: nothing stops at them (with the furniture's small parts, named *_detail_* by tools/pack-room.mjs:
// the TV's vents, ports and cable, the unit's handles and the remote; the sofas, the TV unit and the TV are solid).
const ROOM_GHOST = /^(ceiling|curtain|rod_|switch_plate|floor_dust|balcony_sky)|_detail_|^(sofa_|tv_unit_)|^tv_set_(?!tv_screen)/;
const roomCeiling = [];
// The TV taken off the TV unit: its collision boxes (in the room's own metres, tools/pack-room.mjs COLLIDE: 12
// faces a box, kept in order for hullOf) are the ones standing on the unit's top: the whole box past x `x` and
// above y `y` (the top board's upper face is 0.555, its underside 0.525).
const NO_TV = { x: 1.9, y: 0.54 };
const noTvLog = [];
function withoutTv(geo) {
  const src = geo.index ? geo.toNonIndexed() : geo, p = src.attributes.position, keep = [];
  for (let b = 0; b * 36 < p.count; b++) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    const n = Math.min(36, p.count - b * 36);
    for (let k = 0; k < n; k++) { const i = b * 36 + k, x = p.getX(i), y = p.getY(i); mx = Math.min(mx, x); my = Math.min(my, y); Mx = Math.max(Mx, x); My = Math.max(My, y); }
    if (mx > NO_TV.x && my > NO_TV.y) { noTvLog.push([+mx.toFixed(3), +my.toFixed(3), +Mx.toFixed(3), +My.toFixed(3)]); continue; }
    for (let k = 0; k < n; k++) { const i = b * 36 + k; keep.push(p.getX(i), p.getY(i), p.getZ(i)); }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  out.computeVertexNormals(); out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}
// The ascenders up onto the furniture (world/ascender.js), in room metres: the cable's foot [x, z], the way to
// the platform, the platform's height (seat or top) and how far in from its edge you're let off. One only, up
// onto the TV unit's top in front of the TV, clear of the rope bridge that leaves the unit's end at z -1.2
// (the sofas have none). The player's only (ctl.ascenders).
const ASCENDERS = []; // (all the cables taken off the map: none)
const ascenders = [];
// The furniture standing on the room's floor (the two sofas, the TV unit with the TV): one box each on the
// floor, in game metres, from the model once it's loaded. Loot, the soldiers' homes and where they come down
// keep clear of them (roomFree), so nothing ends up inside a sofa.
const FURNITURE = /^(sofa_back|sofa_left|tv_)/;
// The room made ROOM.ext longer at the front (room metres, before it's scaled up): every vertex of its shell
// (walls, skirting, ceiling) and floor (slab, grout, dust, tiles) past ROOM.cut moved out by ext, so the side
// walls stretch and the front wall moves out; the floor's last row of tiles goes with it and a copy of the row
// before fills the gap. The furniture, the play mat and the curtains aren't touched (the play mat is taken away:
// the town's pad is over it, world/town.js).
const TILE_ROW = 0.8; // (a row of floor tiles, room m)
function lengthenRoom(m) {
  const { ext, cut } = ROOM, v = new THREE.Vector3();
  m.updateMatrixWorld(true);
  const inv = m.matrixWorld.clone().invert(), warp = (o, all = false) => {
    o.geometry = o.geometry.clone();
    const p = o.geometry.attributes.position, toM = inv.clone().multiply(o.matrixWorld), back = toM.clone().invert();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(toM);
      if (!all && v.z < cut + 1e-3) continue;
      v.z += ext; v.applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
  };
  const shell = new Set(), copies = [];
  for (const n of ['room_shell', 'tile_floor']) m.getObjectByName(n)?.traverse((o) => { if (o.isMesh) shell.add(o); });
  m.traverse((o) => { if (o.isMesh && /^(front_wall|skirting_front)/.test(o.name)) shell.add(o); }); // (the fourth wall, added above)
  for (const o of shell) {
    warp(o);
    const t = o.name.match(/^tile_(\d)_4$/); // (the row before the last: copied out into the gap, once a row)
    if (t) copies.push(o);
  }
  const rows = Math.round(ext / TILE_ROW);
  for (let k = 1; k <= rows; k++) for (const o of copies) {
    const c = o.clone(); c.name = o.name.replace(/_4$/, '_4b' + k); o.parent.add(c); c.updateMatrixWorld(true);
    c.geometry = c.geometry.clone(); const p = c.geometry.attributes.position, toM = inv.clone().multiply(c.matrixWorld), back = toM.clone().invert();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(toM); v.z += k * TILE_ROW; v.applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z); }
    p.needsUpdate = true; c.geometry.computeBoundingBox(); c.geometry.computeBoundingSphere();
  }
  m.getObjectByName('play_mat')?.removeFromParent();
  m.updateMatrixWorld(true);
}
// The sofas' two stairs (tools/pack-room.mjs STAIR and SOFL.stair; room metres): the back sofa's stairwell, up
// from its front towards the back (-z), and the left sofa's, up towards the front (+z) inside its front panel; each
// `n` steps from the floor (a0: its foot) to y1 (a1: its top) between x0 and x1. Their wooden steps (treads,
// risers and the open side's face; not the stairwell's walls) are taken out of the room's meshes and a stone
// flight (world/stoneStairs.js) stands there instead, a hair wider. What you walk on is the same steps
// (the room's collision boxes), so the multiplayer server's map doesn't change.
const SOFA_STAIRS = [{ x0: -2.094, x1: -1.926, a0: -1.156, a1: -1.70, y1: 0.425, n: 52 }, { x0: -1.62, x1: -1.47, a0: 1.0, a1: 1.6, y1: 0.428, n: 52 }];
function sofaStoneStairs(m) {
  m.updateMatrixWorld(true);
  const inv = m.matrixWorld.clone().invert(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const inStair = (S, p) => {
    const lo = Math.min(S.a0, S.a1), hi = Math.max(S.a0, S.a1);
    if (p.x < S.x0 - 1e-4 || p.x > S.x1 + 1e-4 || p.z < lo - 1e-4 || p.z > hi + 1e-4 || p.y < -1e-3) return false;
    const t = (p.z - S.a0) / (S.a1 - S.a0), i = Math.floor(t * S.n + 1e-3);
    return p.y <= S.y1 * Math.min(S.n, i + 1) / S.n + 1.5e-3;
  };
  let cut = 0;
  m.traverse((o) => {
    if (!o.isMesh || !/^sofa_(back|left)/.test(o.name)) return;
    const g = o.geometry, pos = g.attributes.position, toM = inv.clone().multiply(o.matrixWorld);
    const idx = g.index ? g.index.array : Array.from({ length: pos.count }, (_, i) => i), keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx[t + k]).applyMatrix4(toM);
      const nx = Math.abs(e1.subVectors(v[1], v[0]).cross(e2.subVectors(v[2], v[0])).normalize().x);
      if (nx < 0.9 && SOFA_STAIRS.some((S) => v.every((p) => inStair(S, p)))) { cut++; continue; }
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (keep.length === idx.length) return;
    o.geometry = g.clone(); o.geometry.setIndex(keep);
  });
  for (const S of SOFA_STAIRS) {
    const f = stoneFlight({ x0: S.x0 - 0.002, x1: S.x1 + 0.002, a0: S.a0, a1: S.a1, y0: 0, y1: S.y1, axis: 'z', copies: stoneCopies(S.y1, S.y1 / S.n) });
    if (f) { f.name = 'stone_stairs_sofa'; m.add(f); }
  }
  console.log('sofa stairs: took out', cut, 'faces of wooden steps');
}
// The meshes under `group` that pass `test`, merged into one mesh for each material (in the group's own space).
// The pieces must be plain (one material, not skinned, not see-through); each mesh takes the first piece's name
// (with _merged), shadows and userData.
function mergeByMaterial(group, test = () => true) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), sets = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent || o.userData.outline || !test(o)) return;
    const key = [o.material.uuid, Object.keys(o.geometry.attributes).sort().join(), !!o.geometry.index, o.castShadow, o.receiveShadow, o.visible].join('|');
    (sets.get(key) ?? sets.set(key, []).get(key)).push(o);
  });
  const plain = (o) => { // (a copy in float numbers, in the group's space: quantized ones can't hold it)
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(o.geometry.attributes)) {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    if (o.geometry.index) g.setIndex(Array.from(o.geometry.index.array));
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    return g;
  };
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const merged = mergeGeometries(list.map(plain), false);
    if (!merged) continue;
    const one = new THREE.Mesh(merged, list[0].material);
    one.name = list[0].name + '_merged';
    one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; one.userData = { ...list[0].userData };
    group.add(one);
    for (const o of list) o.removeFromParent();
  }
}
const NO_OUTLINE = /^(sofa_|tv_unit_)/; // (furniture drawn without the dark outline: see the room's load)
// A stand-in that only throws a shadow: the triangles of `src` (a mesh of plain boxes) whose middles are inside
// any of `boxes` (world space), in world space. Drawn into the shadow map, never seen (no colour, no depth).
function shadowProxy(src, boxes) {
  if (!boxes.length) return null;
  src.updateMatrixWorld(true);
  const g = src.geometry, P = g.attributes.position, idx = g.index, n = idx ? idx.count : P.count, out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3();
  const big = boxes.map((x) => x.clone().expandByScalar(0.05));
  // Box by box (12 triangles each, in order), each shrunk a little inside the piece's real surface, so the
  // stand-in never shades the piece's own top (a cushion lying inside a box would go dark).
  const at = (k) => (idx ? idx.getX(k) : k), bx = new THREE.Box3(), ctr = new THREE.Vector3(), half = new THREE.Vector3(), k3 = new THREE.Vector3();
  const vs = [a, b, c];
  for (let i = 0; i + 36 <= n; i += 36) {
    bx.makeEmpty();
    for (let j = 0; j < 36; j++) bx.expandByPoint(a.fromBufferAttribute(P, at(i + j)).applyMatrix4(src.matrixWorld));
    if (!big.some((x) => x.containsPoint(bx.getCenter(mid)))) continue;
    bx.getCenter(ctr); bx.getSize(half).multiplyScalar(0.5);
    k3.set(...['x', 'y', 'z'].map((q) => (half[q] > 1e-4 ? Math.max(0.5, (half[q] - Math.min(0.4, half[q] * 0.25)) / half[q]) : 1)));
    for (let j = 0; j < 36; j += 3) {
      for (let v = 0; v < 3; v++) vs[v].fromBufferAttribute(P, at(i + j + v)).applyMatrix4(src.matrixWorld).sub(ctr).multiply(k3).add(ctr);
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  if (!out.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'sofa_shadow';
  mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.userData = { ghost: true, noAO: true, outline: true }; // (outline: left alone by the looks, like an outline shell)
  return mesh;
}
const furniture = [];
// Furniture between the camera and the player fades (screen-door: every pixel of a 4x4 pattern above the fade
// is dropped) rather than pushing the camera in: the camera keeps its place, so the view doesn't jump about
// round the sofas, and you see yourself through them. Each piece (FURNITURE) has its own copies of its
// materials with the pattern in (compiled while loading), put on while it's faded. FADE.to: how much of it
// still shows; FADE.in / out: how fast (1/s); nearer the camera than FADE.near none of it, up to FADE.to at FADE.far.
const FADE = { to: 0.3, in: 9, out: 6, hold: 0.25, near: 1.2, far: 3, radius: 0.75, soft: 0.35, ahead: 0.35, feet: 0.08 };
// Only a soft round window round the player fades (FADE.radius: of the body's height on screen, from the middle
// of the body; its edge FADE.soft of that), and in it only what's nearer the camera than the player (by
// FADE.ahead m): the rest of the piece, and anything behind the player, stays solid. Nothing at or below the
// feet (FADE.feet m over them) ever fades: what you stand on stays solid, so you never see down through it.
// (uniforms: the player's middle on screen (ndc x, y) and how far off it is along the view; the window's
// radius (ndc, y); the screen's aspect; the feet's height)
const fadeU = { uPlayer: { value: new THREE.Vector3(0, 0, 1e9) }, uRad: { value: 0 }, uAspect: { value: 1 }, uFeet: { value: -1e9 } };
const fades = []; // { box, meshes, plain, faded, u: { value }, k }
// Your own outline: where something hides your character from the camera (behind a wall, under furniture that
// isn't faded), a faint flat silhouette of the body shows through it, so you never lose yourself. A copy of each
// of the body's skinned meshes on the same skeleton, drawn only where it is behind something (depth: greater).
const SILHOUETTE = { color: 0x9fd8ff, opacity: 0.32 };
const silhouettes = []; // [copy, original]
function makeSilhouette(model) {
  // (Drawn with the solid things, after the world and before the character itself (renderOrder 1, the
  // character's 2: heroOrder), so only the world hides it, not the character's own arm or gun: blended by hand,
  // as the solid pass draws without blending.)
  const mat = new THREE.MeshBasicMaterial({ color: SILHOUETTE.color, opacity: SILHOUETTE.opacity, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a = opacity;');
    // (pulled a few cm towards the camera: the character's own clothes, hair and build, drawn a little outside
    // the plain body, don't count as hiding it)
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  mvPosition.z += 0.05; gl_Position = projectionMatrix * mvPosition;');
  };
  const list = [];
  model.traverse((o) => { if (o.isSkinnedMesh && o.material?.side !== THREE.BackSide) list.push(o); });
  for (const o of list) {
    const c = new THREE.SkinnedMesh(o.geometry, mat);
    c.bind(o.skeleton, o.bindMatrix);
    c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale);
    c.renderOrder = 1; c.frustumCulled = false; c.castShadow = c.receiveShadow = false;
    c.name = 'silhouette';
    o.parent.add(c);
    silhouettes.push([c, o]);
  }
  heroOrder();
  heroRim();
}
// The character (and what it holds: a gun picked up later too) drawn after its silhouette.
function heroOrder() { hero.root.traverse((o) => { if (o.isMesh && o.name !== 'silhouette') o.renderOrder = Math.max(o.renderOrder, 2); }); }
// The player's soft warm rim light (world/look.js rimLight), so they stand out against the bright room: with
// the order, again now and then (what's picked up later).
// (a REAL body keeps its own look: the warm rim over her many strands of hair turned it all gold)
function heroRim() { probeLit(hero.root, { skip: (o) => o.name === 'silhouette' }); rimLight(hero.root, { skip: (o) => o.name === 'silhouette' || REAL.has(BODY) && o.isSkinnedMesh || o.userData.noRim || !o.visible && !o.isSkinnedMesh || o.material?.blending === THREE.AdditiveBlending }); }
let heroOrderT = 0;
let roomForest = null; // the forest in the room's front corner (world/roomForest.js)
let town = null; // the town in the room's middle (world/town.js)
let townK = null; // (the town's pieces breaking: world/townBreak.js)
let roofLife = null; // (the roof terraces' moving parts: fans, washing, drips, exhausts: world/structures/terrace.js)
let forestBreak = null; // its trees, stumps, log and rocks breaking (world/forestBreak.js; online, as the server says)
let probeSweepT = 0; // (when next to light new meshes by the probes)
let kitGlass = null; // the kit buildings' window glass, breaking (world/kit/glass.js)
let indoor = null; // what's loose in the kit buildings' rooms, their lamps, fans and doors (world/interior/indoor.js)
let forestYard = null; // the forest's three containers (world/container.js)
const occLoot = new WeakSet();
let occlusion = null; // what's behind the buildings, containers and furniture, or too small to see, isn't drawn (world/occlusion.js)
let street = null; // the town's street: its ground, props, light and what of it breaks (world/street/)
let sunLight = null; // (the key light: the puddles' glint follows it)
let kitBuildings = []; // the buildings made from the modular kit (world/kit/): their meshes, what's drawn of them from where
let scenery = null; // the static scenery's impostors and its culling, copy by copy on the GPU (world/scenery.js)
let decor = null; // the room's detail and air (world/decor.js): its dust drifts, its haze only in the room
let collideMesh = null; // the furniture's collision boxes (12 faces each, in order: hullOf)
// Big blockers (BIG): the camera isn't left inside furniture, or shut in a pocket of it (a compartment of the
// TV unit: dark all round), or right behind it (within `gap` m: it would fill the view): it comes in in front of
// it instead, as for a wall; only furniture with room behind it, between the camera and the player, fades.
// `probe`: how far round the camera is looked for a pocket; `walls`: how many of the six ways must meet
// furniture; `hold`: s it stays in once it has come in (so it doesn't flick between the two).
const BIG = { gap: 1.1, probe: 1.4, walls: 4, hold: 0.35, margin: 0.3 };
let bigHold = 0;
const _bg = new THREE.Vector3(), _bd = new THREE.Vector3(), _bp = new THREE.Vector3();
const PROBES6 = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((v) => new THREE.Vector3(...v));
function hullOf(id) {
  const r = collideMesh && solids.ranges.get(collideMesh);
  return r && id >= r[0] && id < r[1] ? Math.floor((id - r[0]) / 12) : -1;
}
// How far from `from` the camera may be along the way to `cam` for the furniture (Infinity: as far as it likes).
function bigBlock(from, cam) {
  const len = _bd.subVectors(cam, from).length();
  if (len < 0.3) return Infinity;
  _bd.divideScalar(len);
  _bg.copy(from);
  let gone = 0, first = null, last = null;
  const open = new Set();
  for (let n = 0; n < 16; n++) {
    const t = solids.ray(_bg, _bd, len - gone, 'cam');
    if (t === Infinity) break;
    const id = solids.lastId;
    if (!solids.furn[id]) break; // (a wall: the camera's already in front of those)
    gone += t; first ??= gone; last = gone;
    const h = hullOf(id);
    if (h >= 0) { if (open.has(h)) open.delete(h); else open.add(h); }
    gone += 0.01; _bg.copy(from).addScaledVector(_bd, gone);
  }
  if (first === null) return Infinity;
  let walls = 0;
  for (const d of PROBES6) {
    const t = solids.ray(cam, d, BIG.probe, 'cam');
    if (t < BIG.probe && solids.furn[solids.lastId]) walls++;
  }
  return open.size || walls >= BIG.walls || len - last < BIG.gap ? Math.max(0.35, first - BIG.margin) : Infinity;
}
// The camera in front of a big blocker, eased like the walls (keepCamOut): fast in, slower back out.
function keepOutOfFurniture(from, cam) {
  const len = _bp.subVectors(cam, from).length();
  let want = Math.min(len, bigBlock(from, cam));
  if (want < len - 0.05) bigHold = BIG.hold;
  else if (bigHold > 0) { bigHold -= camDt; want = Math.min(len, camRoom.big ?? len); }
  const prev = camRoom.big ?? len;
  const d = camRoom.big = want < prev ? prev + (want - prev) * (1 - Math.exp(-CAM_IN * camDt)) : prev + (want - prev) * (1 - Math.exp(-4 * camDt));
  if (d < len) cam.copy(from).addScaledVector(_bp.divideScalar(len), d);
}
// The occlusion culling (world/occlusion.js): what hides things (the kit buildings' walls while their insides
// aren't drawn, the closed containers, the sofas' and the TV unit's solid boxes while that piece isn't faded or
// holed) and what's hidden (the town, the street's dressing, the kit buildings' parts, the room's smaller
// pieces). Not the soldiers (they're skinned: their own culling), the forest's copies (culled on the GPU:
// world/cull.js) or the effects.
const OCC_ROOTS = /^(town|town_containers|town_greenery|wc_town_.*|wc_wall_units|kit_.*|indoor|cover_props|street_(props|fronts|furniture|life|surface)|room_clutter|rope_bridge|forest_containers|tv_unit_decor|room_forest|skyline_print)$/;
const OCC_BATCH = /^(town|town_containers|wc_town_.*|kit_.*|cover_props|street_(props|fronts|furniture|surface)|forest_containers|tv_unit_decor|skyline_print)$/;
function setupOcclusion(room) {
  const q = new URLSearchParams(location.search);
  if (q.has('noocc')) return null; // (?noocc: none of it, to compare; ?nobatch: the culling without the batching)
  const occ = new Occlusion({ quality: VLOW ? 'verylow' : GFX });
  const V = (x, y, z) => new THREE.Vector3(x, y, z), OB = 0.35, PAR = 1.3;
  // (a blast hole near it: it may be seen through now)
  const holed = (box) => { const h = solids.carved?.holes; if (!h?.length) return false; for (const x of h) if (box.distanceToPoint(x.c) < x.r * 2 + 0.5) return true; return false; };
  // the kit buildings: their walls, shrunk, up to under the parapet; while their insides aren't drawn (the windows
  // show painted rooms then: solid) and nothing of their walls is knocked out
  for (const k of kitBuildings) {
    const b = k.box.clone(); b.min.x += OB; b.min.z += OB; b.max.x -= OB; b.max.z -= OB; b.max.y -= PAR; b.min.y += 0.05;
    occ.addOccluder({ box: b, name: k.name, active: () => (k.parts.far ? k.parts.far.visible && !k.parts.inside?.visible : false) && !holed(k.box) });
  }
  // the closed containers (the town's yard, the forest's): each one while its doors are on
  for (const yard of [town?.yard, forestYard]) for (const u of yard?.units ?? []) {
    if (u.open) continue;
    const doors = yard.doors.filter((d) => d.unit === u.m);
    const mx = u.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, u.H / 2, 0));
    const ob = occ.addOccluder({ matrix: mx, size: V(u.w - 0.12, u.H - 0.12, u.L - 0.12), name: 'container', active: () => !doors.some((d) => d.gone) && !holed(ob.box) });
  }
  // the sofas' and the TV unit's collision boxes (12 faces each), the solid ones, each while the piece round it
  // isn't faded, no blast has holed near it and none of its faces is gone
  const r = collideMesh && solids.ranges.get(collideMesh);
  if (r) {
    const P = solids.pos, removed = new Set();
    let seen = 0;
    const gone = () => { const c = solids.carved; if (c && c.removed.length !== seen) { for (let i = seen; i < c.removed.length; i++) removed.add(c.removed[i]); seen = c.removed.length; } return removed; };
    for (let f = r[0]; f + 12 <= r[1]; f += 12) {
      const b = new THREE.Box3();
      for (let i = f * 9; i < (f + 12) * 9; i += 3) b.expandByPoint(V(P[i], P[i + 1], P[i + 2]));
      b.expandByScalar(-0.06);
      if (b.isEmpty()) continue;
      const near = fades.filter((fd) => fd.box.intersectsBox(b)), f0 = f, mid = b.getCenter(V(0, 0, 0)), rad = b.getSize(V(0, 0, 0)).length() / 2;
      occ.addOccluder({ box: b, name: 'furniture', active: () => {
        if (near.some((fd) => fd.on)) return false;
        const c = solids.carved;
        if (c?.holes.some((h) => h.c.distanceTo(mid) < rad + h.r * 2)) return false;
        if (c?.removed.length) { const g = gone(); for (let i = f0; i < f0 + 12; i++) if (g.has(i)) return false; }
        return true;
      } });
    }
  }
  // the static pieces of the town and the street baked into batches (a draw call per material per cell; any piece
  // that moves or breaks drawn on its own again: world/occlusion.js batch), not what moves about all the time
  // (not on Very Low: the batches are copies kept beside the pieces, ~25 MB more, enough to tip an iPhone 11's tab over its memory limit)
  if (!q.has('nobatch') && !VLOW) for (const c of scene.children) if (OCC_ROOTS.test(c.name) && OCC_BATCH.test(c.name)) occ.batch(c);
  // what's hidden: every plain mesh of the parts named, and the room's own (not its collision boxes)
  for (const c of scene.children) if (OCC_ROOTS.test(c.name)) occ.addOccludees(c);
  if (room) occ.addOccludees(room, { skip: (o) => o === collideMesh || o.userData.glass });
  occ.noBatch = q.has('nobatch');
  return occ.finish(scene);
}

function makeFades(model, boxes) {
  const byKey = new Map();
  model.traverse((o) => {
    const k = o.isMesh && o.name.match(FURNITURE)?.[1];
    if (k) (byKey.get(k) ?? byKey.set(k, []).get(k)).push(o);
  });
  for (const [k, meshes] of byKey) {
    const u = { value: 1 }, made = new Map();
    const faded = meshes.map((o) => made.get(o.material) ?? made.set(o.material, fadeMaterial(o.material, u)).get(o.material));
    fades.push({ key: k, box: boxes.get(k).clone().expandByScalar(0.05), meshes, plain: meshes.map((o) => o.material), faded, u, k: 1, on: false });
  }
  // (compiled now, not on the first fade: a stall mid-game otherwise)
  for (const f of fades) f.meshes.forEach((o, i) => { o.material = f.faded[i]; });
  try { onTarget(() => renderer.compile(scene, camera)); } catch (e) { console.warn('fade compile', e); }
  for (const f of fades) f.meshes.forEach((o, i) => { o.material = f.plain[i]; });
}
function fadeMaterial(src, u) {
  const m = src.clone();
  const before = src.onBeforeCompile, key = src.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : src.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); // (an outline's push outwards: world/look.js)
    Object.assign(sh.uniforms, fadeU, { uFade: u });
    sh.vertexShader = 'varying vec4 vFadeClip;\nvarying float vFadeY;\nvarying vec3 vFadeView;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vFadeClip = gl_Position;\n  vFadeView = -mvPosition.xyz; // (its own: a basic material has no vViewPosition)\n  vFadeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'uniform float uFade, uRad, uAspect, uFeet;\nuniform vec3 uPlayer;\nvarying vec4 vFadeClip;\nvarying float vFadeY;\nvarying vec3 vFadeView;\n' + sh.fragmentShader.replace('void main() {', `void main() {
  {
    vec2 d = vFadeClip.xy / vFadeClip.w - uPlayer.xy;
    d.x *= uAspect;
    float inWin = 1.0 - smoothstep(uRad * ${(1 - FADE.soft).toFixed(2)}, uRad, length(d)); // (the window round the player)
    inWin *= 1.0 - smoothstep(uPlayer.z - ${FADE.ahead.toFixed(2)}, uPlayer.z, vFadeView.z); // (only what's in front of them)
    inWin *= step(uFeet + ${FADE.feet.toFixed(2)}, vFadeY); // (never what they stand on, or below it)
    // (how much is kept: all of it outside; inside, FADE.to, and right at the camera none)
    float keep = mix(1.0, uFade * smoothstep(${FADE.near.toFixed(2)}, ${FADE.far.toFixed(2)}, length(vFadeView)), inWin);
    // (a fine, even noise rather than a 4x4 grid: no pattern of squares to see)
    float t = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    if (t > keep) discard;
  }`);
  };
  m.customProgramCacheKey = () => 'fade3' + key;
  return m;
}
// Which pieces are between the camera and the player this frame (rays from the head and the chest to the
// camera; each face they meet belongs to the piece whose box it's in), eased to faded or back; and the
// window's place on screen (fadeU) from the player's head and feet.
const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fd = new THREE.Vector3(), _fh = new THREE.Vector3(), _ff = new THREE.Vector3();
function updateFades(cam, head, chest, dt, on, feet) {
  for (const f of fades) f.hit = false;
  if (on) for (const from of [head, chest]) {
    _fd.subVectors(cam, from);
    const len = _fd.length();
    if (len < 0.05) continue;
    _fd.divideScalar(len);
    _fa.copy(from);
    for (let n = 0, gone = 0; n < 4; n++) {
      const t = solids.ray(_fa, _fd, len - gone + 0.3, 'cam');
      if (t === Infinity) break;
      _fb.copy(_fa).addScaledVector(_fd, t);
      const f = fades.find((g) => g.box.containsPoint(_fb));
      if (!f) break; // (a wall: nothing to fade, and the camera's kept out of those)
      f.hit = true; f.held = FADE.hold;
      gone += t + 0.02; _fa.copy(_fb).addScaledVector(_fd, 0.02);
    }
  }
  let any = false;
  for (const f of fades) {
    // (a moment's hold after the last hit: brushing past an edge doesn't flicker it off and on)
    if (!f.hit && (f.held = (f.held ?? 0) - dt) > 0) f.hit = true;
    const want = f.hit ? FADE.to : 1;
    f.k += (want - f.k) * (1 - Math.exp(-(want < f.k ? FADE.in : FADE.out) * dt));
    if (f.k > 0.995 && !f.hit) f.k = 1;
    const on = f.k < 1;
    if (on !== f.on) { f.on = on; f.meshes.forEach((o, i) => { o.material = on ? f.faded[i] : f.plain[i]; }); }
    f.u.value = f.k;
    any ||= on;
  }
  // The window: round the middle of the body, as big as the body's height on screen times FADE.radius.
  camera.updateMatrixWorld();
  const h = _fh.copy(head).project(camera), ft = _ff.copy(feet).project(camera);
  const mid = _fb.copy(chest);
  const depth = _fd.subVectors(mid, cam).dot(camera.getWorldDirection(_fa));
  mid.project(camera);
  fadeU.uPlayer.value.set(mid.x, mid.y, depth);
  fadeU.uRad.value = Math.max(0.15, Math.hypot((h.x - ft.x) * camera.aspect, h.y - ft.y) * FADE.radius);
  fadeU.uAspect.value = camera.aspect;
  fadeU.uFeet.value = feet.y;
  hideUnseen(any, head, chest);
  for (const [c, o] of silhouettes) { c.visible = o.visible && on; if (c.geometry !== o.geometry) c.geometry = o.geometry; } // (the look's limbs, far detail) // (not in the sight, nor the drop)
  if ((heroOrderT -= dt) < 0) { heroOrderT = 1; if (hero) { heroOrder(); heroRim(); } }
}
// While anything is faded, an enemy is drawn only if the player could see them: from the player's head or chest
// to their head, chest or feet, nothing in the way (the faded furniture counts). Seeing yourself through a
// sofa mustn't show you who's behind it. (Only the look: they can still be shot, and their shots still come.)
const _hv = new THREE.Vector3(), _ht = new THREE.Vector3();
function seen(from, root) {
  for (const up of [1.55, 1.0, 0.25]) {
    _ht.copy(root.position).y += up;
    const d = _hv.subVectors(_ht, from), len = d.length();
    if (len < 0.1 || solids.ray(from, d.divideScalar(len), len, 'see') >= len - 0.3) return true;
  }
  return false;
}
function hideUnseen(any, head, chest) {
  const all = [...enemies, ...remotes.values()];
  for (const e of all) {
    const model = e.c?.model;
    if (!model) continue;
    const hide = any && e.root.visible && !isMate(e) && !seen(head, e.root) && !seen(chest, e.root);
    if (hide) { model.visible = false; model.userData.fadeHidden = true; if (e.tag) e.tag.visible = false; }
    else if (model.userData.fadeHidden) { model.visible = true; model.userData.fadeHidden = false; }
  }
}
const roomFree = (x, z, pad = 1.2) => furniture.every((b) => x < b.min.x - pad || x > b.max.x + pad || z < b.min.z - pad || z > b.max.z + pad);
// A spot from gen() (-> [x, z]) clear of the furniture (the last one tried if none is).
function freeSpot(gen, pad) { let p = gen(); for (let k = 0; k < 40 && !roomFree(p[0], p[1], pad); k++) p = gen(); return p; }
// Where you start (the soldiers start round it: ENEMY_HOMES).
const SPAWN = { x: 0, z: 4 * ROOM_K, facing: Math.PI };
const flags = []; // waving, on roofs
const solids = new Solids();
const UP_V = new THREE.Vector3(0, 1, 0);
const _glassAt = new THREE.Vector3();
const shards = new Shards(scene, (x, z, y) => solids.groundAt(x, z, y));
solids.onBreak = (pane, at, dir) => {
  if (pane.mesh.userData.tvScreen) { breakTv(pane, at, dir); return; }
  pane.mesh.visible = false;
  shards.burst(pane.box, at, dir);
  play('glass', { volume: 0.9, rate: rand(0.94, 1.06), pos: at, camera, wet: 0.3, echo: 0.25 });
};
// The TV's screen shot: it stays, cracked in a web round where the round went in (a picture drawn here), with a
// short blue-white flash; shards fly and the glass breaks loudly, so everyone near knows where the shot came
// from. Shots then go on through to the panel behind.
const TV_BREAK = { shards: 22, flash: 0.35, size: 512 };
function breakTv(pane, at, dir) {
  const m = pane.mesh, g = m.geometry;
  g.computeBoundingBox();
  const local = m.worldToLocal(at.clone()), b = g.boundingBox;
  // (The screen faces -x in the room: across it runs z, up it y; the picture's v runs down.)
  const u = THREE.MathUtils.clamp((local.z - b.min.z) / (b.max.z - b.min.z), 0.05, 0.95), v = THREE.MathUtils.clamp((b.max.y - local.y) / (b.max.y - b.min.y), 0.05, 0.95);
  const W = TV_BREAK.size, H = Math.round(W * (b.max.y - b.min.y) / (b.max.z - b.min.z));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), cx = u * W, cy = v * H;
  x.fillStyle = '#050608'; x.fillRect(0, 0, W, H); // (the dark screen: its own picture is compressed, it can't be drawn here)
  // A dead patch of pixels round the hole, and the web: long cracks out from it, rings across them.
  const glow = x.createRadialGradient(cx, cy, 2, cx, cy, W * 0.16);
  glow.addColorStop(0, 'rgba(120,150,190,0.45)'); glow.addColorStop(0.35, 'rgba(40,60,90,0.25)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(215,228,240,0.8)'; x.lineCap = 'round';
  const rays = 11 + (Math.random() * 5 | 0), ends = [];
  for (let i = 0; i < rays; i++) {
    let a = (i / rays) * Math.PI * 2 + rand(-0.2, 0.2), px = cx, py = cy;
    const len = rand(0.35, 1) * W * 0.6, pts = [[px, py]];
    for (let d = 0; d < len; d += rand(10, 26)) { a += rand(-0.25, 0.25); px += Math.cos(a) * 18; py += Math.sin(a) * 18; pts.push([px, py]); }
    x.lineWidth = rand(0.8, 1.8);
    x.beginPath(); pts.forEach(([X, Y], k) => (k ? x.lineTo(X, Y) : x.moveTo(X, Y))); x.stroke();
    ends.push(pts);
  }
  for (const r of [0.18, 0.4, 0.7]) { // rings: from each crack to the next, about this far out
    x.lineWidth = 0.8; x.beginPath();
    ends.forEach((pts, i) => { const p = pts[Math.min(pts.length - 1, Math.round(pts.length * r))], q = ends[(i + 1) % ends.length]; const n = q[Math.min(q.length - 1, Math.round(q.length * r))]; x.moveTo(p[0], p[1]); x.lineTo(n[0], n[1]); });
    x.stroke();
  }
  x.fillStyle = '#000'; x.beginPath(); x.arc(cx, cy, 5, 0, Math.PI * 2); x.fill(); // the hole
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.flipY = false; // (glTF's UVs)
  const mat = m.material.clone();
  mat.map = tex; mat.roughness = 0.35; mat.emissive = new THREE.Color(0x9ec8ff); mat.emissiveIntensity = 1.2;
  m.material = mat;
  const t0 = performance.now();
  const fade = () => { const k = (performance.now() - t0) / 1000 / TV_BREAK.flash; mat.emissiveIntensity = 1.2 * Math.max(0, 1 - k) * (0.6 + 0.4 * Math.random()); if (k < 1) requestAnimationFrame(fade); };
  requestAnimationFrame(fade);
  shards.burst(pane.box, at, dir, TV_BREAK.shards);
  play('glass', { volume: 1, rate: rand(0.8, 0.9), pos: at, camera, wet: 0.35, echo: 0.35 });
}
grenadeSolids(solids);
// Very Low: the forest's and the props' lit materials (physically based: the costliest to shade,
// per pixel; the room and the furniture are already toon, world/look.js) become plain Lambert ones with the same colours and pictures, one for each (shared stays shared). Materials
// with their own shader changes (the ground's blending, the sway, the fades) are left as they are.
const lamberts = new Map();
const WORLD_PART = /^(room_forest|rope_bridge|container|cover_props|decor|ascender|scenery|forest|wall)/; // (the map's own, not what moves)
const plainHook = THREE.Material.prototype.onBeforeCompile;
function lambertOf(m) {
  if (!m || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) || m.onBeforeCompile !== plainHook || m.userData.keepPbr) return m;
  let l = lamberts.get(m);
  if (!l) {
    l = new THREE.MeshLambertMaterial({ name: m.name, color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
      alphaMap: m.alphaMap, aoMap: m.aoMap, aoMapIntensity: m.aoMapIntensity, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side,
      depthWrite: m.depthWrite, depthTest: m.depthTest, vertexColors: m.vertexColors, blending: m.blending, polygonOffset: m.polygonOffset,
      polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, flatShading: m.flatShading, fog: m.fog, toneMapped: m.toneMapped });
    l.userData = { ...m.userData };
    lamberts.set(m, l);
  }
  return l;
}
function lambertize(root) {
  if (!VLOW) return;
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(lambertOf) : lambertOf(o.material);
    o.castShadow = false;
  });
}
// A model used more than once (the two houses) is loaded and prepared once; each copy is a clone that
// shares its geometry and textures (on a phone two separate copies cost over 100 MB of memory).
const mapModels = new Map();
const mapModel = (url, open, onProgress) => mapModels.get(url) ?? mapModels.set(url, loader.loadAsync(url, onProgress).then((g) => {
  const m = g.scene;
  for (const b of open) cutOut(m, new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])));
  splitGlass(m);
  return m;
})).get(url);
// The map: loaded only once it's wanted (Deploy, a match online, the device test), not behind the home screen,
// which shows the character alone (homeStage). worldProgress: 0..1 for the loading card (ui/deployWipe.js).
let worldP = null, worldProgress = 0;
const homeStage = new THREE.Group(); // (filled in below, once the scene's look is set: buildHomeStage)
homeStage.name = 'home_stage';
scene.add(homeStage);
// Customize character's stage (the map not loaded yet): the character on a round plinth on a grey floor that fades
// into a grey studio backdrop, the home screen's grey (HOME_STAGE), round SPAWN where the home screen's camera looks.
const HOME_STAGE = { sky: [0x7c7f83, 0x6e7175, 0x55585c], floor: ['#8d9094', '#7c7f83', '#6e7175'], r: 12, plinth: 1.1, ring: 0xe0662e }; // (greys: the home screen's)
(function buildHomeStage() {
  const S = HOME_STAGE, top = new THREE.Color(S.sky[0]), mid = new THREE.Color(S.sky[1]), low = new THREE.Color(S.sky[2]);
  // The backdrop: a dome round it all, pale cream above, warm orange at the horizon, brown below.
  const dome = new THREE.SphereGeometry(S.r, 32, 16), P = dome.attributes.position, C = [];
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i) / S.r, c = y > 0 ? mid.clone().lerp(top, Math.min(1, y * 1.6)) : mid.clone().lerp(low, Math.min(1, -y * 3));
    C.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })); // (solid: anything further off, the empty field and the soldiers waiting, stays behind it)
  // The floor: a soft round pool of light under the character, fading out to the horizon's colour.
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const x = cv.getContext('2d'), g = x.createRadialGradient(128, 128, 4, 128, 128, 128);
  g.addColorStop(0, S.floor[0]); g.addColorStop(0.35, S.floor[1]); g.addColorStop(1, '#' + mid.getHexString());
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(S.r, 64), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
  floor.rotation.x = -Math.PI / 2;
  // The character's shadow on it, and a low round plinth with a glowing orange rim (the Deploy button's).
  const shade = new THREE.Mesh(new THREE.CircleGeometry(S.r, 64), new THREE.ShadowMaterial({ opacity: 0.25 }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.002; shade.receiveShadow = true;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(S.plinth, S.plinth * 1.04, 0.06, 64), new THREE.MeshBasicMaterial({ color: 0x45484c, fog: false }));
  plinth.position.y = -0.03;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(S.plinth * 1.02, 0.018, 8, 96), new THREE.MeshBasicMaterial({ color: S.ring, fog: false }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.003;
  homeStage.add(sky, floor, plinth, shade, rim);
  homeStage.position.set(SPAWN.x, 0, SPAWN.z);
  floor.position.y = -0.06; // (under the plinth)
  field.ground.visible = false; // (the field under the room: not till the map's in)
})();
function loadWorld() {
  if (worldP) return worldP;
  loadGame(); // (the character with it)
  skyDrop.load().then(warmSoon); // (and the drop's plane)
  // (What the soldiers' walkable grid waits for: every map model.)
  const mapLoads = [];
  for (const [url, x, y, z, deg, open = [], flagColor = null] of MAP) {
    mapLoads.push(mapModel(url, open).then((src) => {
      const m = MAP.filter((e) => e[0] === url).length > 1 ? src.clone() : src;
      m.position.set(x, y, z);
      m.rotation.y = THREE.MathUtils.degToRad(deg);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.transparent) o.castShadow = false; } });
      scene.add(m);
      solids.add(m);
      m.updateMatrixWorld(true);
      if (flagColor !== null) addFlag(m, flagColor);
    }).catch((e) => console.warn('map model', url, e)));
  }
  // (Made in steps with a breath between them, breathe.js, so the character screen keeps moving; its furniture's
  // boxes go into `furniture` together at the end, once the forest is in too.)
  // (the download about half of the wait, the building the rest: worldProgress moves on at each breath)
  const step = (k) => { worldProgress = Math.max(worldProgress, k); };
  mapLoads.push(mapModel(ROOM.url, [], (e) => step(0.5 * Math.min(1, e.loaded / (e.total || ROOM.bytes)))).then(async (m) => {
    step(0.5);
    const roomFurniture = [], worldFrom = new Set(scene.children); // (what's added from here on is the map: lambertize)
    // The fourth wall (the model leaves the front open): a side wall and its skirting turned across the front.
    for (const [name, at] of [['left_wall', [0, 1.4, 2.45]], ['skirting_left', [0, 0.04, 2.39]]]) {
      const src = m.getObjectByName(name);
      if (!src) continue;
      const w = src.clone();
      w.name = name.replace('left', 'front');
      w.rotation.set(0, Math.PI / 2, 0);
      w.position.set(...at);
      w.scale.set(1, 1, name === 'left_wall' ? 5 / 4.9 : 1); // (from wall to wall: 5 m across, the side walls' outsides)
      src.parent.add(w);
    }
    lengthenRoom(m);
    if (await loadStoneStairs(loader)) sofaStoneStairs(m); // (the sofas' wooden steps: stone flights instead)
    m.scale.setScalar(ROOM.scale);
    // No TV on the TV unit (taken off: its top is open), and none of its collision (NO_TV).
    { const tv = []; m.traverse((o) => { if (/^tv_set/.test(o.name)) tv.push(o); }); for (const o of tv) o.parent?.remove(o); }
    m.traverse((o) => { if (o.name === 'collide_furniture' && o.geometry) o.geometry = withoutTv(o.geometry); });
    m.traverse((o) => {
      if (!o.isMesh) return;
      // The low sun: the walls and furniture throw their long shadows across the room (not the floor, the ceiling,
      // the sky past the balcony or the dust, which would only cost).
      o.castShadow = !/^(ceiling|floor|tile|balcony_sky|play_mat)/.test(o.name) && !o.material?.transparent;
      o.receiveShadow = true;
      if (ROOM_GHOST.test(o.name)) o.userData.ghost = true;
      // The furniture's collision: plain boxes (tools/pack-room.mjs COLLIDE), solid but never drawn.
      if (o.name === 'collide_furniture') { o.visible = false; o.receiveShadow = false; o.userData.furniture = true; collideMesh = o; }
      // The TV's screen: a pane of glass in front of the panel's box (shots break it: TV_BREAK).
      if (o.name === 'tv_set_tv_screen') { o.userData.glass = true; o.userData.tvScreen = true; o.userData.furniture = true; }
      if (/^ceiling/.test(o.name)) roomCeiling.push(o);
    });
    m.updateMatrixWorld(true);
    // In the characters' style (world/look.js): toon materials, and a dark outline round the furniture (before
    // the fades are made: an outline fades with its piece).
    toonify(m, { skip: (o) => o === collideMesh }); // (the collision boxes keep their own, never-drawn material)
    await breathe(); step(0.61);
    // (Not round the sofas and the TV unit: their meshes are big, and an outline draws each one a second time.)
    const outlined = [];
    m.traverse((o) => { if (o.isMesh && FURNITURE.test(o.name) && !NO_OUTLINE.test(o.name) && !o.userData.glass && o.visible) outlined.push(o); });
    for (const o of outlined) outlineShell(o);
    if (!VLOW) paperWash(m, ART.wash.room, { skip: (o) => o === collideMesh }); // (the town's watercolour carried into the room: world/artStyle.js)
    roomLookFx = roomLook(m); // (the sofas' weave and wear, the wood's grain and wear, the curtains moving: before the fades, so they carry it)
    const boxes = new Map();
    m.traverse((o) => {
      const k = o.isMesh && !o.userData.outline && o.name.match(FURNITURE)?.[1];
      if (k) (boxes.get(k) ?? boxes.set(k, new THREE.Box3()).get(k)).expandByObject(o);
    });
    roomFurniture.push(...boxes.values());
    makeFades(m, boxes);
    // The sofas' shadows: thrown by their plain collision boxes (a few hundred triangles) instead of their fine
    // meshes (tens of thousands, drawn again into the shadow map each frame).
    if (collideMesh) {
      const shadow = shadowProxy(collideMesh, [...boxes].filter(([k]) => /^sofa/.test(k)).map(([, b]) => b));
      if (shadow) { scene.add(shadow); m.traverse((o) => { if (o.isMesh && /^sofa_/.test(o.name)) o.castShadow = false; }); }
    }
    await breathe(); step(0.72);
    // The shipping containers on the floor (world/container.js): the one in the front right corner and three in
    // the forest (world/roomForest.js FOREST_CONTAINERS, where no tree grows): solid, kept clear of. (Not in the
    // scenery's culling: its horizon test read a container's own top off the heightmap and hid it from a camera
    // lower than that, jumping up its side; a few boxes, the view's own culling does.)
    scenery = new Scenery(isTouch && MEDIUM ? 'phone' : GFX); // (Balanced on a phone: a smaller impostor atlas, world/impostor.js)
    const before = scene.children.length;
    forestYard = buildContainers(scene, solids, FOREST_CONTAINERS.map(([cx, cz, yaw]) => ({ x: cx * ROOM.scale, z: cz * ROOM.scale, yaw })), { name: 'forest_containers', seed: 3 });
    roomFurniture.push(...forestYard.boxes);
    for (const t of containerTextures()) renderer.initTexture(t); // (their one shared set sent now, while loading: not mid-match)
    for (const c of scene.children.slice(before)) { toonify(c, { skip: (o) => o.userData.kit }); c.updateMatrixWorld(true); const ms = []; c.traverse((o) => o.isMesh && o.visible && !o.userData.kit && ms.push(o)); ms.forEach(outlineShell); if (!VLOW) paperWash(c, ART.wash.props); }
    forestYard.outline.forEach(outlineShell); // (the containers bring their own look: world/street/containers.js)
    for (const d of ASCENDERS) {
      const k = ROOM.scale, dir = new THREE.Vector3(d.dir[0], 0, d.dir[1]), deck = d.deck * k;
      const foot = new THREE.Vector3(d.foot[0] * k, 0, d.foot[1] * k);
      foot.y = solids.groundAt(foot.x, foot.z, 2);
      const rig = new Ascender(scene, { foot, top: foot.clone().setY(deck + DAVIT_RISE), dir, edge: d.edge * k });
      const exit = foot.clone().addScaledVector(dir, (d.edge + d.exit) * k);
      ascenders.push({ foot, top: rig.top, dir, deck, exit: exit.setY(deck), rig });
      // (and for the multiplayer server's map: the ride's path, foot to top to the way off)
      solids.ascents.push({ stand: foot, y0: foot.y, top: deck + 0.2, exit });
    }
    if (ctl) ctl.ascenders = ascenders;
    // Wear and dirt, the skirting, the mat's edge, things on the walls, sunbeams, dust and haze (world/decor.js).
    // The TV unit's stairs and compartments dressed (world/tvUnitDecor.js: nosings, handrails, rugs, lamps, prints).
    { const tvd = buildTvUnitDecor({ scene, K: ROOM.scale }); toonify(tvd, { skip: (o) => o.material?.emissiveIntensity > 0 }); if (!VLOW) paperWash(tvd, ART.wash.props, { skip: (o) => o.material?.emissiveIntensity > 0 }); }
    decor = decorateRoom({ room: m, scene, half: ROOM.half * ROOM.scale, ext: ROOM_EXT, rug: false });
    for (const o of decor.props) scenery.addObject(o, { name: 'wall prop' });
    // The floor's tiles, the play mat's panels and hinges and the curtains' rings: each kind one mesh (a draw
    // each, not one per piece; once their looks are on: world/decor.js).
    for (const n of ['tile_floor', 'play_mat', 'curtains']) { const g = m.getObjectByName(n); if (g) mergeByMaterial(g, (o) => n !== 'curtains' || /_ring_|_rod$/.test(o.name)); }
    scene.add(m);
    solids.add(m);
    // The room lived in (world/roomClutter.js): a throw, a cushion and a jacket on the sofas, books, a mug, a phone
    // on its charger, a lit floor lamp, a rug, sockets and cables, dust and crumbs. Some of it solid.
    roomClutter = buildRoomClutter({ K: ROOM.scale, groundAt: (x, z, y) => solids.groundAt(x, z, y) });
    scene.add(roomClutter.group); solids.add(roomClutter.group);
    roomClutter.outline.forEach(outlineShell);
    roomFurniture.push(...roomClutter.boxes);
    // Inside the left sofa (world/sofaInterior.js): its frame, webbing and springs, light through the seams, lost
    // things as cover, a walkway and a foam tunnel, wear; solid parts in the solids (the server's map has them).
    try { sofaIn = buildSofaInterior({ scene, solids, K: ROOM.scale, lite: VLOW, canvas: renderer.domElement, reflect: GFX !== 'low', loot: (list) => gearDrops?.scatter(list) }); roomFurniture.push(...sofaIn.boxes); Enemy.afterPose = RemotePlayer.afterPose = (c, p) => sofaIn?.wadePose(c, p); } catch (e) { console.warn('sofa interior', e); sofaIn = null; }
    // (the tunnel's climbing cable up to its ledge, and its rope swing over the channel: world/sofaExtras.js)
    if (sofaIn) { for (const d of sofaIn.ascents) { const rig = new Ascender(scene, { foot: d.foot, top: d.foot.clone().setY(d.top), dir: d.dir, edge: d.edge }); const exit = d.foot.clone().addScaledVector(d.dir, d.edge + d.exit).setY(d.deck);
        ascenders.push({ foot: d.foot, top: rig.top, dir: d.dir, deck: d.deck, exit, rig }); solids.ascents.push({ stand: d.foot, y0: d.foot.y, top: d.deck + 0.2, exit }); }
      sofaZips.push(...sofaIn.ziplines); if (ctl) { ctl.ascenders = ascenders; ctl.ziplines = sofaZips; } if (pendingTunnel) { sofaIn.netState(pendingTunnel); pendingTunnel = null; } }
    // The rope bridges from the TV unit to the sofas' arms (world/bridge.js), on their tops: walked across.
    const nb = scene.children.length;
    for (const br of BRIDGES) buildBridge(scene, solids, { ...br, a: br.a.map((v) => v * ROOM.scale), b: br.b.map((v) => v * ROOM.scale) });
    for (const c of scene.children.slice(nb)) { toonify(c); if (!VLOW) paperWash(c, ART.wash.props); }
    // The town in the middle of the room (world/town.js): its buildings, bridge, stairs, courtyard, tank, lamps and
    // containers, all solid and kept clear of (and the forest grows round it).
    await breathe(); step(0.8);
    {
      const before = scene.children.length;
      await Promise.all([loadHouseModels(loader), loadStoneStairs(loader)]); // (no house models now: the town's buildings and structures are built in code; the buildings' stone stairs)
      town = buildTown({ scene, solids });
      roofLife = terraceLife(town.roofs.life); scene.add(roofLife.drops);
      roomFurniture.push(...town.boxes);
      for (const t of [...containerTextures(), ...houseTextures(), ...stoneStairTextures(), ...insideTextures()]) renderer.initTexture(t);
      for (const c of scene.children.slice(before)) { toonify(c, { skip: (o) => o.userData.kit }); c.updateMatrixWorld(true); const ms = []; c.traverse((o) => o.isMesh && o.visible && !o.userData.ghost && ms.push(o)); ms.forEach(outlineShell); }
      town.yard.outline.forEach(outlineShell); // (the containers: their own look, world/street/containers.js)
      town.structures.outline.forEach(outlineShell); // (the bridge, deck, water tower, courtyard and the wing's roof: world/structures/)
      scene.add(town.greenery); // (the planters' bushes and the ivy: world/greenery.js, keeping their own foliage look)
      buildWatercolourTown({ scene, town, solids }); // (BLDG 1, BLDG 2, BLDG 4, the garage and the corner block in a watercolour anime street style, seen only: world/wcBuilding.js)
      // (and the rest of the town in the same style: BLDG 3 and the water tower in full, the pad, courtyard, tank and
      // lamps washed lightly; not what is already watercolour: world/artStyle.js)
      if (!VLOW) {
        watercolourHouses(town);
        const P = paints(), isWc = (m) => m && (m.customProgramCacheKey?.() === 'wc-model' || m.map === P.wallTex || m.map === P.trimTex);
        paperWash(town.root, ART.wash.props, { skip: (o) => (Array.isArray(o.material) ? o.material.some(isWc) : isWc(o.material)) });
      }
      // (the kit buildings, after the passes above: they bring their own look; outlined round their shells: world/kit/)
      for (const e of town.kits ?? []) {
        const k = buildKitMeshes(e, { lite: VLOW });
        scene.add(k.group); k.outline.forEach(outlineShell); kitBuildings.push(k);
        for (const t of k.materials.textures) renderer.initTexture(t);
      }
      // (their glass breaks; what moves about inside them is lit by their light probes: world/kit/glass.js, probes.js)
      kitGlass = new KitGlass(kitBuildings, { onBreak: (box, at, dir, { shards: n, quiet } = {}) => {
        shards.burst(box, at, dir, n ?? 26);
        if (!quiet) play('glass', { volume: 0.85, rate: rand(0.94, 1.08), pos: at, camera, wet: 0.3, echo: 0.25 });
      } });
      setProbeField(kitBuildings);
      // (what their rooms hold, moved about by shots, blasts and people; their lamps, fans, doors: world/interior/)
      indoor = createIndoor({ scene, town, kits: town.kits ?? [], layouts: KIT_LAYOUTS, ground: (x, z, y) => solids.groundAt(x, z, y), effects, lite: VLOW || isTouch,
        sound: (name, pos, volume) => { if (mode === 'play') play(name, { volume, pos, camera, rate: rand(0.92, 1.08), wet: 0.35, echo: 0.12 }); } });
      addProbeFields(town.yard.probes); // (and inside the open containers: world/street/containers.js)
    }
    // The sun coming in through the windows and doors on the town's sunny sides, with dust in it (fx/shafts.js; not on Very Low).
    if (!VLOW) shafts = buildShafts(scene, town.openings, { dust: FULL });
    // Low cover on the open floor: road barriers (world/coverProps.js), solid, kept clear of.
    let cover = null;
    {
      await loadBarrierModels(loader);
      const before = scene.children.length;
      cover = buildCoverProps(scene, solids, { K: ROOM.scale, floorAt: (x, z) => solids.ground(x, z, 2) });
      roomFurniture.push(...cover.boxes);
      for (const t of coverPropTextures()) renderer.initTexture(t);
      for (const c of scene.children.slice(before)) { toonify(c); c.updateMatrixWorld(true); const ms = []; c.traverse((o) => o.isMesh && o.visible && ms.push(o)); ms.forEach(outlineShell); if (!VLOW) paperWash(c, ART.wash.props); }
    }
    // The town's street (after the barriers: it keeps clear of them)
    // (the street: kerbs, pavements, markings, puddles, grime, poles and wires, signs, AC units, shutters, scooters,
    // crates; light spilling from the shops, probes outdoors; shutters, signs and container doors that break
    street = buildStreet({ scene, solids, town, lite: VLOW, obstacles: cover.boxes, on: {
      metal: (at, dir) => { gunFx.impacts.hit(at, dir.clone().negate(), 'metal', dir, true); play('hit_metal', { volume: 0.8, rate: rand(0.9, 1.1), pos: at, camera, wet: 0.2 }); },
      glass: (box, at, dir, n) => { if (n) shards.burst(box, at, dir, n); play('glass', { volume: n ? 0.45 : 0.8, rate: rand(1.05, 1.25), pos: at, camera, wet: 0.25 }); },
      clang: (at) => play('hit_metal', { volume: 1, rate: rand(0.45, 0.55), pos: at, camera, wet: 0.3, echo: 0.3 }),
      fall: (at) => play('knockWood', { volume: 0.7, rate: 0.7, pos: at, camera }),
      creak: (at) => play('creak', { volume: 0.35, rate: rand(1.3, 1.6), pos: at, camera, wet: 0.2 }), // (a sign swinging on its last bolt)
      spray: (at) => play('spray', { volume: 0.6, rate: rand(0.9, 1.1), pos: at, camera, wet: 0.2 }), // (a shot water barrel)
      surface: (at, dir) => gunFx.surfaceAt(at, dir), // (for the pocks a shot leaves on the town's walls)
      splash: (at) => play('splash', { volume: 0.7, rate: rand(0.9, 1.15), pos: at, camera, wet: 0.2 }), // (a shot into a puddle)
    } });
    street.outline.forEach(outlineShell);
    // the town's skyline, framed on the room's front wall (the bare one; the back one has the window), found where
    // that wall is (world/backdrop.js)
    {
      const y = 0.3 * ROOM_TOP, hit = new THREE.Raycaster(new THREE.Vector3(0, y, 0), new THREE.Vector3(0, 0, 1), 0, ROOM.half * ROOM.scale * 2).intersectObject(m, true)[0];
      const z = (hit ? hit.point.z : 2.4 * ROOM.scale) - 0.12;
      buildSkylinePrint(scene, { x: 0, y, z, yaw: Math.PI, w: 0.36 * ROOM.half * ROOM.scale * 2, dusk: LIGHTS.k, px: VLOW ? 1024 : 2048 });
    }
    addProbeFields(street.probes); // (last: the open street, after the buildings and containers)
    scene.traverse((o) => { if (o.isDirectionalLight && (!sunLight || o.castShadow)) sunLight = o; });
    // The forest in the front corner, between the left sofa and the TV unit (world/roomForest.js): its trunks,
    // rocks, stumps and fallen log are solid (and kept clear of, like the furniture).
    await breathe(); step(0.84);
    try {
      roomForest = await buildRoomForest({ scene, solids, loader, K: ROOM.scale, floorAt: (x, z) => solids.ground(x, z, 2), quality: GFX, scenery });
      roomFurniture.push(...roomForest.boxes);
      if (!VLOW) paperWash(roomForest.root, ART.wash.forest); // (its own greens kept; the wash and paper over them: world/artStyle.js)
      // (the TV unit's boards break with the forest's pieces, and online the server keeps their health with them)
      roomForest.breakables.push(...buildTvPlanks({ scene, solids, K: ROOM.scale, wood: tvUnitWood(scene) }).items);
      // (and the town's walls, barriers and buildings: world/townBreak.js)
      roomForest.breakables.push(...townBreakables({ solids, town, cover, kits: kitBuildings }));
      // The forest alive (world/forestLife.js): rain, ferns that give, tree platforms and a zip-line, a stream, birds
      // and deer, a cabin and campfire, secrets, fire, traps. Its platforms break with the forest's pieces.
      try {
        forestLife = buildForestLife({ scene, solids, forest: roomForest, floor: (x, z) => solids.ground(x, z, 2), K: ROOM.scale, sun: () => sunLight, quality: GFX, lite: VLOW || isTouch, isTouch, canvas: renderer.domElement,
          sound: (name, pos, volume, o = {}) => { if (mode === 'play') play(name, { volume, pos, camera, wet: 0.3, ...o }); }, loot: (list) => gearDrops?.scatter(list), send: (m) => online?.send(m), useKey: 'F' });
        roomForest.breakables.push(...forestLife.breakables);
        toonify(forestLife.root, { skip: (o) => o.userData.noToon || o.isPoints || o.isLine || o.material?.isShaderMaterial });
        for (const d of forestLife.ascents) { const rig = new Ascender(scene, { foot: d.foot, top: d.foot.clone().setY(d.top), dir: d.dir, edge: d.edge }); const exit = d.foot.clone().addScaledVector(d.dir, d.edge + d.exit).setY(d.deck); const a = { foot: d.foot, top: rig.top, dir: d.dir, deck: d.deck, exit, rig, src: d }; ascenders.push(a); solids.ascents.push({ stand: d.foot, y0: d.foot.y, top: d.deck + 0.2, exit }); }
        sofaZips.push(...forestLife.ziplines);
        const flAsc = ascenders.filter((a) => a.src); // (a fallen platform's cable taken away, and back for a new round)
        forestLife.link(sofaZips, (d, live) => { const a = flAsc.find((q) => q.src === d), i = ascenders.indexOf(a); if (!a) return; a.rig.group.visible = live; if (live && i < 0) ascenders.push(a); if (!live && i >= 0) ascenders.splice(i, 1); });
        if (ctl) { ctl.ascenders = ascenders; ctl.ziplines = sofaZips; }
        if (pendingWoods) { forestLife.netState(pendingWoods); pendingWoods = null; }
      } catch (e) { console.warn('forest life', e); forestLife = null; }
      const townSound = (name, pos, volume) => { if (mode === 'play') play(name, { volume, pos, camera, wet: 0.25, echo: 0.4 }); };
      forestBreak = createForestBreak({
        kinds: townK = townKinds({ root: scene, effects, sound: townSound, ground: (x, z, y) => solids.groundAt(x, z, y), onExplode: townExplode, onCollapse: townCollapse, onCrush: townCrush, onFurniture: furnitureBroke, lite: VLOW || isTouch }),
        root: roomForest.root, solids, items: roomForest.breakables, mats: roomForest.breakMats, leafMap: roomForest.leafMap,
        culler: () => scenery?.culler ?? null, ground: (x, z, y) => solids.groundAt(x, z, y), effects,
        sound: (name, pos, volume) => { if (mode === 'play') play(name, { volume, pos, camera, wet: 0.25, echo: 0.3 }); },
      });
      if (forestLife) Object.assign(townK, forestLife.kinds); // (its platforms' own fall: world/forestLife.js)
    } catch (e) { console.warn('room forest', e); }
    // Far off, the trees, ferns and rocks are drawn as impostors; what's out of the view or
    // behind the ground isn't drawn at all (world/scenery.js: once everything solid is in, for its heightmap).
    await breathe(); step(0.95);
    if (VLOW) {
      for (const c of scene.children) if (!worldFrom.has(c) && WORLD_PART.test(c.name)) lambertize(c);
      // (the lit materials nothing wears any more: their shaders let go)
      const used = new Set(); scene.traverse((o) => { for (const mt of [].concat(o.material ?? [])) used.add(mt); });
      for (const mt of lamberts.keys()) if (!used.has(mt)) mt.dispose();
    }
    try { await scenery.finish({ renderer, solids, root: scene }); } catch (e) { console.warn('scenery', e); scenery = null; }
    forestLife?.setCuller(scenery?.culler ?? null); // (the ferns it bends are drawn through the culler)
    try { occlusion = setupOcclusion(m); } catch (e) { console.warn('occlusion', e); occlusion = null; }
    furniture.push(...roomFurniture);
    // The sun's shadows over the whole room (world/field.js cover): its walls' long shadows have no edge. On a
    // phone only round the player (36 m across): the shadow pass is the frame's other half, and over the whole room
    // it draws the whole map again every frame.
    field.cover(new THREE.Vector3(0, ROOM_TOP * 0.3, ROOM_MID), ROOM_HZ * 1.5, LIVE.around); // (round the player: the graphics profile's, gfx/profiles.js)
    // What each of the furniture's collision faces is made of (solids.furn: 1 a sofa's fabric and foam, 2 the TV
    // unit's wood, 3 the TV's plastic): the piece drawn round it, the smallest one if more than one is (a
    // grenade breaks each its own way: world/blastHole.js).
    const drawn = fades.flatMap((f) => f.meshes.map((o) => ({ box: new THREE.Box3().setFromObject(o).expandByScalar(0.4), mat: /^tv_set/.test(o.name) ? 3 : /sofa_fabric|sofa_foam|sofa_thread/.test(o.name) ? 1 : 2, key: f.key })));
    drawn.forEach((d) => { const v = d.box.getSize(new THREE.Vector3()); d.vol = v.x * v.y * v.z; });
    const [f0, f1] = solids.ranges.get(collideMesh) ?? [0, 0], cv = new THREE.Vector3();
    for (let id = f0; id < f1; id++) {
      const P = solids.pos, o = id * 9;
      cv.set((P[o] + P[o + 3] + P[o + 6]) / 3, (P[o + 1] + P[o + 4] + P[o + 7]) / 3, (P[o + 2] + P[o + 5] + P[o + 8]) / 3);
      let best = null;
      for (const d of drawn) if (d.box.containsPoint(cv) && (!best || d.vol < best.vol)) best = d;
      solids.furn[id] = best ? best.mat : 1;
    }
  }).catch((e) => console.warn('room', e)));
  // Under the room's floor: the field (its tiles sit at 0).
  field.ground.position.y = -0.4;
  worldP = Promise.allSettled(mapLoads).then(() => { startNav(); worldProgress = 1; homeStage.removeFromParent(); field.ground.visible = true; });
  return worldP;
}

// A flag on the house's roof: on the highest point near its middle.
function addFlag(house, color) {
  const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3());
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  let top = null;
  for (let dx = -3; dx <= 3; dx += 0.5) for (let dz = -3; dz <= 3; dz += 0.5) {
    rc.set(new THREE.Vector3(c.x + dx, b.max.y + 5, c.z + dz), down);
    const h = rc.intersectObject(house, true)[0];
    if (h && (!top || h.point.y > top.y)) top = h.point.clone();
  }
  const f = new Flag(color);
  f.group.position.copy(top ?? c.setY(b.max.y)).y -= 0.05;
  f.group.rotation.y = 0.6; // flying with the wind
  scene.add(f.group);
  flags.push(f);
}

// The character and everything the match needs (guns, clips, the soldiers): loaded with the map on Deploy (loadWorld),
// or for Customize character, not behind the home screen (a plain grey backdrop). heroProgress: 0..1, for the card.
let gameP = null, heroProgress = 0;
function loadGame() {
  if (gameP) return gameP;
  const parts = [
  // The soldier's clips alone (tools/pack-anims.mjs: its skeleton and animations, no body: 1.4 MB, not 5.6).
  loader.loadAsync('/models/soldier-anims.glb'),
  // The Thompson submachine gun (falls back to the simple box rifle if it can't load).
  loader.loadAsync('/models/tommy.glb').then((g) => g.scene.getObjectByName('tommy') || g.scene).catch(() => null),
  loader.loadAsync('/models/grenade.glb').then((g) => g.scene.getObjectByName('grenade') || g.scene).catch(() => null),
  // A red dot on the rifle (left off if it can't load).
  loader.loadAsync('/models/scope.glb').then((g) => g.scene.getObjectByName('scope') || g.scene).catch(() => null),
  // A 4x scope (switch with the sight button or V). (The injector for healing is built in code: world/injector.js.)
  loader.loadAsync('/models/scope4x.glb').then((g) => g.scene.getObjectByName('scope4x') || g.scene).catch(() => null), Promise.resolve(null),
  // The second gun, the pistol (put away until you change to it), and the SMG: from model files (world/newGuns.js).
  loadFileGuns(loader).then(() => makePistol()),
  // Lying down (prone): its clips, added to the soldier's (player/prone.js).
  loader.loadAsync('/models/prone.glb').then((g) => g.animations).catch(() => []),
  loader.loadAsync(bodyUrl(BODY), setPct),
  loader.loadAsync('/models/rifle2.glb').then((g) => g.animations).catch(() => []),
  // The drop from the plane: skydiving, diving head first, and the landing roll (tools/convert.mjs drop).
  loader.loadAsync('/models/skydive.glb').then((g) => g.animations).catch(() => []),
  // Running with nothing in the hands, arms pumping (tools/convert.mjs unarmed).
  loader.loadAsync('/models/unarmed.glb').then((g) => g.animations).catch(() => []),
  // The forward roll, a real one (tools/convert.mjs roll): standing a dive roll, crouched its second half.
  loader.loadAsync('/models/roll.glb').then((g) => g.animations).catch(() => []),
  // The running jump: a jump on the sprint, take-off to landing (tools/convert.mjs jump).
  loader.loadAsync('/models/jump.glb').then((g) => g.animations).catch(() => []),
  // Catching a ledge: hanging and pushing up with a foot (tools/convert.mjs hang).
  loader.loadAsync('/models/hang.glb').then((g) => g.animations).catch(() => []),
  loader.loadAsync('/models/zip.glb').then((g) => g.animations).catch(() => []),
  loader.loadAsync('/models/stairs.glb').then((g) => g.animations).catch(() => []),
  // Taking cover and moving, looking and shooting from behind it (tools/convert.mjs cover; player/coverAnim.js).
  loader.loadAsync('/models/cover.glb').then((g) => g.animations).catch(() => []),
  Promise.resolve(null), // (was the slime gun's own clips: the pistol is held with the usual two-handed pose)
  // The project owner's own clips (tools/convert.mjs moves): crouch-walking sideways, the jump while strafing, the
  // shouldered strafe right; swapped in by name, the left ones mirrored for the right.
  loader.loadAsync('/models/moves.glb').then((g) => g.animations).catch(() => []),
  ];
  let settled = 0;
  for (const q of parts) q.then(() => {}, () => {}).finally(() => { heroProgress = Math.max(heroProgress, 0.9 * ++settled / parts.length); });
  return (gameP = Promise.all(parts).then(async ([gltf, gun, grenadeModel, scope, scope4x, bandage, pistol, proneClips, body, rifle2, skyClips, unarmedClips, rollClips, jumpClips, hangClips, zipClips, stairClips, coverClips, slimeAnims, moveClips]) => {
  joinVertices(body.scene);
  gltf.animations.push(...prepareProneClips(proneClips));
  // The 60 fps rifle clips (public/models/rifle2.glb): smoother versions of the soldier's own, which they
  // replace by name, and the shouldered strafes for walking sideways while aiming.
  gltf.animations.push(...skyClips, ...unarmedClips, ...rollClips, ...jumpClips, ...hangClips, ...zipClips, ...stairClips, ...coverClips);
  // (the cover clips made looking one way along the wall: their mirror images, for the other side)
  for (const c of coverClips) if (MIRRORED.includes(c.name)) gltf.animations.push(mirrorClip(c));
  const mirrored = moveClips.filter((c) => /_left$/.test(c.name) && !moveClips.some((q) => q.name === c.name.replace(/_left$/, '_right'))).map((c) => mirrorClip(c, c.name.replace(/_left$/, '_right')));
  for (const c of [...rifle2, ...moveClips, ...mirrored]) {
    const i = gltf.animations.findIndex((a) => a.name === c.name);
    if (i >= 0) gltf.animations[i] = c; else gltf.animations.push(c);
  }
  // Loops made to end where they start (no hitch each lap: player/gaitFit.js).
  // (falling to the left, shot from the left: the fall to the right's mirror image)
  { const dr = gltf.animations.find((a) => a.name === 'death_from_right'); if (dr && !gltf.animations.some((a) => a.name === 'death_from_left')) gltf.animations.push(mirrorClip(dr, 'death_from_left')); }
  window.__loopsFixed = fixLoops(gltf.animations, THREE);
  // The other bodies (the CPU soldiers, other players online): copies of a character taken before the player's
  // gear goes on (one kept aside per character, each copy with its own materials). The player's is here
  // already; another player's loads when they first show up (bodyFor: null until it's in).
  const templates = new Map([[BODY, cloneSkinned(body.scene)]]), loading = new Set();
  const bodyCopy = (b) => {
    const c = cloneSkinned(templates.get(b));
    c.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
    return c;
  };
  bodyFor = (b) => {
    if (!BODIES.includes(b)) b = BODY; // (an older server sends none)
    if (templates.has(b)) return b;
    if (!loading.has(b)) {
      loading.add(b);
      // (Another body: the light textures, half the download; it's mostly a CPU soldier across the room.)
      loader.loadAsync(b !== BODY ? `/models/${b}-lite.glb` : bodyUrl(b)).then((g) => { joinVertices(g.scene); templates.set(b, g.scene); bodyLoaded(); }, () => templates.set(b, templates.get(BODY)));
    }
    return null;
  };
  Character.groundAt = (x, z, y) => solids.ground(x, z, y); // (feet planted on the floor under them: Character._footIK)
  Character.wallRay = (from, dir, max) => solids.raycast(from, dir, max)?.distance ?? null; // (a limp body against the walls: ragdoll.js)
  hero = new Character({ scene: body.scene, animations: gltf.animations }, { gun, scope, scope4x, pistol, quality: FULL ? 'high' : 'low', ...bodyLook(BODY, myLook()) });
  setSight(settings.sight);
  grenades = new Grenades(scene, grenadeModel, effects);
  scene.add(hero.root);
  makeSilhouette(hero.model);
  // Start in the middle of the field.
  hero.root.position.set(SPAWN.x, 0, SPAWN.z);
  hero.root.rotation.y = SPAWN.facing;
  hero.mixer.update(0);
  hero.getCenter(focus);
  // The gun's own moving parts: reloads, the bolt with each shot, inspect, draw (weapons/gunAnim.js).
  gunAnim = new GunAnim(hero, {
    scene, play: (n, o = {}) => play(n, { wet: 0.08, echo: 0.02, ...o, pos: o.pos ?? null, camera: o.pos ? camera : null }),
    floorAt: (x, z, y) => solids?.groundAt(x, z, y) ?? 0,
  });
  viewerHome();
  ctl = new PlayerController(hero, { bounds: ROOM_BOX, roof: ROOM_ROOF, skyTop: ROOM_TOP + 1, skyK: ROOM_SKY, glideK: ROOM_GLIDE });
  ctl.solids = solids;
  ctl.vitals = vitals;
  ctl.onHealDone = () => { vitals.bandages--; vitals.heal(HEAL_HP); buzz(25); if (online) { online.send({ t: 'heal' }); healedAt = performance.now(); } };
  ctl.onHealCancel = () => hero.cancelInject();
  ctl.onMeleeHit = meleeLand;
  ctl.onJamSlap = () => toastSlapNow(true); // (reload pressed while the Toastanator's jammed: a slap, it clears sooner)
  const healGlow = document.getElementById('healGlow');
  hero.onInject = () => { // (the needle in: a click and a hiss, and a green glow round the screen)
    play('inject', { volume: 0.7, wet: 0.1, echo: 0.05 });
    healGlow.classList.remove('on'); void healGlow.offsetWidth; healGlow.classList.add('on');
  };
  ctl.onLand = (h) => { // (no fall damage: a fall from any height only lands hard)
    // Coming down: the boots slamming down, the weight and the gear (the harder the further it fell).
    if (h > 0.6) { const at = hero.root.position; kickDust(effects.smoke, at, surfaceAt(at), { n: 3 + Math.min(5, Math.round(h)), power: Math.min(1, h / 4), up: 0.3 }); } // (a ring of dust out round the feet, more the further it fell)
    if (h > 0.3) play('land', { volume: Math.min(1, 0.4 + h * 0.22), rate: rand(0.94, 1.04) * (h > 2.5 ? 0.92 : 1), wet: 0.05, echo: 0.03 });
    if (h > FALL_CAM.shakeFrom) { camShake(Math.min(FALL_CAM.shakeMax, (h - FALL_CAM.shakeFrom) * FALL_CAM.shake)); buzz(Math.min(60, 15 + h * 4)); } // (a big drop: the view jolts; Camera shake)
  };
  // The player-move batch (controller.js): sounds and feel for each.
  ctl.climbDownOK = true; // (walking off an edge lowers you onto your hands: CLIMB_DOWN; the CPU soldiers don't)
  ctl.analogStick = isTouch; // (the tactical sprint: the stick pushed to its edge twice)
  ctl.onWallJump = (at) => { // (kicked off a wall: the boot on it, a puff of its dust)
    if (at) kickDust(effects.smoke, at, surfaceAt(hero.root.position), { n: 3, power: 0.4, up: 0.2 });
    play('land', { volume: 0.5, rate: rand(1.15, 1.25), wet: 0.05, echo: 0.03 }); play('swish', { volume: 0.3, rate: rand(0.9, 1.05), wet: 0, echo: 0 }); buzz(18);
  };
  ctl.onDive = (what, at, speed) => { // (out in a dive, and the hands and front down: the thump and dust)
    if (what === 'start') { play('whoosh', { volume: 0.35, rate: rand(1.1, 1.2), wet: 0, echo: 0 }); return; }
    if (what !== 'hands') return;
    kickDust(effects.smoke, at, surfaceAt(at), { n: 5, power: 0.6, up: 0.15 });
    play('rollThud', { volume: 0.7, rate: rand(0.9, 1), wet: 0.05, echo: 0.03 }); play('gear', { volume: 0.35, rate: rand(0.95, 1.05), wet: 0, echo: 0 });
    camShake(0.25); buzz(30);
  };
  ctl.onRollCue = () => play('swish', { volume: 0.25, rate: rand(1.2, 1.3), wet: 0, echo: 0 }); // (timed: a roll, not a hard landing)
  ctl.onMount = () => { play('gear', { volume: 0.25, rate: rand(1.2, 1.3), wet: 0, echo: 0 }); buzz(8); }; // (the gun set down on the ledge)
  ctl.onTacSprint = (on) => { if (on) { play('whoosh', { volume: 0.22, rate: rand(1.3, 1.4), wet: 0, echo: 0 }); sprintKick = 1; } };
  // Down a wall face (the controller's WALL_SLIDE): the hands slapping onto it, then the scrape (wallFx, each frame).
  ctl.onWallSlide = (what, at, speed) => {
    if (what !== 'start') { wallFx.on = false; return; }
    wallFx.on = true; wallFx.t = 0; wallFx.dust = 0;
    { const ws = ctl.wallSlide, s = ws && gunFx.surfaceAt(_wfx.copy(ws.at).addScaledVector(ws.n, 0.1), _wfd.copy(ws.n).negate()); wallFx.col = DUST_OF[s?.kind] ?? DUST_OF.wall; } // (the dust off the wall in its own colour)
    play('rollSlap', { volume: Math.min(0.8, 0.35 + speed * 0.04), rate: rand(0.95, 1.1), pos: at, camera, wet: 0.05, echo: 0.02 }); buzz(15);
  };
  // Catching a ledge: each hand slapping onto the edge; the hand put down again further on as the knee comes up.
  ctl.onHang = (what) => {
    const at = hero.root.position;
    if (what === 'hand') { play('rollSlap', { volume: 0.55, rate: rand(1.05, 1.2), pos: at, camera, wet: 0.05, echo: 0.02 }); buzz(12); }
    else play('rollSlap', { volume: 0.3, rate: rand(1.1, 1.25), pos: at, camera, wet: 0.05, echo: 0.02 });
  };
  ctl.ascenders = ascenders; // (filled once the room is in)
  ctl.ziplines = sofaZips; // (the sofa tunnel's rope swing)
  ctl.aim = { get from() { return rayFrom; }, get dir() { return aimRay; } }; // (the crosshair's line, kept up to date by the camera: the Cover button's +)
  // Running into cover: the knee slide (dust, the scrape), the back hitting high cover (thud, shake, buzz), the
  // skid pulling up short, settling in (a breath out): COVER_UI.
  ctl.onCover = (what, at, info) => {
    const pos = at ?? hero.root.position, surf = surfaceAt(pos), o = { pos, camera, wet: 0.05, echo: 0.02 }, U = COVER_UI;
    const col = surf === 'grass' || surf === 'needles' ? [0.45, 0.42, 0.33] : surf === 'sand' ? [0.62, 0.55, 0.44] : [0.55, 0.52, 0.48];
    const dust = (n, k) => { for (let i = 0; i < n; i++) effects.smoke.spawn({
      pos: new THREE.Vector3(pos.x + rand(-0.3, 0.3), pos.y + 0.06, pos.z + rand(-0.3, 0.3)), vel: new THREE.Vector3(rand(-0.7, 0.7), rand(0.15, 0.5), rand(-0.7, 0.7)).multiplyScalar(0.5 + k),
      drag: 2.2, gravity: 0.05, size: rand(0.2, 0.3), size1: rand(0.8, 1.2) * (0.6 + 0.5 * k), grow: 0.4, life: rand(0.8, 1.3), frame0: 8, frame1: 50,
      color: col, color1: col.map((c) => c + 0.08), alpha: (surf === 'tile' || surf === 'wood' || surf === 'fabric' ? 0.12 : 0.26) * (0.6 + 0.5 * k), fadeIn: 0.06, fadeOut: 0.6, wind: 0.3, spin: rand(-0.6, 0.6),
    }); };
    if (what === 'slide') {
      play('rollSlide', { ...o, volume: 0.7, rate: rand(0.85, 0.95) }); play('gear', { ...o, volume: 0.35, rate: rand(0.95, 1.1) });
      dust(4, 0.8); buzz(20);
      coverFx.slideDust = 0.35;
    } else if (what === 'skid') {
      play('rollSlide', { ...o, volume: 0.45, rate: rand(1.05, 1.2) }); dust(2, 0.5);
    } else if (what === 'impact') {
      const k = info?.hit ?? 1;
      play('rollThud', { ...o, volume: 0.6 + 0.35 * k, rate: rand(0.85, 0.95) }); play('rollSlap', { ...o, volume: 0.45, rate: rand(0.95, 1.05) }); play('gear', { ...o, volume: 0.45, rate: rand(0.9, 1.05) });
      camShake(U.shake * k); buzz(U.buzz);
      coverFx.breath = U.breath + 0.15;
    } else if (what === 'arrive') {
      play('gear', { ...o, volume: info?.slid ? 0.25 : 0.18, rate: rand(1.0, 1.15) });
      if (info?.slid) dust(2, 0.4);
      coverFx.breath = U.breath;
    }
  };
  ctl.onZip = (what) => { play('trolley', { volume: what === 'start' ? 0.8 : 0.5, rate: what === 'start' ? 1 : 0.85, pos: hero.root.position, camera, wet: 0.1 }); };
  ctl.onAscend = (what) => {
    const at = hero.root.position;
    if (what === 'grab' || what === 'down') { play('clamp', { volume: 0.8, pos: at, camera }); play('winch', { volume: 0.7, rate: what === 'down' ? 0.85 : 1, pos: at, camera, wet: 0.2 }); }
    else if (what === 'top') play('clamp', { volume: 0.6, rate: 0.9, pos: at, camera });
    else if (what === 'let') play('clamp', { volume: 0.45, rate: 1.25, pos: at, camera }); // (the hands off the clamp, riding: ASC_OUT)
  };
  // A roll meeting the ground (the hands, the shoulder, the feet: player/roll.js rollContacts; k: how hard): a
  // puff of dust there, the thump and the gear rattling (a breath pushed out on the hardest), the camera dips.
  // The sounds by which part meets the ground (i: 0 the hands, 1 the shoulder and back, 2 the feet; lying down,
  // each turn over): the palms slapping down, then the body's thump with the cloth sliding and the gear
  // clattering, then the boots coming back under it.
  ctl.onRollHit = (k, kind, i = 1) => {
    const at = hero.root.position, surf = surfaceAt(at);
    const o = { pos: at, camera, wet: 0.05, echo: 0.02 };
    if (kind === 'prone') {
      play('rollThud', { ...o, volume: 0.3 + 0.5 * k, rate: rand(1.0, 1.15) });
      play('rollSlide', { ...o, volume: 0.35, rate: rand(1.1, 1.3) });
      if (k > 0.3) play('gear', { ...o, volume: 0.3, rate: rand(0.95, 1.15) });
    } else if (i === 0) {
      play('rollSlap', { ...o, volume: 0.35 + 0.35 * k, rate: rand(0.9, 1.1) });
      play('rollSlide', { ...o, volume: 0.35 + 0.25 * k, rate: rand(0.9, 1.1) });
    } else if (i === 1) {
      play('rollThud', { ...o, volume: 0.35 + 0.6 * k, rate: rand(0.9, 1.08) });
      play('gear', { ...o, volume: 0.3 + 0.4 * k, rate: rand(0.9, 1.15) });
    } else {
      play('sprint_' + surf, { ...o, volume: 0.35 + 0.35 * k, rate: rand(0.95, 1.05) });
      play('gear', { ...o, volume: 0.15 + 0.2 * k, rate: rand(1.0, 1.2) });
    }
    if (k >= 0.95 && i === 1) play('huff', { volume: 0.45, rate: rand(0.92, 1.05), wet: 0.03, echo: 0 });
    if (k >= 0.6) { buzz(Math.round(15 + 20 * k)); rollDip = Math.max(rollDip, k); }
    const col = surf === 'grass' || surf === 'needles' ? [0.45, 0.42, 0.33] : surf === 'sand' ? [0.62, 0.55, 0.44] : [0.55, 0.52, 0.48];
    const n = kind === 'prone' ? 2 : 2 + Math.round(3 * k);
    for (let i = 0; i < n; i++) {
      effects.smoke.spawn({
        pos: new THREE.Vector3(at.x + rand(-0.35, 0.35), at.y + 0.08, at.z + rand(-0.35, 0.35)), vel: new THREE.Vector3(rand(-0.8, 0.8), rand(0.2, 0.6), rand(-0.8, 0.8)).multiplyScalar(0.5 + k),
        drag: 2.2, gravity: 0.05, size: rand(0.2, 0.3), size1: rand(0.8, 1.3) * (0.6 + 0.6 * k), grow: 0.4, life: rand(0.9, 1.4), frame0: 8, frame1: 50,
        color: col, color1: col.map((c) => c + 0.08), alpha: (surf === 'tile' || surf === 'wood' || surf === 'fabric' ? 0.12 : 0.28) * (0.6 + 0.5 * k), fadeIn: 0.06, fadeOut: 0.6, wind: 0.3, spin: rand(-0.6, 0.6),
      });
    }
  };
  ctl.onSky = (what) => {
    if (what === 'fall') { hero.root.visible = true; play('click', { volume: 0.4, wet: 0.1, echo: 0 }); }
    if (what === 'roll') { play('click', { volume: 0.6, rate: 0.5, wet: 0.1, echo: 0 }); buzz(40); effects.shake = Math.max(effects.shake, 0.35); }
    if (what === 'landed') { endDrop(); return; }
    if (what === 'dead' || what === 'off') { endDrop(true); return; }
    showDrop();
  };
  // The CPU soldiers (ai/enemy.js): the first starts 40 m ahead of you, the others (Settings: Enemy
  // soldiers) ahead to the left and right; they come for you.
  // (hitFx.prep: the hit flash goes into the body's materials now, as it's made, not on the first hit: that changed
  // every material's shader mid-fight, so each one was compiled again, a stall on the first hit of each soldier)
  makeEnemy = (home, b = BODY) => hitFx.prep(new Enemy({ scene: bodyCopy(b), animations: gltf.animations }, { gun, look: bodyLook(b) }, {
    solids, home, bounds: ROOM_BOX, roof: ROOM_ROOF, skyTop: ROOM_TOP + 1, skyK: ROOM_SKY, glideK: ROOM_GLIDE, nav, scene, skyDrop, gunModel: gun, free: roomFree,
    lootBoxes: () => lootBoxes,
    zone: () => (royaleOn() && mode === 'play' && !teamOver ? royale.zone : null), // (a battle royale's safe zone)
    grassAt: (p) => Math.max(roomForest?.inGrass(p) ?? 0, forestLife?.hideAt(p) ?? 0), // (a crouching player in the forest's grass is hard to make out)
    makeGrenade: () => grenades.makeMesh(),
    throwGrenade: (e, mesh, vel, from) => { grenades.throw(mesh, vel, { fuse: BOT_FUSE, from, by: botCb(e) }); play('whoosh', { volume: 0.8, pos: from, camera, wet: 0.2, echo: 0.1 }); },
    friendsNear: (e, at, r) => [meCbIf(e.team), ...enemies.filter((o) => o.team === e.team && o !== e).map(botCb)].some((c) => c?.alive && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < r),
    onShot: enemyShot,
    canToast: () => hasFileGun('toaster'),
    pickGun: () => (!online && hasFileGun('toaster') && Math.random() < BOT_TOAST.share ? 'toaster' : 'tommy'), // (some carry the Toastanator)
    onMeleeHit: botMeleeHit,
    onMeleeStart: (e) => play('swish', { volume: 0.7, rate: rand(0.95, 1.08), pos: e.root.position, camera, delay: 0.06 }),
    respawn: enemyDropIn,
    onDeath: (e) => void deathKnock(e.root.position, true) || teamOn() || toast(skyDropOn() ? 'Enemy down. Another one drops in by plane in a few seconds.' : `Enemy down. Another one comes from ${e.o.home.name} in a few seconds.`, 3500),
  }));
  setupBots();
  makeRemote = (id, name, b, look) => hitFx.prep(new RemotePlayer({ scene: bodyCopy(b), animations: gltf.animations }, { gun, look: bodyLook(b, unpackLook(look) ?? randomLook()), body: b, load: (gid) => loadGear(loader, gid), plane: () => skyDrop.copy() }, id, name));
  // Helmets and body armour lying around the start (world/gearDrops.js): walk up to one and tap Pick up.
  // Two rings round the start, helmets nearer, armour a little further out.
  gearDrops = createGearDrops({
    scene, loader, hero, charId: BODY, button: document.getElementById('pickBtn'),
    groundAt: (x, z, y = 5) => solids.groundAt(x, z, y),
    swap: gearSwap, lite: VLOW,
    places: ON_GROUND.map(() => [SPAWN.x + Math.sin(SPAWN.facing + 0.5) * 3.5, SPAWN.z + Math.cos(SPAWN.facing + 0.5) * 3.5]),
  });
  // The loot boxes (world/lootbox.js): put out for each match (emptyHanded); opened by whoever walks up.
  lootBoxes = createLootBoxes({ scene, solids, gearDrops, loader, lite: VLOW, onOpen: (b) => { if (b.pos.distanceTo(hero.root.position) < 40) play('click', { volume: 0.6, rate: 0.55, pos: b.pos, camera, wet: 0.2, echo: 0.2 }); } });
  // (one at a time, a breath before each: the guns made in code paint their textures, a moment each)
  (async () => { for (const id of new Set([...LOOT_BOX.guns, 'grenades', 'smokes', 'bandages'])) { await breathe(); loadGear(loader, id).catch(() => {}); } })(); // (ready before the first box is opened: it fills at once)
  if (pendingRoom) { const code = pendingRoom; pendingRoom = null; startOnline(code); } // (an invite link, or Play online pressed while loading)
  // by: who threw it (a CPU soldier's combatant, ai/enemy.js), or null (you). With friendly fire off it spares
  // the thrower's own side (never the thrower).
  grenades.onExplode = (at, by = null) => {
    if (online && !by) { roundCm(at); online.send({ t: 'boom', at: at.toArray() }); } // (the server works out who it hurts)
    blastMarks.blast(at); // (from where it's sent: the server and everyone's game break the furniture the same way)
    if (!online) forestBreak?.blast(at); // (trees, stumps and rocks near it; online the server says: netMessage 'tree')
    forestLife?.blast(at); // (birds up, ferns flattened; on dry needles, a fire: the same in everyone's game)
    kitGlass?.blast(at); // (the kit buildings' windows near it: everyone's own)
    street?.blast(at); // (and the street's signs, shutters and container doors)
    blastHurt(at, by, 'grenade');
  };

  // The sticky grenade: sticks to someone it flies into (within STICK_TO of their body: they carry it), beeps as it
  // blinks, slaps on as it sticks.
  const STICK_TO = { r: 0.42, h: 1.75 };
  grenades.stickTo = (p, by) => {
    const bodies = [];
    if (by) bodies.push(hero.root); // (a soldier's grenade can stick to you)
    for (const e of enemies) if (!e.dead && e.cb !== by) bodies.push(e.root);
    for (const r of remotes.values()) if (r.alive) bodies.push(r.c.root);
    for (const b of bodies) { const q = b.position; if (Math.hypot(p.x - q.x, p.z - q.z) < STICK_TO.r && p.y > q.y + 0.1 && p.y < q.y + STICK_TO.h) return b; }
    return null;
  };
  grenades.onStick = (at, by, onBody) => play('stickSlap', { volume: onBody ? 0.9 : 0.7, rate: rand(0.9, 1.1), pos: at, camera, wet: 0.15 });
  grenades.onBeep = (at, k) => { const near = hero ? Math.max(0, 1 - at.distanceTo(hero.root.position) / GREN_WARN.near) : 0; play('beep', { volume: (0.35 + 0.35 * k) * (1 + 0.8 * near), rate: 1 + 0.08 * k, pos: at, camera, wet: 0.1, echo: 0.05 }); }; // (louder near you)
  // A smoke canister bouncing: a heavy metal clink, by how hard it hit.
  grenades.onBounce = (at, speed) => play('nadeBounce', { volume: Math.min(0.9, 0.15 + speed * 0.09), rate: rand(0.92, 1.08), pos: at, camera, wet: 0.2, echo: 0.1 });

  // A smoke grenade's fuse done: white smoke pours out of the canister (no harm done). Online, everyone sees it.
  grenades.onSmoke = (at, can, by = null) => {
    redSmoke.start(at, can, camera);
    if (online && !by) { roundCm(at); online.send({ t: 'smoke', at: at.toArray() }); }
  };

  // Grenade throw: rifle to the left hand, grenade in the right, let go at the top of the swing.
  // (With the rifle on the back it comes to the hands first; with no rifle the right hand just throws.)
  ctl.onGrenadeStart = () => {
    hero.handsBusy = true;
    if (hero.rifleGone) return;
    hero.drawNow();
    hero.rifleTo('left');
  };
  ctl.onGrenadeGrab = () => {
    heldGrenade = grenades.makeMesh(gren.kind);
    hero.holdInRightHand(heldGrenade);
  };
  ctl.onGrenadeRelease = () => {
    if (!heldGrenade) return;
    // Launch along the arc that was shown (or, for a quick tap, where the camera looks now).
    if (!gren.thrown) throwVelocity(gren.vel);
    const from = hero.root.localToWorld(hero.throwOrigin.clone());
    // The fuse has been burning since the pin came out.
    grenades.throw(heldGrenade, gren.vel, { fuse: Math.max(0.3, GREN_MAX - gren.cook), from, kind: gren.kind });
    vitals[NADE[gren.kind]] = Math.max(0, vitals[NADE[gren.kind]] - 1);
    gren.thrown = false;
    gren.active = false;
    heldGrenade = null;
  };
  ctl.onGrenadeEnd = () => {
    hero.handsBusy = false;
    if (!hero.rifleGone) hero.rifleTo('right');
    if (heldGrenade) { heldGrenade.removeFromParent(); heldGrenade = null; }
  };
  buildBrowser();
  await breathe();
  // Compile every shader the first grenade blast needs now, not mid-fight: the blast's lights,
  // clods and particles, and the shockwave ripple pass. (compileAsync: where the browser compiles shaders on its
  // own threads, KHR_parallel_shader_compile, the page isn't frozen while they're made.)
  effects.warmup(true);
  const compiled = onTarget(() => renderer.compileAsync(scene, camera)).catch(() => {});
  effects.warmup(false);
  await compiled;
  // (the ripple's own shader: drawn once into a pixel, not the whole game drawn through every pass for it)
  if (ripple) {
    const rt = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    try { ripple.pass.render(renderer, rt[0], rt[1]); } catch (e) { console.warn('ripple warm', e); }
    renderer.setRenderTarget(null); rt.forEach((r) => r.dispose());
  }
  heroProgress = 1;
  if (mode !== 'play') viewerHome(); // (the camera on the character, now it's here)
  document.getElementById('loading').classList.add('hidden');
  loadMarks.playable = performance.now() / 1000;
  // Every body, for the CPU soldiers (each one a different character at random): once the game is ready, so they
  // don't hold up what's needed first.
  for (const b of BODIES) bodyFor(b);
  if (BENCH_ON) benchOffer();
  localStorage.removeItem(LOAD_KEY); // loaded fine
  if (fellBack) toast(`Graphics set to ${fellBack}: ${fellWhy} (not enough memory?). You can switch back in Settings.`);
  else if (gfxFirst) toast(`Graphics: Auto chose ${PROFILE_NAMES[effectiveProfile(settings)]} for this device, and adjusts itself as you play. The others are in Settings.`);
  // (Deploy pressed: into play, the map first if it's still loading, under the loading card)
  deployed?.then(() => { if (mode !== 'play') { if (worldProgress < 1 && !document.getElementById('deployWipe')) deployIn('SOLO'); else setMode('play'); } });
}).catch((err) => {
  localStorage.removeItem(LOAD_KEY); // an error, not a crash
  toast('Could not load the character: ' + err.message);
  console.error(err);
}));
}
// (straight into play, the device test, an invite link: the character at once)
if (BENCH_ON || quickDeploy || pendingRoom) loadGame();

// ---- modes ------------------------------------------------------------------------------
let yaw = Math.PI; // camera yaw: camera looks along (-sin yaw, -cos yaw)
let pitch = 0.03; // + = looking down
// Free look (eye button / hold X): the camera orbits the player all the way round
// while the player keeps aiming where they were; it swings back when it ends.
let freeLook = false, freeYaw = 0, freePitch = 0, freeK = 0;

// (PLAY_KEY, above: set while a match is on screen)
const markPlaying = () => { if (mode === 'play' && document.visibilityState === 'visible') localStorage.setItem(PLAY_KEY, '1'); else localStorage.removeItem(PLAY_KEY); };
document.addEventListener('visibilitychange', () => markPlaying());
addEventListener('pagehide', () => localStorage.removeItem(PLAY_KEY));
function setMode(m) {
  queueMicrotask(markPlaying);
  if (!hero) return;
  if (m === 'play' && worldProgress < 1) { loadWorld().then(() => { if (mode !== 'play') setMode('play'); }); return; } // (the map first)
  if (m === 'play' && mode !== 'play') { matchSecs = 0; autoUpDone = false; soloKills = 0; stars0 = settings.stars | 0; keyLabels(); if (!isTouch && !settings.cardSeen) { settings.cardSeen = true; saveSettings(); setTimeout(() => controlsCard(true, 10), 1800); } }
  if (m !== 'play') { showScores(false); controlsCard(false); clearMark(); }
  mode = m;
  hero.pose(m === 'play' ? null : showcase ? 'show' : null);
  document.body.classList.toggle('playing', m === 'play');
  setPaused(false);
  document.getElementById('playHud').classList.toggle('hidden', m !== 'play');
  orbit.enabled = m === 'viewer';
  // Out of the sight view whenever the mode changes.
  adsT = ads = 0;
  wasAim = false;
  thirdFov = baseFov();
  hero.setFirstPerson(false);
  hero.hideRifle(false);
  hero.recoilScale = 1;
  document.body.classList.remove('ads');
  sightEl.style.opacity = 0;
  sightBlurEl.style.opacity = 0;
  camera.near = 0.1;
  setFreeLook(false);
  freeYaw = freePitch = freeK = 0;
  if (m === 'play') {
    yaw = hero.root.rotation.y + Math.PI;
    pitch = 0.03;
    ctl.facing = hero.root.rotation.y;
    ctl.busy = null;
    if (ctl.reloading === 'prone_reloading') ctl.reloading = null; // (the magazine wasn't changed)
    hero.play(ctl.prone ? 'prone_idle' : 'idle');
    // (Offline every match starts in the plane; online when the match starts or you join one, and after a respawn.)
    if (teamOn()) newTeamMatch(); // (a team match: everyone in again from the start)
    else if (online ? dropNext : settings.skyDrop !== false && !ctl.dead) startDrop();
    dropNext = false;
    if (isTouch) { goFullscreen(); touch.idle(); }
    else canvas.requestPointerLock?.()?.catch?.(() => {}); // (from the lobby's countdown, not a click: refused, and the first click locks)
  } else {
    document.exitPointerLock?.();
    keys.clear();
    touch.reset();
    resetInput();
    ctl.cancel();
    if (ctl.sky) endDrop(true);
    endTeamScreens();
    if (ctl.dead) respawn();
    fitFov();
    // (back at the start, facing the same way: the home screen's view, whatever was left from the match)
    hero.root.position.set(SPAWN.x, 0, SPAWN.z);
    hero.root.rotation.y = SPAWN.facing;
    previewClip('idle');
    viewerHome();
    if (!document.getElementById('results')) openCharSelect(); // (back from a match: the home screen)
  }
}

// Viewer camera: behind the player's back at head height. In portrait the
// menu covers the bottom of the screen, so step back and show the whole body above it.
function viewerHome() {
  const p = hero ? hero.getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const ry = hero ? hero.root.rotation.y : 0;
  const portrait = camera.aspect < 1;
  const d = portrait ? 3.6 : 1.45;
  orbit.target.set(p.x, portrait ? 0.35 : 1.72, p.z);
  camera.position.set(p.x - Math.sin(ry) * d, portrait ? 1.9 : 1.8, p.z - Math.cos(ry) * d);
}
viewerHome();
// Customize character: the camera comes round to the front of the character, close, and turns slowly round it;
// drag to turn it yourself (the orbit), and it carries on turning a moment after you let go. The character
// stands to the right of the panel (or above it, on a phone held upright).
const SHOWCASE = { dist: 1.25, distTall: 1.9, aim: 0.6, eye: 0.68, side: 0.28, spin: 0.25, ease: 3, wait: 2.5 }; // (sizes: of the character's height)
let showcase = null; // { t, yaw, held } while the panel is open
function showcaseCam(dt) {
  const c = showcase, p = hero.root.position, portrait = camera.aspect < 1;
  if (hero.poseName !== 'show') hero.pose('show'); // (standing at ease, not in the fight guard)
  if (c.yaw == null) { c.yaw = hero.root.rotation.y; c.held = 0; orbit.autoRotate = false; }
  const H = Math.max(0.5, (hero.bones.Head?.getWorldPosition(_scV).y ?? p.y + 1.7) - p.y) * 1.08; // (to the top of the head)
  c.t += dt;
  c.held = orbit._dragging ? SHOWCASE.wait : Math.max(0, c.held - dt);
  if (!c.held) c.yaw += SHOWCASE.spin * dt * Math.min(1, c.t / 2); // (turning slowly round it)
  else c.yaw = Math.atan2(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z);
  const d = H * (portrait ? SHOWCASE.distTall : SHOWCASE.dist), side = portrait ? 0 : -SHOWCASE.side * H;
  // (the character a little right of the middle: the look-at point a little to its left, as seen)
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  const tx = p.x + rx * side, tz = p.z + rz * side, ty = p.y + H * (portrait ? 0.45 : SHOWCASE.aim);
  const e = 1 - Math.exp(-SHOWCASE.ease * dt);
  orbit.target.x += (tx - orbit.target.x) * e; orbit.target.y += (ty - orbit.target.y) * e; orbit.target.z += (tz - orbit.target.z) * e;
  if (!c.held) {
    const want = _scV.set(tx + Math.sin(c.yaw) * d, p.y + H * SHOWCASE.eye, tz + Math.cos(c.yaw) * d);
    camera.position.lerp(want, e);
  }
  orbit.update();
}
const _scV = new THREE.Vector3();
orbit.addEventListener('start', () => { orbit._dragging = true; });
orbit.addEventListener('end', () => { orbit._dragging = false; });
document.getElementById('playBtn').addEventListener('click', () => setMode('play'));
// ---- pause menu -----------------------------------------------------------------------------
// The pause button (top left, or Esc on desktop) stops the game. Exit needs a
// second tap, so a stray touch never throws you out of a match.
let paused = false;
const pauseEl = document.getElementById('pause');
const exitBtn = document.getElementById('exitBtn');
const exitNote = document.getElementById('exitNote');
let exitArmed = 0;
let pausedAt = 0;
function setPaused(on) {
  if (on) { pausedAt = performance.now(); }
  paused = on;
  pauseEl.classList.toggle('hidden', !on);
  document.getElementById('pauseOnline').hidden = !!online;
  exitBtn.classList.remove('confirm');
  exitBtn.textContent = 'Exit to menu';
  exitNote.textContent = '';
  clearTimeout(exitArmed);
  if (on) {
    resetInput();
    touch.reset();
    document.exitPointerLock?.();
  } else if (mode === 'play' && isTouch) touch.idle();
  clock.getDelta(); // don't jump ahead by the time spent paused
}
document.getElementById('pauseBtn').addEventListener('click', () => { if (mode === 'play') setPaused(true); });
// Play online from the pause menu: the character screen, as the lobby of a new online room.
document.getElementById('pauseOnline').addEventListener('click', () => {
  setPaused(false);
  goOnline(newRoomCode());
});
document.getElementById('resumeBtn').addEventListener('click', () => {
  setPaused(false);
  if (!isTouch) canvas.requestPointerLock?.();
});
exitBtn.addEventListener('click', () => {
  if (!exitBtn.classList.contains('confirm')) {
    exitBtn.classList.add('confirm');
    exitBtn.textContent = 'Tap again to exit';
    exitNote.textContent = 'Leaves the match.';
    exitArmed = setTimeout(() => { exitBtn.classList.remove('confirm'); exitBtn.textContent = 'Exit to menu'; exitNote.textContent = ''; }, 3000);
    return;
  }
  setPaused(false);
  setMode('viewer');
});

for (const ev of ['pointerdown', 'touchstart', 'keydown']) addEventListener(ev, unlockAudio, { capture: true, passive: true });

// ---- input: keyboard + mouse --------------------------------------------------------
const keys = new Set();
let jumpTouch = false; // the Jump button held
const look = (dx, dy, k) => {
  if (freeLook) {
    freeYaw -= dx * k;
    freePitch = THREE.MathUtils.clamp(freePitch + dy * k, -0.6 - pitch, 1.2 - pitch);
    return;
  }
  // (Settings › Aim assist: slower over a target, and a turn bent a little towards it: player/aimAssist.js)
  const A = assistHit ? assistTurn(assistLevel(), assistHit, -dx * k) : null;
  if (A) k *= A.scale;
  yaw -= dx * k;
  if (A) yaw += A.bend;
  pitch = THREE.MathUtils.clamp(pitch + dy * k, -0.6, 0.9);
};
// Aim assist: off / low / high; until chosen, low on a touch screen and off with a mouse.
let assistHit = null;
const assistLevel = () => settings.aimAssist ?? (isTouch ? 'low' : 'off');
const _asDir = new THREE.Vector3(), _asTargets = [], _asPool = [];
function updateAimAssist() {
  assistHit = null;
  const L = assistLevel();
  if (L === 'off' || !ctl || ctl.dead || freeLook || mode !== 'play' || !(ctl.input.aim || ctl.input.fire)) return;
  _asTargets.length = 0;
  const add = (p, h) => { const t = _asPool[_asTargets.length] ??= new THREE.Vector3(); t.set(p.x, p.y + h, p.z); _asTargets.push(t); };
  for (const e of enemies) if (!e.dead && e.c.root.visible && hurtsMate(e) && !isMate(e)) add(e.c.root.position, e.ctl.prone ? 0.3 : e.ctl.crouched ? 0.8 : 1.2);
  for (const r of remotes.values()) if (r.alive && r.c?.root) add(r.c.root.position, (r.state?.k ?? 0) === 2 ? 0.3 : (r.state?.k ?? 0) === 1 ? 0.8 : 1.2);
  if (!_asTargets.length) return;
  camera.getWorldDirection(_asDir);
  assistHit = assistTarget(L, { position: camera.position, dir: _asDir }, _asTargets, (t) => {
    const d = camera.position.distanceTo(t);
    return solids.ray(camera.position, _rayTo.copy(t).sub(camera.position).normalize(), d, 'shot') >= d - 0.4;
  });
}
const _rayTo = new THREE.Vector3();
function setFreeLook(on) {
  if (freeLook === on) return;
  freeLook = on;
  if (!on) freeYaw = Math.atan2(Math.sin(freeYaw), Math.cos(freeYaw)); // swing back the short way
  document.body.classList.toggle('freelook', on);
  document.querySelector('[data-act="eye"]')?.classList.toggle('on', on);
}
// The keyboard by action (ui/keybinds.js: Settings > Key bindings moves any of them).
const press = { jump: 'jump', crouch: 'crouch', prone: 'prone', reload: 'reload', cover: 'cover' };
const PEEK_KEYS = { peekL: -1, peekR: 1 }; // hold to peek
// Peeking (a 37° lean: character.js PEEK_ANGLE), the camera goes with the head: `side` m to that side over the
// shoulder, and through the sight the view tilts `tilt` rad (about 17°).
const PEEK_CAM = { side: 0.72, tilt: 0.3 };
// The one Peek button (Settings: Peek buttons, Joined): flick the finger left or right on it (`dist` px) to lean that
// way, and it stays leaning; tap it to stand up straight again.
const PEEK_FLICK = { dist: 22 };
// Double-tap a move key (Settings > Key bindings) to roll that way: the second press within TAP_ROLL s.
const TAP_ROLL = 0.25;
const tapAt = {};
const MOVES = ['forward', 'back', 'left', 'right'];
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && mode === 'play') e.preventDefault(); // (Tab: the scores, not the next button)
  if (mode !== 'play' || !ctl) return;
  if (e.target?.matches?.('input, textarea, select') && e.target.offsetParent) return; // (typing in a field that's on screen)
  // Esc on the pause menu plays on (not the Esc that paused: the mouse let go on it, a moment ago).
  if (paused) { if (e.code === 'Escape' && !e.repeat && performance.now() - pausedAt > 400 && settingsSheet.classList.contains('hidden') && !document.getElementById('keysEditor')) document.getElementById('resumeBtn').click(); return; }
  if (e.code === 'AltLeft' || e.code === 'Space' || e.code === 'F1' || e.code === 'Slash' || e.ctrlKey) e.preventDefault(); // (Ctrl rolls: not the browser's Ctrl+S, Ctrl+D, ...)
  const code = keyCode(e);
  const fresh = !keys.has(code);
  keys.add(code);
  if (!fresh) return;
  for (const act of actionsOf(code)) keyAction(act);
}, true); // (capture: a field or button left focused from the menus can't swallow the keys mid-match)
// The key's code; from the letter when the browser gives none (some virtual and remote keyboards).
function keyCode(e) {
  if (e.code && e.code !== 'Unidentified') return e.code;
  return /^[a-z]$/i.test(e.key ?? '') ? 'Key' + e.key.toUpperCase() : /^\d$/.test(e.key ?? '') ? 'Digit' + e.key : e.key ?? '';
}
// 1 / 2: that gun into the hands; on the gun already in them, put it away, unless a second press comes within
// TAP_INSPECT s: then it's shown off instead (an inspect).
const TAP_INSPECT = 0.28;
let slotTapAt = { i: -1, t: -9, timer: 0 };
function slotKey(i) {
  const now = performance.now() / 1000;
  if (inv.a === i && hero.armed && !hero.holstered) {
    if (slotTapAt.i === i && now - slotTapAt.t < TAP_INSPECT) { clearTimeout(slotTapAt.timer); slotTapAt.i = -1; inspectGun(); return; }
    slotTapAt = { i, t: now, timer: setTimeout(() => { slotTapAt.i = -1; slotTap(i); }, TAP_INSPECT * 1000) };
    return;
  }
  slotTap(i);
}
// The gun turned in the hand to show it off (not while firing, aiming, reloading or busy).
function inspectGun() {
  if (!gunAnim || !ctl || ctl.dead || mode !== 'play' || busyHands() || ctl.input.fire || ads > 0.3 || !hero.armed || hero.holstered || hero.rifleGone) return false;
  // (rounds missing from it: the magazine checked; full, or a gun without one: shown off)
  return (vitals && vitals.mag < vitals.magSize && gunAnim.magCheck()) || gunAnim.inspect();
}
// A gun picked up (or changed to): swung up into the hands, and its name card ("THOMPSON · 50 rds").
const gunCard = document.getElementById('gunCard');
const RARITY = { tommy: 'epic', pistol: 'rare', sniper: 'legendary', shotgun: 'epic', smg: 'rare', toaster: 'legendary' };
function equipFeel(g, card = true) {
  if (hero.rifle?.userData.gun === g && hero.armed) gunAnim?.draw();
  if (!card || !gunCard) return;
  const rds = inv.a !== null && inv.s[inv.a] === g ? vitals.mag : GUN_AMMO[g]?.mag ?? 0;
  const mag = inv.a !== null && inv.s[inv.a] === g ? inv.o[inv.a] : 0;
  showCard((GUN_NAME[g] ?? g).toUpperCase() + (mag ? ` · ${mag}×` : ''), rds + ' rds', RARITY[g] ?? 'common');
}
// A scope picked up: its card ("SNIPER RIFLE · 8×  scope fitted"; with no gun to suit it, "8× SCOPE  carried").
const SCOPE_RARITY = { 2: 'rare', 4: 'epic', 8: 'legendary' };
function scopeCard(g, mag) { showCard(g ? `${(GUN_NAME[g] ?? g).toUpperCase()} · ${mag}×` : `${mag}× SCOPE`, g ? 'scope fitted' : 'carried, no gun for it', SCOPE_RARITY[mag]); }
function showCard(name, sub, rar) {
  if (!gunCard) return;
  gunCard.querySelector('.gc-name').textContent = name;
  gunCard.querySelector('.gc-rds').textContent = sub;
  gunCard.dataset.rar = rar;
  gunCard.classList.remove('on'); void gunCard.offsetWidth; gunCard.classList.add('on');
  clearTimeout(gunCard._t); gunCard._t = setTimeout(() => gunCard.classList.remove('on'), 2200);
}
function keyAction(act) {
  if (act === 'score') return showScores(true);
  if (act === 'help') return controlsCard(true);
  // In the drop only moving, looking and Jump (jump out) do anything.
  if (ctl.sky) { if (act === 'jump') skyAct(); return; }
  if (press[act]) ctl.input[press[act]] = true;
  if (MOVES.includes(act) && settings.tapRoll !== false) {
    const now = performance.now() / 1000;
    if (now - (tapAt[act] ?? -9) < TAP_ROLL) { ctl.input.dodge = 'roll'; tapAt[act] = -9; } else tapAt[act] = now;
  }
  if (act === 'grenade') grenadeDown(); // hold to aim, let go to throw
  if (act === 'quickNade' && grenadeDown()) grenadeUp(false); // a throw straight ahead, no aiming
  if (act === 'heal') toggleHeal();
  if (act === 'nadeSwitch') nadeSwitch(); // frag <-> Red Smoke
  if (act === 'roll') ctl.input.dodge = 'roll'; // roll the way you're moving
  if (act === 'dash') ctl.input.dash = true; // a burst the way you're moving
  // Sprint tapped twice quickly: the dash.
  // (going forward: the tactical sprint instead, controller TAC_SPRINT; U still dashes)
  if (act === 'sprint') { const now = performance.now() / 1000; if (now - (tapAt.sprint ?? -9) < TAP_ROLL) { if (ctl.input.moveY > 0.5 && Math.abs(ctl.input.moveX) < 0.6) ctl.input.tacSprint = true; else ctl.input.dash = true; tapAt.sprint = -9; } else tapAt.sprint = now; }
  if (act === 'sight') swapSight();
  if (act === 'shoulder') switchShoulder();
  if (act === 'freeLook') setFreeLook(true); // hold to look around
  if (act === 'slot1') slotKey(0);
  if (act === 'slot2') slotKey(1);
  if (act === 'inspect') inspectGun();
  if (act === 'swap') changeGun(); // the other gun
  if (act === 'pickup') pickUp();
  if (act === 'spray' && mode === 'play' && ctl && !ctl.dead) sofaIn?.spray(); // (a tag on the sofa tunnel's wall)
  if (act === 'trap' && mode === 'play' && ctl && !ctl.dead) forestLife?.setTrap(); // (a tripwire or a net at your feet, in the forest)
  if (act === 'melee') meleeDown();
  if (PEEK_KEYS[act] !== undefined) {
    const d = PEEK_KEYS[act];
    peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; // hold: lean while held; tap: on / off
  }
}
addEventListener('keyup', (e) => {
  const code = keyCode(e);
  keys.delete(code);
  for (const act of actionsOf(code)) {
    if (act === 'grenade' && mode === 'play') grenadeUp(false);
    if (act === 'freeLook') setFreeLook(false);
    if (act === 'score') showScores(false);
    if (settings.peekMode === 'hold' && PEEK_KEYS[act] !== undefined && peek === PEEK_KEYS[act]) peek = held(keys, 'peekL') ? -1 : held(keys, 'peekR') ? 1 : 0;
  }
});
// Pick up / use (F): what the Pick up button offers (the nearest helmet, armour, gun, ... in reach).
// (straight to the items, not through the button: it answers pointerdown, not click, and is hidden while
// aiming; and a little further than the button shows, so a press just out of its reach still picks up)
const PICK_KEY_REACH = 2.4;
function pickUp() {
  if (!ctl || ctl.dead || ctl.sky) return false;
  return (gearDrops?.pickNear(PICK_KEY_REACH) ?? false) || !!sofaIn?.use() || !!forestLife?.use(); // (else the sofa tunnel's wheel, lever, breaker; the forest's fire, chests, doors, traps)
}
// The page put away (another app, a call, the notification shade, a locked screen): let everything go, as a
// finger lifted then may never be reported, which would leave the stick pushed or a button held.
const letGo = () => { keys.clear(); touch.reset(); resetInput(); };
addEventListener('blur', letGo);
addEventListener('pagehide', letGo);
const comeBack = () => { if (mode === 'play' && isTouch && !paused) touch.idle(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); else comeBack(); });
addEventListener('focus', comeBack);

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play' || isTouch || paused) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 2 && gren.down) { grenadeUp(true); return; } // right click cancels the grenade
  if (e.button === 1) { e.preventDefault(); markSpot(); return; } // middle click: mark the spot you're aiming at
  if (e.button === 0 && handsEmpty()) { toggleHolster(); return; }
  if (ctl.dead) return;
  if (e.button === 0) ctl.input.fire = true;
  if (e.button === 2) ctl.input.aim = aimHold() ? true : !ctl.input.aim;
});
addEventListener('mouseup', (e) => {
  if (!ctl || isTouch) return;
  if (e.button === 0) ctl.input.fire = false;
  if (e.button === 2 && aimHold()) ctl.input.aim = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// The mouse wheel changes gun (either way: there are two), not too fast.
let wheelAt = 0;
addEventListener('wheel', (e) => {
  if (mode !== 'play' || isTouch || paused || !ctl || ctl.sky || document.pointerLockElement !== canvas) return;
  e.preventDefault();
  const now = performance.now();
  if (Math.abs(e.deltaY) < 4 || now - wheelAt < 220) return;
  wheelAt = now;
  changeGun();
}, { passive: false });

// ---- Middle click: a marked spot (where you aim), a diamond with its distance, for 8 s ----
const MARK = { life: 8, max: 250 };
let mark = null;
const _mk = new THREE.Vector3(), _mkDir = new THREE.Vector3();
function markSpot() {
  camera.getWorldDirection(_mkDir);
  let t = solids.ray(camera.position, _mkDir, MARK.max);
  if (_mkDir.y < -1e-3) t = Math.min(t, -camera.position.y / _mkDir.y);
  if (!(t < MARK.max)) return;
  clearMark();
  const el = document.createElement('div');
  el.className = 'markPin';
  el.innerHTML = '<i></i><span></span>';
  document.body.appendChild(el);
  mark = { at: camera.position.clone().addScaledVector(_mkDir, t), t: MARK.life, el, txt: el.querySelector('span') };
  play('click', { volume: 0.5, rate: 1.6, wet: 0.05, echo: 0 });
}
function clearMark() { mark?.el.remove(); mark = null; }
function updateMark() {
  if (!mark) return;
  if ((mark.t -= camDt || 1 / 60) <= 0 || mode !== 'play') { clearMark(); return; }
  _mk.copy(mark.at).project(camera);
  const behind = _mk.z > 1;
  const x = THREE.MathUtils.clamp((_mk.x * 0.5 + 0.5) * innerWidth, 20, innerWidth - 20), y = THREE.MathUtils.clamp((-_mk.y * 0.5 + 0.5) * innerHeight, 30, innerHeight - 10);
  mark.el.style.transform = `translate(${behind ? innerWidth - x : x}px, ${behind ? innerHeight - 10 : y}px) translate(-50%, -100%)`;
  mark.el.classList.toggle('off', behind || mark.t < 1);
  const d = Math.round(mark.at.distanceTo(hero.root.position));
  if (mark.d !== d) { mark.d = d; mark.txt.textContent = d + ' m'; }
}

// ---- Hold Tab: the scores (online: the room's table; a team match: both teams; on your own: you and them) ----
let soloKills = 0, scoresEl = null;
function showScores(on) {
  if (!on) { scoresEl?.remove(); scoresEl = null; return; }
  scoresEl?.remove();
  const el = scoresEl = document.createElement('div');
  el.id = 'scoreBoard';
  let title, sub, rows;
  if (online) {
    title = 'Match'; sub = `Room ${online.room}`;
    rows = online.board().map((r) => ({ name: r.me ? 'You' : r.name, kills: r.kills, me: r.me, col: r.me ? '#ffc94a' : '#ff6b5a', state: '' }));
  } else if (teamOn()) {
    const all = [meCb, ...enemies.map((e) => e.cb)];
    title = 'Team match'; sub = 'Blue vs Red';
    rows = all.map((c) => ({ name: c === meCb ? 'You' : c.name, kills: teamKills.get(c) ?? 0, me: c === meCb, col: TEAMS[c.team]?.css ?? '#fff', out: c.out, state: c.out ? 'Out' : 'In' }))
      .sort((a, b) => (a.col === b.col ? b.kills - a.kills : a.col < b.col ? -1 : 1));
  } else {
    title = 'Solo'; sub = `${enemies.filter((e) => !e.dead).length} left`;
    rows = [{ name: 'You', kills: soloKills, me: true, col: '#ffc94a', out: ctl?.dead, state: ctl?.dead ? 'Out' : 'Alive' },
      ...enemies.map((e) => ({ name: e.name, kills: '', col: '#ff6b5a', out: e.dead, state: e.dead ? 'Out' : 'Alive' }))];
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  el.innerHTML = `<h3>${esc(title)}<small>${esc(sub)}</small></h3><div class="sb-row sb-head"><span></span><span>Name</span><b>Kills</b><em></em></div>`
    + rows.map((r) => `<div class="sb-row${r.me ? ' me' : ''}${r.out ? ' out' : ''}"><i style="background:${r.col}"></i><span>${esc(r.name)}</span><b>${r.kills}</b><em>${esc(r.state)}</em></div>`).join('');
  document.body.appendChild(el);
}

// ---- The controls card: the main keys (as bound), on the first match for a moment, and on / (or F1) ----
let cardEl = null, cardT = 0;
function controlsCard(on, secs = 0) {
  clearTimeout(cardT);
  if (!on || cardEl) { cardEl?.remove(); cardEl = null; if (!on) return; if (!secs) return; }
  const k = (id) => `<kbd>${keysOf(id).map(keyName).join('</kbd><kbd>') || '—'}</kbd>`;
  const one = (id) => `<kbd>${keyLabel(id)}</kbd>`;
  const items = [
    [`${one('forward')}${one('left')}${one('back')}${one('right')}`, 'Move'], [one('sprint'), 'Sprint (hold)'], [one('walk'), 'Walk (hold)'], [one('jump'), 'Jump / fly'],
    [one('crouch'), 'Crouch'], [one('prone'), 'Lie down'], [k('roll'), 'Roll (or double-tap)'], [k('dash'), 'Dash (or double-tap Sprint)'], [one('cover'), 'Cover'], [one('melee'), 'Melee (twice: finisher)'],
    ['<kbd>LMB</kbd>', 'Fire'], ['<kbd>RMB</kbd>', 'Aim'], [one('reload'), 'Reload'],
    [`${one('slot1')}${one('slot2')}<kbd>Wheel</kbd>`, 'Guns'], [one('grenade'), 'Grenade (hold)'], [one('quickNade'), 'Quick grenade'],
    [one('pickup'), 'Pick up'], [one('heal'), 'Med inject'], [`${one('peekL')}${one('peekR')}`, 'Peek'],
    ['<kbd>MMB</kbd>', 'Mark spot'], [one('score'), 'Scores'], ['<kbd>Esc</kbd>', 'Pause'],
  ];
  cardEl = document.createElement('div');
  cardEl.id = 'controlsCard';
  cardEl.innerHTML = `<h4>Controls</h4><div class="cc-grid">${items.map(([a, b]) => `<div>${a}${b}</div>`).join('')}</div>
    <div class="cc-foot">${one('help')} shows this again · change any key in Settings › Key bindings</div>`;
  document.body.appendChild(cardEl);
  if (secs) cardT = setTimeout(() => { cardEl?.classList.add('gone'); cardT = setTimeout(() => { cardEl?.remove(); cardEl = null; }, 450); }, secs * 1000);
}
// The key shown on the Pick up button and in the hint line, as bound.
function keyLabels() {
  const pk = document.querySelector('#pickBtn .pk-key');
  if (pk) pk.textContent = keyLabel('pickup');
  const h = document.getElementById('keysHint');
  if (h) h.textContent = `${keyLabel('help')} controls · ${keyLabel('score')} scores · Esc pause`;
  for (const k of document.querySelectorAll('kbd[data-key]')) k.textContent = keyLabel(k.dataset.key);
}
keyLabels();
document.getElementById('keysEdit')?.addEventListener('click', () => openKeysEditor({ onClose: keyLabels }));
document.getElementById('keysCard')?.addEventListener('click', () => { document.getElementById('settings').classList.add('hidden'); controlsCard(true, 12); });
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  // Esc on desktop releases the mouse: that pauses the game.
  if (!locked && mode === 'play' && !paused && ctl && !ctl.dead && settingsSheet.classList.contains('hidden')) setPaused(true);
  document.getElementById('clickToLook').classList.toggle('hidden', mode !== 'play' || locked || paused);
});
const settingsSheet = document.getElementById('settings');
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  look(e.movementX, e.movementY, 0.0025 * lookScale());
});

// Aim: 'tap' turns it on and off, 'hold' aims while held. Default: tap on phones, hold on a mouse.
const aimHold = () => (settings.aimMode ?? (isTouch ? 'tap' : 'hold')) === 'hold';
// Turning speed (Settings: look sensitivity), slower while aiming (Settings: aim sensitivity).
// Aiming: the aim sensitivity; looking down the 4x scope: the scope's own (Settings > Aiming), which by
// default is the aim sensitivity slowed to match the zoom.
const scopeSens = () => settings.scopeSens ?? settings.aimSens * SCOPE_MATCH;
const lookScale = () => { const S = SIGHTS[viewSight()]; return (settings.lookSens ?? 1) * (!ctl?.input.aim ? 1 : ads > 0.5 && S.scope ? scopeSens() * (S.zoom >= 8 ? 0.55 : 1) : settings.aimSens * (ads > 0.5 ? S.sens : 1)); };
// A finger turning the camera (the empty right side, or one holding a button): quick flicks turn further
// than slow drags (Settings: look acceleration; ui/touchmath.js), each finger measured on its own.
const fingerLook = () => {
  const c = lookCurve();
  return {
    start: () => c.reset(),
    move(dx, dy, t) {
      const [a, b] = settings.lookAccel ? c.move(dx, dy, t) : [dx, dy];
      look(a, b, 0.006 * lookScale());
    },
  };
};
const screenLook = fingerLook();

// ---- input: touch -------------------------------------------------------------------------
const touch = createTouchControls(canvas, {
  onLook: screenLook.move,
  onLookStart: screenLook.start,
  enabled: () => mode === 'play',
});
// Action buttons. FIRE (either one) is held; AIM and PEEK toggle; GRENADE is
// held to aim (drag the same finger to aim, let go to throw); the rest are taps. Dragging a finger that is pressing any
// button also turns the camera (if that's on in Settings).
// The play HUD (match bar, minimap, portrait and health, ammo and item tiles); made before the layout places its
// minimap and health block on phones.
const hudPro = createHudPro({
  THREE, settings,
  get camera() { return camera; }, get vitals() { return vitals; },
  hero: () => hero, ctl: () => ctl, solids: () => solids, enemies: () => enemies, portrait: () => portraitUrl,
  lootBoxes: () => lootBoxes, gearDrops: () => gearDrops, nadeKind: () => nadeKind,
  // (the clock and the line over it: an online match's time left; a round's time left and the score; a battle
  // royale's players left and the time till the zone closes in)
  match: () => (online && mode === 'play' && !matchDone ? { left: online.timeLeft ?? MODES.time.ms }
    : roundsOn() && mode === 'play' && round.n ? { left: Math.max(0, round.t) * 1000, label: `ROUND ${round.n}/${ROUNDS.max} · ${round.score.blue}–${round.score.red}` }
      : royaleOn() && mode === 'play' && royale.zone ? { left: royale.zone.wait * 1000, label: `${royaleStanding([meCb, ...enemies.map((e) => e.cb)]).left} LEFT · ${royale.zone.closing ? 'ZONE CLOSING' : 'ZONE'}`, royale: true } : null),
  zone: () => (royaleOn() && mode === 'play' && !teamOver ? royale.zone : null),
  others: () => [...remotes.values()].map((r) => ({ x: r.c.root.position.x, z: r.c.root.position.z, alive: r.alive })),
});
applyLayout(); // the player's saved button layout (or the default)
const cancelBtn = document.getElementById('grenadeCancel');
const overCancel = (x, y) => {
  const r = cancelBtn.getBoundingClientRect();
  const pad = 14; // a little forgiving
  return gren.aiming && x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
};
const fireHeld = new Set(); // fire buttons being held (right and left)
let peek = 0; // -1 left, 0 upright, 1 right
const buzz = (ms) => { if (settings.vibrate && isTouch) navigator.vibrate?.(ms); };
const actionsEl = document.getElementById('actions');
const swapLbl = document.querySelector('[data-swapto]');
let lastButtonTouch = 0; // buttons fade a little when they haven't been touched for a while
const buttonRelease = []; // each button's: forget the finger holding it (resetInput)
// Lying down, the Roll button is flicked left or right (`dist` px) to roll that way.
const ROLL_FLICK = { dist: 22 };
let flick = null, pk = null; // (pk: the Peek button's press, for its flick)
// Jump and Roll merged (Settings: Jump & Roll): on the ground, Jump waits to see: let go without moving the finger
// (ROLL_FLICK.dist) and it jumps; flick it and it rolls the way of the flick (up: forward, as the stick). Lying
// down only a flick left or right rolls (up or down does nothing), and a tap gets up as Jump does.
let jr = null;
const jumpRolls = () => settings.jumpRoll === 'merged' && ctl.grounded && !ctl.sky && !ctl.move && !ctl.dodge;
for (const btn of document.querySelectorAll('[data-act]')) {
  const act = btn.dataset.act;
  let id = null, lx = 0, ly = 0, nadeHere = false;
  const turn = fingerLook();
  buttonRelease.push(() => { id = null; btn.classList.remove('pressed'); if (act === 'jump') { jumpTouch = false; jr = null; } });
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    // (Held already, unless that finger's lift never came: it isn't on the screen any more.)
    if (!ctl || (id !== null && [...e.touches].some((d) => d.identifier === id))) return;
    const t = e.changedTouches[0];
    if (ctl.dead || paused) return;
    id = t.identifier; lx = t.clientX; ly = t.clientY;
    turn.start();
    btn.classList.add('pressed');
    lastButtonTouch = performance.now();
    buzz(12);
    nadeHere = false;
    // Grenade picked from its loadout slot (phones: no grenade button): Fire is the grenade button. Hold to aim
    // (drag to turn), let go to throw; let go on the X to put it away. Thrown, the guns are back.
    if ((act === 'fire' || act === 'fireL') && nadeArmed) { nadeHere = true; if (grenadeDown()) btn.classList.add('on'); } // (not now, in the air: still picked)
    else if ((act === 'fire' || act === 'fireL') && handsEmpty()) toggleHolster(); // rifle on the back: Fire takes it out
    else if (act === 'fire') { fireHeld.add(act); ctl.input.fire = true; btn.classList.add('on'); }
    else if (act === 'fireL') scopeFireDown(btn);
    // Aim: hold mode aims at once; tap mode toggles when the finger lifts (a long press opens the sight picker).
    else if (act === 'aim') { pickPress(act, btn, t); if (aimHold()) ctl.input.aim = true; }
    else if (act === 'sight') pickPress(act, btn, t);
    else if (act === 'crouch') crouchDown(btn);
    // A tap: roll the way the stick points (or straight ahead). Lying down: flick the finger left or right on it to
    // roll that way (a tap does nothing: no rolling forward or back lying down).
    else if (act === 'dodge') {
      // Standing: a tap rolls (as the finger lifts); flicked, a dash that way (with the stick: the stick's way).
      flick = { x: t.clientX, y: t.clientY, done: false, stand: !ctl.prone };
    }
    // Grenade: press and hold: the pin comes out and, after a moment, the red arc shows. Drag the
    // same finger to aim, let go to throw; let go on the X (or after only a short tap) to put it away.
    else if (act === 'grenade') { if (grenadeDown()) btn.classList.add('on'); }
    else if (act === 'heal') toggleHeal();
    else if (act === 'melee') meleeDown();
    else if (act === 'peek') { pk = { x: t.clientX, done: false }; }
    else if (act === 'peekL' || act === 'peekR') { const d = act === 'peekL' ? -1 : 1; peek = settings.peekMode === 'hold' ? d : peek === d ? 0 : d; }
    else if (act === 'shoulder') switchShoulder();
    else if (act === 'eye') setFreeLook(!freeLook); // tap on, drag to look round, tap off
    else if (act === 'swap') changeGun();
    else if (act === 'jump' && jumpRolls()) jr = { x: t.clientX, y: t.clientY, done: false };
    else { ctl.input[act] = true; if (act === 'jump') jumpTouch = true; }
  }, { passive: false });
  btn.addEventListener('touchmove', (e) => {
    e.preventDefault();
    e.stopPropagation();
    for (const t of e.changedTouches) {
      if (t.identifier !== id) continue;
      // Optional (Settings): a finger holding a button also turns the camera. A finger holding a
      // grenade always does: that is how it is aimed.
      const aimingNade = ((act === 'grenade' || nadeHere) && gren.down);
      if (act === 'aim') pickSlide(btn, t.clientY);
      if (picker.btn === btn) { pickMove(t.clientX, t.clientY); lx = t.clientX; ly = t.clientY; continue; }
      // The one Peek button: a flick left or right leans that way (and stays).
      if (act === 'peek' && pk && !pk.done && Math.abs(t.clientX - pk.x) > PEEK_FLICK.dist) { pk.done = true; peek = Math.sign(t.clientX - pk.x); buzz(15); }
      // Lying down, held on Roll and flicked: left or right.
      if (act === 'dodge' && flick && !flick.done && ctl.prone && Math.abs(t.clientX - flick.x) > ROLL_FLICK.dist) {
        flick.done = true; ctl.input.dodge = Math.sign(t.clientX - flick.x); buzz(18);
      }
      if (act === 'dodge' && flick && !flick.done && flick.stand && Math.hypot(t.clientX - flick.x, t.clientY - flick.y) > ROLL_FLICK.dist) {
        const dx = t.clientX - flick.x, dy = t.clientY - flick.y, d = Math.hypot(dx, dy);
        flick.done = true; ctl.input.dash = { x: dx / d, y: -dy / d }; buzz(22);
      }
      // Jump and Roll merged: flicked, a roll that way (lying down, left or right only).
      if (act === 'jump' && jr && !jr.done) {
        const dx = t.clientX - jr.x, dy = t.clientY - jr.y, d = Math.hypot(dx, dy);
        if (d > ROLL_FLICK.dist) {
          jr.done = true;
          if (!ctl.prone) { ctl.input.dodge = { x: dx / d, y: -dy / d }; buzz(18); }
          else if (Math.abs(dx) > Math.abs(dy)) { ctl.input.dodge = Math.sign(dx); buzz(18); }
        }
      }
      // (not the roll or crouch buttons, or Jump when it rolls: their finger stays put)
      const noLook = act === 'dodge' || act === 'crouch' || (act === 'jump' && jr);
      if (mode === 'play' && ((settings.buttonLook && !noLook) || aimingNade)) turn.move(t.clientX - lx, t.clientY - ly, e.timeStamp);
      if (aimingNade && gren.down) cancelBtn.classList.toggle('hot', overCancel(t.clientX, t.clientY));
      lx = t.clientX; ly = t.clientY;
    }
  }, { passive: false });
  const up = (e) => {
    e.preventDefault();
    let t = null;
    for (const c of e.changedTouches) if (c.identifier === id) t = c;
    if (!t) return;
    id = null;
    btn.classList.remove('pressed');
    if (!ctl) return;
    lastButtonTouch = performance.now();
    if (nadeHere) {
      nadeHere = false; btn.classList.remove('on');
      if (gren.down) { const putAway = e.type === 'touchcancel' || overCancel(t.clientX, t.clientY); grenadeUp(putAway); buzz(putAway ? 8 : 15); if (!putAway) setNadeArmed(false); }
      return;
    }
    if (act === 'fire') { fireHeld.delete(act); ctl.input.fire = fireHeld.size > 0 && !scopeFire.pending; btn.classList.remove('on'); }
    if (act === 'fireL') scopeFireUp(btn);
    if (act === 'jump') { jumpTouch = false; if (jr && !jr.done && e.type !== 'touchcancel') ctl.input.jump = true; jr = null; } // (a tap: a jump)
    if (act === 'crouch') crouchUp(btn, e.type === 'touchcancel');
    if (act === 'dodge') { if (flick?.stand && !flick.done && e.type !== 'touchcancel') ctl.input.dodge = 'roll'; flick = null; } // (a tap: the roll)
    if (act === 'peek') { if (pk && !pk.done && e.type !== 'touchcancel') peek = 0; pk = null; } // (a tap: upright again)
    if ((act === 'aim' || act === 'sight') && pickRelease(act, btn, e.type === 'touchcancel')) return;
    if (settings.peekMode === 'hold' && (act === 'peekL' || act === 'peekR') && peek === (act === 'peekL' ? -1 : 1)) peek = 0;
    if (act === 'aim') ctl.input.aim = aimHold() ? false : e.type === 'touchcancel' ? ctl.input.aim : !ctl.input.aim;
    if (act === 'sight' && e.type !== 'touchcancel') swapSight();
    // Grenade let go: thrown along the arc, unless on the X, the touch was cancelled, or it was
    // only a short tap (the arc wasn't showing yet).
    if (act === 'grenade' && gren.down) {
      const putAway = e.type === 'touchcancel' || overCancel(t.clientX, t.clientY) || !gren.aiming;
      grenadeUp(putAway);
      buzz(putAway ? 8 : 15);
    }
  };
  btn.addEventListener('touchend', up);
  btn.addEventListener('touchcancel', up);
}
// Left fire = scope + shoot: the press brings the sight up and the shooting starts as soon as it is up
// (or after a moment, aiming over the shoulder); letting go lowers it again, unless aim was already on.
const scopeFire = { pending: false, t: 0, raised: false };
function scopeFireDown(btn) {
  fireHeld.add('fireL');
  btn.classList.add('on');
  scopeFire.raised = !ctl.input.aim;
  ctl.input.aim = true;
  scopeFire.pending = true;
  scopeFire.t = 0;
}
function scopeFireUp(btn) {
  fireHeld.delete('fireL');
  btn.classList.remove('on');
  scopeFire.pending = false;
  ctl.input.fire = fireHeld.size > 0;
  if (scopeFire.raised) ctl.input.aim = false;
  scopeFire.raised = false;
}
function scopeFireTick(dt) {
  if (!scopeFire.pending) return;
  scopeFire.t += dt;
  if (ads > 0.6 || scopeFire.t > 0.2 || ctl.reloading || ctl.busy) { scopeFire.pending = false; if (fireHeld.has('fireL')) ctl.input.fire = true; }
}

// Crouch: a tap crouches (or stands up; from lying down, comes up to a crouch); held for a moment,
// the player lies down (a ring fills round the button while it waits).
const CROUCH_HOLD = 450; // ms
let crouchTimer = 0, crouchLong = false;
function crouchDown(btn) {
  crouchLong = false;
  clearTimeout(crouchTimer);
  if (ctl.prone) return; // (lying down: the tap gets up to a crouch, on lift)
  btn.classList.add('holding');
  crouchTimer = setTimeout(() => {
    crouchLong = true;
    btn.classList.remove('holding');
    if (ctl && !ctl.dead && !ctl.prone) { ctl.input.prone = true; buzz(20); }
  }, CROUCH_HOLD);
}
function crouchUp(btn, cancelled) {
  clearTimeout(crouchTimer);
  btn.classList.remove('holding');
  if (!crouchLong && !cancelled) ctl.input.crouch = true;
  crouchLong = false;
}

// The sight picker: a long press on Aim or Sight blurs the view and puts the sights you can fit in two
// circles above the button. Slide onto one and let go to fit it; let go anywhere else to keep the one on.
// Aiming in hold mode, sliding the finger up from the button opens it too.
const PICK_HOLD = 380; // ms
const pickEl = document.getElementById('scopePick');
const pickOpts = [...pickEl.querySelectorAll('.sp-opt')];
const picker = { btn: null, timer: 0, hot: null, x0: 0, y0: 0, aimWas: false };
const canPick = () => hero && !hero.holstered && !hero.rifleGone && hero.rifle.userData.gun === 'smg' && !!hero.rifle.userData.opticMag; // (the scope picker: the SMG's iron sights / the scope fitted to it)
function pickPress(act, btn, t) {
  clearTimeout(picker.timer);
  picker.x0 = t.clientX; picker.y0 = t.clientY;
  picker.aimWas = ctl.input.aim;
  picker.timer = setTimeout(() => { if (!(act === 'aim' && aimHold())) openPicker(btn); }, PICK_HOLD);
}
function openPicker(btn) {
  if (!canPick() || picker.btn || ctl.dead || paused) return;
  picker.btn = btn;
  picker.hot = null;
  if (btn.dataset.act === 'aim' && aimHold()) ctl.input.aim = picker.aimWas;
  const r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const R = r.width / 2, gap = 58, room = cy - R - gap - 44 > 8;
  const y = room ? cy - R - gap : cy + R + gap; // (below the button if it sits near the top)
  pickOpts.forEach((o, i) => {
    const x = Math.min(innerWidth - 46, Math.max(46, cx + (i ? 44 : -44)));
    o.style.left = `${x}px`;
    o.style.top = `${y + (room ? 1 : -1) * Math.abs(cx - x) * 0.18}px`;
    o.classList.toggle('cur', o.dataset.pick === sight);
    if (o.dataset.pick === '4x') o.querySelector('b').textContent = `${hero.rifle.userData.opticMag}×`;
    o.classList.remove('hot');
  });
  pickEl.style.setProperty('--bx', `${cx}px`);
  pickEl.style.setProperty('--by', `${cy}px`);
  pickEl.classList.toggle('below', !room);
  pickEl.classList.remove('hidden');
  void pickEl.offsetWidth;
  pickEl.classList.add('open');
  document.body.classList.add('picking');
  btn.classList.add('picking');
  play('click', { volume: 0.3, rate: 1.6, wet: 0.05, echo: 0 });
  buzz(15);
}
function pickMove(x, y) {
  let hot = null;
  for (const o of pickOpts) {
    const r = o.getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < r.width * 0.75 && (!hot || d < hot.d)) hot = { o, d };
  }
  const h = hot?.o.dataset.pick ?? null;
  if (h !== picker.hot) { picker.hot = h; if (h) buzz(6); }
  pickOpts.forEach((o) => o.classList.toggle('hot', o.dataset.pick === h));
}
function closePicker() {
  if (!picker.btn) return;
  picker.btn.classList.remove('picking');
  picker.btn = null;
  document.body.classList.remove('picking');
  pickEl.classList.remove('open');
  setTimeout(() => { if (!picker.btn) pickEl.classList.add('hidden'); }, 160);
}
// The finger lifted from Aim or Sight: true when the picker had it (the button's own tap is skipped).
function pickRelease(act, btn, cancelled) {
  clearTimeout(picker.timer);
  if (picker.btn !== btn) return false;
  if (picker.hot && !cancelled && picker.hot !== sight) setSight(picker.hot);
  closePicker();
  return true;
}
// Hold-to-aim: sliding up from the Aim button opens the picker.
function pickSlide(btn, y) { if (!picker.btn && btn.dataset.act === 'aim' && aimHold() && picker.y0 - y > 40) openPicker(btn); }
// Inventory slots over the health bar: a gun's slot takes that gun into the hands (or puts it away);
// the first-aid slot starts (or stops) bandaging. The grenade slot only counts: grenades are held to throw.
// Hold a slot and flick it up: what's in it goes down on the ground at your feet (a gun, or all your
// grenades or bandages), so you can pick up another. (So a slot's tap happens when the
// finger comes up from a short press: a long one is for the flick.)
const FLICK = { hold: 0.3, up: 30 }; // s held before a flick counts; px up
// The grenade picked on a phone (its slot tapped): the Fire buttons show a grenade and throw it.
let nadeArmed = false, nadeTapAt = 0;
function setNadeArmed(on) {
  if (on && (nadeLeft() <= 0 && nadeLeft(otherNade()) <= 0)) { toast('No grenades', 900); on = false; }
  if (on) nadeAuto();
  nadeArmed = on;
  document.body.classList.toggle('nade-armed', on);
  for (const b of document.querySelectorAll('#actions [data-act="fire"], #actions [data-act="fireL"]')) b.classList.toggle('nade', on);
  document.querySelector('#inv .slot[data-slot="grenade"]')?.classList.toggle('armed', on);
  return true;
}
for (const el of document.querySelectorAll('#inv .slot')) {
  const k = el.dataset.slot;
  const go = () => {
    if (!ctl || ctl.dead || paused || mode !== 'play') return;
    lastButtonTouch = performance.now();
    if (k === 'heal') toggleHeal();
    else if (k === 'grenade') {
      // Phones: a tap picks the grenade (Fire throws it; tap again to go back to the gun); a double tap changes the kind.
      if (isTouch) { const now = performance.now(); if (now - nadeTapAt < 320 && nadeSwitch()) { nadeTapAt = 0; setNadeArmed(true); } else { nadeTapAt = now; if (!setNadeArmed(!nadeArmed)) return; } }
      else if (!nadeSwitch()) return;
    }
    else if (!slotTap(+k)) return;
    el.classList.remove('tapped'); void el.offsetWidth; el.classList.add('tapped');
    buzz(10);
  };
  const f = { on: false, y0: 0, t0: 0, done: false, id: null };
  const down = (y, id = null) => { Object.assign(f, { on: true, y0: y, t0: performance.now(), done: false, id }); };
  const move = (y) => {
    if (!f.on || f.done) return;
    const held = (performance.now() - f.t0) / 1000;
    el.classList.toggle('lift', held > FLICK.hold);
    if (held > FLICK.hold && f.y0 - y > FLICK.up) { f.done = true; el.classList.remove('lift'); dropSlot(k === 'grenade' || k === 'heal' ? k : +k); }
  };
  const up = () => { if (!f.on) return; f.on = false; el.classList.remove('lift'); if (!f.done && performance.now() - f.t0 < FLICK.hold * 1000) go(); };
  el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; down(t.clientY, t.identifier); }, { passive: false });
  el.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) if (t.identifier === f.id) { e.preventDefault(); move(t.clientY); } }, { passive: false });
  el.addEventListener('touchend', (e) => { for (const t of e.changedTouches) if (t.identifier === f.id) up(); });
  el.addEventListener('touchcancel', () => up());
  el.addEventListener('mousedown', (e) => { e.stopPropagation(); down(e.clientY); });
  addEventListener('mousemove', (e) => move(e.clientY));
  addEventListener('mouseup', () => up());
}
// Puts what's in inventory slot k down at your feet (see FLICK). False if there's nothing to put down.
function dropSlot(k) {
  if (!ctl || ctl.dead || paused || mode !== 'play' || !gearDrops || ctl.busy || ctl.reloading || gren.active) return false;
  if (k === 'grenade' || k === 'heal') {
    const give = k === 'grenade' ? NADE[nadeKind] : 'bandages', n = vitals[give];
    if (!n) return false;
    if (k === 'heal' && ctl.healing) toggleHeal();
    vitals[give] = 0;
    gearDrops.drop(give, n);
  } else {
    const g = inv.s[k];
    if (!isGun(g)) return false;
    ctl.input.aim = ctl.input.fire = false;
    if (k === inv.a) {
      if (!hero.dropGun(g)) return false;
      inv.a = null;
      inv.s[k] = null;
      const o = inv.s.findIndex(isGun);
      if (o >= 0) gunIn(o); // (the other gun into the hands)
    } else {
      inv.s[k] = null;
      invSync();
    }
    gearDrops.drop(g);
    opticOff(k);
  }
  play('click', { volume: 0.4, rate: 0.7, wet: 0.05, echo: 0 });
  buzz(20);
  return true;
}
// The X can also be tapped (or clicked) directly.
cancelBtn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); grenadeUp(true); }, { passive: false });
cancelBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); grenadeUp(true); });

// ---- grenade aiming ------------------------------------------------------------------------
// Press: the pin comes out and the 5 s fuse starts burning. Hold past a
// moment: aiming mode, with the red arc, the landing ring, the countdown and
// the X to cancel. The wind-up pose waits until you let go; then the throw
// finishes straight away along the chosen arc with whatever fuse is left.
// Still holding when the countdown hits 0: it goes off in your hand.
const GREN_LONG = 0.3; // s before a press counts as a long press
const GREN_MAX = 5; // s of fuse from pulling the pin
const GREN_SPEED = 16; // m/s
const gren = { active: false, down: false, aiming: false, thrown: false, t: 0, cook: 0, kind: 'frag', vel: new THREE.Vector3() };
// Two kinds share the grenade button: frag grenades and Red Smoke (weapons/smokeGrenade.js, fx/redSmoke.js).
// Tapping the grenade slot (or B) switches between them; with none of one kind left, the other is picked.
const NADE = { frag: 'grenades', smoke: 'smokes' }; // kind -> its count in vitals
let nadeKind = 'frag';
const nadeLeft = (k = nadeKind) => vitals[NADE[k]] ?? 0;
const otherNade = () => (nadeKind === 'frag' ? 'smoke' : 'frag');
function nadeSwitch() {
  if (gren.active || nadeLeft(otherNade()) <= 0) return false;
  nadeKind = otherNade();
  toast(nadeKind === 'smoke' ? 'Smoke grenade' : 'Sticky grenade', 1200);
  return true;
}
// (run each frame: none of the chosen kind left, the other is picked)
function nadeAuto() { if (!gren.active && nadeLeft() <= 0 && nadeLeft(otherNade()) > 0) nadeKind = otherNade(); }
const trajectory = new Trajectory(scene);
const arcPts = [];
const timerEl = document.getElementById('grenadeTimer');
const throwFrom = new THREE.Vector3();

// Throw velocity from where the camera looks: aim higher for further.
function throwVelocity(out) {
  const up = THREE.MathUtils.clamp(-pitch + 0.32, -0.25, 0.8);
  const fy = yaw + Math.PI;
  return out.set(Math.sin(fy) * Math.cos(up), Math.sin(up), Math.cos(fy) * Math.cos(up)).multiplyScalar(GREN_SPEED);
}
function showAimUi(on) {
  gren.aiming = on;
  trajectory.visible = on;
  if (on) {
    // The X sits just above the grenade button, wherever that has been placed (beside the
    // countdown at the top if the grenade button is hidden).
    const r = document.querySelector('.act.grenade').getBoundingClientRect();
    if (r.width) {
      cancelBtn.style.left = `${r.left + r.width / 2}px`;
      cancelBtn.style.top = `${Math.max(30, r.top - 34)}px`;
    } else {
      const t = timerEl.getBoundingClientRect();
      cancelBtn.style.left = `${innerWidth / 2 + 120}px`;
      cancelBtn.style.top = `${Math.max(34, t.top + 18)}px`;
    }
  }
  cancelBtn.classList.toggle('hidden', !on);
  cancelBtn.classList.remove('hot');
  timerEl.classList.toggle('hidden', !on);
  document.body.classList.toggle('grenade-aim', on);
}
function grenadeDown() {
  nadeAuto();
  if (mode !== 'play' || !ctl || gren.down || ctl.dead || nadeLeft() <= 0) return false;
  if (!ctl.startGrenade()) return false;
  Object.assign(gren, { active: true, down: true, aiming: false, thrown: false, t: 0, cook: 0, kind: nadeKind });
  ctl.input.grenadeHeld = true;
  play('pinPull', { volume: 0.8, rate: nadeKind === 'smoke' ? 0.85 : 1, wet: 0.05, echo: 0 }); buzz(12); // (the pin out)
  return true;
}
function grenadeUp(cancel) {
  if (!gren.down) return;
  gren.down = false;
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  if (cancel && ctl.cancelGrenade()) { gren.active = false; return; }
  throwVelocity(gren.vel);
  gren.thrown = true;
  play('whoosh', { volume: 0.7, rate: rand(0.95, 1.08), wet: 0.05, echo: 0 }); play('huff', { volume: 0.4, rate: 1.1, wet: 0.05, echo: 0 }); // (the throw: a whoosh and a grunt)
  ctl.input.grenadeHeld = false; // the wind-up carries on into the throw
}
function updateGrenadeAim(dt) {
  if (!gren.active) return;
  if (!ctl._toss) { Object.assign(gren, { active: false, down: false }); showAimUi(false); return; } // interrupted
  gren.cook += dt;
  if (gren.cook >= GREN_MAX && gren.kind !== 'smoke') { blowUpInHand(); return; }
  if (gren.cook >= GREN_MAX && gren.down) { grenadeUp(false); return; } // (a smoke held too long: thrown as it is)
  if (!gren.down) return;
  gren.t += dt;
  if (!gren.aiming && gren.t >= GREN_LONG) showAimUi(true);
  if (gren.aiming) {
    hero.root.localToWorld(throwFrom.copy(hero.throwOrigin));
    Grenades.predict(throwFrom, throwVelocity(gren.vel), arcPts);
    trajectory.update(arcPts, camera);
    const left = Math.max(0, GREN_MAX - gren.cook);
    timerEl.textContent = left.toFixed(1);
    timerEl.classList.toggle('low', left < 1.5);
  }
}

// A point to the cm (as it's sent online: a grenade's blast worked out the same here as everywhere).
const roundCm = (v) => v.set(Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100);

// Held too long: the grenade explodes in the hand, which nobody survives.
// The fuel stop went up (world/townBreak.js): offline, a blast like a grenade's (hurting everyone near it, and the
// town round it far harder); online the server's blast, seen as its 'boom'.
function townExplode(at) {
  if (online) return;
  effects.explode(at, camera);
  blastMarks.blast(at);
  forestBreak?.blast(at, FOREST_RULES.station);
  blastHurt(at, null, 'grenade');
}
// A slab off a roof's parapet landed hard (world/townBreak.js): it hurts whoever it lands on (offline; online the
// server has no falling pieces).
function townCrush(at, r) {
  if (online) return;
  const near = (p) => Math.hypot(p.x - at.x, p.z - at.z) < r && p.y < at.y + 0.6 && p.y > at.y - 2.2;
  if (ctl && !ctl.dead && near(hero.root.position)) hurt(CRUSH_DMG, { why: 'crush', from: at.clone() });
  for (const e of enemies) if (!e.dead && near(e.root.position)) e.damage(CRUSH_DMG, at.clone(), null);
}
const CRUSH_DMG = 35;
// A building came down: the loot boxes in it drop to the ground.
function townCollapse(it) {
  lootBoxes?.fallIn(it.box ?? new THREE.Box3(), (x, z, y) => solids.groundAt(x, z, y));
}
function blowUpInHand() {
  const at = new THREE.Vector3();
  if (heldGrenade) heldGrenade.getWorldPosition(at);
  else hero.root.localToWorld(at.copy(hero.throwOrigin));
  Object.assign(gren, { active: false, down: false });
  showAimUi(false);
  document.querySelector('.act.grenade')?.classList.remove('on');
  ctl.input.grenadeHeld = false;
  vitals.grenades = Math.max(0, vitals.grenades - 1);
  effects.explode(at, camera);
  if (online) { roundCm(at); online.send({ t: 'boom', at: at.toArray() }); } // (those near it are hurt too)
  blastMarks.blast(at);
  if (!online) forestBreak?.blast(at);
  forestLife?.blast(at);
  hurt(MAX_HP * 10, { why: 'hand', from: at, pierce: true });
}

// ---- health -------------------------------------------------------------------------------
const vitals = new Vitals();
const hud = createHud();
let gearDrops = null; // helmets and armour on the ground (world/gearDrops.js)
let lootBoxes = null; // the loot boxes (world/lootbox.js)
const boxPeople = [];
// Picking up. A gun goes into an empty weapon slot (into the hands if they're empty); with both slots full it
// takes the place of the gun in the hands, which goes down on the ground.
// (Not while busy: reloading, bandaging, throwing, putting a gun away.)
function gearSwap(def) {
  // Grenades and bandages: added to what you carry.
  if (def.kind === 'supply') { vitals[def.give] += def.n; play('click', { volume: 0.4, rate: 1.1, wet: 0.05, echo: 0 }); buzz(15); return true; }
  if (def.kind === 'scope') return pickScope(def.mag);
  if (def.kind !== 'gun') return true;
  if (busyHands()) return false;
  const item = def.id;
  let i = inv.s.indexOf(null);
  if (i < 0) {
    // Both slots full: the gun in the hands makes room (or, with none in them, the gun slot).
    i = inv.a ?? inv.s.findIndex(isGun);
    if (i < 0) return false;
    const old = inv.s[i];
    if (i === inv.a && old === item) { gearDrops.drop(old); vitals.fresh('s' + i, item); play('click', { volume: 0.4, rate: 0.85, wet: 0.05, echo: 0 }); equipFeel(item); return true; }
    ctl.input.aim = ctl.input.fire = false;
    if (i === inv.a) {
      if (!hero.dropGun(old)) return false;
      inv.a = null;
    }
    inv.s[i] = null;
    gearDrops.drop(old);
    opticOff(i); // (its scope goes down with it)
    invSync();
    play('click', { volume: 0.4, rate: 0.7, wet: 0.05, echo: 0 });
  }
  inv.s[i] = item;
  vitals.fresh('s' + i, item);
  opticSpare(i); // (a spare scope that suits it goes on)
  if (inv.a === null) gunIn(i);
  else invSync();
  play('click', { volume: 0.4, rate: 0.85, wet: 0.05, echo: 0 });
  equipFeel(item);
  return true;
}
// A soldier down (you or a CPU one, offline): once the fall has played (FALLEN.smoke s) the body goes up in a puff
// of grey smoke and is gone FALLEN.vanish s into it, and in its place a box (world/lootbox.js drop) holding what
// it carried: its guns, grenades and med injects, there for anyone to take. Back in the game (a respawn, the next
// round), the body shows again.
const FALLEN = { smoke: 1.7, vanish: 0.45, puffs: 16 };
const fallenOf = new Map(); // soldier -> { t, smoked, gone }
const _fallenAt = new THREE.Vector3();
function fallenPuff(at) {
  for (let i = 0; i < FALLEN.puffs; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(0, 0.5), sp = rand(0.4, 1.4);
    effects.smoke.spawn({
      pos: new THREE.Vector3(at.x + Math.cos(a) * r, at.y + rand(0.1, 0.9), at.z + Math.sin(a) * r),
      vel: new THREE.Vector3(Math.cos(a) * sp, rand(0.6, 1.8), Math.sin(a) * sp),
      drag: 2, gravity: -0.15, size: rand(0.5, 0.8), size1: rand(1.6, 2.4), grow: 0.5, life: rand(1.4, 2.2),
      frame0: 4, frame1: 56, color: [1.5, 1.5, 1.52], color1: [1.8, 1.8, 1.82], alpha: rand(0.6, 0.8), fadeIn: 0.05, fadeOut: 0.6,
      wind: 0.4, spin: rand(-0.7, 0.7), delay: i * 0.012,
    });
  }
}
// What a soldier leaves in its box, in the box's slot order: two guns (null: none), then grenades, smokes, med injects.
function fallenKit(who) {
  if (who === hero) {
    const g = inv.s.filter((k) => k && GUNS[k]);
    return [g[0] ?? null, g[1] ?? null, vitals.grenades > 0 ? 'grenades' : null, vitals.smokes > 0 ? 'smokes' : null, vitals.bandages > 0 ? 'bandages' : null];
  }
  const g = who.armed ? who.c.rifle?.userData.gun ?? 'tommy' : null;
  return [GUNS[g] ? g : g && 'tommy', null, who.bag?.grenades > 0 ? 'grenades' : null, null, who.bag?.bandages > 0 ? 'bandages' : null];
}
function fallen(dt) {
  if (!hero || !ctl) return;
  const people = [[hero, ctl, hero.root], ...enemies.map((e) => [e, e.ctl, e.root])];
  for (const [who, c, root] of people) {
    let f = fallenOf.get(who);
    if (!c.dead) {
      if (f) { fallenOf.delete(who); if (f.gone && !c.sky) root.visible = true; }
      continue;
    }
    if (!f) fallenOf.set(who, (f = { t: 0, smoked: false, gone: false }));
    f.t += dt;
    // (where the body lies: a limp one may have fallen a way from where it stood)
    const body = (who.c ?? who).bodyAt?.(_fallenAt) ?? root.position;
    if (!f.smoked && f.t > FALLEN.smoke) { f.smoked = true; fallenPuff(body); }
    if (!f.gone && f.t > FALLEN.smoke + FALLEN.vanish) {
      f.gone = true;
      root.visible = false;
      (who.c ?? who).stopRagdoll?.(); // (gone: nothing left to fall)
      const p = body, kit = fallenKit(who);
      if (lootBoxes && kit.some(Boolean)) lootBoxes.drop(p.x, p.z, solids.groundAt(p.x, p.z, p.y + 1), kit, root.rotation.y + Math.PI / 2);
    }
  }
}
const HEAL_TIME = HEAL.time; // s to take out an injector and inject (character.js _updateInject)
const HEAL_HP = HEAL.hp;
const deathEl = document.getElementById('death');
const WHY = {
  fire: 'You burned in the forest fire.',
  trap: 'A trap in the forest got you.',
  hand: 'Your grenade went off in your hand.',
  grenade: 'Killed by your own grenade.',
  fall: 'You fell from too high.',
  bullet: 'You were shot.',
  melee: 'Beaten down up close.',
  zone: 'Caught outside the safe zone.',
  crush: 'A falling slab caught you.',
};
const _hitV = new THREE.Vector3();

// Who a blast at `at` hurts (a grenade: how), thrown or fired by `by` (a CPU soldier's
// combatant, or null: you). With friendly fire off it spares the thrower's own side (never the thrower).
function blastHurt(at, by, how) {
  const thrower = by ?? meCb;
  const sameSide = (c) => (by ? c !== by && (teamOn() ? c.team === by.team : c !== meCb) : !!c.bot && isMate(c.bot));
  const spared = (c) => sameSide(c) && settings.friendlyFire !== true;
  if (!spared(meCb)) blast(at, by);
  let hits = 0, kills = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    const cb = botCb(e);
    if (spared(cb)) continue;
    const chest = e.chest(_hitV), dist = chest.distanceTo(at);
    let d = blastDamage(dist);
    if (d > 0) d *= coverFrom(at, chest);
    if (d > 0) {
      const hpBefore = e.hp;
      if (e.ctl) e.ctl._shotK = 1;
      const kill = e.damage(d, at.clone(), thrower);
      if (kill) killed(thrower, cb, how);
      if (!by) { hits++; if (kill) kills++; hitFx.hit(e, { at: chest.clone(), dir: chest.clone().sub(at).normalize(), head: false, amount: Math.min(d, hpBefore), hpBefore, kill, camera }); }
    } else if (dist < GREN_FEEL.flinch) e.c.hitKick?.(at, 0.5 * (1 - dist / GREN_FEEL.flinch)); // (out of its reach: still flinches)
  }
  if (hits) grenadeConfirm(hits, kills);
}
// Your grenade caught someone: the hit marker (bigger for more caught), and for a kill the kill moment; two or
// more killed at once: a call-out.
function grenadeConfirm(hits, kills) {
  hitMark(Math.min(9, 1 + (hits - 1) * 3), { kill: kills > 0, heavy: true });
  if (kills) killMoment(kills > 1);
  if (kills >= 2) toast(kills === 2 ? 'DOUBLE KILL' : kills === 3 ? 'TRIPLE KILL' : `${kills}× KILL`, 1800);
}
// What of a blast at `at` gets to `to` past walls and furniture (player/vitals.js blastCover; the server the same).
const _cvA = new THREE.Vector3(), _cvD = new THREE.Vector3();
function coverFrom(at, to) {
  const clear = (a, b) => { _cvA.fromArray(a); _cvD.fromArray(b).sub(_cvA); const l = _cvD.length(); if (l < 1e-4) return true; _cvD.divideScalar(l); return solids.ray(_cvA, _cvD, l, 'shot') >= l; };
  return blastCover(clear, at.toArray(), to.toArray());
}
// A blast went off (any: yours, a soldier's, someone's online, one in the hand) (GREN_FEEL). k: how hard it
// reaches you, by how near and how much cover: your ears ring and the world goes dull; a white flash, dirt
// spattered over the edges of the view, the view punched in and knocked away, the colour draining; near enough,
// you're shoved away and thrown off balance for a moment; the phone buzzes long. What's lying near jumps,
// spent cases fly.
const GREN_FEEL = { reach: 16, ear: 0.2, flash: 0.25, dirt: 6, shove: 7, shoveSpeed: 10, stun: [0.35, 0.9], knock: 3.5, punch: 9, view: 0.09, flinch: 10, items: 6 };
let stunT = 0;
const blastFlashEl = document.getElementById('blastFlash'), blastDirtEl = document.getElementById('blastDirt');
// Who's moving through the street's small things this frame (world/kickables.js): where, and how fast (from where
// they were last frame).
const kickPrev = new Map();
function kickMovers(dt) {
  const out = [];
  const add = (key, p) => { const q = kickPrev.get(key), vx = q && dt > 0 ? (p.x - q.x) / dt : 0, vz = q && dt > 0 ? (p.z - q.z) / dt : 0; kickPrev.set(key, { x: p.x, z: p.z }); if (Math.hypot(vx, vz) < 20) out.push({ x: p.x, z: p.z, y: p.y, vx, vz, r: 0.35 }); };
  if (hero && ctl && !ctl.dead) add('me', hero.root.position);
  for (const e of enemies) if (!e.dead) add(e, e.root.position);
  for (const [id, r] of remotes) if (r.root && r.root.visible !== false) add(id, r.root.position);
  return out;
}
function blastFeel(pos) {
  KICK.blast(pos, 6, 9); // (and the small things near it thrown about)
  sofaIn?.blast(pos); // (inside the sofa: springs, webbing, dust, the spider)
  ambient.blast(pos); haze?.blast(pos); // (embers, ash and dust; the heat shimmering over it)
  gearDrops?.hop?.(pos, GREN_FEEL.items);
  gunFx.blastPush(pos, GREN_FEEL.items);
  if (!hero || !ctl || mode !== 'play') return;
  const me = ctl.dead ? camera.position : _gfChest.copy(hero.root.position).setY(hero.root.position.y + (ctl.prone ? 0.3 : ctl.crouched ? 0.7 : 1.1));
  const dist = me.distanceTo(pos);
  if (dist > GREN_FEEL.reach) return;
  const cover = coverFrom(pos, me), k = (1 - dist / GREN_FEEL.reach) ** 1.3 * cover;
  if (k <= 0.02) return;
  if (k > GREN_FEEL.ear) { deafen(k, 1.5 + 3 * k); play('ring', { volume: 0.25 + 0.75 * k, raw: true }); }
  if (k > GREN_FEEL.flash && blastFlashEl) { blastFlashEl.style.setProperty('--k', String(Math.min(1, k * 1.3))); blastFlashEl.classList.remove('on'); void blastFlashEl.offsetWidth; blastFlashEl.classList.add('on'); }
  if (dist < GREN_FEEL.dirt && cover > 0.9 && blastDirtEl) dirtScreen(1 - dist / GREN_FEEL.dirt);
  fovPunch = Math.max(fovPunch, GREN_FEEL.punch * k);
  suppress = Math.min(1, suppress + k * 1.2);
  buzz(Math.round(80 + 320 * k));
  if (ctl.dead) return;
  // The view knocked up and away from it, coming back (hitView's debt).
  const ang = Math.atan2(pos.x - hero.root.position.x, pos.z - hero.root.position.z) - (yaw + Math.PI);
  const side = Math.sin(ang) > 0 ? -1 : 1, dp = GREN_FEEL.view * k, dy = side * GREN_FEEL.view * 0.7 * k;
  pitch = THREE.MathUtils.clamp(pitch - dp, -0.6, 0.9); yaw += dy; hitDebtP += dp; hitDebtY += dy;
  if (dist < GREN_FEEL.shove && cover > 0.5) {
    const s = (1 - dist / GREN_FEEL.shove), dx = hero.root.position.x - pos.x, dz = hero.root.position.z - pos.z, l = Math.hypot(dx, dz) || 1;
    ctl.blastShove(dx / l * GREN_FEEL.shoveSpeed * s, dz / l * GREN_FEEL.shoveSpeed * s, 0.35 + 0.3 * s);
    hero.hitKick(pos, 1 + 2 * s);
    const knocked = dist < GREN_FEEL.knock;
    stunT = Math.max(stunT, knocked ? GREN_FEEL.stun[1] : GREN_FEEL.stun[0] * s);
    if (knocked && !ctl.reloading && !ctl.busy && !ctl.healing) hero.playUpper('hit_reaction', { timeScale: 0.8, fade: 0.1 });
    if (knocked) play('huff', { volume: 0.7, rate: 0.9, wet: 0.05, echo: 0 });
  }
}
const _gfChest = new THREE.Vector3();

// ---- melee (player/melee.js: the rules, the same on the server; the pose: character.js _meleePose) -----------
// The melee key (or the fist button): a rifle-butt strike with a gun in the hands, a punch without; again soon
// after, the finisher. Someone near the crosshair is lunged at and the view is pulled onto them; the strike lands
// at the snap (ctl.onMeleeHit): a freeze (hit-stop), the view jolted the way of the swing, a smack, the one hit
// shoved away and staggered (a finisher harder, and a kill throws the body); from behind, a takedown. Missing
// the body: a wall, a crate, a pane of glass take it (their sound, dust, the glass breaks); missing everything:
// the swing carries the view down a little and the next strike comes later. (MELEE_FEEL)
const MELEE_FEEL = { stop: 0.08, stopFin: 0.11, stopBack: 0.15, jolt: 0.035, punch: 5, punchFin: 8, shake: 0.12, buzz: [30, 55],
  miss: 0.035, missCool: 0.25, aimPull: 16, aimTime: 0.25, wall: 0.9, push: { hit: 1.8, fin: 2.6 }, me: { shake: 0.2, view: 0.06 } };
let meleeReady = 0, meleeLast = -9, meleeCombo = 0, meleeAim = null, meleeClock = 0, meleeQueued = 0; // (s of game time; meleeQueued: when a press was buffered, or 0)
const MELEE_BUFFER = 0.3; // s: a press this long before the next strike can go waits for it
const _mlA = new THREE.Vector3(), _mlB = new THREE.Vector3(), _mlD = new THREE.Vector3();
// Is the straight line between the two chests clear (walls, furniture: what stops a shot)?
function meleeClear(a, b) {
  _mlD.subVectors(b, a); const l = _mlD.length(); if (l < 1e-3) return true;
  _mlD.divideScalar(l);
  return solids.ray(a, _mlD, l, 'shot') >= l - 0.05;
}
const chestOf = (pos, low, out) => out.set(pos.x, pos.y + (low === 2 ? 0.3 : low === 1 ? 0.7 : 1.1), pos.z);
// Whom a strike now goes for: the nearest within MELEE.lunge m and MELEE.cone of the aim (rather nearer the
// crosshair), with nothing between. { who, d, dx, dz (unit, flat), bot } or null.
function meleeTarget() {
  const p = hero.root.position, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  chestOf(p, ctl.crouched ? 1 : 0, _mlA);
  let best = null, bestS = Infinity;
  const consider = (who, pos, low, bot) => {
    const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
    if (d > MELEE.lunge || d < 1e-3 || Math.abs(pos.y - p.y) > 1.4) return;
    const ang = Math.abs(Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz));
    if (ang > MELEE.cone || !meleeClear(_mlA, chestOf(pos, low, _mlB))) return;
    const s = d + ang * 2.5;
    if (s < bestS) { bestS = s; best = { who, d, dx: dx / d, dz: dz / d, bot }; }
  };
  for (const e of enemies) if (!e.dead && !e.ctl.sky && hurtsMate(e)) consider(e, e.root.position, e.ctl.prone ? 2 : e.ctl.crouched ? 1 : 0, true);
  for (const r of remotes.values()) if (r.alive && r.state?.sky !== 1 && r.state?.sky !== 2) consider(r, r.root.position, r.state?.k ?? 0, false);
  return best;
}
// The melee key or button.
function meleeDown() {
  if (!ctl || !hero || ctl.dead || ctl.sky || mode !== 'play' || stunT > 0 || paused) return false;
  const now = meleeClock;
  if (now < meleeReady) { if (meleeReady - now < MELEE_BUFFER && !meleeQueued) meleeQueued = now; return false; }
  const T = meleeTarget();
  const fin = meleeCombo === 1 && now - meleeLast < MELEE.combo;
  const kind = hero.armed ? 'butt' : 'punch';
  const lx = T ? T.dx : -Math.sin(yaw), lz = T ? T.dz : -Math.cos(yaw);
  const dist = T ? Math.min(MELEE.lungeMax, Math.max(0, T.d - 1.05)) : 0.3; // (a small step in, even at nobody)
  const tp = T?.who.root.position, behind = !!T && isBehind(T.who.ctl ? T.who.ctl.facing : T.who.root.rotation.y, tp.x, tp.z, hero.root.position.x, hero.root.position.z); // (decided as it starts)
  if (!ctl.startMelee({ kind, fin, lx, lz, dist, face: Math.atan2(lx, lz), target: T?.who ?? null, behind })) { if (ctl.melee && !meleeQueued) meleeQueued = now; return false; }
  meleeQueued = 0;
  meleeLast = now; meleeCombo = fin ? 0 : 1;
  meleeReady = now + MELEE.cool * (fin ? MELEE.finisherK : 1);
  meleeAim = T ? { who: T.who, t: MELEE_FEEL.aimTime } : null;
  play('swish', { volume: fin ? 0.95 : 0.75, rate: rand(0.95, 1.08) * (fin ? 0.85 : 1), delay: ctl.melee.T.windup * 0.7 });
  play('huff', { volume: fin ? 0.5 : 0.3, rate: rand(1.05, 1.2), wet: 0.05, echo: 0 });
  buzz(12);
  return true;
}
// Each frame: the view drawn onto the one being struck, for a moment.
function updateMelee(dt) {
  meleeClock += dt;
  if (meleeQueued && meleeClock - meleeQueued > 0.7) meleeQueued = 0; // (couldn't go: forgotten)
  if (meleeQueued && meleeClock >= meleeReady && !ctl?.dead) meleeDown();
  if (!meleeAim || !hero) return;
  meleeAim.t -= dt;
  const w = meleeAim.who, pos = w.root?.position;
  if (meleeAim.t <= 0 || !pos || w.dead || w.alive === false) { meleeAim = null; return; }
  const want = Math.atan2(-(pos.x - hero.root.position.x), -(pos.z - hero.root.position.z));
  yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * MELEE_FEEL.aimPull);
}
// The strike reached full stretch (controller onMeleeHit): did it land?
function meleeLand(M) {
  const p = hero.root.position, w = M.target;
  chestOf(p, ctl.crouched ? 1 : 0, _mlA);
  let landed = false;
  if (w && !w.dead && w.alive !== false) {
    const pos = w.root.position, d = Math.hypot(pos.x - p.x, pos.z - p.z);
    const low = w.ctl ? (w.ctl.prone ? 2 : w.ctl.crouched ? 1 : 0) : w.state?.k ?? 0;
    landed = d <= MELEE.reach + 0.35 && Math.abs(pos.y - p.y) < 1.4 && meleeClear(_mlA, chestOf(pos, low, _mlB));
  }
  if (online) online.send({ t: 'melee', kind: M.kind, fin: M.fin, hit: landed && !w.ctl ? w.id : null, vt: Math.round(online.viewTime()) });
  if (landed) return meleeStrikeBody(M, w);
  meleeCombo = 0;
  // Into something: the wall, a crate, the glass ahead (within reach).
  _mlD.set(Math.sin(ctl.facing), 0, Math.cos(ctl.facing));
  const reach = MELEE_FEEL.wall, t = solids.ray(_mlA, _mlD, reach, 'shot');
  for (const g of solids.panesHit) if (g.t <= reach) { solids.breakPane(g.pane, _glassAt.copy(_mlA).addScaledVector(_mlD, g.t), _mlD); }
  kitGlass?.shot(_mlA, _mlD, Math.min(t, reach));
  street?.shot(_mlA, _mlD, Math.min(t, reach));
  if (t < reach) {
    const at = _mlB.copy(_mlA).addScaledVector(_mlD, t), s = gunFx.surfaceAt(at, _mlD);
    const kind = s?.kind ?? 'wall';
    gunFx.impacts.hit(at, s?.normal ?? _mlD.clone().negate(), kind, _mlD, true);
    play(kind === 'metal' ? 'hit_metal' : kind === 'wood' ? 'knockWood' : kind === 'fabric' ? 'hit_fabric' : 'hit_wall', { volume: 0.9, pos: at, camera, wet: 0.15 });
    play(M.kind === 'butt' ? 'buttHit' : 'punchHit', { volume: 0.35, rate: 1.3 });
    killStop = Math.max(killStop, 0.04); camShake(MELEE_FEEL.shake * 0.7); buzz(25);
    return;
  }
  // Nothing: the swing carries on through (the view dips, the next strike later).
  pitch = Math.min(0.9, pitch + MELEE_FEEL.miss); hitDebtP -= MELEE_FEEL.miss;
  meleeReady += MELEE_FEEL.missCool;
}
// It landed on w (a soldier offline, or someone online: there the server says what it did, netMessage 'hit').
function meleeStrikeBody(M, w) {
  const p = hero.root.position, pos = w.root.position;
  const dx = pos.x - p.x, dz = pos.z - p.z, l = Math.hypot(dx, dz) || 1;
  const behind = M.behind;
  let kill = false;
  if (w.ctl && !online) {
    const dmg = meleeDamage(M.kind, M.fin, behind), hpBefore = w.hp;
    w.ctl._shotK = M.fin || behind ? MELEE_FEEL.push.fin : MELEE_FEEL.push.hit; // (a kill throws the body along the swing)
    kill = w.damage(Math.min(dmg, hpBefore + 1), _mlA.clone(), meCb);
    if (kill && w.cb) killed(meCb, w.cb, 'melee');
    const at = chestOf(pos, 0, new THREE.Vector3());
    hitFx.hit(w, { at, dir: at.clone().sub(_mlA).normalize(), head: false, amount: Math.min(dmg, hpBefore), hpBefore, kill, camera });
    hitMark(1, { kill, heavy: true });
    if (!kill) meleeShove(w, dx / l, dz / l, M.fin);
    if (kill) killMoment(behind);
  }
  meleeImpact(M, behind || kill, behind, dx / l, dz / l);
  if (behind) toast('TAKEDOWN', 1400);
}
// The one struck (a soldier): shoved away and staggered (MELEE.knock, MELEE.stagger).
function meleeShove(e, nx, nz, fin) {
  const v = fin ? MELEE.knock.finisher : MELEE.knock.hit;
  e.ctl.blastShove?.(nx * v, nz * v, fin ? 0.4 : 0.25);
  e.staggerT = Math.max(e.staggerT ?? 0, fin ? MELEE.stagger.finisher : MELEE.stagger.hit);
  e.c.hitKick?.(hero.root.position, fin ? 3 : 2);
}
// What the striker feels as it lands: the freeze, the jolt the way of the swing, the smack (a crack for a
// finisher, a kill or a takedown), the buzz.
function meleeImpact(M, crack, back, nx, nz) {
  play(M.kind === 'butt' ? 'buttHit' : 'punchHit', { volume: 1, rate: rand(0.93, 1.05) * (M.fin ? 0.9 : 1) });
  if (crack || M.fin) play('boneCrack', { volume: crack ? 0.9 : 0.5, rate: rand(0.95, 1.05) });
  killStop = Math.max(killStop, back ? MELEE_FEEL.stopBack : M.fin ? MELEE_FEEL.stopFin : MELEE_FEEL.stop);
  const side = M.kind === 'butt' ? 0 : M.fin ? 1 : -1; // (a right hand swings the view left; the hook back right)
  const dy = side * MELEE_FEEL.jolt, dp = MELEE_FEEL.jolt * (M.kind === 'butt' ? 0.8 : 0.35);
  yaw += dy; hitDebtY += dy; pitch = Math.max(-0.6, pitch - dp); hitDebtP += dp;
  fovPunch = Math.max(fovPunch, M.fin || back ? MELEE_FEEL.punchFin : MELEE_FEEL.punch);
  camShake(MELEE_FEEL.shake * (M.fin ? 1.5 : 1));
  buzz(M.fin || back ? MELEE_FEEL.buzz[1] : MELEE_FEEL.buzz[0]);
}
// You were struck (a soldier's strike, or someone's online): its smack, shoved away from `from` and staggered,
// the view knocked.
function meleeHitMe(from, fin, kind = fin ? 'butt' : 'punch') {
  if (!ctl || ctl.dead || !from) return;
  const p = hero.root.position, dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz) || 1, v = fin ? MELEE.knock.finisher : MELEE.knock.hit;
  play(kind === 'butt' ? 'buttHit' : 'punchHit', { volume: 0.9, rate: rand(0.9, 1) });
  ctl.blastShove(dx / l * v, dz / l * v, fin ? 0.4 : 0.25);
  stunT = Math.max(stunT, fin ? MELEE.stagger.finisher : MELEE.stagger.hit);
  hero.hitKick(from, fin ? 3 : 2);
  camShake(MELEE_FEEL.me.shake);
  const k = MELEE_FEEL.me.view * (fin ? 1.5 : 1);
  pitch = Math.max(-0.6, pitch - k); hitDebtP += k;
}
// A soldier's strike reached full stretch: on you, or on another soldier (a team match).
function botMeleeHit(e, M) {
  const w = M.target, p = e.root.position;
  if (!w?.alive || e.dead) return;
  chestOf(p, e.ctl.crouched ? 1 : 0, _mlA);
  const pos = w.pos, low = w.prone ? 2 : w.crouched ? 1 : 0;
  if (Math.hypot(pos.x - p.x, pos.z - p.z) > MELEE.reach + 0.2 || Math.abs(pos.y - p.y) > 1.4 || !meleeClear(_mlA, chestOf(pos, low, _mlB))) return;
  const victim = w.bot ?? (w === meCb || w === enemyView ? null : undefined);
  if (victim === undefined) return;
  const facing = victim ? victim.ctl.facing : ctl.facing;
  const dmg = meleeDamage(M.kind, false, isBehind(facing, pos.x, pos.z, p.x, p.z)) * BOT_MELEE_DMG;
  if (victim) play(M.kind === 'butt' ? 'buttHit' : 'punchHit', { volume: 0.9, pos: _mlB, camera }); // (on you: meleeHitMe's)
  if (!victim) {
    const wasDead = ctl.dead;
    hurt(dmg, { why: 'melee', from: _mlA.clone() });
    if (!wasDead && ctl.dead && e.cb) killed(e.cb, meCb, 'melee');
    else meleeHitMe(p, false, M.kind);
  } else {
    victim.ctl._shotK = MELEE_FEEL.push.hit;
    if (victim.damage(dmg, _mlA.clone(), botCb(e))) killed(botCb(e), botCb(victim), 'melee');
    else { const dx = pos.x - p.x, dz = pos.z - p.z, l = Math.hypot(dx, dz) || 1; meleeShove(victim, dx / l, dz / l, false); }
  }
}
const BOT_MELEE_DMG = 0.7; // (the soldiers' strikes a little weaker than yours: from behind, still a takedown)
// A live grenade near you (GREN_WARN): a marker at the edge of the view towards it, pulsing faster as its fuse
// runs down (one for each, the nearest few). Yours too, once it's left your hand. Not the smoke grenades.
const GREN_WARN = { near: 9, max: 3 };
const nadeWarnEl = document.getElementById('nadeWarn');
const warnEls = [];
function updateNadeWarn() {
  const show = [];
  if (hero && ctl && !ctl.dead && mode === 'play') {
    const p = hero.root.position;
    for (const g of grenades.live) {
      if (g.kind === 'smoke') continue;
      const d = Math.hypot(g.pos.x - p.x, g.pos.y - p.y, g.pos.z - p.z);
      if (d < GREN_WARN.near) show.push([d, g]);
    }
    show.sort((a, b) => a[0] - b[0]);
  }
  for (let i = 0; i < GREN_WARN.max; i++) {
    let el = warnEls[i];
    const it = show[i];
    if (!it) { if (el && !el.hidden) el.hidden = true; continue; }
    if (!el) { el = warnEls[i] = document.createElement('div'); el.className = 'nadeWarn'; el.innerHTML = '<b></b><i></i>'; nadeWarnEl.appendChild(el); }
    el.hidden = false;
    const [d, g] = it, p = hero.root.position;
    // (relative to where the camera looks: 0 = ahead, + = right; ahead is up on the screen)
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), vx = g.pos.x - p.x, vz = g.pos.z - p.z;
    const ang = Math.atan2(vx * -fz + vz * fx, vx * fx + vz * fz);
    const left = Math.max(0, g.fuse), k = 1 - d / GREN_WARN.near;
    el.style.setProperty('--a', `${ang.toFixed(3)}rad`);
    el.style.setProperty('--p', `${Math.max(0.12, Math.min(0.9, left / 4)).toFixed(2)}s`);
    el.style.setProperty('--k', (0.55 + 0.45 * k).toFixed(2));
    el.classList.toggle('close', d < 4);
  }
}
// Dirt thrown over the view's edges by a blast close by (styles.css #blastDirt), running off and fading.
function dirtScreen(k) {
  blastDirtEl.textContent = '';
  for (let i = 0; i < Math.round(8 + 14 * k); i++) {
    const d = document.createElement('i'), a = rand(0, Math.PI * 2), r = rand(36, 52);
    d.style.cssText = `left:${(50 + Math.cos(a) * r * 1.1).toFixed(1)}%;top:${(50 + Math.sin(a) * r).toFixed(1)}%;--s:${(rand(14, 60) * (0.6 + k)).toFixed(0)}px;--r:${rand(0, 360) | 0}deg;animation-delay:${rand(0, 0.1).toFixed(2)}s`;
    blastDirtEl.appendChild(d);
  }
  blastDirtEl.classList.remove('on'); void blastDirtEl.offsetWidth; blastDirtEl.classList.add('on');
}
// A grenade went off at `at`: full damage within 2 m, none past 7 m.
function blast(at, by = null) {
  if (!ctl || ctl.dead || mode !== 'play' || online) return; // (online: the server's 'hit')
  const chest = hero.root.position.clone().setY(hero.root.position.y + (ctl.prone ? 0.3 : ctl.crouched ? 0.7 : 1.1));
  let d = blastDamage(chest.distanceTo(at));
  if (d > 0) d *= coverFrom(at, chest);
  if (d > 0) hurt(d, { why: 'grenade', from: at });
  if (by && ctl.dead) killed(by, meCb, 'grenade'); // (a CPU soldier's grenade)
}

// Take damage (from a point, if known): health bar, red flash, which-way arc, flinch or death,
// why 'bullet': `from` is where the shot came from.
const senseSrc = [];
// Hit by a slime gun: green acid splashed over the edges of the screen, running down in drips and fading
// (styles.css #acidHit), with a sizzle.
function acidScreen() {
  document.getElementById('acidHit')?.remove();
  const el = document.createElement('div');
  el.id = 'acidHit';
  for (let i = 0; i < 12; i++) {
    const d = document.createElement('i');
    const edge = i < 6 ? rand(0, 22) : rand(78, 100); // (down the left and right edges, mostly)
    d.style.cssText = `left:${edge}%;--w:${rand(12, 26) | 0}px;--fall:${rand(25, 60) | 0}vh;animation-delay:${rand(0, 0.35).toFixed(2)}s`;
    el.appendChild(d);
  }
  document.body.appendChild(el);
  play('hit_fabric', { volume: 0.35, rate: 0.6 });
  setTimeout(() => el.remove(), 2200);
}
function hurt(amount, { why = 'grenade', from = null, pierce = false, head = false, server = false } = {}) {
  if (!ctl || ctl.dead) return;
  fightNow();
  // Online, only the server changes your health: a fall or a grenade in your hand is told to it, and its
  // answer comes back here (server: true).
  if (online && !server) { if (why === 'fall' || why === 'hand' || why === 'ice' || why === 'fire' || why === 'trap') online.send({ t: 'self', dmg: amount, why: why === 'fall' ? 'fall' : 'self' }); return; }
  const before = vitals.hp;
  const lost = vitals.damage(amount, { pierce, head });
  if (lost <= 0 && vitals.alive) return;
  hud.damaged(before);
  play('hurt', { volume: Math.min(1, 0.45 + lost / 40), rate: rand(0.94, 1.06), wet: 0, echo: 0 }); // (the hit in your own body)
  let ang = null;
  if (from) {
    _hitV.subVectors(from, hero.root.position).setY(0);
    if (_hitV.lengthSq() > 0.25) {
      // Relative to where the camera looks: 0 = ahead, + = right.
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      ang = Math.atan2(_hitV.x * -fz + _hitV.z * fx, _hitV.x * fx + _hitV.z * fz);
      hud.hitFrom(ang);
      sense.damage(from, lost);
      ctl.threatAt(from); // (shot at: the cover that shields from there, controller COVER_AUTO)
      if (why === 'bullet' || why === 'melee') ctl.hitStagger(lost, from.x, from.z); // (hit hard on the run: a stumble, HIT_STUMBLE)
    }
  }
  if (!vitals.alive) {
    buzz([60, 40, 160]);
    // Fall the way the blast pushes you.
    ctl.die(deathClip(ctl, from, head), from, why === 'grenade' ? 2 : 1);
    deathKnock(hero.root.position, true); // (what's round you knocked as you go down: your game tells the others) // (the fall away from it: controller deathClip)
    resetInput();
    document.getElementById('deathWhy').textContent = WHY[why] || 'You died.';
    if (teamOn()) setTimeout(() => { if (ctl.dead && mode === 'play' && !teamOver) spectate(1); }, 1600); // (a team match: no coming back; watch a teammate)
    else setTimeout(() => { if (ctl.dead && mode === 'play') deathEl.classList.remove('hidden'); }, 1600);
    return;
  }
  buzz(40);
  // Behind a low wall, shot at: ducking right down (player/coverAnim.js duck); else a flinch (upper body), unless
  // the hands are busy.
  if (ctl.coverDuck?.()) return;
  if (!ctl.reloading && !ctl.busy && !ctl.healing) hero.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
  if (from) hero.hitKick(from, amount / 25, head ? 'head' : null); // (the body gives the way the shot pushes it; a head shot snaps the head)
  hitView(amount, ang);
}
// Hit (HIT_VIEW): the view is knocked, up and away from the side the shot came from, more for a bigger hit, and
// comes back (recoilDebt-style, hitDebt); the screen shakes a little; you're also suppressed.
const HIT_VIEW = { pitch: 0.035, yaw: 0.03, per: 15, max: 1.6, shake: 0.18 };
let hitDebtP = 0, hitDebtY = 0;
function hitView(amount, ang) {
  const k = Math.min(HIT_VIEW.max, amount / HIT_VIEW.per);
  const dp = HIT_VIEW.pitch * k * rand(0.7, 1.1), dy = (ang === null ? rand(-1, 1) : -Math.sign(ang) || 1) * HIT_VIEW.yaw * k * rand(0.5, 1);
  pitch = THREE.MathUtils.clamp(pitch - dp, -0.6, 0.9); yaw += dy;
  hitDebtP += dp; hitDebtY += dy;
  camShake(HIT_VIEW.shake * k);
  suppress = Math.min(1, suppress + 0.25 * k);
}
// A round passing close to your head (NEAR_MISS): its crack and whiz from where it went by, and you're
// suppressed: the edges of the view darken and the colour drains (#suppress), fading once it stops.
const NEAR_MISS = { dist: 2.4, min: 2.5, add: 0.28, fade: 0.45, gap: 0.06 };
let suppress = 0, whizAt = 0;
const _nmHead = new THREE.Vector3(), _nmPass = new THREE.Vector3(), _nmV = new THREE.Vector3();
function nearMiss(from, dir, end = 300) {
  if (!hero || !ctl || ctl.dead || mode !== 'play') return;
  _nmHead.copy(hero.root.position); _nmHead.y += ctl.prone ? 0.35 : ctl.crouched ? 1.05 : 1.55;
  const t = _nmV.subVectors(_nmHead, from).dot(dir);
  if (t < NEAR_MISS.min || t > end + 1) return; // (stopped short of you, or from right beside you)
  const d = _nmPass.copy(from).addScaledVector(dir, t).distanceTo(_nmHead);
  if (d > NEAR_MISS.dist) return;
  const k = 1 - d / NEAR_MISS.dist;
  suppress = Math.min(1, suppress + NEAR_MISS.add * (0.5 + k));
  const now = performance.now() / 1000;
  if (now - whizAt < NEAR_MISS.gap) return;
  whizAt = now;
  play('whiz', { volume: 0.45 + 0.55 * k, rate: rand(0.9, 1.12), pos: _nmPass, camera, wet: 0.15, echo: 0.1 });
  if (k > 0.5) buzz(10);
}
const suppressEl = document.getElementById('suppress');
let suppressShown = -1;
function updateSuppress(dt) {
  suppress = Math.max(0, suppress - NEAR_MISS.fade * dt * (suppress > 0.6 ? 0.7 : 1));
  // the knock from a hit comes back
  if (hitDebtP || hitDebtY) {
    const e = 1 - Math.exp(-6 * dt);
    pitch += hitDebtP * e; yaw -= hitDebtY * e;
    hitDebtP -= hitDebtP * e; hitDebtY -= hitDebtY * e;
    if (Math.abs(hitDebtP) < 1e-4 && Math.abs(hitDebtY) < 1e-4) hitDebtP = hitDebtY = 0;
  }
  const v = Math.round((ctl?.dead || mode !== 'play' ? 0 : suppress) * 50) / 50;
  if (v === suppressShown) return;
  suppressShown = v;
  suppressEl.style.opacity = String(Math.min(1, v * 1.2));
  suppressEl.classList.toggle('hidden', v <= 0);
}

// The CPU soldier fired from `from` along dir (straight at you): rolled for a hit, less likely the further
// away you are, moving, crouched or lying down; a miss goes a little wide. Walls and trees stop it either way.
const enemies = []; // those in the game (1 to 3, Settings)
const enemyPool = []; // made so far (one taken out of the game is kept for later), every body
const enemyPools = new Map(); // body -> its soldiers made so far
let makeEnemy = null;
// n soldiers, each wearing a body at random (ai/teams.js botLineup: never all the same while there's a choice),
// from those loaded (the others load in the background: bodyLoaded).
function pickBots(n) {
  const ready = BODIES.filter((b) => bodyFor?.(b) === b), used = new Map();
  return botLineup(n, ready.length ? ready : [BODY]).map((b) => {
    const pool = enemyPools.get(b) ?? enemyPools.set(b, []).get(b), k = used.get(b) ?? 0;
    used.set(b, k + 1);
    if (!pool[k]) { pool[k] = makeEnemy(ENEMY_HOMES[0], b); pool[k].body = b; enemyPool.push(pool[k]); }
    return pool[k];
  });
}
// Another body loaded: the CPU soldiers are picked again with it, unless a match is on (the next one has it).
function bodyLoaded() {
  if (!makeEnemy || online || (mode === 'play' && enemies.some((e) => !e.dead))) return;
  if (mode !== 'play') setupBots();
}
// Where each starts (and comes back): across the room ahead of where you start, facing you.
const ENEMY_HOMES = [
  { x: 0, z: -5 * ROOM_K, facing: 0, name: 'straight ahead' }, // (in front of the sofa along the back wall)
  { x: -5.5 * ROOM_K, z: -4 * ROOM_K, facing: Math.atan2(8, 10), name: 'the left' }, // (in front of the sofas' corner)
  { x: 8 * ROOM_K, z: -6 * ROOM_K, facing: Math.atan2(-8, 10), name: 'the right' },
];
function setEnemyCount(n) {
  if (teamOn()) return setupBots();
  n = online ? 0 : Math.max(0, Math.min(ENEMY_HOMES.length, n | 0)); // (0: None, free roam; online: no CPU soldiers yet)
  if (!makeEnemy) return;
  for (const e of enemies) scene.remove(e.root);
  enemies.length = 0;
  pickBots(n).forEach((e, i) => {
    e.team = null; e.noRespawn = false; e.leader = null; e.lod = 0; e.bands?.set(null);
    if (e.tag) e.tag.visible = false;
    e.o.home = ENEMY_HOMES[i];
    e.o.nav = nav;
    e.spawn();
    enemies.push(e);
    scene.add(e.root);
  });
  warmSoon();
}
// Where the soldiers can walk (ai/navgrid.js): worked out once the map is in place, a little each frame
// (NAV_BUDGET ms) so nothing stalls; until it's ready they run straight at you, as before.
let nav = null, navBuild = null, navSeeds = null;
const NAV_BUDGET = { play: 2, menu: 6 }; // (more while you're not playing yet)
// The baked shade at the foot of walls and props, and the props' contact shadows (fx/bakedAO.js): once, when the map's in.
// (everything at the top of the scene but the guns and the effects' pools, and nothing with a body in it)
const BAKE_SKIP = /^(tommy|pistol|smg|toaster|sniper|scope|shotgun|sticky|smoke|injector|ao composite|footprints|town_break_chunks|contact shadow)/;
let baked = false;
function bakeWorld() {
  if (baked) return; baked = true;
  const ground = (x, z, y) => solids.ground(x, z, y);
  for (const c of [...scene.children]) {
    if (BAKE_SKIP.test(c.name) || c.isLight) continue;
    let body = false; c.traverse((o) => { if (o.isSkinnedMesh) body = true; });
    if (!body) bakeAO(c, { blobs: c.name === 'cover_props' ? c : null, ground });
  }
}
function startNav() {
  loadMarks.world = performance.now() / 1000;
  if (LIVE.casters !== 'all') applyCasters(); // (the Performance profile: only characters cast shadows)
  bakeWorld();
  warmSoon(); // (the baked shade changes the scenery's shaders: made again now, while loading, not on the first frames of play)
  checkMap();
  syncForest(); // (online: trees felled before the map was in)
  if (solids.box.isEmpty()) { loadMarks.nav = loadMarks.world; return; } // (an empty field: nothing to walk round)
  const b = solids.box, cell = 0.5, x0 = Math.floor(b.min.x) - 1, z0 = Math.floor(b.min.z) - 1;
  nav = new NavGrid({ x0, z0, nx: Math.ceil((b.max.x - x0 + 1) / cell), nz: Math.ceil((b.max.z - z0 + 1) / cell), cell });
  // (Spread from where you and the soldiers start: everywhere a soldier can walk to from there.)
  const seeds = [SPAWN, ...ENEMY_HOMES].map(({ x, z }) => [x, z, solids.groundAt(x, z, 50)]);
  for (const e of enemyPool) e.o.nav = nav;
  navSeeds = seeds; // (for the tests: __game.navSeeds)
  // Off the main thread (ai/navWorker.js); the old way, a little each frame, if the worker can't be made or fails.
  const slow = () => { if (!nav.ready && !navBuild) navBuild = nav.build(solidsSampler(solids), { seeds, chunk: 10 }); };
  try {
    const live = liveIds(solids), n = live.length, pos = new Float32Array(n * 9), see = new Uint8Array(n), furn = new Uint8Array(n);
    for (let k = 0; k < n; k++) { const id = live[k]; for (let j = 0; j < 9; j++) pos[k * 9 + j] = solids.pos[id * 9 + j]; see[k] = solids.see[id] >= 2 ? 2 : solids.see[id]; furn[k] = solids.furn[id]; }
    const w = new Worker(new URL('./ai/navWorker.js', import.meta.url), { type: 'module' }), mine = nav;
    w.onmessage = ({ data }) => {
      w.terminate();
      if (nav !== mine) return; // (a newer map since)
      if (!data.ok) { console.warn('nav worker', data.error); slow(); return; }
      mine.h.set(data.h); mine.state.set(data.state); mine.near.set(data.near); mine.region.set(data.region);
      mine.ready = true; loadMarks.nav = performance.now() / 1000; loadMarks.navWorkerMs = Math.round(data.ms);
    };
    w.onerror = (e) => { e.preventDefault?.(); w.terminate(); console.warn('nav worker', e.message); slow(); };
    w.postMessage({ pos, see, furn, grid: { x0, z0, nx: nav.nx, nz: nav.nz, cell }, seeds }, [pos.buffer, see.buffer, furn.buffer]);
  } catch (e) { console.warn('nav worker', e); slow(); }
  warmSoon();
}
// Everything that only shows during a match (the plane, the soldiers hidden in it, a gun dropped for one, the
// room's ceiling, the sky effects) drawn once while loading, so its shaders and textures are ready: otherwise
// each is compiled the first time it comes into view, a stall of up to a second (the jump, a soldier's landing).
// The shaders are compiled first without freezing the page (compileAsync), then it's drawn once (the textures and
// meshes sent to the GPU), everything shown only for those moments.
let warmT = 0, warming = false;
const _warmSize = new THREE.Vector2();
function warmSoon() { clearTimeout(warmT); warmT = setTimeout(warmUp, 300); } // (several things loading close together: warmed once)
function showAll() {
  const shown = [], culled = [], extra = [];
  occlusion?.showAll(); // (what was hidden behind something drawn too: world/occlusion.js, culling again next frame)
  const gunM = enemies[0]?.o.gunModel;
  if (gunM) { const g = gunM.clone(); g.position.copy(hero.root.position); scene.add(g); extra.push(g); }
  scene.traverse((o) => {
    if (!o.visible && o !== collideMesh) { o.visible = true; shown.push(o); } // (not the collision boxes: never drawn)
    if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
  });
  return Object.assign(() => {
    for (const o of shown) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    for (const g of extra) scene.remove(g);
  }, { extra });
}
// Then everything is drawn once into one pixel only (the scissor: the same shaders and uploads as a full frame,
// without filling the screen), a part of the scene at a time with a breath between (breathe.js), so neither the
// character screen nor Deploy is held up by drawing it all at once. The lights stay on throughout (a shader is
// made for the lights it's drawn with), and the post-processing passes are made once too, over an empty scene.
let composerWarm = false;
const holdsLight = (o) => { let l = false; o.traverse((c) => { if (c.isLight) l = true; }); return l; };
function drawOnly(parts) {
  const hidden = [];
  for (const c of scene.children) if (!parts.includes(c) && c.visible && !holdsLight(c)) { c.visible = false; hidden.push(c); }
  // (into the composer's picture, if that's where the game draws: a render target keeps its own scissor)
  const sc = renderer.getScissorTest(), rt = drawTarget(), was = renderer.getRenderTarget();
  const rtSc = rt && [rt.scissorTest, rt.scissor.clone()];
  if (rt) { rt.scissorTest = true; rt.scissor.set(0, 0, 1, 1); }
  renderer.setRenderTarget(rt);
  renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
  try { renderer.render(scene, camera); } finally { if (rt) { rt.scissorTest = rtSc[0]; rt.scissor.copy(rtSc[1]); } renderer.setRenderTarget(was); renderer.setScissorTest(sc); const sz = renderer.getSize(_warmSize); renderer.setScissor(0, 0, sz.x, sz.y); for (const c of hidden) c.visible = true; }
}
async function warmUp() {
  if (!hero || warming) return warmSoon();
  warming = true;
  try {
    let back = showAll(), compiled;
    try { compiled = onTarget(() => renderer.compileAsync(scene, camera)); } finally { back(); }
    await compiled;
    for (const part of scene.children.slice()) {
      if (holdsLight(part)) continue;
      await breathe();
      if (!part.parent || !hero) continue;
      back = showAll();
      try { drawOnly([part, ...back.extra]); } finally { back(); }
    }
    if (composer && !composerWarm) {
      await breathe();
      composerWarm = true;
      const hidden = [];
      for (const c of scene.children) if (c.visible && !holdsLight(c)) { c.visible = false; hidden.push(c); }
      try { composer.render(); } finally { for (const c of hidden) c.visible = true; }
    }
  } catch (e) { console.warn('warm up', e); }
  warming = false;
}
function stepNav() {
  const t0 = performance.now();
  const ms = mode === 'play' ? NAV_BUDGET.play : NAV_BUDGET.menu;
  while (performance.now() - t0 < ms) if (navBuild.next().done) { navBuild = null; loadMarks.nav = performance.now() / 1000; break; }
}
const _eDir = new THREE.Vector3(), _eHit = new THREE.Vector3(), _eSide = new THREE.Vector3();
function enemyShot(e, from, dir) {
  if (e.gun === 'toaster') { enemyToast(e, from, dir); return; }
  if (teamOn() && e.target?.bot) { botShot(e, from, dir); return; }
  forestLife?.noise(from, 28); // (the birds up out of the trees near it)
  if (!isMate(e)) { sense.gunfire(from, 'e' + enemies.indexOf(e)); ctl.threatAt(from); } // (shot at, hit or not)
  const wasDead = ctl.dead;
  const me = hero.root.position, dist = from.distanceTo(me);
  const moving = Math.hypot(ctl.input.moveX, ctl.input.moveY) > 0.15;
  const chance = THREE.MathUtils.clamp(0.62 - dist * 0.011, 0.1, 0.6) * (moving ? 0.7 : 1) * (ctl.prone ? 0.55 : ctl.crouched ? 0.8 : 1) * (ctl.rollLow ? 0.3 : 1); // (mid-roll: down low, moving fast)
  const hit = !ctl.dead && mode === 'play' && Math.random() < chance;
  _eDir.copy(dir);
  if (!hit) { // wide: off to one side and up or down
    _eSide.crossVectors(_eDir, UP_V).normalize();
    _eDir.addScaledVector(_eSide, rand(0.025, 0.07) * Math.sign(Math.random() - 0.5)).addScaledVector(UP_V, rand(-0.03, 0.04)).normalize();
  }
  let t = solids.ray(from, _eDir, 300, 'shot');
  const rayId = solids.lastId, rayT = t;
  const furnT = t < 300 && solids.furn[solids.lastId] && solids.see[solids.lastId] === 0 ? t : -1;
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(_eDir, g.t), _eDir);
  kitGlass?.shot(from, _eDir, t); // (and the kit buildings' windows it went through)
  indoor?.shot(from, _eDir, t); // (and what's loose in their rooms)
  street?.shot(from, _eDir, t); // (and what of the street it hit)
  if (_eDir.y < -1e-3) t = Math.min(t, -from.y / _eDir.y);
  let at = t < 300 ? _eHit.copy(from).addScaledVector(_eDir, t) : null;
  if (at && !hit && t === furnT) shotBreak(at, _eDir, 1); // (a miss into the furniture)
  if (at && !hit && t === rayT && !online && mode === 'play') forestBreak?.shot(rayId, at, from, rand(9, 13)); // (or into a tree)
  const onMe = hit && t > dist - 0.7;
  if (!onMe && !isMate(e)) nearMiss(from, _eDir, t);
  if (onMe) {
    hurt(rand(9, 13), { why: 'bullet', from: from.clone(), head: Math.random() < 0.08 });
    if (!wasDead && ctl.dead && e.cb) killed(e.cb, meCb, 'tommy');
    // (No dust where it hit you: the screen's hit marks say it; the point on your chest, on the side it came from.)
    at = _eHit.copy(hero.root.position).add(_eSide.set(rand(-0.12, 0.12), rand(1.1, 1.4), rand(-0.12, 0.12))).addScaledVector(_eDir, -0.2);
  }
  gunFx.shot(e.c.rifle, e.c.muzzle, _eDir, at, camera, { casing: nearCam(from), smoke: false, body: onMe ? 'me' : false });
  play('gun', { volume: 0.8, rate: rand(0.97, 1.03), pos: from, camera, wet: 0.4, echo: 0.55 });
}

// A CPU soldier's Toastanator (BOT_TOAST of them carry one, or take one from a box): its slices really fly like
// yours, so it aims ahead of whoever it's after (a little short of all the way: BOT_TOAST.lead), less surely
// further off; it heats and jams like yours (protocol.js TOAST) and holds its fire through the jam.
const BOT_TOAST = { share: 0.25, lead: 0.7 };
const _btAt = new THREE.Vector3(), _btV = new THREE.Vector3();
function enemyToast(e, from, dir) {
  const st = (e.toastSt ??= {}), now = toastNow(), stage = toastFire(st, now);
  if (stage < 0) { e.holdFire = Math.max(e.holdFire ?? 0, st.jam - now); return; }
  if (st.jam > now) { e.holdFire = st.jam - now; play('toastJam', { volume: 0.6, pos: from, camera, wet: 0.2, echo: 0.2 }); }
  const foe = teamOn() && e.target?.bot ? e.target.bot : null;
  if (!foe && !isMate(e)) { sense.gunfire(from, 'e' + enemies.indexOf(e)); ctl.threatAt(from); }
  // Where it aims: at their chest, ahead of where they're going.
  if (foe) { foe.chest(_btAt); _btV.set(foe.ctl.vel.x, 0, foe.ctl.vel.z); } else { _btAt.copy(hero.root.position); _btAt.y += ctl.prone ? 0.3 : ctl.crouched ? 0.8 : 1.25; _btV.set(ctl.vel.x, 0, ctl.vel.z); }
  const top = e.c.rifle.getObjectByName('topSlot'), at = top ? top.getWorldPosition(_eHit) : from;
  const dist = at.distanceTo(_btAt);
  _btAt.addScaledVector(_btV, BOT_TOAST.lead * dist / TOAST_FLY.speed);
  _eDir.copy(_btAt).sub(at).normalize();
  if (dir.dot(_eDir) < 0.9) _eDir.copy(dir); // (not facing them: where its gun points)
  const sure = THREE.MathUtils.clamp(0.75 - dist * 0.012, 0.2, 0.7) * (royaleOn() ? ROYALE.aim : 1);
  if (Math.random() > sure) { // (wide)
    _eSide.crossVectors(_eDir, UP_V).normalize();
    _eDir.addScaledVector(_eSide, rand(0.02, 0.06) * Math.sign(Math.random() - 0.5)).addScaledVector(UP_V, rand(-0.03, 0.04)).normalize();
  }
  gunFx.toast.fire({ from: at.clone(), dir: _eDir.clone(), stage, vis: from.clone(), shooter: e, rifle: e.c.rifle, onBody: (s, h) => botToastHit(e, s, h) });
  play('toaster', { volume: 0.7, rate: rand(0.96, 1.04), pos: from, camera, wet: 0.3, echo: 0.4 });
}
// A CPU soldier's slice reached someone: you, or (in a team match or a battle royale) another soldier.
function botToastHit(e, s, h) {
  if (mode !== 'play' || teamOver) return;
  const amount = toastDamage(s.stage) * (h.head ? HEAD_MULT : 1) + (s.stage === 2 ? TOAST.burn : 0), from = _toastFrom.set(...s.from).clone();
  if (h.who?.hero) {
    const was = ctl.dead;
    hurt(amount, { why: 'bullet', from, head: !!h.head });
    if (!was && ctl.dead && e.cb) killed(e.cb, meCb, 'toaster');
    return;
  }
  const w = h.who;
  if (w?.ctl && !w.dead && w.damage(amount, from, botCb(e), h.head ? 'head' : h.at) && w.cb) killed(botCb(e), w.cb, 'toaster', { head: !!h.head });
}

// ---- the team match (Settings > Mode: Team 3v3 / 5v5; ai/teams.js) ---------------------------------------------
// You and your CPU teammates (Blue) against the CPU enemies (Red), offline, in rounds (ROUNDS: up to 10; the team
// with more round wins takes the match). Nobody comes back within a round: the team with someone still standing
// when the other has nobody left wins it (at the time limit: more standing, then more health).
// Battle royale (Settings > Mode: Battle Royale) runs on the same machinery: everyone on a side of their own
// (you 'blue', each CPU soldier its own), all in by plane, the safe zone closing in; the last one standing wins.
const royaleOn = () => !online && settings.mode === 'royale';
const roundsOn = () => !online && !!TEAM_SIZES[settings.mode];
const teamOn = () => roundsOn() || royaleOn();
let teamOver = false, spec = null, specI = 0;
// The rounds: n (this one, from 1), the score, the s left in this round; between rounds (roundBreak) nobody fights.
const round = { n: 0, score: { blue: 0, red: 0 }, t: ROUNDS.time };
let roundBreak = false;
// The battle royale: the zone's circles (ai/teams.js zoneCircles), s since the match started, the zone now, where
// you finished, the health owed to the zone (taken a whole point at a time).
const royale = { circles: null, t: 0, zone: null, place: 0, owe: new Map(), landT: 1e9 };
const ZONE_CB = { name: 'The zone', team: 'zone', pos: new THREE.Vector3(), alive: false, out: true };
const teamKills = new Map(); // combatant -> kills
// You, as the soldiers see you and as the match counts you.
const meCb = {
  team: 'blue', me: true,
  get name() { return settings.name || 'You'; }, // (your name from Settings; the results add "(you)")
  get pos() { return hero.root.position; },
  get alive() { return !!ctl && !ctl.dead && !ctl.sky; }, // (to be gone for: not in the air)
  get out() { return !ctl || ctl.dead; }, // (out of the match)
  get crouched() { return ctl.crouched; }, get prone() { return ctl.prone; },
  get moving() { return Math.hypot(ctl.input.moveX, ctl.input.moveY) > 0.15; },
  get hp() { return vitals.hp; }, armed: true,
};
// Your teammates keep loosely near you (ai/enemy.js leader): back towards you past `far` m, until `near`.
const meCbIf = (team) => (teamOn() ? (team === 'blue' ? meCb : null) : null); // (you, if you're on that side)
const BOT_FUSE = 2.4; // s: a CPU soldier's grenade (it pulls the pin as it winds up)
const leaderView = { get pos() { return hero.root.position; }, get alive() { return !!ctl && !ctl.dead && !ctl.sky; }, far: TEAM.follow[0], near: TEAM.follow[1] };
const NOBODY = { alive: false, pos: new THREE.Vector3() };
const isMate = (e) => teamOn() && e.team === 'blue';
const hurtsMate = (e) => !isMate(e) || settings.friendlyFire === true; // (friendly fire off: your shots pass your teammates)
function botCb(e) {
  return (e.cb ??= {
    bot: e,
    get team() { return e.team; }, get name() { return e.name; },
    get pos() { return e.root.position; },
    get alive() { return !e.dead && !e.ctl.sky; },
    get out() { return e.dead; },
    get crouched() { return e.ctl.crouched; }, get prone() { return e.ctl.prone; },
    get moving() { return Math.hypot(e.ctl.input.moveX, e.ctl.input.moveY) > 0.15; },
    get hp() { return e.hp; }, get armed() { return e.armed; },
  });
}
let heroBands = null, heroBandsOf = null;
function heroBandsSet(team) {
  if (!hero) return;
  if (heroBandsOf !== hero) { heroBands = armbands(hero); heroBandsOf = hero; }
  heroBands.set(team);
}
// The soldiers for the mode: Solo (Settings: Enemy soldiers) or the two teams, each with its armbands, call sign
// and (your teammates) a name tag over the head.
function setupBots() {
  if (!makeEnemy) return;
  if (!teamOn()) {
    heroBandsSet(null);
    setEnemyCount(settings.bots);
    return;
  }
  for (const e of enemies) scene.remove(e.root);
  enemies.length = 0;
  if (royaleOn()) { setupRoyale(); return; }
  const [nb, nr] = TEAM_SIZES[settings.mode];
  const picked = pickBots(nb + nr);
  for (let i = 0; i < nb + nr; i++) {
    const e = picked[i];
    const team = i < nb ? 'blue' : 'red';
    e.o.nav = nav;
    e.team = team; e.name = NAMES[team][team === 'blue' ? i : i - nb];
    e.noRespawn = true; e.leader = team === 'blue' ? leaderView : null;
    (e.bands ??= armbands(e.c)).set(team);
    if (team === 'blue' && e.tagName !== e.name) {
      if (e.tag) e.root.remove(e.tag);
      e.tag = teamTag(e.name, TEAMS.blue.css); e.tagName = e.name; e.root.add(e.tag);
    }
    if (e.tag) e.tag.visible = team === 'blue';
    botCb(e);
    enemies.push(e);
    scene.add(e.root);
  }
  teamHomes();
  for (const e of enemies) { e.spawn(); e.target = null; e.pickT = 0; }
  heroBandsSet('blue');
  warmSoon();
}
// The battle royale's 19 CPU soldiers: each on a side of its own (no armbands, no name tags), spread round the room.
function setupRoyale() {
  const picked = pickBots(ROYALE.players - 1);
  picked.forEach((e, i) => {
    e.o.nav = nav;
    e.team = 'br' + i; e.name = ROYALE_NAMES[i % ROYALE_NAMES.length];
    e.noRespawn = true; e.leader = null;
    e.bands?.set(null);
    if (e.tag) e.tag.visible = false;
    const [x, z] = freeSpot(() => roomSpot(0.8), 0.8);
    e.o.home = { x, z, facing: Math.atan2(-x, -z), name: 'the plane' };
    botCb(e);
    enemies.push(e);
    scene.add(e.root);
  });
  for (const e of enemies) { e.spawn(); e.target = null; e.pickT = 0; }
  heroBandsSet(null);
  warmSoon();
}
// Each side's start (Settings: Team start, Own side): Blue round where you start, Red round the far soldiers'
// home, a few metres apart, facing the other side.
function teamHomes() {
  const base = { blue: SPAWN, red: ENEMY_HOMES[0] }, n = { blue: 0, red: 0 };
  for (const e of enemies) {
    const b = base[e.team], o = base[e.team === 'blue' ? 'red' : 'blue'], i = n[e.team]++;
    const [x, z] = freeSpot(() => { const a = i * 1.9 + rand(-0.3, 0.3), r = 2.5 + i * 0.9 + rand(0, 1); return [b.x + Math.sin(a) * r, b.z + Math.cos(a) * r]; }, 0.8);
    e.o.home = { x, z, facing: Math.atan2(o.x - x, o.z - z), name: `the ${TEAMS[e.team].name} side` };
  }
}
// A new team match (round 1 of ROUNDS.max), or a new battle royale.
function newTeamMatch() {
  endTeamScreens();
  teamOver = false;
  roundBreak = false;
  teamKills.clear();
  feedEl.replaceChildren();
  round.n = 0; round.score.blue = round.score.red = 0;
  if (royaleOn()) { startRoyale(); return; }
  startRound();
}
// Back in for the next round: you whole again (out of the last one or not), everyone back at the start.
function backIn() {
  spec = null; specEl.classList.add('hidden');
  deathEl.classList.add('hidden');
  if (ctl.dead) ctl.revive();
  vitals.reset();
  hud.reset();
  hudPro.reset();
  if (ctl.sky) endDrop(true);
}
// A round: everyone whole, back at the start, the plane (or each side at its start).
function startRound() {
  roundBanner(null);
  roundBreak = false;
  round.n++;
  round.t = ROUNDS.time;
  backIn();
  feedEl.replaceChildren();
  lootBoxes?.clearFallen(); // (the last round's fallen: their boxes go)
  placeAt([SPAWN.x, SPAWN.z]);
  sense.reset();
  setupBots();
  if (settings.teamStart !== 'sides' && skyDropOn()) startDrop();
  else {
    const r = ENEMY_HOMES[0];
    hero.root.rotation.y = ctl.facing = Math.atan2(r.x - SPAWN.x, r.z - SPAWN.z);
    yaw = ctl.facing + Math.PI;
  }
  const [nb, nr] = TEAM_SIZES[settings.mode];
  if (round.n === 1) toast(`Team ${nb + 1}v${nr}, up to ${ROUNDS.max} rounds: you and ${nb} teammates (Blue) against ${nr} (Red). A round goes to the last team standing; the team with more round wins takes the match.`, 6000);
  else toast(`Round ${round.n} of ${ROUNDS.max} · Blue ${round.score.blue} – ${round.score.red} Red`, 2600);
}
// The round is over: its winner on screen for a moment, then the next round (or the match's result).
function endRound(winner) {
  roundBreak = true;
  if (winner === 'blue') slowMo = KILL_MOMENT.slow; // (the round won: its last kill in slow motion)
  if (winner === 'blue' || winner === 'red') round.score[winner]++;
  if (winner === 'blue') earnStars(STARS.round);
  const res = matchResult(round.score, round.n);
  roundBanner(`ROUND ${round.n} · ${winner === 'none' ? 'DRAW' : winner === 'blue' ? 'BLUE WINS' : 'RED WINS'}`, `Blue ${round.score.blue} – ${round.score.red} Red`, winner);
  const n = round.n;
  setTimeout(() => {
    if (!roundBreak || teamOver || mode !== 'play' || round.n !== n || !roundsOn()) return;
    if (res) { roundBanner(null); endTeamMatch(res, [meCb, ...enemies.map((e) => e.cb)]); } else startRound();
  }, ROUNDS.gap * 1000);
}
// The round's result across the screen (null: gone).
const roundEl = document.createElement('div');
roundEl.id = 'roundBanner';
document.body.appendChild(roundEl);
function roundBanner(title, sub = '', winner = '') {
  if (!title) { roundEl.classList.remove('show'); return; }
  roundEl.className = winner === 'blue' ? 'blue' : winner === 'red' ? 'red' : '';
  roundEl.innerHTML = '<b></b><span></span>';
  roundEl.firstChild.textContent = title; roundEl.lastChild.textContent = sub;
  void roundEl.offsetWidth; roundEl.classList.add('show');
}

// ---- the battle royale --------------------------------------------------------------------------------------------
const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x3aa8ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
zoneMesh.visible = false; zoneMesh.renderOrder = 4; zoneMesh.frustumCulled = false;
scene.add(zoneMesh);
function startRoyale() {
  backIn();
  roundBreak = false;
  royale.t = 0; royale.place = 0; royale.owe.clear(); royale.landT = 1e9;
  royale.circles = zoneCircles(ROOM_HZ, Math.random, (x, z) => roomFree(x, z + ROOM_MID, 1)).map((c) => ({ ...c, z: c.z + ROOM_MID })); // (round the room's middle)
  royale.zone = zoneAt(0, royale.circles);
  placeAt([SPAWN.x, SPAWN.z]);
  sense.reset();
  setupBots();
  startDrop(); // (everyone in by plane, always)
  toast(`Battle Royale: ${ROYALE.players} players, everyone for themselves. Stay inside the blue zone as it closes in; the last one standing wins.`, 6500);
}
// The zone each frame: its wall, the health it takes from whoever is outside, and the warning when that's you.
function updateZone(dt, all) {
  royale.t += dt;
  if (royale.landT > 1e8 && !enemies.some((e) => e.ctl.sky)) royale.landT = royale.t; // (everyone down)
  const z = royale.zone = zoneAt(royale.t, royale.circles);
  zoneMesh.visible = true;
  zoneMesh.position.set(z.x, ROOM_TOP / 2, z.z);
  zoneMesh.scale.set(z.r, ROOM_TOP + 2, z.r);
  const outside = (p) => Math.hypot(p.x - z.x, p.z - z.z) > z.r;
  for (const c of all) {
    if (!c.alive || !outside(c.pos)) continue;
    const owe = (royale.owe.get(c) ?? 0) + z.dps * dt, take = Math.floor(owe);
    royale.owe.set(c, owe - take);
    if (take <= 0) continue;
    if (c === meCb) hurt(take, { why: 'zone', pierce: true });
    else if (c.bot && c.bot.damage(take, null, null)) killed(ZONE_CB, c, 'zone');
  }
  document.body.classList.toggle('outzone', meCb.alive && outside(meCb.pos));
}
// You're out, or the last one standing: where you finished, and the table.
function endRoyale(all) {
  teamOver = true;
  tel.matchEnd({ mode: 'royale' });
  document.body.classList.remove('outzone');
  const won = royale.place === 1;
  if (won) { earnStars(STARS.match); hero.pose('cheer'); slowMo = KILL_MOMENT.slow; }
  const rows = all.map((c) => ({ name: c.name, kills: teamKills.get(c) ?? 0, me: !!c.me, out: c.out })).sort((a, b) => b.kills - a.kills || (a.out ? 1 : 0) - (b.out ? 1 : 0));
  const title = won ? 'Winner! Last one standing' : `You finished #${royale.place} of ${ROYALE.players}`;
  const note = `${teamKills.get(meCb) ?? 0} kills`;
  setTimeout(() => {
    if (!teamOver || mode !== 'play') return;
    resetInput();
    document.exitPointerLock?.();
    showResults({ highlight: replay.has ? (done) => watchHighlight(done) : null, title, note, rows, portrait: portraitUrl, reward: rewardCard(won), onHome: () => { document.getElementById('results')?.remove(); setMode('viewer'); }, again: () => { newTeamMatch(); if (!isTouch) canvas.requestPointerLock?.()?.catch?.(() => {}); } });
  }, won ? 1800 : 2200);
}
// The mode changed in Settings while playing.
function newTeamOrSolo() {
  if (teamOn()) { newTeamMatch(); return; }
  endTeamScreens();
  teamOver = false;
  if (ctl.dead) respawn();
}
const teamHudEl = document.getElementById('teamHud'), feedEl = document.getElementById('killFeed'), specEl = document.getElementById('specBar');
const teamOut = { blue: teamHudEl.querySelector('[data-t="blue"]'), red: teamHudEl.querySelector('[data-t="red"]') };
function endTeamScreens() {
  teamHudEl.classList.add('hidden');
  roundBanner(null);
  zoneMesh.visible = false;
  document.body.classList.remove('outzone');
  specEl.classList.add('hidden');
  spec = null;
  document.getElementById('results')?.remove();
}
// A kill, for the feed and the table (a teammate killed doesn't count).
// In a match on your own, only the kills you're in show (you as YOU, gold; the others red).
// Each way of killing its own mark in the feed (simple silhouettes, drawn for this game), then a head-shot mark and,
// for a long shot, how far it was. Your kills close together are called out: DOUBLE, TRIPLE, MULTI (FEED.streak s
// apart at most), on the row and under ELIMINATED. Rows slide in (styles.css #killFeed), the newest on top.
const FEED = { rows: 5, show: 5, streak: 4.5, far: 30 }; // rows kept; s on screen; s between kills of a streak; m: a long shot
const FEED_ICON = {
  tommy: '<svg viewBox="0 0 26 11"><path d="M0 3h17l2-2h5v3h2v3h-7l-2 4h-4l1-4H5L3 8H0z"/></svg>',
  smg: '<svg viewBox="0 0 24 11"><path d="M0 3h15l1-2h5v3h3v2h-7l-1 2h-2v3h-3V8H5L3 6H0z"/></svg>',
  toaster: '<svg viewBox="0 0 20 13"><path d="M2 2h15l2 2v5H11l-1 4H6l1-4H2l-2-2V4zM9 0h2v2H9z"/></svg>',
  pistol: '<svg viewBox="0 0 16 11"><path d="M0 1h15v4H8l-1 1 1 5H4L3 6H0z"/></svg>',
  sniper: '<svg viewBox="0 0 34 11"><path d="M0 4h8l2-1h3V1h7v2h4v1h10v2H23l-2 1h-5l-2 4h-3l1-4H6L4 8H0z"/></svg>',
  shotgun: '<svg viewBox="0 0 30 11"><path d="M0 4h7l2-1h21v2H18v2h7v1h-9l-3 3H9l2-3H6L4 8H0z"/></svg>',
  slime: '<svg viewBox="0 0 24 11"><path d="M0 4h4V2h9v2h6l3-2h2v6h-2l-3-2h-6v3h-3l-1 2H6V8H4V6H0z"/></svg>',
  grenade: '<svg viewBox="0 0 12 13"><path d="M5 0h3v2h1l2 2-1 1a5 5 0 1 1-8 2 5 5 0 0 1 4-4V2h-1z"/></svg>',
  melee: '<svg viewBox="0 0 13 12"><path d="M2 3a2 2 0 0 1 4-1 2 2 0 0 1 4 0 2 2 0 0 1 3 2v3a5 5 0 0 1-5 5H5a4 4 0 0 1-4-4V5a1 1 0 0 1 1-2z"/></svg>',
  zone: '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/></svg>',
};
const FEED_HEAD = '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 0v4M6 8v4M0 6h4M8 6h4" stroke="currentColor" stroke-width="1.6"/></svg>';
const STREAK = ['', '', 'DOUBLE KILL', 'TRIPLE KILL'];
let streakN = 0, streakAt = -1e9;
// The highlight replay (fx/replay.js): every soldier's last seconds kept; your best kill cut out and kept, to watch
// from the results (Watch highlight).
const replay = new Replay(() => (hero ? [hero, ...enemies.map((e) => e.c)] : []));
function watchHighlight(after) {
  if (!replay.has || replay.playing) return false;
  hero?.hideBody?.(false);
  document.body.classList.add('replaying');
  replayEl.querySelector('.rp-label').textContent = replay.best.label;
  return replay.play(camera, () => { document.body.classList.remove('replaying'); after?.(); });
}
const replayEl = document.createElement('div');
replayEl.id = 'replayBar';
replayEl.innerHTML = '<b>REPLAY</b><span class="rp-label"></span><button type="button">Skip ▸▸</button>';
replayEl.querySelector('button').addEventListener('click', () => replay.stop());
document.body.append(replayEl);
function streakName(n) { return n < 2 ? '' : STREAK[n] ?? `MULTI KILL ×${n}`; }
// how: the gun ('tommy', 'sniper', ...), 'grenade', 'melee' or 'zone'. o: { head, dist } (m), when known.
function killed(by, who, how, o = {}) {
  const team = teamOn();
  if (!by || !who || (!team && by !== meCb && who !== meCb)) return;
  if (team && by !== who && by.team !== who.team) teamKills.set(by, (teamKills.get(by) ?? 0) + 1);
  if (!team && by === meCb && who !== meCb) soloKills++;
  const row = document.createElement('div'), a = document.createElement('b'), m = document.createElement('span'), b = document.createElement('b');
  const name = (c) => (c === meCb ? 'YOU' : c.name);
  const col = (c) => (c === ZONE_CB ? '#6fc3ff' : team && TEAMS[c.team] ? TEAMS[c.team].css : c === meCb ? '#ffc94a' : team ? '#e4e4e4' : '#ff6b5a');
  a.textContent = name(by); a.style.color = col(by);
  m.innerHTML = FEED_ICON[how] ?? FEED_ICON.tommy;
  m.className = 'how ' + (FEED_ICON[how] ? how : 'tommy');
  if (o.head) { const h = document.createElement('i'); h.className = 'hs'; h.innerHTML = FEED_HEAD; h.title = 'head shot'; m.append(h); }
  if (o.dist >= FEED.far) { const d = document.createElement('small'); d.textContent = Math.round(o.dist) + 'm'; m.append(d); }
  b.textContent = name(who); b.style.color = col(who);
  if (by === ZONE_CB) row.append(m, b); else row.append(a, m, b);
  if (by === meCb && who !== meCb) {
    row.classList.add('mine');
    const now = performance.now() / 1000;
    streakN = now - streakAt <= FEED.streak ? streakN + 1 : 1; streakAt = now;
    const sn = streakName(streakN);
    if (sn) { const t = document.createElement('em'); t.textContent = '×' + streakN; row.append(t); }
    if (!online) replay.kill({ victim: who.bot?.c, killer: hero, streak: streakN, head: o.head, dist: o.dist, label: [sn, o.head ? 'HEAD SHOT' : '', o.dist >= FEED.far ? Math.round(o.dist) + ' m' : '', String(who.name ?? '').toUpperCase()].filter(Boolean).join(' · ') });
    eliminated(who.name, sn, o.head);
  }
  if (who === meCb) row.classList.add('me');
  feedEl.prepend(row);
  while (feedEl.children.length > FEED.rows) feedEl.lastChild.remove();
  setTimeout(() => row.classList.add('gone'), FEED.show * 1000);
  setTimeout(() => row.remove(), FEED.show * 1000 + 600);
}
// Your kill: ELIMINATED and their name under the crosshair for a moment.
const elimEl = document.createElement('div');
elimEl.id = 'elimBanner';
document.body.appendChild(elimEl);
let elimT = 0;
function eliminated(name, streak = '', head = false) {
  elimEl.innerHTML = 'ELIMINATED <span></span>' + (streak || head ? '<small></small>' : '');
  elimEl.querySelector('span').textContent = String(name ?? '').toUpperCase();
  if (streak || head) elimEl.querySelector('small').textContent = [streak, head ? 'HEAD SHOT' : ''].filter(Boolean).join(' · ');
  elimEl.classList.remove('show'); void elimEl.offsetWidth; elimEl.classList.add('show');
  clearTimeout(elimT); elimT = setTimeout(() => elimEl.classList.remove('show'), 1600);
}
// Watch a teammate still standing once you're out (Next: the next one).
function spectate(step) {
  const mates = enemies.filter((e) => e.team === 'blue' && !e.dead);
  if (!mates.length) { spec = null; specEl.classList.add('hidden'); return; }
  specI = (((specI + step) % mates.length) + mates.length) % mates.length;
  const was = spec;
  spec = mates[specI];
  if (spec !== was) specCam.copy(camera.position);
  specEl.querySelector('b').textContent = spec.name;
  specEl.classList.remove('hidden');
  document.exitPointerLock?.();
}
specEl.querySelector('button').addEventListener('click', (ev) => { ev.stopPropagation(); spectate(1); });
const specCam = new THREE.Vector3(), _sl = new THREE.Vector3(), _sd = new THREE.Vector3(), _sw = new THREE.Vector3();
function spectateCamera(dt) {
  const p = spec.root.position, f = spec.ctl.facing;
  _sl.set(p.x, p.y + 1.5, p.z);
  _sw.set(p.x - Math.sin(f) * 3.4, p.y + 2.3, p.z - Math.cos(f) * 3.4);
  _sd.subVectors(_sw, _sl);
  const len = _sd.length();
  _sd.divideScalar(len);
  _sw.copy(_sl).addScaledVector(_sd, Math.max(0.6, Math.min(len, solids.ray(_sl, _sd, len, 'cam') - 0.25))); // (walls bring it in)
  specCam.lerp(_sw, 1 - Math.exp(-6 * dt));
  camera.position.copy(specCam);
  camera.lookAt(_sl);
}
// Every frame of a team match: each soldier picks who to go for, then moves; the count and the end.
// Each side's squad plan (ai/tactics.js), a few times a second: the enemy it goes for, each soldier's part, the
// stance. sides: [[its CPU soldiers, its foes, everyone on it], ...].
const squadState = new Map(); // side name -> planSquad's state
// (Each squad on its own clock, started at a random point of it, so the plans are spread over the frames rather than
// all made in one: a battle royale has 19 squads. foes may be a function, called only when that squad plans.)
function planSquads(dt, sides) {
  for (const [name, squad, foes, mates, urgent = false] of sides) {
    if (!squadState.has(name)) squadState.set(name, { t: Math.random() * TACTICS.every });
    const st = squadState.get(name);
    if ((st.t -= dt) > 0) continue;
    st.t += TACTICS.every;
    if (st.t < 0) st.t = Math.random() * TACTICS.every; // (back after a pause: spread out again)
    st.urgent = urgent;
    planSquad(squad, typeof foes === 'function' ? foes() : foes, mates, solids, st, TACTICS.every);
  }
}
// (a battle royale: whoever's nearest of the others is all a soldier weighs, n of them, alive)
// (and only within ROYALE.engage m: further off they're left alone, so the fights don't all start at once)
// (for the first ROYALE.calm s after landing only within ROYALE.calmR m: time to loot)
const engageR = () => (royale.t < royale.landT + ROYALE.calm ? ROYALE.calmR : ROYALE.engage);
const nearestFoes = (c, all, n) => { const r2 = engageR() ** 2; return all.filter((o) => o !== c && o.alive && o.pos.distanceToSquared(c.pos) < r2).sort((a, b) => a.pos.distanceToSquared(c.pos) - b.pos.distanceToSquared(c.pos)).slice(0, n); };
function updateTeams(dt) {
  const br = royaleOn();
  const play = mode === 'play' && !teamOver && !roundBreak;
  const all = [meCb, ...enemies.map((e) => e.cb)];
  if (play && br) {
    // Each one a squad of its own, weighing the few nearest (and the zone: ai/enemy.js).
    planSquads(dt, enemies.filter((e) => !e.dead).map((e) => [e.team, [e], () => nearestFoes(e.cb, all, 4), [e.cb]]));
  } else if (play) {
    const blue = enemies.filter((e) => e.team === 'blue'), red = enemies.filter((e) => e.team === 'red');
    const blueAll = all.filter((c) => c.team === 'blue'), redAll = all.filter((c) => c.team === 'red');
    // (the clock running out: the side that's behind has to go and win it, sides: their stance)
    const urgent = round.t < TACTICS.urgent ? roundTimeout(all) : null;
    planSquads(dt, [['blue', blue, redAll, blueAll, urgent === 'red' || urgent === 'none'], ['red', red, blueAll, redAll, urgent === 'blue' || urgent === 'none']]);
  }
  for (const e of enemies) {
    if (!e.dead && !e.ctl.sky) {
      e.pickT -= dt;
      if (e.pickT <= 0 || !e.target?.alive) {
        e.pickT = TEAM.pick * rand(0.8, 1.2);
        // Who it goes for: whoever just hit it; else an enemy right on top of it it can see; else its side's
        // focus (ai/tactics.js); else the nearest it can see, else the nearest.
        const grudge = e.hitBy && e.hitByT < TEAM.grudge && e.hitBy.team !== e.team ? e.hitBy : null;
        const foes = br ? nearestFoes(e.cb, all, 5) : all.filter((c) => c.team !== e.team);
        const near = pickTarget(solids, e.root.position, foes, grudge, e.ctl.crouched);
        const focus = e.tac?.focus?.alive ? e.tac.focus : null;
        e.target = grudge ?? (near && near !== focus && Math.hypot(near.pos.x - e.root.position.x, near.pos.z - e.root.position.z) < 12 && canSee(solids, e.root.position, near.pos, e.ctl.crouched) ? near : focus ?? near);
      }
    }
    if (e.tag) e.tag.visible = e.team === 'blue' && !e.dead;
    e.update(dt, e.target?.alive ? e.target : NOBODY, play);
  }
  if (spec?.dead) spectate(1); // (the one you were watching is out: the next)
  if (!play) return;
  if (br) {
    updateZone(dt, all);
    const { left, winner } = royaleStanding(all);
    if (meCb.out || winner) { royale.place = meCb.out ? left + 1 : 1; endRoyale(all); }
    return;
  }
  const { left, winner } = standing(all);
  teamHudEl.classList.remove('hidden');
  for (const t of ['blue', 'red']) { const v = String(left[t]); if (teamOut[t].textContent !== v) teamOut[t].textContent = v; }
  // The round's clock runs once everyone is down from the plane.
  if (!ctl.sky && !enemies.some((e) => e.ctl.sky)) round.t -= dt;
  if (winner) endRound(winner);
  else if (round.t <= 0) endRound(roundTimeout(all));
}
// The match is decided (winner: 'blue' | 'red' | 'draw'): the round score and everyone's kills over the match.
function endTeamMatch(winner, all) {
  teamOver = true;
  tel.matchEnd({ mode: settings.mode });
  if (winner === 'blue') { earnStars(STARS.match); hero.pose('cheer'); }
  roundBreak = false;
  const rows = all.map((c) => ({ name: c.name, kills: teamKills.get(c) ?? 0, me: !!c.me, team: c.team, out: false }))
    .sort((a, b) => b.kills - a.kills || (a.team === winner ? -1 : 0) - (b.team === winner ? -1 : 0));
  const title = winner === 'draw' ? 'A draw' : winner === 'blue' ? 'Blue team wins the match!' : 'Red team wins the match';
  const note = [`Rounds: Blue ${round.score.blue} – ${round.score.red} Red`, winner === 'blue' ? 'Your team won.' : winner === 'red' ? 'Your team lost.' : 'Even after every round.'].join(' · ');
  setTimeout(() => {
    if (!teamOver || mode !== 'play') return;
    resetInput();
    document.exitPointerLock?.();
    teamHudEl.classList.add('hidden');
    specEl.classList.add('hidden');
    showResults({ highlight: replay.has ? (done) => watchHighlight(done) : null, title, note, rows, teams: TEAMS, portrait: portraitUrl, reward: rewardCard(winner === 'blue'), onHome: () => { document.getElementById('results')?.remove(); setMode('viewer'); }, again: () => { newTeamMatch(); if (!isTouch) canvas.requestPointerLock?.()?.catch?.(() => {}); } });
  }, 1800);
}
// A CPU soldier's shot at another (a team match): rolled for a hit as at you; a hit takes 9-13 hp off it.
const _bt = new THREE.Vector3();
function botShot(e, from, dir) {
  const tg = e.target, foe = tg.bot;
  forestLife?.noise(from, 28);
  if (e.team !== 'blue') sense.gunfire(from, 'e' + enemies.indexOf(e));
  const dist = from.distanceTo(foe.chest(_bt));
  const chance = THREE.MathUtils.clamp(0.62 - dist * 0.011, 0.1, 0.6) * (tg.moving ? 0.7 : 1) * (tg.prone ? 0.55 : tg.crouched ? 0.8 : 1) * (royaleOn() ? ROYALE.aim : 1); // (a battle royale: longer fights, time for cover)
  const hit = mode === 'play' && !teamOver && Math.random() < chance;
  _eDir.copy(dir);
  if (!hit) {
    _eSide.crossVectors(_eDir, UP_V).normalize();
    _eDir.addScaledVector(_eSide, rand(0.025, 0.07) * Math.sign(Math.random() - 0.5)).addScaledVector(UP_V, rand(-0.03, 0.04)).normalize();
  }
  let t = solids.ray(from, _eDir, 300, 'shot');
  const rayId = solids.lastId, rayT = t;
  const furnT = t < 300 && solids.furn[solids.lastId] && solids.see[solids.lastId] === 0 ? t : -1;
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(_eDir, g.t), _eDir);
  kitGlass?.shot(from, _eDir, t); // (and the kit buildings' windows it went through)
  indoor?.shot(from, _eDir, t); // (and what's loose in their rooms)
  street?.shot(from, _eDir, t); // (and what of the street it hit)
  if (_eDir.y < -1e-3) t = Math.min(t, -from.y / _eDir.y);
  let at = t < 300 ? _eHit.copy(from).addScaledVector(_eDir, t) : null;
  if (at && !hit && t === furnT) shotBreak(at, _eDir, 1); // (a miss into the furniture)
  if (at && !hit && t === rayT && !online && mode === 'play') forestBreak?.shot(rayId, at, from, rand(9, 13)); // (or into a tree)
  const onIt = hit && t > dist - 0.7 && !foe.dead;
  if (!onIt && !isMate(e)) nearMiss(from, _eDir, t); // (a foe's stray round going past you)
  if (onIt) {
    at = foe.chest(_eHit);
    if (foe.damage(rand(9, 13), from.clone(), e.cb)) killed(e.cb, foe.cb, 'tommy');
  }
  gunFx.shot(e.c.rifle, e.c.muzzle, _eDir, at, camera, { casing: nearCam(e.c.root.position), smoke: false, body: onIt });
  play('gun', { volume: 0.8, rate: rand(0.97, 1.03), pos: from, camera, wet: 0.4, echo: 0.55 });
}

// Med inject: tap to start (if hurt and you have one), tap again to stop.
function toggleHeal() {
  if (!ctl || ctl.dead || mode !== 'play') return;
  if (ctl.healing) { ctl.cancelHeal(); return; }
  if (vitals.bandages <= 0 || vitals.hp >= MAX_HP) return;
  if (ctl.startHeal(HEAL_TIME)) hero.startInject(HEAL_TIME);
}

// ---- the guns: one in the hands, the other put away (Change gun, or 1 / 2 / 3) --------------------
// Nothing in the hands, but a gun to take: Fire takes it out.
const handsEmpty = () => (hero.holstered && !hero.rifleGone) || (hero.rifleGone && hero.hasBackGun);
// The two weapon slots (inv.s): each holds nothing (null), a gun ('tommy' / 'pistol', two of the same too).
// inv.a: the slot whose gun is the hands' gun (drawn, or slung on the back with the hands
// empty); null with no gun at all. The body has one model of each gun: hero.rifle the hands' one, hero.backGun
// the other, carried (and hidden: put away) when the other slot holds the other kind of gun. A second gun of the
// same kind needs no model of its own (it's put away): changing to it only changes the rounds (vitals, per slot).
const inv = { s: ['tommy', 'pistol'], a: 0, o: [0, 0], spare: 0 };
const isGun = (x) => x === 'tommy' || x === 'pistol' || NEW_GUNS.includes(x);
// Scopes from the loot boxes (world/newGuns.js makeScope): inv.o[i] the one fitted to slot i's gun (2, 4 or 8;
// 0 none), inv.spare one carried with no gun to suit it (fitted to the next gun picked up that it suits). A gun
// put down takes its scope with it (both lie on the ground).
const opticNow = () => (inv.a !== null && isGun(inv.s[inv.a]) ? inv.o[inv.a] : 0);
function opticOff(i) { if (inv.o[i]) { gearDrops?.drop('scope' + inv.o[i]); inv.o[i] = 0; } }
function opticSpare(i) { if (!inv.spare || inv.o[i] || !scopeFits(inv.s[i], inv.spare)) return false; inv.o[i] = inv.spare; inv.spare = 0; return true; }
// A scope picked up: onto the gun in the hands if it suits it, else the other gun (one with none first); with no
// gun to take it, carried spare (a spare already carried goes down). One replaced goes down at your feet.
function pickScope(mag) {
  const order = inv.a !== null ? [inv.a, 1 - inv.a] : [0, 1];
  let i = order.find((k) => scopeFits(inv.s[k], mag) && !inv.o[k]);
  if (i === undefined) i = order.find((k) => scopeFits(inv.s[k], mag) && inv.o[k] !== mag);
  play('squeak', { volume: 0.45, wet: 0.05, echo: 0 }); buzz(12);
  if (i === undefined) { if (inv.spare) gearDrops.drop('scope' + inv.spare); inv.spare = mag; scopeCard(null, mag); return true; }
  if (inv.o[i]) gearDrops.drop('scope' + inv.o[i]);
  inv.o[i] = mag;
  if (inv.s[i] !== 'sniper') setSight('4x', false); // (straight onto it: looking through it next time you aim)
  else sniperZoom = 'snipe8';
  scopeCard(inv.s[i], mag);
  return true;
}
const busyHands = () => !ctl || ctl.dead || ctl.busy || ctl.reloading || ctl.healing || gren.active;
// The body's second gun carried or not, to match the slots.
function invSync() {
  const a = inv.a, o = a === null ? null : 1 - a;
  const want = a !== null && isGun(inv.s[o]) && inv.s[o] !== inv.s[a];
  if (want && hero.backGun?.userData.gun !== inv.s[o]) hero.setGunKind('back', inv.s[o]); // (its model onto the back)
  hero.setBackCarried(want);
}
// With the hands' slot empty, the gun of slot i into the hands (from the back, or straight in).
function gunIn(i) {
  const g = inv.s[i];
  if (!isGun(g) || inv.a !== null) return false;
  if (hero.rifle.userData.gun !== g && hero.backGun?.userData.gun !== g) hero.setGunKind('hand', g); // (neither model is that gun: the hands' takes it)
  if (hero.rifle.userData.gun === g) { if (!hero.setRifleCarried(true)) return false; }
  else { hero.setBackCarried(true); if (!hero.swapGuns()) { hero.setBackCarried(false); return false; } }
  inv.a = i;
  invSync();
  syncGun();
  return true;
}
// Weapon slot i tapped (or 1 / 2): its gun into the hands (the one in them is put away), or, already the
// hands' gun, put away / taken out.
function slotTap(i) {
  if (!ctl || ctl.dead || mode !== 'play') return false;
  const g = inv.s[i];
  if (!isGun(g)) return false;
  if (inv.a === i) return toggleHolster();
  if (inv.a === null) return gunIn(i);
  if (busyHands()) return false;
  ctl.input.aim = false;
  ctl.input.fire = false;
  if (g !== inv.s[inv.a]) {
    if (!hero.hasBackGun) invSync();
    if (!hero.swapGuns()) return false;
  } else if (hero.holstered) hero.holster(false); // (the same kind of gun: only its rounds change)
  inv.a = i;
  invSync();
  syncGun();
  play('click', { volume: 0.4, rate: 0.75, wet: 0.05, echo: 0 });
  buzz(12);
  gunAnim?.draw(); // (swung up into the hands)
  return true;
}
// A gun by name (tests, tools): the slot holding it (the hands' one first).
function gunTap(name) {
  const i = inv.a !== null && inv.s[inv.a] === name ? inv.a : inv.s.indexOf(name);
  return i >= 0 && slotTap(i);
}
// The Change gun button (and 3): the other slot's gun into the hands.
function changeGun() {
  const o = inv.a === null ? null : 1 - inv.a;
  return o !== null && isGun(inv.s[o]) ? slotTap(o) : toggleHolster();
}
function toggleHolster() {
  if (!ctl || ctl.dead || mode !== 'play') return false;
  if (hero.rifleGone) { const i = inv.s.findIndex(isGun); return i >= 0 && gunIn(i); }
  if (hero.armed) {
    if (ctl.busy || ctl.reloading || ctl.healing || gren.active) return false;
    ctl.input.aim = false;
    ctl.input.fire = false;
    if (!hero.holster(true)) return false;
  } else if (!hero.holster(false)) return false;
  play('click', { volume: 0.4, rate: 0.85, wet: 0.05, echo: 0 });
  buzz(10);
  return true;
}

// ---- the drop at the start of a match (world/skydrop.js, controller sky) ---------------------------------
let skyCam = 0; // how much further back the camera is in the drop (eased)
let rollDip = 0; // a roll's hardest contacts: the camera dips a little (and comes back)
let dodgeCam = 0; // 0..1: the camera eased back while rolling or sliding
// Sprinting the camera drops back a little and lower, the view a touch wider, and leans into the turns: eased in
// and out (slower out), so the body pulls ahead as it gets going and the camera catches up as it stops.
// A hop over something knee high or up onto a low ledge (the controller's VAULT): the camera glides over (camera.js
// HEIGHT.vault) and dips on the landing by how far it came down.
const vaulting = () => ctl?.move?.kind === 'vault' && !!ctl.move.style;
let vaultWas = null;
const SPRINT_CAM = { back: 0.45, down: 0.08, fov: 7, lean: 0.022, leanMax: 0.05, in: 3, out: 2, side: 0.12 };
// How the camera feels (one place to tune it):
//  shake: amp radians at full shake, freq Hz, roll (share of it as a roll, for big shakes only);
//  sprintKick: degrees the view widens for a moment as a sprint starts (on top of SPRINT_CAM.fov), and how fast it
//    springs back (a burst of speed, then it settles into the sprint's wider view);
//  motion: Settings › Motion › Reduced scales shake, FOV kicks and the speed blur by this (and turns the blur off).
const CAM_FEEL = { shake: { amp: 0.06, freq: 22, roll: 0.35 }, sprintKick: { fov: 3.5, back: 5 }, motion: { reduced: 0.35 } };
const motionK = () => (settings.motion === 'reduced' ? CAM_FEEL.motion.reduced : 1);
let sprintKick = 0, sprintWas = 0;
// Running, the camera trails the body a little (its pace x `lag` s, at most `max` m; eased at `ease` /s), so
// it pulls ahead on a start and the camera catches up on a stop.
const RUN_CAM = { lag: 0.035, max: 0.22, ease: 4 };
const runLag = new THREE.Vector3();
let sprintCam = 0, sprintLean = 0, lastYaw = 0;
// Falling (not a jump's own hop): from `from` m/s down to `full` m/s the camera eases back (back m) and up (up m),
// the view widens (fov deg) and tilts down a little towards the ground (tilt rad); in at `in`/s, out at `out`/s.
// Landing from over `shakeFrom` m: a jolt of the view by how far (shake per m, at most shakeMax).
const FALL_CAM = { from: 5, full: 14, back: 0.6, up: 0.25, fov: 7, tilt: 0.07, in: 3, out: 6, shakeFrom: 2.5, shake: 0.07, shakeMax: 0.45 };
let fallCam = 0;
// Sliding down a wall face: the scrape every `every` s (louder the faster), dust off the wall at the hands every
// `dust` s, the view shaking a little (shake; Camera shake).
const WALL_FX = { every: 0.22, dust: 0.07, shake: 0.06 };
const wallFx = { on: false, t: 0, dust: 0, col: null };
const _wfx = new THREE.Vector3(), _wfd = new THREE.Vector3();
function wallSlideFx(dt) {
  if (!wallFx.on || !ctl.wallSliding) { wallFx.on = false; return; }
  const sp = Math.max(0, -ctl.vy), k = Math.min(1, sp / 14), at = hero.root.position;
  if ((wallFx.t -= dt) <= 0) { wallFx.t = WALL_FX.every * rand(0.85, 1.15); play('rollSlide', { volume: 0.2 + 0.45 * k, rate: rand(1.0, 1.25), pos: at, camera, wet: 0.05, echo: 0.02 }); }
  if ((wallFx.dust -= dt) <= 0) {
    wallFx.dust = WALL_FX.dust;
    for (const b of [hero.bones.LeftHand, hero.bones.RightHand, hero.bones.LeftToeBase ?? hero.bones.LeftFoot]) {
      if (!b) continue;
      b.getWorldPosition(_wfx);
      effects.smoke.spawn({ pos: _wfx.clone(), vel: new THREE.Vector3(rand(-0.2, 0.2), rand(0.4, 1.0) * (0.5 + k), rand(-0.2, 0.2)), drag: 2.5, gravity: 0.02,
        size: rand(0.08, 0.14), size1: rand(0.35, 0.55), grow: 0.4, life: rand(0.6, 1.0), frame0: 8, frame1: 50, color: wallFx.col.c, color1: wallFx.col.c1,
        alpha: 0.14 * (0.5 + k), fadeIn: 0.05, fadeOut: 0.5, wind: 0.2, spin: rand(-0.6, 0.6) });
    }
  }
  camShake(WALL_FX.shake * k);
}
let hangCam = 0; // 0..1: hanging from a ledge and climbing up: the camera straight behind, further back (HANG_CAM)
// Each footfall on the run and the sprint: the camera dips a touch with the weight coming down (STEP_KICK; off
// with the Camera shake setting).
const STEP_KICK = { run: 0.35, sprint: 1, dip: 0.035, decay: 14 };
let stepKick = 0;
// A kill you made (KILL_MOMENT): the game all but stops for an instant (longer for a head shot) as the body is
// thrown along the shot (push: how hard, by gun); winning a round or the match, its last kill in slow motion
// (offline only: online the game can't slow down).
const KILL_MOMENT = { stop: 0.07, stopHead: 0.12, stopK: 0.06, slow: 0.9, slowK: 0.3, push: { tommy: 1.3, pistol: 1.1, sniper: 2.3, shotgun: 2.4, smg: 1.1, toaster: 1.2 } };
let killStop = 0, slowMo = 0;
function killMoment(head) { killStop = Math.max(killStop, head ? KILL_MOMENT.stopHead : KILL_MOMENT.stop); buzz(head ? 70 : 50); }
const camShake = (k) => { effects.shake = Math.max(effects.shake, k); };
const DODGE_CAM = { back: 1.5, up: -0.75 }; // m (down: the body is low, so the view looks lower to keep it in the middle)
const skyBtn = document.getElementById('skyBtn');
const skyAltEl = document.getElementById('skyAlt'), skyAlt = skyAltEl.querySelector('b');
// The Jump-out button goes where the Jump button is (on a phone; on a desktop bottom right).
function placeSkyBtn() {
  const r = document.querySelector('[data-act="jump"]')?.getBoundingClientRect();
  if (isTouch && r?.width) { skyBtn.style.left = r.x + r.width / 2 + 'px'; skyBtn.style.top = r.y + r.height / 2 + 'px'; }
}
// A new match starts with nothing: every gun, grenade and bandage is in a loot box (world/lootbox.js: two guns at
// random, two lots of grenades, two of bandages each), at the spots marked on the map (BOX_SPOTS), the same every
// match, and what was worn is back where it started.
// Each spot in room metres (scaled): x, z, a height to look down from for what it stands on (undefined: the
// floor), and its yaw (undefined: at random). Round the floor: by the curtains, beside the back sofa's end, past
// the TV unit's end, beside the left sofa's end, and the two front corners; up on the furniture: the back sofa's
// cushions and the left sofa's seat (each up an ascender), and two on the TV unit (one in front of the TV, one
// past its end).
const BOX_SPOTS = [
  [-0.192, -2.232, undefined, 0], [0.309, -1.305], [2.07, -1.42, undefined, 0],
  [-2.232, 3.017 + MORE], [2.232, 3.017 + MORE], // (the front corners: the room is longer at the front, ROOM.ext)
  [-1.09, -1.6, 0.6, 0], [-1.893, 0.784, 0.6, Math.PI / 2],
  [2.149, -0.611, 0.75, Math.PI / 2], [2.308, 0.46, 0.75, Math.PI / 2],
  [2.03, -0.72, 0.2, 0], [2.33, -0.42, 0.45, Math.PI / 2], // (in the TV unit: a lower room, an upper room, in corners off the way through; tools/pack-room.mjs TVB)
  [-2.2, -0.62, 0.1, 0], [-2.2, 0.62, 0.1, 0], // (in the left sofa's room, against its back wall; SOFL)
];
// The left sofa's room and the tunnel to the back sofa's stairwell (room metres: x0 z0 x1 z1 and the ceiling;
// tools/pack-room.mjs SOFL): inside, footsteps are dull and boomy.
const SOFA_ROOMS = [[-2.30, -0.774, -1.47, 1.715, 0.235], [-2.10, -1.156, -1.92, -0.986, 0.15]];
const inSofaRoom = (p) => SOFA_ROOMS.some(([x0, z0, x1, z1, y1]) => p.x > x0 * ROOM.scale && p.x < x1 * ROOM.scale && p.z > z0 * ROOM.scale && p.z < z1 * ROOM.scale && p.y < y1 * ROOM.scale);
// (a battle royale: 20 players, so more boxes, on the floor anywhere clear round the room)
const floorSpot = (k = 0.85, pad = 1.5) => freeSpot(() => roomSpot(k), pad);
const boxSpots = () => [...BOX_SPOTS.map(([x, z, y, yaw]) => [x * ROOM.scale, z * ROOM.scale, y === undefined ? undefined : y * ROOM.scale, yaw]), ...(town?.loot ?? []),
  ...(royaleOn() ? Array.from({ length: ROYALE.boxes }, () => floorSpot()) : [])];
function emptyHanded() {
  ctl.input.aim = ctl.input.fire = false;
  for (const g of ['tommy', 'pistol', ...NEW_GUNS]) hero.dropGun(g);
  hero.rifleHand = 'holster';
  inv.s = [null, null]; inv.a = null; inv.o = [0, 0]; inv.spare = 0;
  hero.setBackCarried(false);
  vitals.reset();
  vitals.grenades = vitals.bandages = vitals.smokes = 0;
  redSmoke.clear();
  footprints.clear();
  gunAnim?.clear();
  replay.reset(); streakN = 0;
  blastMarks.clear(); // (the furniture as new for the next match)
  forestBreak?.reset(); // (and the forest: every tree standing again)
  forestLife?.reset(); // (its fire out, traps set again, chests shut, platforms back up)
  kitGlass?.reset(); // (and every window's glass)
  street?.reset(); // (and the street: signs back up, shutters smooth, container doors on)
  KICK.reset(); // (and the barrels, crates, boards and scooters back where they stood)
  sofaIn?.reset(); // (the sofa's spider back on its web, its springs still)
  effects.extras.clear(); // (and no scorch, embers or smoke left from the last)
  gunInHands = null;
  hud.reset();
  hudPro.reset();
  squadState.clear(); for (const e of enemies) e.tac = null; // (a new match: the squads plan afresh)
  gearDrops?.reset();
  lootBoxes?.clear();
  lootBoxes?.place(boxSpots(), (x, z, y) => solids.groundAt(x, z, y)).then(() => onTarget(() => lootBoxes?.warm(renderer, camera))); // (for where the game draws: onTarget)
  if (sofaIn && gearDrops && !online) { const ids = ['tommy', 'shotgun', 'grenades', 'bandages', 'scope8', 'smg']; gearDrops.scatter(sofaIn.denSpots.map(([x, z, y]) => [ids[Math.floor(Math.random() * ids.length)], x, z, y])); } // (the hideout in the sofa's gutter: what its owner kept)
}
const skyDropOn = () => !online && settings.skyDrop !== false;
// A CPU soldier back after being killed comes the way everyone does: the plane flies in across the room (a new
// run, unless it's already flying) and it jumps out a moment later, skydives, lands in a roll and runs for a gun.
// Where a CPU soldier comes down: round the middle, clear of the furniture (with room for the gun it lands near).
const landingSpot = () => freeSpot(() => { const a = Math.random() * Math.PI * 2, r = (3 + Math.random() * 6) * ROOM_K; return [SPAWN.x + Math.sin(a) * r, SPAWN.z + Math.cos(a) * r]; }, 3);
function enemyDropIn(e) {
  if (!skyDropOn() || ctl?.sky) { e.spawn(); return; } // (no drop; or you're in it yourself: back at its house)
  if (!skyDrop.flying || skyDrop.done) skyDrop.start(0, ROOM_MID, ROOM_BOUNDS + 0.3, { ...PLANE_RUN, back: PLANE_RUN.back + ROOM_MID });
  const left = Math.max(0, skyDrop.length - skyDrop.t);
  e.board(skyDrop.t + Math.min(left, 1 + Math.random() * Math.max(0, left - 1)), ...landingSpot());
}
// A battle royale's jump: a spot anywhere on the floor within gliding reach of the plane's line (ROYALE.reach m to
// its side), and the moment the plane passes closest to it. Returns [s into the run, x, z].
// Each spot at least ROYALE.spacing m from the others already picked (taken: [[x, z], ...]), so nobody lands on top
// of another.
function royaleJump(taken) {
  const d = skyDrop.dir, f = skyDrop.from, sp = skyDrop.speed ?? 1, L = skyDrop.length;
  let best = null;
  for (let k = 0; k < 30; k++) {
    const [x, z] = floorSpot(0.88, 1.5), ax = x - f.x, az = z - f.z;
    const along = ax * d.x + az * d.z, side = Math.abs(ax * d.z - az * d.x);
    const near = taken.reduce((m, [tx, tz]) => Math.min(m, Math.hypot(tx - x, tz - z)), Infinity);
    const at = Math.max(0.5, Math.min(L - 0.4, along / sp - ROYALE.lead));
    const score = Math.max(0, side - ROYALE.reach) + Math.max(0, ROYALE.spacing - near) * 3;
    if (!best || score < best[3]) best = [at + Math.random() * 0.6, x, z, score];
    if (score === 0) break;
  }
  taken.push([best[1], best[2]]);
  return best.slice(0, 3);
}
function startDrop() {
  emptyHanded();
  ctl.boardPlane();
  skyDrop.start(0, ROOM_MID, ROOM_BOUNDS + 0.3, { ...PLANE_RUN, back: PLANE_RUN.back + ROOM_MID });
  skyDrop.seat(hero.root.position);
  // The CPU soldiers ride along with nothing, each jumping at its own moment and heading for its own spot
  // round the middle (ai/enemy.js board).
  const taken = [];
  for (const e of enemies) {
    if (royaleOn()) { e.board(...royaleJump(taken)); continue; } // (a battle royale: spread over the whole room)
    e.board(0.6 + Math.random() * skyDrop.length * 0.8, ...landingSpot());
  }
  hero.root.visible = false;
  skyCam = 7;
  placeSkyBtn(); // (before the game's buttons are hidden for the drop)
  document.body.classList.add('sky');
  showDrop();
}
// Jump out of the plane (Space or the button).
function skyAct() {
  if (ctl?.sky?.phase === 'roll' && !paused) { ctl.sky.wantJump = true; return; } // (landing: jump as you come up out of the roll)
  if (ctl?.sky?.phase !== 'plane' || paused) return;
  if (ctl.jumpOut(skyDrop.velocity(new THREE.Vector3()))) pitch = Math.max(pitch, 0.6); // (look down at where you're going)
}
function endDrop(now = false) {
  if (now) { ctl.sky = null; hero.skyPose = 0; }
  hero.root.visible = true;
  if (now) skyDrop.stop();
  document.body.classList.remove('sky');
  skyBtn.classList.add('hidden');
  skyAltEl.classList.add('hidden');
  skySound(0, 0);
}
function showDrop() {
  const s = ctl.sky;
  // Jump in the plane, gone once out; the height till the landing.
  skyBtn.classList.toggle('hidden', s?.phase !== 'plane');
  skyAltEl.classList.toggle('hidden', !s || s.phase === 'roll');
}
function updateDrop(dt) {
  const s = ctl.sky;
  if (s.phase === 'plane') {
    skyDrop.seat(hero.root.position);
    if (skyDrop.done) skyAct(); // the end of its run: out you go
  }
  const floor = solids.ground(hero.root.position.x, hero.root.position.z, hero.root.position.y);
  const alt = String(Math.max(0, Math.round(hero.root.position.y - floor)));
  if (skyAlt.textContent !== alt) skyAlt.textContent = alt;
  const speed = s.vel.length();
  skySound(paused ? 0 : s.phase === 'plane' ? 1 : 0, paused ? 0 : s.phase === 'fall' ? Math.min(1, speed / 40) : 0);
  if (s.phase === 'fall' && !paused) effects.shake = Math.max(effects.shake, 0.08 + 0.45 * s.dive); // (the wind shakes the view, more diving)
}
for (const ev of ['touchstart', 'mousedown']) skyBtn.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); buzz(15); skyAct(); }, { passive: false });
addEventListener('resize', () => { if (ctl?.sky) { document.body.classList.remove('sky'); placeSkyBtn(); document.body.classList.add('sky'); } });

// The sprint's bar (controller.js STAMINA): under the health bar while it isn't full (grey once run out; ui/hudPro.css
// .sbar), and on a phone also as a ring round the move stick (styles.css). Written only when it changes (style recalcs).
const stamEls = { last: -1, show: null, out: null };
function stamHud() {
  const v = ctl?.dead ? 1 : ctl?.stamina ?? 1, show = v < 0.999, out = !!ctl?.sprintOut;
  const q = Math.round(v * 200) / 200;
  if (q !== stamEls.last) { stamEls.last = q; document.body.style.setProperty('--stam', q.toFixed(3)); }
  if (show !== stamEls.show) { stamEls.show = show; document.body.classList.toggle('stam-show', show); }
  if (out !== stamEls.out) { stamEls.out = out; document.body.classList.toggle('stam-out', out); }
}
function respawn() {
  // Online: ask the server (it says where, with 'spawn'); it waits RESPAWN_MS after a death.
  if (online) { if (ctl?.dead) { online.send({ t: 'respawn' }); setTimeout(() => { if (ctl.dead) online?.send({ t: 'respawn' }); }, 3200); } return; }
  deathEl.classList.add('hidden');
  for (const e of enemies) e.spawn(); // back where they started too
  vitals.reset();
  gunInHands = null; // (the refilled ammo is the Thompson's: matched to the gun in the hands next frame)
  hud.reset();
  hudPro.reset();
  sense.reset();
  if (!ctl?.dead) return;
  ctl.revive();
  if (!teamOn()) setEnemyCount(settings.bots); // (a new match: the soldiers picked again, new faces)
  if (mode === 'play' && settings.skyDrop !== false) startDrop(); // (offline a respawn is a new match: back in the plane)
}
document.getElementById('respawnBtn').addEventListener('click', respawn);

function resetInput() {
  if (!ctl) return;
  if (gren.down) grenadeUp(true);
  Object.assign(ctl.input, { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jumpHeld: false, peek: 0 });
  jumpTouch = false;
  peek = 0;
  setFreeLook(false);
  fireHeld.clear();
  scopeFire.pending = scopeFire.raised = false;
  clearTimeout(crouchTimer); clearTimeout(picker.timer); closePicker();
  for (const release of buttonRelease) release(); // (a finger still down must press again)
  touch.unlock();
  document.querySelectorAll('.act.on, .act.pressed').forEach((b) => b.classList.remove('on', 'pressed'));
}

// On phones, play full screen (and landscape where the browser allows it).
async function goFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* iOS Safari: not supported, the game still works */ }
}

// ---- loop ------------------------------------------------------------------------------------
const clock = new THREE.Clock();
// ---- sights: red dot or 4x scope ------------------------------------------------------------
let sight = 'red';
const sightBtnTxt = document.querySelector('#actions [data-act="sight"] .sw-txt');
// The other sight, if it is in the backpack.
// The sight button: the Thompson's own sight or the scope fitted to them; the sniper's 4x or,
// with an 8x fitted, 8x. Nothing to change to: a dull click.
function swapSight() {
  const g = hero?.rifle.userData.gun, mag = hero?.rifle.userData.opticMag ?? 0;
  if (g === 'sniper' && mag === 8) { // the sniper's scope: 4x / 8x
    sniperZoom = sniperZoom === 'snipe4' ? 'snipe8' : 'snipe4';
    if (mode === 'play') { play('squeak', { volume: 0.4, wet: 0.05, echo: 0 }); buzz(8); }
    return;
  }
  if (!OPTIC_SIGHT[g] || !mag) { if (mode === 'play') play('click', { volume: 0.2, rate: 0.6, wet: 0, echo: 0 }); return; }
  setSight(sight === 'red' ? '4x' : 'red');
}
// sight: 'red' (the gun's own sight) or '4x' (the scope fitted to it, if there is one: whatever its power).
function setSight(name, sound = true) {
  if (!hero) return;
  sight = name === '4x' ? '4x' : 'red';
  hero.setSight(sight);
  if (settings.sight !== sight) { settings.sight = sight; saveSettings(); }
  if (sound && mode === 'play') { play('squeak', { volume: 0.4, wet: 0.05, echo: 0 }); buzz(8); }
}
// Each gun's sight. The view is always centred on the gun's own sight line (the camera at its eye, no
// shoulder or head in the way). zoom: how much it magnifies; kind: what is drawn over the view (#sight,
// data-k); scope: a lens picture that replaces the gun (and blurs everything round it).
const SIGHTS = {
  // The Thompson's red dot: aimed from behind it, over the right shoulder (back, right, up: m from the sight's eye),
  // zoomed only a little, so the head and the shoulder are in view along with the sight.
  red: { zoom: 1, sway: 1, sens: 1, kind: 'red', back: 0.55, right: 0.15, up: 0.09 },
  '4x': { zoom: 4, sway: 1.6, sens: SCOPE_MATCH, kind: 'x4', scope: true }, // the Thompson's 4x
  '2x': { zoom: 2, sway: 1.25, sens: SCOPE_MATCH, kind: 'x4', scope: true }, // the Thompson's 2x (a loot box's)
  // The pump shotgun: aiming (or the aim-and-fire button) only zooms in a little over the shoulder; no sight view.
  bead: { zoom: 1.3, sway: 1.1, sens: 1, kind: 'bead', third: true },
  snipe4: { zoom: 4, sway: 1.7, sens: SCOPE_MATCH, kind: 'sniper', scope: true }, // the sniper's scope, 4x...
  snipe8: { zoom: 8, sway: 2.4, sens: SCOPE_MATCH * 0.55, kind: 'sniper', scope: true }, // ...and 8x (an 8x fitted)
  // The slime gun's glowing dot: aimed from behind the shoulder, not through a sight (third: the camera stays where
  // it is and only zooms a little).
  iron: { zoom: 1.2, sway: 1, sens: 1, kind: 'dot', third: true },
};
let sniperZoom = 'snipe4';
const lastOptic = { m: 0, g: null }; // (placeCamera: the scope on the gun in the hands last frame)
// The sight in use: the Thompson's red dot or 4x (the sight button), the sniper's 4x or 8x (the same button),
// or the other guns' own sights.
const GUN_SIGHT = { pistol: 'bead', shotgun: 'bead', tommy: 'bead', smg: 'bead', toaster: 'bead' }; // (no sight view on these, only a little zoom over the shoulder: SIGHTS.bead)
const OPTIC_SIGHT = {}; // (no gun but the sniper takes a scope now)
const viewSight = () => {
  const g = hero?.rifle.userData.gun, mag = hero?.rifle.userData.opticMag ?? 0;
  if (g === 'sniper') return mag === 8 ? sniperZoom : 'snipe4';
  if (OPTIC_SIGHT[g]) return (sight === '4x' && OPTIC_SIGHT[g][mag]) || GUN_SIGHT[g] || 'red';
  return GUN_SIGHT[g] ?? 'red';
};

// ---- aiming through the sight ----------------------------------------------------------------
// ads: 0 = normal camera, 1 = looking through the red dot (eased). The camera
// moves to the eye behind the sight; the red dot is drawn where the rifle
// actually points, so recoil and sway move it, and shots go there.
let adsT = 0, ads = 0, wasAim = false, swayT = 0;
let adsEye = 0; // ads, through the sight's own eye (0 for the slime gun: it aims in third person, SIGHTS.iron.third)
let thirdFov = 55;
const thirdPos = new THREE.Vector3(), viewDir = new THREE.Vector3(), rayFrom = new THREE.Vector3();
const sightEye = new THREE.Vector3(), lastEye = new THREE.Vector3(), sightFwd = new THREE.Vector3();
const dotPoint = new THREE.Vector3(), dotNdc = new THREE.Vector3();
const sightFov = () => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov()) / 2) / SIGHTS[viewSight()].zoom));
const DOT_COLOURS = { red: '#ff2b2b', green: '#3dff5c', yellow: '#ffe53a' };
const sightEl = document.getElementById('sight');
const sightBlurEl = document.getElementById('sightBlur');
const sightAmmo = sightEl.querySelector('.s-ammo');
const hitMarkEl = document.getElementById('hitMark');
const crossEl = document.getElementById('crosshair');
let dotX = 0, dotY = 0;
// Where the ray from `from` along `dir` meets the ground (or 250 m away).
// The see-through material (TilesGlass in the old house) holds the windows' glass and the chain-mesh
// grilles: each pane of glass (a thin box, 12 faces) becomes a mesh of its own that can break; what
// is left is grille (bullets and the view go through its holes, the player and grenades don't).
function splitGlass(model) {
  const meshes = [];
  model.traverse((o) => { if (o.isMesh && /glass/i.test(o.material.name || o.name)) meshes.push(o); });
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position, I = g.index;
    if (!I) continue;
    // Faces joined by shared corners (positions to the millimetre).
    const ids = new Map(), vid = new Int32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      const k = `${Math.round(P.getX(i) * 1000)},${Math.round(P.getY(i) * 1000)},${Math.round(P.getZ(i) * 1000)}`;
      if (!ids.has(k)) ids.set(k, ids.size);
      vid[i] = ids.get(k);
    }
    const up = new Int32Array(ids.size).map((_, i) => i);
    const root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
    for (let i = 0; i < I.count; i += 3) { const a = root(vid[I.getX(i)]); up[root(vid[I.getX(i + 1)])] = a; up[root(vid[I.getX(i + 2)])] = a; }
    const parts = new Map();
    for (let i = 0; i < I.count; i += 3) { const r = root(vid[I.getX(i)]); (parts.get(r) || parts.set(r, []).get(r)).push(I.getX(i), I.getX(i + 1), I.getX(i + 2)); }
    const keep = [], box = new THREE.Box3(), v = new THREE.Vector3(), size = new THREE.Vector3();
    o.updateMatrixWorld(true);
    const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(o.matrixWorld);
    for (const idx of parts.values()) {
      box.makeEmpty();
      for (const i of idx) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(toModel));
      box.getSize(size);
      const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
      if (idx.length === 36 && dims[0] < 0.03 && dims[1] > 0.4) {
        const pg = new THREE.BufferGeometry();
        for (const [name, attr] of Object.entries(g.attributes)) pg.setAttribute(name, attr);
        pg.setIndex(idx);
        const pane = new THREE.Mesh(pg, o.material);
        pane.name = 'glass pane';
        pane.position.copy(o.position); pane.quaternion.copy(o.quaternion); pane.scale.copy(o.scale);
        pane.userData.glass = true;
        o.parent.add(pane);
      } else keep.push(...idx);
    }
    g.setIndex(keep);
    o.userData.see = true;
  }
}

// Takes out the faces of a model whose centres lie inside `box` (in the model's own space).
function cutOut(model, box) {
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert(), v = new THREE.Vector3(), c = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, m = new THREE.Matrix4().multiplyMatrices(toModel, o.matrixWorld), keep = [];
    const add = (i) => c.add(v.fromBufferAttribute(P, i).applyMatrix4(m));
    for (let i = 0; i < I.count; i += 3) {
      c.set(0, 0, 0); add(I.getX(i)); add(I.getX(i + 1)); add(I.getX(i + 2));
      if (!box.containsPoint(c.divideScalar(3))) keep.push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    }
    if (keep.length < I.count) o.geometry.setIndex(keep);
  });
}
// A wall between the player's head and the camera: the camera comes in front of it. Three rays side by side
// (a hand's width apart) and the middle one of their distances: a thin post or brace (a tower's lattice, a
// railing) that only crosses one of them doesn't count, so the camera doesn't jump in and out round it. It
// comes in at once, and eases back out (each caller, by its key, keeps its own distance).
const _camDir = new THREE.Vector3(), _camSide = new THREE.Vector3(), _camFrom = new THREE.Vector3();
const camRoom = {};
let camDt = 1 / 60;
const CAM_MODE = 'camwall'; // (the room's walls push the camera in; furniture fades: updateFades)
const CAM_IN = 14, CAM_SNAP = 1.4; // coming in: how fast (1/s), and how far a jump in comes at once (m)
const CAM_PROBES = [[-0.22, 0], [0.22, 0], [0, 0.16], [0, -0.16]], _camHits = new Float64Array(4), _camUp = new THREE.Vector3();
function keepCamOut(from, cam, key = 'aim') {
  _camDir.subVectors(cam, from);
  const len = _camDir.length();
  if (len < 1e-4) return;
  _camDir.divideScalar(len);
  _camSide.set(-_camDir.z, 0, _camDir.x);
  if (_camSide.lengthSq() < 1e-6) _camSide.set(1, 0, 0); else _camSide.normalize();
  _camUp.crossVectors(_camSide, _camDir);
  // Four rays the shape of the view's edges: left, right, above and below (three side by side before: a low
  // ceiling, stairs overhead or a ledge under the camera went unseen). The camera stops short of the nearest hit,
  // before the view's edge goes into it.
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = CAM_PROBES[i];
    _camFrom.copy(from).addScaledVector(_camSide, sx).addScaledVector(_camUp, sy);
    _camHits[i] = solids.ray(_camFrom, _camDir, len + 0.25, CAM_MODE);
  }
  const want = Math.min(len, Math.max(0.1, Math.min(..._camHits) - 0.25));
  const prev = camRoom[key] ?? want;
  // (In fast, but eased: snapping in at once, the camera jumped back and forth by most of a metre in a frame
  // round furniture, as its rays touched an edge and missed it again, and the player seemed to jerk about. A
  // big jump in (a wall right behind) still comes in at once, so the view never sees through a wall for long.)
  const d = camRoom[key] = want < prev
    ? (prev - want > CAM_SNAP ? want : prev + (want - prev) * (1 - Math.exp(-CAM_IN * camDt)))
    : prev + (want - prev) * (1 - Math.exp(-5 * camDt));
  if (d < len) cam.copy(from).addScaledVector(_camDir, d);
  pushOffWalls(cam, from);
}
// Walls beside, above, below or behind the camera that the rays from the head don't meet (the camera sliding
// along a wall, a ceiling just over it): step it away from them, so the view's near edge (0.1 m from the eye,
// about 0.11 m to each side) doesn't cut into them. Only where the head can still see the new spot.
const CAM_ROOM = 0.18, _camPush = new THREE.Vector3(), _camTry = new THREE.Vector3();
function pushOffWalls(cam, from) {
  _camPush.set(0, 0, 0);
  if (!solids.roomFor(cam, CAM_ROOM, _camPush, CAM_MODE === 'camwall')) return;
  // (Faces on more than one side add up: no more than the room itself.)
  if (_camPush.lengthSq() > CAM_ROOM * CAM_ROOM) _camPush.setLength(CAM_ROOM);
  _camTry.copy(cam).add(_camPush);
  // (Not through another wall: the head must still see the new spot.)
  _camDir.subVectors(_camTry, from);
  const len = _camDir.length();
  if (len < 1e-4) return;
  if (solids.ray(from, _camDir.divideScalar(len), len + 0.05, CAM_MODE) > len + 0.04) cam.copy(_camTry);
}
function rayTarget(out, from, dir) {
  let d = Math.min(250, solids.ray(from, dir, 250, 'see'));
  if (dir.y < -1e-3) d = Math.min(d, -from.y / dir.y);
  return out.copy(from).addScaledVector(dir, d);
}
// A short X on the aim point when a shot hits someone (a bigger X for more hits at once). Cartoon
// (HIT_STYLE.marker): bolder, yellow with a ring for a head shot, red and bigger for a kill.
// heavy: the sniper's, bigger and slower to fade (a slow-motion feel), with a deeper tick.
function hitMark(pellets = 1, { head = false, kill = false, heavy = gunInHands === 'sniper', limb = false } = {}) {
  hitSounds(pellets, head, kill, heavy, limb);
  if (!HIT_STYLE.marker) return; // (off: the hit shows on the target itself, fx/hits.js)
  hitMarkEl.classList.toggle('toon', !!HIT_STYLE.toonMarker);
  hitMarkEl.classList.toggle('heavy', heavy);
  hitMarkEl.classList.toggle('head', head && !kill);
  hitMarkEl.classList.toggle('kill', kill);
  hitMarkEl.style.setProperty('--hm', String(1 + Math.min(8, pellets - 1) * 0.12));
  hitMarkEl.style.scale = String(1 + Math.min(8, pellets - 1) * 0.06);
  const r = adsEye > 0.5 ? null : crossEl.getBoundingClientRect();
  hitMarkEl.style.left = `${r ? r.left + r.width / 2 : dotX}px`;
  hitMarkEl.style.top = `${r ? r.top + r.height / 2 : dotY}px`;
  hitMarkEl.classList.remove('show');
  void hitMarkEl.offsetWidth; // restart the animation
  hitMarkEl.classList.add('show');
  sightFlash(kill);
  buzz(kill ? 60 : heavy ? 40 : 15);
}
// What a hit sounds like (HIT_SOUND), by where it landed: the marker's tick, then the body's thud (louder for more
// pellets), an arm or a leg's lighter, drier slap, or a head shot's ping; a kill adds its crunch and bass thump and,
// just after, a two-note chime that says it's confirmed. Close to you, not in the room's reverb.
HIT_STYLE.numbers = !!settings.damageNumbers; // (Settings › Damage numbers)
const HIT_SOUND = { tick: 0.45, body: 0.7, limb: 0.6, head: 0.75, kill: 1, confirm: 0.5, confirmAfter: 0.09 };
function hitSounds(pellets, head, kill, heavy, limb = false) {
  const dry = { wet: 0, echo: 0 };
  play('mark', { ...dry, volume: HIT_SOUND.tick * (heavy ? 1.4 : 1), rate: heavy ? 0.7 : 1 });
  if (limb && !head) play('hitLimb', { ...dry, volume: HIT_SOUND.limb * Math.min(1.3, 0.85 + pellets * 0.08), rate: rand(0.94, 1.08) });
  else play('hitBody', { ...dry, volume: HIT_SOUND.body * Math.min(1.4, 0.8 + pellets * 0.1), rate: rand(0.92, 1.08) * (heavy ? 0.85 : 1) });
  if (head) play('hitHead', { ...dry, volume: HIT_SOUND.head, rate: rand(0.98, 1.03) });
  if (kill) {
    play('killHit', { ...dry, volume: HIT_SOUND.kill, rate: rand(0.95, 1.02) });
    play('killConfirm', { ...dry, volume: HIT_SOUND.confirm, delay: HIT_SOUND.confirmAfter, rate: head ? 1.06 : 1 });
  }
}

// The crosshair (or the sight's reticle) flashes white on a hit, red on a kill, alongside the hit marker.
let flashT = 0;
function sightFlash(kill) {
  for (const el of [sightEl, crossEl]) { el.style.setProperty('--fc', kill ? '#ff3b30' : '#ffffff'); el.classList.remove('fl'); void el.offsetWidth; el.classList.add('fl'); }
  clearTimeout(flashT); flashT = setTimeout(() => { sightEl.classList.remove('fl'); crossEl.classList.remove('fl'); }, kill ? 220 : 140);
}
// The reticle's kick: it jumps up (and a little aside) on each shot and settles back, the sniper's slowly (about
// 0.5 s), so a quick second shot is hard (the spread is wider until it settles: fire). And the scope's dark edge
// lags a little behind turning and moving, as if seen through glass.
const sKick = { v: 0, settle: 0.16, side: 0 }, edge = { x: 0, y: 0, yaw: 0, pitch: 0 };
// The crosshair: a ring as wide as the shots' spread now (aimSpread: wider moving, opening up through a burst,
// closing after), a dot in the middle (CROSS: px; ease /s).
const CROSS = { min: 9, max: 46, ease: 14 };
let crossR = CROSS.min;
function crossTick(dt) {
  const inp = ctl?.input; if (!inp) return;
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  const r = Math.tan(aimSpread(inp, moving) + sKick.v * 0.004) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * innerHeight / 2;
  crossR += (THREE.MathUtils.clamp(r, CROSS.min, CROSS.max) - crossR) * (1 - Math.exp(-CROSS.ease * dt));
  const cr = (crossR * 2).toFixed(1);
  if (cr !== crossEl._cr) { crossEl._cr = cr; crossEl.style.setProperty('--cr', cr + 'px'); } // (only when it changes: a style write each frame costs)
}
function reticleTick(dt, S) {
  crossTick(dt);
  sKick.v *= Math.exp(-dt * 4.6 / sKick.settle);
  const v = sKick.v, big = S.scope ? 1 : 0.45;
  sightEl.style.setProperty('--kx', `${(sKick.side * v * 1.6 * big).toFixed(2)}vmin`);
  sightEl.style.setProperty('--ky', `${(-v * 7 * big).toFixed(2)}vmin`);
  sightEl.style.setProperty('--kr', `${(sKick.side * v * 2.5).toFixed(2)}deg`);
  const dy = THREE.MathUtils.euclideanModulo(yaw - edge.yaw + Math.PI, Math.PI * 2) - Math.PI, dp = pitch - edge.pitch;
  edge.yaw = yaw; edge.pitch = pitch;
  const mx = ctl?.input.moveX ?? 0, my = ctl?.input.moveY ?? 0, k = dt > 0 ? 1 / dt : 0;
  const tx = THREE.MathUtils.clamp(dy * k * 1.6 - mx * 0.8, -3, 3), ty = THREE.MathUtils.clamp(-dp * k * 1.6 + my * 0.4 + v * 1.5, -3, 3);
  const e = 1 - Math.exp(-dt * 9);
  edge.x += (tx - edge.x) * e; edge.y += (ty - edge.y) * e;
  sightEl.style.setProperty('--sx', `${edge.x.toFixed(2)}vmin`);
  sightEl.style.setProperty('--sy', `${edge.y.toFixed(2)}vmin`);
}
// Someone far off (over GLINT.min m) aiming a scoped gun (a sniper, or a 4x or 8x fitted) your way: a glint off
// their front lens, brighter the straighter they aim at you (within GLINT.cone).
const GLINT = { min: 20, cone: 0.06 };
const _gl = new THREE.Vector3(), _gd = new THREE.Vector3(), _ga = new THREE.Vector3();
function glintFor(c, aiming) {
  const ud = c.rifle?.userData ?? {};
  if (!aiming || !(ud.gun === 'sniper' || (ud.opticMag ?? 0) >= 4) || !c.root.visible) { if (c._glint?.visible) c.glint(0); return; }
  c.rifle.getWorldPosition(_gl);
  const d = _gl.distanceTo(camera.position);
  if (d < GLINT.min) { if (c._glint?.visible) c.glint(0); return; }
  _gd.copy(camera.position).sub(_gl).normalize();
  const dot = (c.aimDir ? _ga.copy(c.aimDir) : c.sightDir(_ga)).dot(_gd);
  const k = THREE.MathUtils.clamp((dot - (1 - GLINT.cone)) / GLINT.cone, 0, 1) * Math.min(1, (d - GLINT.min) / 8 + 0.4);
  c.glint(k * (0.8 + 0.2 * Math.sin(performance.now() * 0.023)));
}
function updateGlints() {
  for (const e of enemies) glintFor(e.c, !e.dead && !!e.c.aimDir);
  for (const r of remotes.values()) glintFor(r.c, r.alive && !!r.state?.a);
}
// Runs after the character has moved (so the camera sits exactly behind the sight this frame).
let camHugsHead = false;
// The camera squeezed by walls (0..1, eased): from `from` m from the head in, fully at `full`; `up`: how far
// it rises (m) at full squeeze.
const SQUEEZE = { from: 1.3, full: 0.6, up: 0.45 };
let squeeze = 0;
const headAt = new THREE.Vector3(); // the camera's pivot by the head, before a squeeze lifts it
// Aiming over the shoulder, the eye sits behind the sight; a broad body (and walking or running while aiming,
// which brings the shoulder up) can put the shoulder, the upper arm or the head across the middle of the view.
// So, aiming, about 600 points of the skin there (the right shoulder and upper arm, the upper back, the neck and
// the head: clearPts) are posed each frame, and any in front of the eye within CLEAR.angle of the line of sight
// pushes the eye away from it, up and out, just as far as clears it (at most CLEAR.max). Eased, so the view
// doesn't jump. Returns the offset.
// Through a sight (the eye on the gun's sight line, not pulled back), a broad body (Crimson's jacket) can put the
// shoulder a few cm in front of the eye, filling the view: the eye first slides forward along the line of sight
// past it (at most CLEAR.slide m; on the line, so the sight stays centred; at once, eased back), and only what's
// left pushes it out. Anything still right against the eye (CLEAR.touch m: sprinting with the sight up) hides the
// body, the gun kept, for CLEAR.hide s (rather than a view of the inside of the jacket).
const CLEAR = { angle: Math.tan(THREE.MathUtils.degToRad(20)), max: 0.45, ease: 12, n: 600, slide: 0.1, near: 0.008, back: 8, touch: 0.05, hide: 0.3 };
const clearPush = new THREE.Vector3(), _cp = new THREE.Vector3(), _cq = new THREE.Vector3(), _cr = new THREE.Vector3(), _cs = new THREE.Vector3();
let clearSlide = 0, clearHide = 0;
let clearPts = null; // { mesh, idx }
function clearPoints() {
  const { body } = characterMeshes(hero.model);
  if (!body?.skeleton) return { mesh: null, idx: [] };
  const sk = body.skeleton, near = new Set(['RightShoulder', 'RightArm', 'Spine2', 'Neck', 'Head', 'HeadTop_End']);
  const want = new Set(sk.bones.map((b, i) => (near.has(boneKey(b.name)) ? i : -1)).filter((i) => i >= 0));
  const si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight, all = [];
  for (let i = 0; i < si.count; i++) {
    let best = -1, bw = -1;
    for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; best = si.getComponent(i, j); } }
    if (want.has(best)) all.push(i);
  }
  const step = Math.max(1, Math.floor(all.length / CLEAR.n));
  return { mesh: body, idx: all.filter((_, k) => k % step === 0) };
}
function clearView(eye, w, slide = 0) {
  const want = _cr.set(0, 0, 0);
  if (!(w > 0) || !(slide > 0)) clearSlide = 0; // (a scope, or no sight line to slide along)
  if (w > 0) {
    clearPts ??= clearPoints();
    const { mesh, idx } = clearPts;
    if (mesh) {
      // The points this frame (world), then a few rounds of: the worst one, pushed clear.
      const pts = clearView.pts ??= [];
      for (let k = 0; k < idx.length; k++) pts[k] = mesh.getVertexPosition(idx[k], pts[k] ?? new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      // Through a sight: forward along the line of sight, past what is close in front (CLEAR.slide).
      {
        let fwd = 0;
        for (let k = 0; k < idx.length; k++) {
          const p = pts[k];
          const t = (p.x - eye.x) * viewDir.x + (p.y - eye.y) * viewDir.y + (p.z - eye.z) * viewDir.z;
          if (!(slide > 0) || t < -0.01 || t > slide) continue;
          const dx = eye.x + viewDir.x * t - p.x, dy = eye.y + viewDir.y * t - p.y, dz = eye.z + viewDir.z * t - p.z;
          if (Math.hypot(dx, dy, dz) < Math.max(0, t) * CLEAR.angle + 0.03) fwd = Math.max(fwd, t + 0.03);
        }
        fwd = Math.min(slide, fwd);
        clearSlide = fwd >= clearSlide ? fwd : clearSlide + (fwd - clearSlide) * (1 - Math.exp(-CLEAR.back * camDt));
        want.addScaledVector(viewDir, clearSlide);
      }
      for (let round = 0; round < 3; round++) {
        let worst = 0, wp = null;
        const e = _cq.copy(eye).add(want);
        for (let k = 0; k < idx.length; k++) {
          const p = pts[k];
          const t = (p.x - e.x) * viewDir.x + (p.y - e.y) * viewDir.y + (p.z - e.z) * viewDir.z;
          if (t < CLEAR.near) continue; // (behind the eye, or at it)
          const dx = e.x + viewDir.x * t - p.x, dy = e.y + viewDir.y * t - p.y, dz = e.z + viewDir.z * t - p.z;
          const miss = t * CLEAR.angle - Math.hypot(dx, dy, dz);
          if (miss > worst) { worst = miss; wp = p; }
        }
        if (!wp) break;
        const t = _cp.copy(wp).sub(e).dot(viewDir);
        const off = _cp.copy(e).addScaledVector(viewDir, t).sub(wp); // from the point to the line of sight
        off.y = Math.max(off.y, 0); // (never down into the body)
        if (off.lengthSq() < 1e-8) off.copy(right).y += 0.5;
        want.addScaledVector(off.normalize(), worst + 0.005);
        if (want.length() > CLEAR.max) { want.setLength(CLEAR.max); break; }
      }
    }
  }
  // (the slide as it is; the push out eased)
  _cs.copy(viewDir).multiplyScalar(clearSlide);
  want.sub(_cs);
  clearPush.lerp(want, 1 - Math.exp(-CLEAR.ease * camDt));
  return _cs.add(clearPush);
}
// The camera where it is (in the sight, or on its way in or out of it): any of those points right against it
// (CLEAR.touch m in front) hides the body for CLEAR.hide s. Returns whether it is hidden.
function clearTouch(e, on) {
  clearHide = Math.max(0, clearHide - camDt);
  const pts = clearView.pts;
  if (on && clearPts?.mesh && pts) {
    for (let k = 0; k < clearPts.idx.length; k++) {
      const p = pts[k];
      const t = (p.x - e.x) * viewDir.x + (p.y - e.y) * viewDir.y + (p.z - e.z) * viewDir.z;
      if (t < -0.005 || t > CLEAR.touch) continue;
      const dx = e.x + viewDir.x * t - p.x, dy = e.y + viewDir.y * t - p.y, dz = e.z + viewDir.z * t - p.z;
      if (Math.hypot(dx, dy, dz) < 0.02 + Math.max(0, t) * CLEAR.angle) { clearHide = CLEAR.hide; break; }
    }
  }
  return clearHide > 0;
}
// ---- the sights drawn over the view (#sight; section "Sights" in the README) ----
const breathEl = sightEl.querySelector('.s-breath i');
const breath = { left: 3, tired: 0, holding: false }; // the sniper's held breath (Shift): 3 s steady, then shaky
function drawSight(S) {
  if (S.kind === 'sniper') {
    breathEl.style.transform = `scaleX(${(breath.left / 3).toFixed(3)})`;
    sightEl.classList.toggle('held', breath.holding);
    sightEl.classList.toggle('tired', breath.tired > 0);
  }
}
// First person: the eye in front of the head bone (m), how fast the view eases in and out of it, how closely it
// follows the head's bob, and how much wider the view is.
const FPP_CAM = { ahead: 0.13, up: 0.09, ease: 10, follow: 22, fov: 10 }; // (fov: degrees wider, as first-person views are)
let fppK = 0, fppSnap = true;
const fppEye = new THREE.Vector3(), fppSmooth = new THREE.Vector3();
function placeCamera() {
  // (the scope fitted to the gun in the hands shows on it; a scope newly on it, or a gun taken that has one: looked
  // through when aiming, however it got there: picked up after the gun, or before it and fitted when the gun came)
  const om = opticNow(), og = inv.a !== null ? inv.s[inv.a] : null;
  if (om && (om !== lastOptic.m || og !== lastOptic.g) && OPTIC_SIGHT[og]?.[om]) setSight('4x', false);
  lastOptic.m = om; lastOptic.g = og;
  hero.fitOptic(om);
  hero.useFit = sight === '4x';
  const vs = viewSight(), S = SIGHTS[vs];
  reticleTick(camDt, S);
  // (Also when a wall has pushed the camera up against the head: rather than a view of the inside of the head.
  // A little apart to come back, so it doesn't flicker at the edge.)
  const near = thirdPos.distanceTo(headAt); // (from the head itself: squeezed, the camera rises over it)
  camHugsHead = ads < 0.3 && fppK < 0.4 && near < (camHugsHead ? TOO_CLOSE + 0.1 : TOO_CLOSE);
  hero.setFirstPerson((ads > 0.55 && !S.back && !S.third) || camHugsHead || fppK > 0.4); // (the head hidden: the view is at the sight)
  // Looking down a scope: the scope picture replaces the rifle.
  const scoped = !!S.scope && ads > 0.85;
  hero.hideRifle(scoped || !!ctl.sky); // (put away for the drop)
  // A scope is the whole view: the body hidden too, so no hand or shoulder (however big) gets into it.
  const scopeHide = scoped;
  if (hero.model.visible === scopeHide) hero.model.visible = !scopeHide;
  sightEl.classList.toggle('x4', !!S.scope);
  if (sightEl.dataset.k !== S.kind) sightEl.dataset.k = S.kind;
  sightBlurEl.classList.toggle('soft', !S.scope);
  hero.recoilScale = (1 - ADS_RECOIL.gun * ads) * gunNow().kick;
  hero.rifle.updateMatrixWorld(true);
  hero.sightEye(sightEye);
  lastEye.copy(sightEye);
  let touching = false; // (the shoulder right against the camera: the body hidden, clearTouch)
  if (ads > 0 && !S.third) { // (third: the camera stays behind the shoulder; the zoom below is all)
    // The view's eye: behind the sight (pulled back over the shoulder for the red dot).
    rayFrom.copy(sightEye);
    // (Lying down the head is lower and further back behind the sight: the eye goes further back, up and right, over the head.)
    if (S.back) { const pk = ctl.prone ? 1 : 0; rayFrom.addScaledVector(viewDir, -(S.back + pk * 0.3)).addScaledVector(right, S.right + pk * 0.3).y += S.up + pk * 0.2; }
    // (and never with the shoulder, the upper arm or the head across the middle of the view: eased up and out)
    // (through a sight, its eye on the line of sight: slid forward first, so the sight stays centred; not a scope, its
    // picture is the whole view and the body is hidden)
    rayFrom.add(clearView(rayFrom, S.scope ? 0 : 1, S.back || S.scope ? 0 : CLEAR.slide));
    camera.position.lerpVectors(thirdPos, rayFrom, ads);
    touching = clearTouch(camera.position, !S.scope && ads > 0.3);
    camera.lookAt(rayFrom.copy(camera.position).add(viewDir));
    if (lowTilt > 1e-4) camera.rotateX(lowTilt * (1 - ads)); // (under a low ceiling: eased off into the sight)
    camera.rotateZ(-hero.peek * PEEK_CAM.tilt * ads); // peeking tilts the view too
  }
  hero.hideBody(touching);
  camera.fov = THREE.MathUtils.lerp(thirdFov, S.third ? thirdFov : sightFov(), ads) + fovPunch * (1 - 0.6 * ads) * motionK()
    - (aimSettle < AIM_CAM.settleT ? AIM_CAM.settle * Math.sin(Math.PI * aimSettle / AIM_CAM.settleT) : 0);
  camera.near = ads > 0.01 && !S.third ? 0.02 : 0.1;
  camera.updateProjectionMatrix();
  if (effects.shake > 0.01 && settings.shake !== false) { // (Settings: Camera shake)
    // Smooth shake (CAM_FEEL.shake): a few sines at odd ratios rather than a fresh random each frame (which
    // buzzes); faster and with a little roll the bigger it is; scaled down by Settings › Motion: reduced.
    const k = effects.shake * CAM_FEEL.shake.amp * motionK(), t = performance.now() / 1000, f = CAM_FEEL.shake.freq * (0.8 + 0.4 * Math.min(1, effects.shake));
    camera.rotation.x += (Math.sin(t * f) * 0.6 + Math.sin(t * f * 2.31 + 1.7) * 0.4) * k * 0.5;
    camera.rotation.y += (Math.sin(t * f * 1.13 + 0.6) * 0.6 + Math.sin(t * f * 2.77 + 2.9) * 0.4) * k * 0.5;
    camera.rotation.z += Math.sin(t * f * 0.71 + 4.1) * k * CAM_FEEL.shake.roll * Math.min(1, effects.shake * 3);
  }
  camera.updateMatrixWorld();

  // The red dot: where the rifle points, far away, on screen.
  hero.sightDir(sightFwd);
  rayTarget(dotPoint, sightEye, sightFwd);
  dotNdc.copy(sightEye).addScaledVector(sightFwd, 300).project(camera);
  dotX = (dotNdc.x * 0.5 + 0.5) * innerWidth;
  dotY = (-dotNdc.y * 0.5 + 0.5) * innerHeight;
  const on = ads > 0.5 && !S.third; // (the slime gun: the crosshair stays, no sight drawn)
  document.body.classList.toggle('ads', on);
  sightEl.style.opacity = S.third ? 0 : Math.max(0, Math.min(1, S.scope ? (ads - 0.7) * 6 : (ads - 0.5) * 2.5));
  sightEl.style.setProperty('--x', `${dotX}px`);
  sightEl.style.setProperty('--y', `${dotY}px`);
  // Scopes: everything outside the lens is blurred; the other sights only soften the edges of the view.
  sightBlurEl.style.opacity = S.scope ? sightEl.style.opacity : S.third ? 0 : Math.max(0, Math.min(1, ads * 1.4 - 0.4)) * 0.8;
  if (ads > 0.3 && !S.third) drawSight(S);
  sightBlurEl.style.setProperty('--x', `${dotX}px`);
  sightBlurEl.style.setProperty('--y', `${dotY}px`);
  sightEl.style.setProperty('--dot', S.kind === 'dot' ? '#7dff2a' : DOT_COLOURS[settings.dotColor] || DOT_COLOURS.red); // (the slime gun's dot: its blobs' colour)
  { const lbl = S.zoom >= 1.9 ? `${Math.round(S.zoom)}×` : '1×'; if (sightBtnTxt && sightBtnTxt.textContent !== lbl) sightBtnTxt.textContent = lbl; }
  // Low ammo shows right under the dot, so you never look away from the sight.
  const m = vitals.mag;
  const txt = m === 0 ? 'RELOAD' : m <= gunNow().low ? String(m) : '';
  if (sightAmmo.textContent !== txt) sightAmmo.textContent = txt;
  sightAmmo.classList.toggle('empty', m === 0);
}

let kick = 0; // small visual camera jolt per shot
let fovPunch = 0; // degrees the view widens for a moment after a heavy shot
let recoilDebt = 0; // part of the recoil climb that recovers after the burst
let mountK = 0; // the gun rested on something (controller MOUNT), eased
// How much the recoil is cut through the sight (fully aimed): the aim's climb, its sideways wander, the camera's
// jolt, the reticle's jump and the gun's own kick; back: how much more of the climb comes back down after.
const ADS_RECOIL = { climb: 0.7, wander: 0.65, jolt: 0.7, reticle: 0.45, gun: 0.5, back: 0.45 };
const muzzlePos = new THREE.Vector3();
const shotDir = new THREE.Vector3();
const shotHit = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);
const stateEl = document.getElementById('state');
if (/[?&]debug\b/.test(location.search)) stateEl.classList.remove('hidden'); // animation state, for development
const lookDir = new THREE.Vector3();
const right = new THREE.Vector3();
const pivot = new THREE.Vector3();
const aimRay = new THREE.Vector3();
const orbitCentre = new THREE.Vector3(), aimFromCam = new THREE.Vector3(), camDir = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const AIM_POSE = { near: 6, ease: 25 }, _poseAt = new THREE.Vector3(), _poseDir = new THREE.Vector3(); // (the body's aim: see below)
const aimFrom = new THREE.Vector3();
let sideOffset = 0;
let camUp = 0; // how far above the head the camera's pivot is (eased)
// Under a low ceiling: the camera at least `room` m under it, no lower than `min` m over the feet, going down
// at `down` and back at `up` (1/s); the view tilts up by `tilt` of the angle that keeps the head where it was.
const LOW_CAM = { room: 0.35, min: 0.7, down: 8, up: 3, tilt: 0.9 };
let lowCam = 0, lowTilt = 0;
const _lookAt = new THREE.Vector3(), _chest = new THREE.Vector3(), _feetAt = new THREE.Vector3();
// Camera angles (Settings > Camera): how far behind the player (m), how far to the right of them (m), how
// far above the head the camera looks from (m, eased out while aiming), and how much closer aiming brings it.
// pubg: the classic battle-royale third person: well back and above, the player low and left of the
// crosshair, with a wide view of the ground ahead.
// Aiming over the shoulder (the guns without a sight view): the camera comes down to the shoulder's height (drop, m)
// and in behind it (in, m), a little further right (side, m), with the aim's own easing (ads: 0.18 s), so the head
// goes off the left of the view and the gun runs flat in towards the crosshair. The aim-in's blur (blur: of the sprint's
// speed blur, at its peak half way) and its settle (settle: degrees the view narrows past, then back, over settleT s).
// shot: the camera nudged back each shot (m; at most shotMax), gone at shotBack /s, for a steady view that still
// feels the gun.
// Over-the-shoulder aim (a gun without a sight view: SIGHTS[].third, the shotgun, SMG, pistol...): the camera in close
// behind the right shoulder, the head and shoulder big at the lower left and the gun out towards the middle, a wide
// view rather than a zoom (OTS_AIM, of the full aim: side, m nearer the head than the usual aim; back, m further
// back; up, m higher, at the eyes; fov, degrees wider than the usual aim's).
const OTS_AIM = { side: 0.3, back: 0.08, up: 0.14, fov: 11 };
let otsK = 0;
const AIM_CAM = { drop: 0.25, in: 0.35, side: 0.06, blur: 0.55, settle: 1.1, settleT: 0.22, shot: 0.022, shotMax: 0.06, shotBack: 18 };
let aimSettle = 9, shotPush = 0, adsWas = 0, aimClose = 1; // (aimClose: 1 Close, 0 High: Settings › Aim camera, eased)
const CAMERAS = {
  pubg: { dist: 1.8, side: 0.36, up: 0.05, aimIn: 0.75 },
  shoulder: { dist: 1.5, side: 0.42, up: 0, aimIn: 0.3 },
  centre: { dist: 1.5, side: 0, up: 0, aimIn: 0.3 },
};
let stanceDrop = 0; // how much lower the camera is: crouched, lying down
const _fwdFlat = new THREE.Vector3();
// Smoothed body centre, so the camera keeps the player in the middle of the screen.
const focus = new THREE.Vector3();
const focusTarget = new THREE.Vector3();
// In cover the camera's centre stands out from the wall this far (m): with the back to a wall and looking along it,
// the camera behind the shoulder would be in the wall and get pulled in onto the head.
const COVER_CAM = { out: 0.45 };
const coverCam = new THREE.Vector3();
// On foot (standing, walking, running), the camera holds the same place behind the body whatever its pace: it
// follows the body's own spot on the ground, not the chest (which sways and bobs with each step and leans into a
// run), and exactly (not trailing further behind the faster it goes). Climbing, hanging, rolling,
// lying down and in cover it follows the chest as before, eased in and out over `blend` /s.
const FOOT_CAM = { blend: 6 };
let footCam = 0;
function updateFocus(dt) {
  hero.getCenter(focusTarget);
  const onFoot = !!ctl && mode === 'play' && ctl.grounded && !ctl.move && !ctl.prone && !ctl.dodge && !ctl.cover && !ctl._covSeq && !ctl.dead && !ctl.sky;
  footCam += ((onFoot ? 1 : 0) - footCam) * (1 - Math.exp(-FOOT_CAM.blend * dt));
  if (footCam > 1e-3) { const r = hero.root.position; focusTarget.x += (r.x - focusTarget.x) * footCam; focusTarget.z += (r.z - focusTarget.z) * footCam; }
  const C = ctl?.cover, k = 1 - Math.exp(-6 * dt);
  coverCam.x += ((C && !C.run ? C.n.x * COVER_CAM.out : 0) - coverCam.x) * k;
  coverCam.z += ((C && !C.run ? C.n.z * COVER_CAM.out : 0) - coverCam.z) * k;
  focusTarget.x += coverCam.x; focusTarget.z += coverCam.z;
  // (trailing a little behind a run)
  { const v = hero._mo?.v, on = onFoot && v ? footCam : 0, e = 1 - Math.exp(-RUN_CAM.ease * dt);
    const lx = on ? -v.x * RUN_CAM.lag : 0, lz = on ? -v.z * RUN_CAM.lag : 0, l = Math.hypot(lx, lz), cap = l > RUN_CAM.max ? RUN_CAM.max / l : 1;
    runLag.x += (lx * cap - runLag.x) * e; runLag.z += (lz * cap - runLag.z) * e;
    focusTarget.x += runLag.x; focusTarget.z += runLag.z; }
  const fr = 1 - Math.exp(-10 * dt);
  focus.x += (focusTarget.x - focus.x) * fr;
  focus.z += (focusTarget.z - focus.z) * fr;
  // (on foot: exactly where the body is, so it's framed the same standing, walking or running)
  focus.x += (focusTarget.x - focus.x) * footCam; focus.z += (focusTarget.z - focus.z) * footCam;
  // The height eases (stairs, jumps) and dips a little on a hard landing; climbing and falls are followed closely.
  if (ctl?.sky) { camHeight.reset(hero.root.position.y); focus.copy(focusTarget); return; } // (up high, followed exactly)
  focus.y = ctl && mode === 'play'
    ? camHeight.update(dt, hero.root.position.y, { grounded: ctl.grounded, climbing: !!ctl.move, vy: ctl.vy, vaulting: vaulting(), follow: HEIGHT.vault })
    : (camHeight.reset(hero.root.position.y), hero.root.position.y);
}
const camHeight = new CameraHeight();
// Which shoulder the camera looks over (T, or the shoulder button): the player stands left of the
// crosshair (right shoulder, as usual) or right of it, to look round a corner on the left.
const shoulder = new Shoulder();
const shoulderEl = document.querySelector('[data-act="shoulder"]');
const showShoulder = () => shoulderEl?.classList.toggle('left', shoulder.want < 0); // (the hand points to the side the camera looks over)
showShoulder();
function switchShoulder() {
  shoulder.toggle();
  showShoulder();
}

// Where the player stands, at the top centre: X, height Y, Z (metres) and the way they face
// (0° = +Z, 90° = +X). Tap it to copy "x, y, z".
const coordsEl = document.getElementById('coords');
let coordsText = '';
function showCoords() {
  const p = hero.root.position, f = (v) => (v < 0 ? '' : ' ') + v.toFixed(1);
  const deg = ((Math.round(THREE.MathUtils.radToDeg(ctl.facing)) % 360) + 360) % 360;
  const t = `X${f(p.x)}  Y${f(p.y)}  Z${f(p.z)}  ${String(deg).padStart(3)}°`;
  if (t !== coordsText) coordsEl.textContent = coordsText = t;
}
const copyCoords = (e) => {
  e.preventDefault(); e.stopPropagation();
  const p = hero?.root.position;
  if (!p) return;
  const text = `${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`;
  navigator.clipboard?.writeText(text).then(() => toast(`Copied ${text}`, 1500), () => toast(text, 3000));
};
coordsEl.addEventListener('click', copyCoords);
coordsEl.addEventListener('touchstart', copyCoords, { passive: false });

// Cover (player/cover.js, controller takeCover): the Cover button (on screen on a phone and a desktop, and its key)
// takes the cover at the crosshair's +; nothing suggests or marks cover. The button is lit in cover; and in
// high cover the camera looks over the shoulder on the side the body last moved along it (round its edge), back as it
// was on leaving.
const COVER_UI = { every: 0.12, along: 0.35 }; // (along: the camera's right this much along the wall's normal to pick a shoulder)
// Running into cover (ctl.onCover): the knee slide's dust and scrape, the hard hit on high cover (`shake`, `buzz` ms),
// the breath out once settled (`breath` s after); the steps running low (`step`: their volume and pace, the gear's
// rattle).
Object.assign(COVER_UI, { shake: 0.32, buzz: 35, breath: 0.35, step: { vol: 0.65, rate: 1.08, gear: 0.2 } });
// The HUD's Cover button on a desktop: a click takes the cover at the + (and takes the mouse back for looking).
document.getElementById('coverHud')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!ctl || mode !== 'play' || paused) return;
  ctl.input.cover = true;
  if (!isTouch) canvas.requestPointerLock?.()?.catch?.(() => {});
});
const coverFx = { breath: 0, slideDust: 0 };
const coverUi = { jbtn: document.querySelector('[data-act="jump"]'), btns: document.querySelectorAll('[data-act="cover"]'), shoulder: null };
const _tapV = new THREE.Vector3();
function tapScreen(p, lift = 0) {
  _tapV.set(p.x, p.y + lift, p.z).project(camera);
  if (_tapV.z > 1 || _tapV.z < -1) return null;
  return [(_tapV.x + 1) / 2 * innerWidth, (1 - _tapV.y) / 2 * innerHeight];
}
const setCtx = (b, txt) => {
  if (!b) return;
  let e = b.querySelector('.ctx');
  if (!e) { e = document.createElement('b'); e.className = 'ctx'; b.append(e); }
  if (e.textContent !== txt) e.textContent = txt;
};
function updateCoverUi(dt) {
  const C = ctl.cover;
  // (settled in: a breath out; the slide's dust trailing)
  if (coverFx.breath > 0 && (coverFx.breath -= dt) <= 0 && C && !C.run) play('huff', { volume: 0.22, rate: rand(1.05, 1.2), wet: 0.03, echo: 0 });
  if (coverFx.slideDust > 0) {
    coverFx.slideDust -= dt;
    if (Math.random() < dt * 25) { const p = hero.root.position; effects.smoke.spawn({ pos: new THREE.Vector3(p.x + rand(-0.2, 0.2), p.y + 0.05, p.z + rand(-0.2, 0.2)), vel: new THREE.Vector3(rand(-0.3, 0.3), rand(0.1, 0.35), rand(-0.3, 0.3)), drag: 2.4, gravity: 0.04, size: 0.18, size1: 0.7, grow: 0.4, life: rand(0.7, 1.1), frame0: 8, frame1: 50, color: [0.56, 0.52, 0.46], color1: [0.62, 0.58, 0.52], alpha: 0.2, fadeIn: 0.05, fadeOut: 0.5, wind: 0.3, spin: rand(-0.5, 0.5) }); }
  }
  const inCover = !!C && !C.run, lowIn = inCover && !C.high;
  // (no cover suggestions: nothing marks where cover is; the Cover button takes the cover at the crosshair's +)
  setCtx(coverUi.jbtn, lowIn ? 'Vault' : '');
  for (const b of coverUi.btns) b.classList.toggle('on', !!C); // (lit while in cover or running to it)
  updateCoverFeel(C, inCover);
  // The camera's shoulder in high cover: the one away from the wall (looking along it; straight at it or away, as it
  // was), so the camera isn't pushed into the wall onto the head.
  // Running to it, the camera eases over to that shoulder on the way in.
  const runIn = C?.run && !C.run.dash ? C.run : null;
  if ((inCover && C.high) || runIn) {
    if (coverUi.shoulder === null) coverUi.shoulder = shoulder.want;
    const n = runIn ? runIn.n : C.n, cy = yaw + Math.PI, away = n.x * -Math.cos(cy) + n.z * Math.sin(cy); // (the wall's normal along the camera's right)
    if (Math.abs(away) > COVER_UI.along) { const want = away > 0 ? 1 : -1; if (shoulder.want !== want) { shoulder.want = want; showShoulder(); } }
  } else if (!C && coverUi.shoulder !== null) { shoulder.want = coverUi.shoulder; coverUi.shoulder = null; showShoulder(); }
}

// In cover: a soft blue glow on the edge of the screen nearest the wall, a shield badge by the health; shot at from
// a side it doesn't cover (flanked), both go red and pulse, with FLANKED on the badge.
const coverFeel = { edge: null, badge: null, side: '', flank: null, on: null };
const FLANK = { dot: 0.35 }; // (the shooter's way less than this along the way into the wall: not covered)
function updateCoverFeel(C, inCover) {
  if (!coverFeel.edge) {
    coverFeel.edge = document.createElement('div'); coverFeel.edge.id = 'coverEdge';
    (document.getElementById('playHud') ?? document.body).appendChild(coverFeel.edge);
    coverFeel.badge = document.createElement('div'); coverFeel.badge.id = 'coverBadge';
    coverFeel.badge.innerHTML = '<svg viewBox="0 0 24 28"><path d="M12 1 L22 4.5 Q22 19 12 26.5 Q2 19 2 4.5 Z"/><rect x="7" y="13" width="10" height="3.4"/></svg><b>IN COVER</b>';
    (document.querySelector('.hp-me .card') ?? document.getElementById('playHud') ?? document.body).appendChild(coverFeel.badge);
  }
  const on = inCover && !ctl.dead;
  let side = '', flank = false;
  if (on) {
    const cy = yaw + Math.PI, rx = -Math.cos(cy), rz = Math.sin(cy), fx = Math.sin(cy), fz = Math.cos(cy);
    const wr = -C.n.x * rx - C.n.z * rz, wf = -C.n.x * fx - C.n.z * fz; // (the way into the wall, on the camera's right / ahead)
    side = Math.abs(wr) > Math.abs(wf) ? (wr > 0 ? 'r' : 'l') : wf > 0 ? 'f' : 'b';
    if (ctl.underFire && ctl.threat?.at) {
      const p = hero.root.position, tx = ctl.threat.at.x - p.x, tz = ctl.threat.at.z - p.z, tl = Math.hypot(tx, tz) || 1;
      flank = (tx * -C.n.x + tz * -C.n.z) / tl < FLANK.dot;
    }
  }
  if (on !== coverFeel.on) { coverFeel.on = on; document.body.classList.toggle('in-cover', on); }
  if (side !== coverFeel.side) { coverFeel.side = side; coverFeel.edge.dataset.side = side; }
  if (flank !== coverFeel.flank) { coverFeel.flank = flank; document.body.classList.toggle('flanked', flank); coverFeel.badge.querySelector('b').textContent = flank ? 'FLANKED' : 'IN COVER'; if (flank) buzz(30); }
}

function updatePlay(dt) {
  syncGun();
  showCoords();
  const inp = ctl.input;
  if ((hero.holstered && !ctl.move?.ledge?.on) || hero.rifleGone) inp.aim = false; // nothing to aim with the rifle on the back or on the ground (hanging from a ledge, aiming brings it out: controller LEDGE)
  // Keyboard or joystick -> camera-relative move input.
  let mx = 0, my = 0;
  if (held(keys, 'forward')) my += 1;
  if (held(keys, 'back')) my -= 1;
  if (held(keys, 'right')) mx += 1;
  if (held(keys, 'left')) mx -= 1;
  if (mx || my) {
    const l = Math.hypot(mx, my) / 0.9; // keyboard = run; Shift sprints, Alt walks
    mx /= l; my /= l;
  } else {
    mx = touch.stick.x; // phone: push the stick all the way up to sprint
    my = touch.stick.y;
  }
  inp.moveX = mx;
  inp.moveY = my;
  inp.sprint = held(keys, 'sprint');
  ctl.autoVault = settings.autoVault !== false; // (Settings › Auto vault: the controller's VAULT.auto)
  inp.walk = held(keys, 'walk');
  inp.jumpHeld = held(keys, 'jump') || jumpTouch;
  inp.peek = peek;
  if (bench?.running) driveBench(dt, inp);
  if (ctl.sky) updateDrop(dt);
  // Climbing down off an edge (controller CLIMB_DOWN): the camera swung round behind the body as it turns to the
  // wall, so the hang isn't hidden behind the top it came from.
  { const m = ctl.move; if (m?.kind === 'hang' && m.down && m.t < (m.tm?.catch ?? 0.5) + 0.4) { const d = m.down.to - Math.PI - yaw; yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-7 * dt)); } }

  if (stunT > 0) { // (thrown off balance by a blast: no moving, shooting or jumping for a moment)
    stunT -= dt;
    const I = ctl.input, keep = [I.moveX, I.moveY, I.fire, I.jump, I.sprint];
    I.moveX = I.moveY = 0; I.fire = I.jump = I.sprint = false;
    ctl.update(dt, yaw + Math.PI);
    [I.moveX, I.moveY, I.fire, I.jump, I.sprint] = keep;
  } else ctl.update(dt, yaw + Math.PI);
  updateCoverUi(dt);
  if (ctl.sky?.dYaw) { yaw += ctl.sky.dYaw; ctl.sky.dYaw = 0; } // (the camera turns with the dive's turns)
  if (ctl.sky?.phase === 'roll') pitch += (0.32 - pitch) * (1 - Math.exp(-4 * dt)); // (eases up off the ground to watch the roll)
  stateEl.textContent = (ctl.busy || ctl.state).replace(/_/g, ' ');
  kick *= Math.exp(-14 * dt);
  fovPunch *= Math.exp(-12 * dt);
  sprintKick *= Math.exp(-CAM_FEEL.sprintKick.back * dt);
  // Recoil recovery: once the trigger is released, the aim settles back down part of the way.
  if (!inp.fire && recoilDebt > 0) {
    const r = recoilDebt * (1 - Math.exp(-7 * dt));
    pitch += r;
    recoilDebt -= r;
  }

  // Aiming: a click and a light buzz, then the view moves into the sight
  // (0.18 s in, 0.12 s out). Not while reloading, throwing, bandaging or in the air;
  // the sight comes back up afterwards if aim is still on.
  if (inp.aim && !wasAim) { play('aimIn', { volume: 0.55, wet: 0.05, echo: 0 }); buzz(8); }
  else if (!inp.aim && wasAim) play('aimOut', { volume: 0.3, wet: 0.05, echo: 0 });
  wasAim = inp.aim;
  const sightView = settings.aimView !== 'shoulder';
  const adsWanted = sightView && inp.aim && !freeLook && !ctl.sky && !ctl.dead && !ctl.reloading && !ctl.healing && !ctl.busy && !gren.active;
  { const [tin, tout] = gunNow().ads ?? ADS_TIME; adsT = adsWanted ? Math.min(1, adsT + dt / tin) : Math.max(0, adsT - dt / tout); } // (each gun's own: GUNS[].ads)
  ads = adsT * adsT * (3 - 2 * adsT);
  adsEye = SIGHTS[viewSight()].third ? 0 : ads;
  scopeFireTick(dt);
  // Holding the rifle up: a slow breathing drift, steadier crouched, steadier still lying down, more when moving.
  swayT += dt;
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  // The sniper's scope: Shift holds the breath, the sway all but stops for 3 s; then it shakes for 2 s (and can't
  // be held again until then and Shift let go).
  const scopeS = SIGHTS[viewSight()];
  breath.holding = scopeS.kind === 'sniper' && ads > 0.8 && inp.sprint && breath.tired <= 0 && breath.left > 0 && !breath.spent;
  if (breath.holding) { breath.left -= dt; if (breath.left <= 0) { breath.tired = 2; breath.spent = true; play('huff', { volume: 0.5, wet: 0, echo: 0 }); } }
  else { breath.left = Math.min(3, breath.left + dt * (breath.tired > 0 ? 0.5 : 0.9)); breath.tired = Math.max(0, breath.tired - dt); }
  if (!inp.sprint) breath.spent = false;
  const breathK = breath.holding ? 0.08 : breath.tired > 0 ? 2.2 : 1;
  // (the gun rested on a ledge: steadier, MOUNT; out of breath after a sprint or a climb: more, controller TIRED)
  mountK += ((ctl.mounted ? 1 : 0) - mountK) * (1 - Math.exp(-8 * dt));
  crossEl?.classList.toggle('braced', mountK > 0.5);
  const tiredK = 1 + Math.max(0, (ctl.exert ?? 0) - 0.25) * 2.2;
  const amp = (ctl.prone ? 0.0006 : ctl.crouched ? 0.0012 : 0.0025) * (moving ? 2.5 : 1) * ads * scopeS.sway * breathK * (1 - (1 - MOUNT.sway) * mountK) * tiredK;
  const swayYaw = (Math.sin(swayT * 0.9) + 0.3 * Math.sin(swayT * 2.3)) * amp;
  const swayPitch = Math.sin(swayT * 1.3 + 1) * amp * 0.7;

  // Close over-the-shoulder camera; zooms in while aiming.
  const aim = inp.aim ? 1 : 0;
  camDt = dt;
  // (a vault's landing: the dip, by how far it came down)
  { const m = vaulting() ? ctl.move : null;
    if (vaultWas && !m && ctl.grounded) camHeight.kick(Math.sqrt(2 * 18 * Math.max(0, vaultWas.over - hero.root.position.y)));
    vaultWas = m;
  }
  if (!vaulting()) { const on = (ctl.sliding || (ctl._gaitNow === 'sprint' && moving && !ctl.crouched)) && ctl.grounded && !aim && !ctl.sky && !ctl.dead && !ctl.dodge && !ctl.move && !ctl.prone ? 1 : 0;
    sprintCam += (on - sprintCam) * (1 - Math.exp(-(on ? SPRINT_CAM.in : SPRINT_CAM.out) * dt));
    if (on && !sprintWas) sprintKick = 1; // (the sprint's first push: CAM_FEEL.sprintKick)
    sprintWas = on;
    const turn = dt > 0 ? THREE.MathUtils.euclideanModulo(yaw - lastYaw + Math.PI, Math.PI * 2) - Math.PI : 0; lastYaw = yaw;
    const leanWant = THREE.MathUtils.clamp((dt > 0 ? turn / dt : 0) * SPRINT_CAM.lean, -SPRINT_CAM.leanMax, SPRINT_CAM.leanMax) * sprintCam;
    sprintLean += (leanWant - sprintLean) * (1 - Math.exp(-5 * dt)); } else lastYaw = yaw; // (vaulting: the sprint's view held)
  // (aiming in: a short blur on the way, then the view settles: AIM_CAM)
  if (adsT >= 1 && adsWas < 1) aimSettle = 0;
  adsWas = adsT; aimSettle += dt;
  shotPush *= Math.exp(-AIM_CAM.shotBack * dt);
  const aimBlur = adsWanted && adsT < 1 ? AIM_CAM.blur * 4 * adsT * (1 - adsT) : 0;
  speedBlur?.set(settings.shake !== false && settings.motion !== 'reduced' ? Math.max(sprintCam, aimBlur) : 0);
  wallSlideFx(dt);
  slideDust(dt);
  { const f = !ctl.grounded && !ctl.move && !ctl.sky && !ctl.dead ? THREE.MathUtils.clamp((-ctl.vy - FALL_CAM.from) / (FALL_CAM.full - FALL_CAM.from), 0, 1) : 0;
    fallCam += (f - fallCam) * (1 - Math.exp(-(f > fallCam ? FALL_CAM.in : FALL_CAM.out) * dt));
    camHeight.big = settings.shake !== false; }
  otsK = SIGHTS[viewSight()].third ? ads : 0;
  thirdFov += (baseFov() + fppK * FPP_CAM.fov - aim * 15 + otsK * OTS_AIM.fov + (ctl.sky?.phase === 'fall' ? ctl.sky.dive * 22 : 0) + (sprintCam * SPRINT_CAM.fov * (1 + 0.6 * (hero.tacSprint ?? 0)) + sprintKick * (1 - sprintKick) * 4 * CAM_FEEL.sprintKick.fov + fallCam * FALL_CAM.fov) * motionK() - thirdFov) * (1 - Math.exp(-10 * dt)); // (wider diving: the speed)
  const p = pitch - kick + swayPitch;
  const proneK = Math.min(1, Math.max(0, (stanceDrop - 0.45) / 0.35)); // 0 crouched or up, 1 lying down
  const CAM = CAMERAS[settings.camera] ?? CAMERAS.pubg;
  // In the drop the camera stands well back: round the plane, behind the falling body (a little closer diving).
  const sp = ctl.sky?.phase;
  const diveK = sp === 'fall' ? ctl.sky.dive : 0;
  skyCam += ((sp === 'plane' ? 7 : sp === 'fall' ? 3.4 - diveK * 0.9 : sp === 'roll' ? 2.2 : 0) - skyCam) * (1 - Math.exp(-(sp === 'plane' || !sp ? 20 : 3) * dt));
  // Rolling or sliding the camera eases back (DODGE_CAM) and its aim drops with the body, to see it all go.
  dodgeCam += ((ctl.dodge ? 1 : 0) - dodgeCam) * (1 - Math.exp(-(ctl.dodge ? 6 : 2.5) * dt));
  { const hk = (ctl.move?.kind === 'hang' && !(ctl.move.ledge?.on && ctl.input.aim)); hangCam += ((hk ? 1 : 0) - hangCam) * (1 - Math.exp(-(hk ? 6 : 2.5) * dt)); }
  const dist = CAM.dist - aim * CAM.aimIn + proneK * (0.45 - aim * 0.25) + skyCam + dodgeCam * DODGE_CAM.back + hangCam * HANG_CAM.back + sprintCam * SPRINT_CAM.back + fallCam * FALL_CAM.back - AIM_CAM.in * ads * aimClose + OTS_AIM.back * otsK + shotPush; // lying down: a little further back, to see over the body
  const vy = yaw + swayYaw;
  lookDir.set(-Math.sin(vy) * Math.cos(p), -Math.sin(p), -Math.cos(vy) * Math.cos(p)); // where the player aims
  viewDir.copy(lookDir);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  // Lower crouched, and close to the ground lying down (eased, so getting down and up is smooth).
  stanceDrop += ((ctl.prone ? 0.8 : ctl.crouched ? 0.45 : 0) - stanceDrop) * (1 - Math.exp(-(ctl.prone || stanceDrop > 0.5 ? 4 : 30) * dt));
  camUp += (CAM.up * (1 - aim) - camUp) * (1 - Math.exp(-10 * dt));
  aimClose += ((settings.aimCam === 'high' ? 0 : 1) - aimClose) * (1 - Math.exp(-8 * dt));
  pivot.copy(focus).y += 1.68 - stanceDrop + camUp + dodgeCam * DODGE_CAM.up + fallCam * FALL_CAM.up - AIM_CAM.drop * ads * (1 - proneK) * aimClose + OTS_AIM.up * otsK * (1 - proneK);
  rollDip *= Math.exp(-7 * dt); stepKick *= Math.exp(-STEP_KICK.decay * dt);
  pivot.y -= rollDip * 0.1 + sprintCam * SPRINT_CAM.down + (settings.shake !== false ? stepKick * STEP_KICK.dip : 0); // (a roll's hard contact: a small dip)
  if (sp === 'plane') pivot.copy(skyDrop.plane.position).y += 0.8;
  // (From where the body is now, after this frame's move: falling 20-30 m/s, last frame's would leave it behind.)
  else if (sp === 'fall') pivot.copy(hero.root.position).y += 1.1; // (the body in the middle)
  // Lying down, the camera looks over the head and shoulders rather than down the length of the body.
  if (proneK > 0) pivot.addScaledVector(_fwdFlat.set(lookDir.x, 0, lookDir.z).normalize(), 0.45 * proneK);
  // Squeezed (a narrow lane, between walls): the camera comes in behind the head and up a little (no higher
  // than a ceiling allows), rather than pressing in over the shoulder until the head has to be hidden.
  headAt.copy(pivot);
  if (squeeze > 1e-3 && !sp) pivot.y += Math.max(0, Math.min(squeeze * SQUEEZE.up, solids.ceilingAt(pivot.x, pivot.z, pivot.y) - pivot.y - 0.25));
  orbitCentre.copy(pivot);
  // Over the shoulder: the camera sits to the right, so the player stands left
  // of the crosshair. Aiming always steps a little further right.
  sideOffset += ((CAM.side + aim * (0.3 + AIM_CAM.side * aimClose) - OTS_AIM.side * otsK + sprintCam * SPRINT_CAM.side * (1 - aim)) * (1 - squeeze * (1 - aim)) * shoulder.update(dt) * (1 - hangCam) - sideOffset) * (1 - Math.exp(-10 * dt));
  pivot.addScaledVector(right, sideOffset + hero.peek * PEEK_CAM.side); // peeking moves the camera with the head
  aimFromCam.copy(pivot).addScaledVector(lookDir, -dist);
  aimFromCam.y = THREE.MathUtils.clamp(aimFromCam.y, 0.3, CAM_TOP);
  // First person (the Camera setting): the view at the player's eyes, in front of the head (hidden), the body and
  // the gun below; back to third person for the drop, death and free look (eased between, FPP_CAM).
  fppK += (((settings.camera === 'first' && !sp && !ctl.dead && !freeLook) ? 1 : 0) - fppK) * (1 - Math.exp(-FPP_CAM.ease * dt));
  if (fppK < 1e-3) fppK = 0;
  if (fppK > 0) {
    hero.bones.Head.getWorldPosition(fppEye);
    _fwdFlat.set(lookDir.x, 0, lookDir.z).normalize();
    fppEye.addScaledVector(_fwdFlat, FPP_CAM.ahead).addScaledVector(right, hero.peek * PEEK_CAM.side * 0.5).y += FPP_CAM.up;
    if (settings.shake !== false) fppEye.y -= stepKick * STEP_KICK.dip; // (each footfall: a small dip)
    fppSmooth.lerp(fppEye, fppSnap ? 1 : 1 - Math.exp(-FPP_CAM.follow * dt)); fppSnap = false; // (the head's bob, softened)
    aimFromCam.lerp(fppSmooth, fppK);
  } else fppSnap = true;
  // Under a low ceiling (the stairwell, under the leaning pillow, a drawer): the camera goes down under it
  // rather than coming in (which cut the head off at the top of the view), and the view tilts up to keep the
  // head in it (LOW_CAM). From a height a little under the camera, so a step behind doesn't count.
  if (!sp && fppK < 0.5) {
    const from = Math.max(focus.y + 0.3, Math.min(orbitCentre.y, aimFromCam.y) - 0.9);
    const roof = Math.min(solids.ceilingAt(orbitCentre.x, orbitCentre.z, from), solids.ceilingAt(aimFromCam.x, aimFromCam.z, from));
    const lowWant = THREE.MathUtils.clamp(aimFromCam.y + LOW_CAM.room - roof, 0, Math.max(0, aimFromCam.y - focus.y - LOW_CAM.min));
    lowCam += (lowWant - lowCam) * (1 - Math.exp(-(lowWant > lowCam ? LOW_CAM.down : LOW_CAM.up) * dt));
  } else lowCam = 0;
  aimFromCam.y -= lowCam;
  lowTilt = Math.atan2(lowCam, Math.max(0.5, dist)) * LOW_CAM.tilt;
  const want = aimFromCam.distanceTo(orbitCentre);
  if (fppK < 0.98) { keepCamOut(orbitCentre, aimFromCam); keepOutOfFurniture(orbitCentre, aimFromCam); } // (at the eyes: inside the body's own clearance already)
  // (How squeezed: by how far in from where it would be the walls put it, below SQUEEZE.from m.)
  const got = aimFromCam.distanceTo(orbitCentre);
  const sq = got < want - 0.05 ? THREE.MathUtils.clamp((SQUEEZE.from - got) / (SQUEEZE.from - SQUEEZE.full), 0, 1) : 0;
  squeeze += (sq - squeeze) * (1 - Math.exp(-(sq > squeeze ? 8 : 2) * dt));
  // Free look: orbit round the player (centred, a little further out); eases back when it ends.
  freeK += ((freeLook ? 1 : 0) - freeK) * (1 - Math.exp(-8 * dt));
  if (!freeLook) { const e = 1 - Math.exp(-7 * dt); freeYaw -= freeYaw * e; freePitch -= freePitch * e; }
  if (freeK > 1e-3 || Math.abs(freeYaw) > 1e-3 || Math.abs(freePitch) > 1e-3) {
    const cy = vy + freeYaw, cp = THREE.MathUtils.clamp(p + freePitch, -0.6, 1.2);
    camDir.set(-Math.sin(cy) * Math.cos(cp), -Math.sin(cp), -Math.cos(cy) * Math.cos(cp));
    pivot.lerp(orbitCentre, freeK);
    camera.position.copy(pivot).addScaledVector(camDir, -(dist + 1.1 * freeK));
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.3, CAM_TOP);
    keepCamOut(orbitCentre, camera.position, 'free');
    camera.lookAt(_lookAt.copy(camera.position).add(camDir));
  } else {
    // (Straight along the aim, whatever the walls did to the camera's distance: looking at a point ahead of the
    // pivot, a camera pushed in, and so sideways too, turned the view as it moved.)
    camera.position.copy(aimFromCam);
    camera.lookAt(_lookAt.copy(camera.position).add(lookDir));
  }
  // Standing rolls: the view leans a little with the body (into a roll to the side; a touch, forward or back).
  if (ctl.dodge?.kind === 'stand' || ctl.dodge?.kind === 'land') { const d = ctl.dodge; camera.rotateZ(Math.sin(Math.PI * Math.min(1, d.t / d.len)) * (d.dir === 'l' ? 0.05 : d.dir === 'r' ? -0.05 : 0.02)); }
  if (lowTilt > 1e-4) camera.rotateX(lowTilt);
  if (fallCam > 1e-3) camera.rotateX(-FALL_CAM.tilt * fallCam); // (falling: a look down towards the ground)
  if (Math.abs(sprintLean) > 1e-4) camera.rotateZ(sprintLean); // (sprinting: into the turn)
  updateFades(camera.position, headAt, _chest.copy(headAt).setY(headAt.y - 0.7), dt, !sp && ads < 0.5 && fppK < 0.5, _feetAt.copy(hero.root.position));
  thirdPos.copy(camera.position);
  // Where the crosshair points: the ground, or far away into the sky (seen
  // from the eye behind the sight when aiming through it).
  aimRay.copy(lookDir);
  if (lowTilt > 1e-4) aimRay.applyAxisAngle(right, lowTilt * (1 - adsEye)); // (the crosshair is where the view looks)
  rayFrom.lerpVectors(aimFromCam, lastEye, adsEye);
  // (From level with the player, not the camera: furniture between them fades and is no longer a wall the
  // camera stays in front of, so the crosshair's ray mustn't stop at it.)
  rayFrom.addScaledVector(aimRay, Math.max(0, _lookAt.subVectors(headAt, rayFrom).dot(aimRay)) * (1 - adsEye));
  rayTarget(aimPoint, rayFrom, aimRay);
  // The body aims along the crosshair's line at a point at least AIM_POSE.near away: with the crosshair on
  // something right in front (a sofa cushion a metre off), aiming at the hit itself bent the body back and up,
  // and as the crosshair slid on and off its edge the aim jumped between it and the far wall, so the body
  // shook. Eased a little too. (The shot itself still goes to aimPoint.)
  const poseAt = rayFrom.distanceTo(aimPoint) < AIM_POSE.near ? _poseAt.copy(rayFrom).addScaledVector(aimRay, AIM_POSE.near) : aimPoint;
  _poseDir.copy(poseAt).sub(hero.rifle.getWorldPosition(aimFrom)).normalize();
  if (!hero.aimDir) hero.aimDir = _poseDir.clone();
  else hero.aimDir.lerp(_poseDir, 1 - Math.exp(-AIM_POSE.ease * dt)).normalize();
  if (ctl.shotFired) { ctl.shotFired = false; fire(inp); }
  if (ctl.dryFired) { ctl.dryFired = false; play('dryFire', { volume: 0.8, wet: 0.05, echo: 0, rate: rand(0.97, 1.03) }); buzz(8); } // (empty: a dry click)
  updateGrenadeAim(dt);
  const up = hero.upper;
  // The Change gun button names the gun it changes to.
  const swapTo = GUN_NAME[hero.backGun?.userData.gun] ?? 'Thompson';
  if (swapLbl && swapLbl.textContent !== swapTo) swapLbl.textContent = swapTo;
  gearDrops?.update(vitals.hp <= 0);
  if (!online) fallen(dt);
  if (lootBoxes) { // (opened by whoever walks up: you, a CPU soldier)
    boxPeople.length = 0;
    if (!ctl.dead && !ctl.sky) boxPeople.push({ pos: hero.root.position });
    for (const e of enemies) if (!e.dead && !e.ctl.sky) boxPeople.push({ pos: e.root.position });
    lootBoxes.update(dt, boxPeople);
  }
  nadeAuto();
  stamHud();
  hud.update(dt, {
    v: vitals,
    healP: ctl.healing ? ctl.healing.t / ctl.healing.dur : null,
    reloadP: reloadProgress(),
    cook: gren.active && !gren.thrown ? Math.max(0, GREN_MAX - gren.cook) : null,
    nade: { kind: nadeKind, n: nadeLeft() },
    aimOn: inp.aim,
    crouchOn: ctl.crouched,
    proneOn: ctl.prone,
    peek,
    healAdd: HEAL_HP,
    inv: { hand: hero.holstered || hero.rifleGone ? null : inv.a, slots: inv.s, optics: inv.o },
  });
  hudPro.update(dt);
  actionsEl.classList.toggle('idle', performance.now() - lastButtonTouch > 3000);
}

// One bullet: tracer from the muzzle towards the crosshair (with a little
// spread), sound, casing, recoil.
let burstShots = 0;
// The two guns. interval: seconds between shots; climb: how hard the aim kicks up; kick: how far the
// gun jumps back in the hands; low: rounds left at which the count shows under the sight; damage per
// hit (twice that to the head). The pistol is semi-automatic (a shot per pull of the trigger).
// Aiming in and out, s (GUNS[].ads: [in, out]): light guns come up fast, the scoped rifle slowly.
const ADS_TIME = [0.18, 0.12];
const GUNS = {
  // .45 submachine gun: fast, heavy rounds, a deep thud.
  tommy: { interval: GUN.tommy.interval, ads: [0.2, 0.13], climb: 1.15, kick: 1.1, sound: 'gun', rate: 1, volume: 0.85, low: 12, damage: GUN.tommy.damage, shake: 0.009, punch: 0.8, buzz: 8 },
  // The pistol: a sharp crack, a hard kick in the hands, real rounds (no plasma), brass thrown out.
  pistol: { interval: GUN.pistol.interval, ads: [0.13, 0.09], climb: 1.6, kick: 1.3, sound: 'pistol', rate: 1, volume: 0.75, low: 4, damage: GUN.pistol.damage, shake: 0.012, punch: 1.3, buzz: 14 },
  // The SMG: full auto and quick, light rounds, a higher snappier report than the Thompson's, little climb.
  smg: { interval: GUN.smg.interval, ads: [0.15, 0.1], climb: 0.9, kick: 0.8, sound: 'gun', rate: 1.28, volume: 0.7, low: 8, damage: GUN.smg.damage, shake: 0.007, punch: 0.6, buzz: 6 },
  // The Toastanator: a toaster made an SMG, popping slices of toast as fast as the SMG fires. Its heat (TOAST, the
  // same on the server) makes each slice cold, hot or burnt (more damage, and a burnt one burns); at the top it
  // overheats and jams a moment (toastTick). Its slices fly slower than rounds (weapons/toastFx.js); 55 m.
  toaster: { interval: GUN.toaster.interval, ads: [0.16, 0.1], climb: 0.7, kick: 0.7, sound: 'toaster', rate: 1, volume: 0.75, low: 8, damage: GUN.toaster.damage, range: GUN.toaster.range, shake: 0.006, punch: 0.5, buzz: 5, toast: true },
  // Bolt-action sniper rifle: one heavy round, a long white streak, the bolt worked between shots; dead accurate
  // through its 4x scope, wild from the hip.
  sniper: { interval: GUN.sniper.interval, ads: [0.32, 0.18], climb: 4.5, kick: 2.6, sound: 'sniper', rate: 1, volume: 1, low: 1, damage: GUN.sniper.damage, shake: 0.03, punch: 4, buzz: 40, heavy: true },
  // The pump shotgun: a 12 gauge, nine 00-buckshot pellets in a wide cone that only carries 26 m; a big flash and
  // smoke at the muzzle, the pump racked after each shot, five shells in its tube.
  shotgun: { interval: GUN.shotgun.interval, ads: [0.22, 0.14], climb: 3.2, kick: 2.2, sound: 'shotgun', rate: 1, volume: 1, low: 1, damage: GUN.shotgun.damage, pellets: GUN.shotgun.pellets, cone: 0.05, range: GUN.shotgun.range, shake: 0.03, punch: 3, buzz: 40 },
};
const GUN_NAME = { tommy: 'Thompson', pistol: 'Pistol', sniper: 'Sniper Rifle', shotgun: 'Pump Shotgun', smg: 'SMG', toaster: 'Toastanator' };
// The Toastanator's heat (net/protocol.js TOAST): its state (toastFire), the stage of the slice being fired, whether
// it's jammed (the controller won't fire: ctl.jammed). Each frame (toastTick): the jam starting and clearing (its
// sounds, a shake, the lever's ding), the gun's glow, smoke, sparks and steam (weapons/toastFx.js heat).
const toastSt = {};
let toastStage = 0, toastWasJam = false;
let toastClock = 0; // (game time: a paused game doesn't cool it)
const toastNow = () => toastClock;
function toastTick(dt) {
  toastClock += dt;
  const now = toastNow(), held = gunInHands === 'toaster' && !!hero.rifle, jam = now < (toastSt.jam ?? -Infinity);
  ctl.jammed = held && jam;
  if (jam && !toastWasJam) { // (overheated: the buzz, sparks and steam, a jolt in the hands)
    play('toastJam', { volume: 0.8, pos: muzzlePos, camera, wet: 0.2, echo: 0.2 });
    effects.shake = Math.max(effects.shake, 0.012); buzz(60);
  }
  if (!jam && toastWasJam) play('toastDing', { volume: 0.7, pos: muzzlePos, camera, wet: 0.2, echo: 0.1 }); // (cool again: ding)
  toastWasJam = jam;
  const h = toastHeat(toastSt, now);
  // Nearly overheated: two quick beeps (once, until it's cooled a way).
  if (held && !jam && h > 0.86 && !toastBeeped) { toastBeeped = true; play('toastBeep', { volume: 0.55 }); }
  if (h < 0.7 || jam) toastBeeped = false;
  // Jammed: the palm slapped on its side just as it clears (or sooner: reload pressed, toastSlapNow).
  if (held && jam && !toastSlapping && toastSt.jam - now < SLAP.dur * SLAP.hit + 0.02) toastSlapNow(false);
  if (!jam) toastSlapping = false;
  toasterHum(held && mode === 'play' ? (jam ? 1 : h) : 0); // (its elements humming, louder as it heats)
  const rig = held ? gunFx.toast.heat(hero.rifle, h, jam, dt, { reload: gunAnim?.reload ?? null, inspect: gunAnim?.inspectP ?? -1, hand: hero.bones?.LeftHand ?? null }) : null;
  if (gunAnim) gunAnim.extra = rig?.pose ?? null; // (its rattle and buzz in the hands)
  toastHud(held && mode === 'play' && !ctl.dead, h, jam);
}
// What others are told of yours (t 'st' ts): its heat, jam, how far through a reload, a slap, an inspect.
function toastState() {
  const now = toastNow(), jam = toastSt.jam > now;
  return packToast({ h: jam ? 1 : toastHeat(toastSt, now), jam, reload: gunAnim?.reload ? gunAnim.reload.p : -1, tactical: !!gunAnim?.reload?.tactical, slap: gunAnim && gunAnim.slapT >= 0 ? gunAnim.slapT / SLAP.dur : -1, inspect: gunAnim?.inspectP ?? -1 });
}
// Its heat on screen: an arc right of the crosshair (green, amber past hot, red past burnt), pulsing near
// overheating; jammed, JAMMED, and the first few times how to clear it sooner (a slap: reload).
const toastHeatEl = document.getElementById('toastHeat');
let toastHudLast = '', toastJams = +(localStorage.getItem('battle.toastJams') ?? 0), toastJamSeen = false;
function toastHud(show, h, jam) {
  if (!toastHeatEl) return;
  if (jam && !toastJamSeen) { toastJamSeen = true; toastJams++; try { localStorage.setItem('battle.toastJams', String(toastJams)); } catch { /* (private mode) */ } }
  if (!jam) toastJamSeen = false;
  const hint = jam && toastJams <= 3 && !toastSlapping ? (isTouch ? 'JAMMED  ·  TAP RELOAD TO SLAP IT' : 'JAMMED  ·  PRESS R TO SLAP IT') : jam ? 'JAMMED' : '';
  const k = show ? `${Math.round(h * 40)}|${jam}|${hint}|${h > 0.86}` : 'off';
  if (k === toastHudLast) return;
  toastHudLast = k;
  toastHeatEl.hidden = !show || h < 0.02;
  if (toastHeatEl.hidden) return;
  const fg = toastHeatEl.querySelector('.fg');
  fg.style.strokeDashoffset = String(41 * (1 - Math.min(1, h)));
  toastHeatEl.style.setProperty('--th', h >= TOAST.burnt ? '#ff5a2a' : h >= TOAST.hot ? '#ffb02a' : '#6fd35a');
  toastHeatEl.classList.toggle('warn', !jam && h > 0.86);
  toastHeatEl.classList.toggle('jam', jam);
  toastHeatEl.querySelector('.tx').textContent = hint;
}
let toastBeeped = false, toastSlapping = false;
// The left palm slapped on the jammed Toastanator's side: steam bursts out, sparks fly, the dial spins. Pressed
// (reload while jammed: quick), the jam clears sooner (net/protocol.js toastSlap; the server is told).
function toastSlapNow(quick) {
  if (toastSlapping || !gunAnim) return;
  if (!gunAnim.slap(() => {
    const rig = gunFx.toast.held.get(hero.rifle)?.rig;
    rig?.slapped();
    gunFx.toast.slapFx(hero.rifle);
    effects.shake = Math.max(effects.shake, 0.008); buzz(30);
    if (quick && toastSlap(toastSt, toastNow()) && online) online.send({ t: 'toastSlap' });
  })) return;
  toastSlapping = true;
}
// Things done a moment after a shot (the sniper's bolt): [seconds left, fn].
const afterShot = [];
const after = (sec, fn) => afterShot.push([sec, fn]);
function updateAfterShot(dt) { for (let i = afterShot.length - 1; i >= 0; i--) if ((afterShot[i][0] -= dt) <= 0) { const f = afterShot[i][1]; afterShot.splice(i, 1); f(); } }
const SNIPER_PORT = new THREE.Vector3(0.03, 0.05, 0.02);
const gunNow = () => GUNS[hero.rifle.userData.gun] ?? GUNS.tommy;
// Keep the ammo, fire rate and sight in step with the gun in the hands.
let gunInHands = null, gunKey = null; // (null: set on the first frame)
function syncGun() {
  const g = GUNS[hero.rifle.userData.gun] ? hero.rifle.userData.gun : 'tommy', key = 's' + (inv.a ?? 0);
  if (g === gunInHands && key === gunKey) return;
  gunInHands = g; gunKey = key;
  document.body.classList.toggle('gun-shotgun', g === 'shotgun'); // (its crosshair: a ring, the spread of its pellets)
  vitals.useGun(g, key);
  ctl.fireInterval = GUNS[g].interval;
}
// How far a shot is thrown off the aim (radians): more on the move and in a long burst, less aimed,
// crouched or lying down.
// Shooting blind from cover: the spread this many times wider, and this much more (rad).
const COVER_BLIND = { k: 3, add: 0.035 };
function aimSpread(inp, moving) {
  let spread = 0.004 + (moving ? 0.018 : 0) + Math.min(0.02, burstShots * 0.0015);
  if (inp.aim) spread *= 0.5;
  if (ctl.crouched) spread *= 0.7;
  if (ctl.prone) spread *= 0.5;
  return spread;
}
function fire(inp) {
  fightNow();
  const G = gunNow();
  hero.muzzle.getWorldPosition(muzzlePos);
  const moving = Math.hypot(inp.moveX, inp.moveY) > 0.15;
  let spread = aimSpread(inp, moving);
  if (G.heavy) spread = ads > 0.85 ? 0.0004 + sKick.v * 0.03 : spread * 3; // (the sniper: through the scope, dead on once settled)
  else spread += sKick.v * 0.004;
  sKick.v = Math.min(1.4, sKick.v + (G.heavy ? 1 : G.pellets ? 0.7 : 0.3) * (1 - ADS_RECOIL.reticle * ads)); sKick.settle = G.heavy ? 0.5 : G.pellets ? 0.3 : 0.16; sKick.side = rand(-1, 1);
  burstShots++;
  // Through the sight, the shot goes where the red dot is.
  const aimAt = adsEye > 0.5 ? dotPoint : aimPoint;
  _aimDir.copy(aimAt).sub(muzzlePos).normalize();
  // From the muzzle, unless something (a sofa's edge, a wall's corner) is between it and what the crosshair is on
  // while the eye sees past it: then from the eye, so the shot goes where you see it go (SHOT_FROM_EYE).
  shotFrom.copy(muzzlePos);
  const toAim = muzzlePos.distanceTo(aimAt);
  if (toAim > SHOT_FROM_EYE.min && solids.ray(muzzlePos, _aimDir, toAim, 'shot') < toAim - SHOT_FROM_EYE.slack) {
    // (the sight's eye or the crosshair's ray, then the camera itself: the first near the player that sees it)
    const p = hero.root.position;
    for (const eye of [adsEye > 0.5 ? lastEye : rayFrom, camera.position]) {
      const toEye = eye.distanceTo(aimAt);
      _eyeDir.copy(aimAt).sub(eye).normalize();
      if (Math.hypot(eye.x - p.x, eye.z - p.z) < SHOT_FROM_EYE.reach && Math.abs(eye.y - p.y - 1) < 1.8 && solids.ray(eye, _eyeDir, toEye, 'shot') >= toEye - SHOT_FROM_EYE.slack) { shotFrom.copy(eye); _aimDir.copy(_eyeDir); break; }
    }
  }
  // Shooting blind from behind cover (player/cover.js, controller _coverMove): out over its top or round its edge,
  // wherever the crosshair is, and much wilder (COVER_BLIND).
  // Hanging from a ledge, one-handed: wilder (controller LEDGE.spread).
  if (ctl.move?.ledge?.on) spread = spread * LEDGE.spread.k + LEDGE.spread.add;
  if (ctl.cover?.blind) {
    shotFrom.copy(ctl.cover.shot);
    _aimDir.copy(aimAt).sub(shotFrom).normalize();
    spread = spread * COVER_BLIND.k + COVER_BLIND.add;
  }
  if (G.toast) { // (the Toastanator: which slice this is; jammed, nothing - the controller shouldn't have fired)
    toastStage = toastFire(toastSt, toastNow());
    if (toastStage < 0) return;
    fireToast(G, spread, aimAt);
    tel.shot('toaster', 0, false); // (its hit, if any, comes as the slice gets there: toastLanded)
  } else {
    const n = G.pellets ?? 1;
    let hits = 0, heads = 0, kills = 0, limbs = 0;
    for (let k = 0; k < n; k++) {
      const r = shootRound(G, spread + (G.cone ?? 0), k, n);
      if (r) { hits++; if (r.head) heads++; if (r.kill) kills++; if (r.limb) limbs++; }
    }
    if (hits) hitMark(hits, { head: heads > 0, kill: kills > 0, heavy: !!G.heavy, limb: limbs === hits });
    tel.shot(gunInHands ?? 'tommy', heads ? 2 : hits ? 1 : 0, kills > 0); // (one trigger pull, whatever the pellets did; online the server's confirm adds the hit)
  }
  if (G.punch) fovPunch = G.punch;
  if (G.shake) effects.shake = Math.max(effects.shake, G.shake);
  if (G.buzz) buzz(G.buzz);
  play(G.sound, { volume: G.volume, rate: rand(0.97, 1.03) * G.rate * (G.toast ? 1 - toastStage * 0.06 : 1), pos: muzzlePos, camera, wet: 0.4, echo: 0.5 });
  if (G.toast && toastStage > 0) play('toastWall', { volume: 0.12 + toastStage * 0.1, rate: rand(1.5, 1.8), pos: muzzlePos, camera, wet: 0.2, echo: 0.2 }); // (hotter: a deeper pop with a crisp crackle on it)
  // The bolt: the spent case comes out a moment after the shot.
  const gun = hero.rifle;
  if (gunInHands === 'sniper') {
    after(0.42, () => { if (hero.rifle !== gun) return; play('boltUp', { volume: 0.7, pos: muzzlePos, camera, wet: 0.2, echo: 0.2 }); gunFx.eject(gun, SNIPER_PORT); });
    after(0.72, () => { if (hero.rifle === gun) play('boltDown', { volume: 0.7, pos: muzzlePos, camera, wet: 0.2, echo: 0.2 }); });
  }
  // Recoil: the aim climbs (and wanders a little sideways); half of it comes back down afterwards.
  // (Through the sight, less: ADS_RECOIL; and more of it comes back down.)
  const a = ads, first = burstShots === 1 ? FIRST_SHOT : 1; // (the first of a burst kicks harder: FIRST_SHOT)
  const climb = first * (inp.aim ? 0.0045 : 0.0065) * rand(0.8, 1.2) * (ctl.prone ? 0.55 : ctl.crouched ? 0.7 : 1) * G.climb * (1 - ADS_RECOIL.climb * a) * (1 - (1 - MOUNT.recoil) * mountK);
  pitch = THREE.MathUtils.clamp(pitch - climb, -0.6, 0.9);
  recoilDebt += climb * (0.5 + ADS_RECOIL.back * a);
  yaw += rand(-0.0025, 0.0025) * G.climb * (1 - ADS_RECOIL.wander * a);
  shotPush = Math.min(AIM_CAM.shotMax, shotPush + AIM_CAM.shot * first * G.kick); // (the view nudged back, not up: AIM_CAM)
  kick = Math.min(kick + 0.005 * first * G.kick * (1 - ADS_RECOIL.jolt * a), 0.018 * G.kick); // (the camera's jolt: small; the gun itself kicks, player/character.js GUN_KICK)
  gunAnim?.fired();
  lowAmmoClick();
}
// The last rounds of a magazine (LOW_AMMO): the action's click under each shot, rising in pitch and louder as
// it runs dry (not the sniper or shotgun, whose few rounds are each worked by hand).
const LOW_AMMO = { share: 0.2, min: 3, max: 8 };
function lowAmmoClick() {
  const v = ctl.vitals; if (!v || gunInHands === 'sniper' || gunInHands === 'shotgun') return;
  const n = Math.min(LOW_AMMO.max, Math.max(LOW_AMMO.min, Math.round(v.magSize * LOW_AMMO.share)));
  if (v.mag >= n) return;
  const k = 1 - v.mag / n; // 0 .. 1 (the last one)
  play('lowAmmo', { volume: 0.35 + 0.45 * k, rate: 1 + 0.5 * k, wet: 0.05, echo: 0 });
}
const FIRST_SHOT = 1.45;
const _aimDir = new THREE.Vector3(), _eyeDir = new THREE.Vector3(), shotFrom = new THREE.Vector3();
// A shot whose muzzle is blocked short of the crosshair's point (by more than slack m, the point over min m off)
// goes from the eye instead (if the eye is within reach m of the player, so the server takes it).
const SHOT_FROM_EYE = { min: 1, slack: 0.6, reach: 2 };
// A round into the furniture (offline): it wears there, and enough of them break that part out (fx/blastMarks.js
// bullet, BULLET_BREAK: the hole cut through the meshes and the collision, the bits flying off), with a crack.
function shotBreak(at, dir, power) {
  if (online || mode !== 'play') return;
  if (blastMarks.bullet(at, dir, power)) play('creak', { volume: 0.9, rate: 0.7, pos: at, camera, wet: 0.2 });
}
// One round (or one pellet k of n) along the aim, thrown off it by up to `spread`.
// Returns { head, kill } when it hits someone (offline; online the server says so).
function shootRound(G, spread, k, n) {
  const pellet = n > 1, range = G.range ?? 300;
  shotDir.copy(_aimDir);
  shotDir.x += rand(-spread, spread);
  shotDir.y += rand(-spread, spread);
  shotDir.z += rand(-spread, spread);
  shotDir.normalize();
  let hit = null, t = solids.ray(shotFrom, shotDir, range, 'shot'); // walls first, then the ground
  const rayId = solids.lastId, rayT = t; // (what it hit: a tree's trunk breaks: forestBreak)
  const furnT = t < range && solids.furn[solids.lastId] && solids.see[solids.lastId] === 0 ? t : -1; // (into the furniture: it wears, and breaks out)
  for (const g of solids.panesHit) solids.breakPane(g.pane, _glassAt.copy(shotFrom).addScaledVector(shotDir, g.t), shotDir); // through the glass
  kitGlass?.shot(shotFrom, shotDir, t); // (and the kit buildings' windows)
  indoor?.shot(shotFrom, shotDir, t); // (and what's loose in their rooms)
  street?.shot(shotFrom, shotDir, t); // (and the street's signs, shutters and container doors)
  if (shotDir.y < -1e-3) t = Math.min(t, -shotFrom.y / shotDir.y);
  t = Math.min(t, range);
  const wall = t; // (how far the shot goes before a wall or the ground: the server checks hits within it)
  let eh = null, hitEnemy = null; // the nearest soldier (or online, player) the shot meets before anything else
  for (const e of enemies) { if (!hurtsMate(e)) continue; const h = e.hitTest(shotFrom, shotDir, t); if (h && h.t < t) { eh = h; t = h.t; hitEnemy = e; } }
  for (const r of remotes.values()) { const h = r.hitTest(shotFrom, shotDir, t); if (h && h.t < t) { eh = h; t = h.t; hitEnemy = r; } }
  if (t < range) hit = shotHit.copy(shotFrom).addScaledVector(shotDir, t);
  if (!online && !eh && hit && t === furnT) shotBreak(hit, shotDir, gunInHands === 'sniper' ? 3 : 1);
  if (!online && !eh && hit && t === rayT && mode === 'play') forestBreak?.shot(rayId, hit, shotFrom, G.damage);
  // Offline the hit counts now; its reaction (flash, flinch, bar...) waits for the bullet to get there.
  let onLand = null, out = null;
  if (!online && eh) {
    const base = G.toast ? toastDamage(toastStage) : G.damage, who = hitEnemy, head = eh.head, hpBefore = who.hp, amount = (head ? base * HEAD_MULT : base) + (G.toast && toastStage === 2 ? TOAST.burn : 0); // (the Toastanator: by its slice; a burnt one burns too)
    if (who.ctl) who.ctl._shotK = KILL_MOMENT.push[gunInHands ?? 'tommy'] ?? 1; // (a kill throws the body along the shot: harder from the heavy guns)
    const kill = who.damage(amount, shotFrom.clone(), meCb, head ? 'head' : hit.clone()); // (where it hit: that part flinches)
    if (kill && who.cb) killed(meCb, who.cb, gunInHands ?? 'tommy', { head, dist: t });
    const at = hit.clone(), dir = shotDir.clone();
    onLand = () => { hitFx.hit(who, { at, dir, head, amount: Math.min(amount, hpBefore), hpBefore, kill, camera }); if (kill) killMoment(head); };
    out = { head, kill, limb: !!eh.limb };
  }
  const first = k === 0;
  if (first && forestLife) forestLife.shot(shotFrom, hit ?? shotFrom.clone().addScaledVector(shotDir, 60)); // (ferns shaken along it, birds up)
  gunFx.shot(hero.rifle, hero.muzzle, shotDir, hit, camera, { casing: !G.plasma && !pellet && !G.heavy && first, smoke: first, pellet, plasma: !!G.plasma, body: !!eh, onLand, own: true, gun: gunInHands ?? 'tommy', toast: toastStage });
  if (online) {
    // Online: the server decides the hit (and shows the hit mark when it does: netMessage 'hit').
    // (into a tree, a stump, the log or a rock: which one, for the server to hurt it: netMessage 'tree')
    const tree = !eh && hit && t === rayT && mode === 'play' ? forestBreak?.itemOf(rayId) ?? -1 : -1;
    if (eh) shotZone.set(hitEnemy.id, eh.head ? 'head' : eh.limb ? 'limb' : 'body');
    online.send({ t: 'shot', from: v3(shotFrom), dir: v3(shotDir), g: gunInHands ?? 'tommy', wall: Math.round(wall * 100) / 100, hit: eh ? hitEnemy.id : null, head: !!eh?.head, vt: Math.round(online.viewTime()), ...(tree >= 0 ? { tree } : {}) });
  }
  return out;
}
const v3 = (a) => [a.x, a.y, a.z].map((n) => Math.round(n * 1000) / 1000);
// The Toastanator's slice: it really flies (net/protocol.js TOAST_FLY, weapons/toastFx.js) and hits whoever it
// reaches when it gets there (toastLanded), so a slow slice can be dodged and you aim ahead of someone moving.
// Online the server is told it was fired now (it shows everyone, keeps its heat) and, if it reaches someone, that
// it did (t 'toastHit', n: which slice); the server checks it flew that far in that time.
let toastN = 0;
// It leaves from the top slot (where you see it pop out), aimed at what the crosshair is on: so what you see is
// what hits - with the slot behind a wall's corner, the slice meets the wall (unless shooting blind over cover).
function fireToast(G, spread, aimAt) {
  const top = !ctl.cover?.blind && hero.rifle.getObjectByName('topSlot');
  if (top) { top.getWorldPosition(shotFrom); _aimDir.copy(aimAt).sub(shotFrom).normalize(); }
  shotDir.copy(_aimDir);
  shotDir.x += rand(-spread, spread); shotDir.y += rand(-spread, spread); shotDir.z += rand(-spread, spread);
  shotDir.normalize();
  const n = ++toastN, stage = toastStage, range = G.range ?? GUN.toaster.range;
  gunFx.toast.fire({ from: shotFrom.clone(), dir: shotDir.clone(), stage, vis: muzzlePos.clone(), range, own: true, shooter: 'me', rifle: hero.rifle, aiming: gunFx.ads > 0.5, n, onBody: (s, h) => toastLanded(s, h, n) });
  gunFx.sinceShot = 0; gunFx.burst++;
  if (online) online.send({ t: 'shot', from: v3(shotFrom), dir: v3(shotDir), g: 'toaster', wall: range, hit: null, head: false, n, vt: Math.round(online.viewTime()) });
}
// Your slice reached someone (h: who, head, limb, at): offline it hurts them now; online the server is asked.
function toastLanded(s, h, n) {
  const who = h.who;
  if (online) {
    if (!who?.id) return;
    shotZone.set(who.id, h.head ? 'head' : h.limb ? 'limb' : 'body');
    online.send({ t: 'toastHit', n, hit: who.id, head: !!h.head, vt: Math.round(online.viewTime()) });
    return;
  }
  if (!who?.damage || who.dead) return;
  const from = new THREE.Vector3(...s.from), base = toastDamage(s.stage), head = !!h.head, hpBefore = who.hp;
  const amount = (head ? base * HEAD_MULT : base) + (s.stage === 2 ? TOAST.burn : 0);
  if (who.ctl) who.ctl._shotK = KILL_MOMENT.push.toaster ?? 1;
  const kill = who.damage(amount, from, meCb, head ? 'head' : h.at.clone()); // (where it hit: that part flinches)
  if (kill && who.cb) killed(meCb, who.cb, 'toaster', { head, dist: h.at.distanceTo(from) });
  hitFx.hit(who, { at: h.at.clone(), dir: s.f.clone(), head, amount: Math.min(amount, hpBefore), hpBefore, kill, camera });
  if (kill) killMoment(head);
  hitMark(1, { head, kill, limb: !!h.limb });
  tel.hit?.('toaster', head, kill);
}
// What a slice's step (from, unit dir, len m) meets: a wall or furniture (glass breaks as it passes) or the ground.
function toastWorld(from, dir, len) {
  let t = solids.ray(from, dir, len + 0.01, 'shot');
  const id = solids.lastId;
  for (const g of solids.panesHit) if (g.t <= len) solids.breakPane(g.pane, _glassAt.copy(from).addScaledVector(dir, g.t), dir);
  if (t <= len) { kitGlass?.shot(from, dir, t); street?.shot(from, dir, t); indoor?.shot(from, dir, t); } // (the kit buildings' windows; the street's signs, shutters, doors)
  let ground = false;
  if (dir.y < -1e-3) { const tg = -from.y / dir.y; if (tg < t) { t = tg; ground = true; } }
  return { t, ground, id };
}
// Your slice landed on something: a tree, a stump, a rock, the town's walls and barriers wear by its damage like a
// bullet's (forestBreak; online the server says: t 'toastWall'), and furniture chips.
function toastHitWorld(s, at, dir, w) {
  if (s.shooter !== 'me' || w.ground || mode !== 'play') return;
  if (online) {
    const tree = forestBreak?.itemOf(w.id) ?? -1;
    if (tree >= 0 && s.n !== null) online.send({ t: 'toastWall', n: s.n, tree, at: v3(at) });
    return;
  }
  if (solids.furn[w.id] && solids.see[w.id] === 0) shotBreak(at, dir, 1);
  forestBreak?.shot(w.id, at, _toastFrom.set(...s.from), toastDamage(s.stage));
}
const _toastFrom = new THREE.Vector3();
// Whose body a slice's step meets first: yours are the soldiers (offline) and other players; another player's
// slice can meet anyone but them, you included (it only shows: the server says what it did to you).
function toastBodies(from, dir, len, s) {
  let best = null;
  const test = (who, h) => { if (h && h.t <= len && (!best || h.t < best.t)) best = { who, t: h.t, head: h.head, limb: h.limb }; };
  const bot = s.shooter?.ctl ? s.shooter : null; // (a CPU soldier's: it passes its own side)
  if (s.shooter === 'me') { for (const e of enemies) if (hurtsMate(e)) test(e, e.hitTest(from, dir, len)); }
  else if (bot) { for (const e of enemies) if (e !== bot && !(teamOn() && e.team === bot.team)) test(e, e.hitTest(from, dir, len)); }
  for (const r of remotes.values()) if (r !== s.shooter) test(r, r.hitTest(from, dir, len));
  if (s.shooter !== 'me' && hero && !ctl.dead && !(bot && isMate(bot))) {
    const p = hero.root.position, k = ctl.prone ? POSTURE.prone : ctl.crouched ? POSTURE.crouch : POSTURE.stand;
    test({ root: hero.root, hero: true }, bodyHit([p.x, p.y, p.z], k, [from.x, from.y, from.z], [dir.x, dir.y, dir.z], len));
  }
  return best;
}
const shotZone = new Map(); // online: where your last shot at each player met them (its hit sound, when the server confirms it)

// ---- online play (net/: a room on the multiplayer server, server/) ------------------------------------------
// ?room=CODE in the address joins that room once the game has loaded; Play online makes a new one. Both wait in the
// lobby on the character screen (charSel.lobby): once a second player is in, a 3 s countdown and everyone drops in.
let online = null, makeRemote = null, bodyFor = null, healedAt = -1e9;
const remotes = new Map(); // id -> RemotePlayer
const SERVER = (new URLSearchParams(location.search).get('server') || MP_SERVER || '').replace(/\/$/, '');
const onlineEl = document.getElementById('onlineHud');
const onlineInfo = onlineEl.querySelector('.info');
function startOnline(code) {
  if (online || !hero) return;
  if (!SERVER) { toast('Online play isn’t switched on yet: the multiplayer server isn’t set up.', 5000); return; }
  if (ctl?.sky) endDrop(true); // (going online from the drop: online, the server puts you down)
  online = new Online({ server: SERVER, room: code, name: settings.name || '', body: BODY, look: packLook(settings.look), mode: matchMode, onMessage: netMessage, onStatus: (s) => { onlineStatus = s; } });
  setEnemyCount(0);
  const u = new URL(location.href);
  u.searchParams.set('room', online.room);
  history.replaceState(null, '', u);
  onlineEl.classList.remove('hidden');
  document.body.classList.add('online');
  loadWorld(); // (the map, while waiting in the lobby)
  if (inLobby()) charSel.lobby({ link: roomLink(), text: 'Connecting…' });
  else setMode('play');
}
// Play online, Scan QR, an invite link: the character screen as the room's lobby, then into the room.
function goOnline(code) {
  const cs = openCharSelect();
  if (!SERVER) { cs.lobby({ link: '', text: 'Online play isn’t switched on yet: no multiplayer server.' }); return; }
  cs.lobby({ link: '', text: 'Connecting…' });
  if (mode === 'play') setMode('viewer'); // (from the pause menu: the screen covers the game)
  if (!hero) { pendingRoom = code; loadWorld(); return; } // (still loading: joins once loaded)
  startOnline(code);
}
const roomLink = () => {
  const u = new URL(IN_APP ? (WEB_URL || 'https://battle.invalid') + '/' : location.origin + location.pathname); // (the app: the website's address)
  if (online) u.searchParams.set('room', online.room);
  return u.href;
};
function scanRoom(key) {
  scanQR().then((text) => {
    const code = text && roomFrom(text);
    if (code && code !== online?.room) joinRoom(code, key);
  });
}
// Join room (a code typed in or scanned): into that room's lobby, as the character on the card (another one: saved,
// and the page loads again into the room).
function joinRoom(code, key) {
  code = String(code).replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
  if (!code) return;
  leaveOnline();
  goOnline(code);
}
function roomInUrl(code) {
  if (!code) return;
  const u = new URL(location.href);
  u.searchParams.set('room', code);
  history.replaceState(null, '', u);
}
function inviteRoom() {
  if (!online) return;
  const link = roomLink();
  const done = () => toast('Link copied: send it to friends to play in this room.', 3000);
  if (navigator.share && isTouch) navigator.share({ title: 'D Battle Ground', text: `Join my room ${online.room}`, url: link }).catch(() => {});
  else navigator.clipboard?.writeText(link).then(done, () => toast(link, 6000));
}
// The lobby: who's in, and for the room's owner (who made it) Ready, once MIN_START players are in. The match
// starts when the owner presses it (the server's 'go'), and everyone drops in by plane; joining a match that's
// already on, you drop straight in.
let dropNext = false; // (into play next by plane)
function updateLobby() {
  const n = online.connected ? online.names.size : 0, room = `Room ${online.room}`;
  if (online.connected && online.match) { // (on: in you go)
    dropNext = true;
    deployIn('ONLINE');
    return;
  }
  let text, ready = null;
  if (!online.connected) text = onlineStatus;
  else if (online.isOwner) {
    ready = { on: n >= MIN_START };
    text = n >= MIN_START ? `${room} · ${n} players · Press Ready` : `${room} · Waiting for players… ${n}/${MAX_PLAYERS}`;
  } else text = `${room} · ${n}/${MAX_PLAYERS} · Waiting for the host…`;
  charSel.lobby({ link: roomLink(), text, ready });
}
function leaveOnline() {
  pendingRoom = null; dropNext = false;
  if (inLobby()) charSel.lobby(null);
  if (!online) return;
  mapChecked = false; treeState.clear();
  online.close();
  online = null;
  for (const r of remotes.values()) { r.dispose(scene); }
  remotes.clear();
  onlineEl.classList.add('hidden');
  matchEl.classList.add('hidden');
  document.body.classList.remove('online');
  const u = new URL(location.href);
  u.searchParams.delete('room');
  history.replaceState(null, '', u);
  if (!matchDone) setEnemyCount(settings.bots);
  if (ctl.dead) respawn();
}
// ---- the match (online): time left, players in the room and your kills on screen; the results at the end ----
const matchEl = document.getElementById('matchHud');
const matchOut = Object.fromEntries([...matchEl.querySelectorAll('[data-m]')].map((n) => [n.dataset.m, n]));
let matchDone = false; // the results are up (Home goes back to the home page)
const clockText = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function updateMatchHud() {
  const show = !!online && mode === 'play' && !matchDone;
  matchEl.classList.toggle('hidden', !show);
  if (!show) return;
  const left = online.timeLeft;
  matchOut.time.textContent = clockText(left ?? MODES.time.ms);
  matchEl.classList.toggle('low', left !== null && left < 30000);
  matchOut.players.textContent = online.connected ? online.names.size : '–';
  matchOut.kills.textContent = online.kills.get(online.id) ?? 0;
}
// Home: back to the home page (the character screen), out of the room.
function goHome() {
  const u = new URL(location.origin + location.pathname), sv = new URLSearchParams(location.search).get('server');
  if (sv) u.searchParams.set('server', sv); // (a test server stays)
  location.href = u.href;
}
// The match is over for you (time up, the last one left, or you left): out of the room, and the table.
function endMatch({ title, note = '', rows }) {
  if (matchDone) return;
  matchDone = true;
  matchEl.classList.add('hidden');
  document.getElementById('settings').classList.add('hidden');
  leaveOnline();
  setMode('viewer');
  document.getElementById('panel').classList.add('hidden');
  const won = !!rows[0]?.me && rows[0].kills > 0 && !(rows[1]?.kills === rows[0].kills);
  if (won) earnStars(STARS.match);
  showResults({ highlight: replay.has ? (done) => watchHighlight(done) : null, title, note, rows, portrait: portraitUrl, reward: rewardCard(won), onHome: goHome });
}
const winnerNote = (rows) => (rows[0]?.kills > 0 ? `${rows[0].name} wins with ${rows[0].kills} kill${rows[0].kills > 1 ? 's' : ''}` : 'Nobody scored a kill');
// Leave (Settings, in a match): the table as it stands, then Home.
function leaveMatch() {
  if (inLobby() || !online) { leaveOnline(); return; }
  const rows = online.board();
  endMatch({ title: 'You left the match', note: winnerNote(rows), rows });
}
let onlineStatus = 'Connecting…', infoT = 0;
const nameOf = (id) => (id === online?.id ? 'You' : online?.names.get(id) ?? 'Someone');
// Put you at a spawn point the server chose, alive and whole.
function placeAt([x, z]) {
  deathEl.classList.add('hidden');
  vitals.reset();
  gunInHands = null;
  hud.reset();
  hudPro.reset();
  if (ctl.dead) ctl.revive();
  hero.root.position.set(x, solids.groundAt(x, z, 60), z);
  ctl.vy = 0;
}
// The server checks walls with its own copy of the map (server/map, net/mapdata.js). If that copy isn't the
// same as this game's (the server not deployed again after the map changed), say so: walls would not
// match. (Compared once the welcome and the whole map are both here: packing it takes a moment.)
let mapChecked = false;
// Online, the forest as the server keeps it (item -> health; net 'tree'), put on the map once it's all in.
let treeState = new Map();
function syncForest() {
  if (!online || !forestBreak || !loadMarks.world) return;
  forestBreak.reset();
  for (const [i, hp] of treeState) forestBreak.settle(i, hp);
}
function checkMap() {
  if (mapChecked || !online?.serverMap || !loadMarks.world) return;
  mapChecked = true;
  if (solids.carved || solids._hidden?.size) return; // (holes blown in it, or trees felled, this match: not the map as it loads; checked another time)
  const mine = mapHash(packMap({ pos: solids.pos, see: solids.see, furn: solids.furn, live: liveIds(solids), paths: solids.ascents }));
  if (mine !== online.serverMap) {
    console.warn(`The multiplayer server's map (${online.serverMap}) isn't this game's (${mine}): run tools/export-map.cjs and deploy the server.`);
    toast('The server’s map is out of date: walls may not match on it.', 5000);
  }
}
function netMessage(m) {
  const me = online.id;
  switch (m.t) {
    case 'welcome': if (forestLife) { forestLife.reset(); forestLife.netState(m.woods); } else pendingWoods = m.woods ?? null; online.serverMap = m.map ?? null; blastMarks.clear(); forestBreak?.reset(); checkMap(); for (const at of m.holes ?? []) blastMarks.blast(new THREE.Vector3(...at), true); /* (the holes blown in the furniture before you came) */ treeState = new Map(m.trees ?? []); syncForest(); /* (and the forest as it is) */ if (m.props?.length) { if (indoor) indoor.netProps(m.props); else pendingProps = m.props; } if (m.tunnel) { if (sofaIn) sofaIn.netState(m.tunnel); else pendingTunnel = m.tunnel; } /* (the rooms' loose things where others left them) */ placeAt(m.spawn); if (m.match && inLobby()) charSel.setMode?.(m.match.mode); if (m.match && mode === 'play' && !inLobby()) startDrop(); /* (a match on: in by plane) */ if (!inLobby()) toast(`Online, room ${online.room}. Invite friends with the link (Invite).`, 4000); break;
    case 'over': {
      if (inLobby()) break; // (someone left during the lobby's countdown: keep waiting for players)
      const rows = m.board.map(([id, name, kills]) => ({ name, kills, me: id === me }));
      endMatch(m.why === 'alone' ? { title: 'Match over', note: `Everyone else left · ${winnerNote(rows)}`, rows } : { title: 'Time’s up!', note: winnerNote(rows), rows });
      break;
    }
    case 'full': toast('That room is full (20 players). Try another.', 5000); leaveOnline(); break;
    case 'lost': toast('Lost the connection to the server.', 5000); leaveOnline(); break;
    case 'join': if (m.id !== me) toast(`${m.name} joined`, 2000); break;
    case 'owner': if (m.id === me) toast(inLobby() ? 'The host left: you are the owner now. Press Ready to start.' : 'The host left: you are the owner now.', 6000); break;
    case 'leave': { const r = remotes.get(m.id); if (r) { r.dispose(scene); remotes.delete(m.id); } break; }
    case 'hit':
      if (m.by === me && m.target !== me) {
        if (m.why !== 'melee' && m.why !== 'grenade') tel.hit(gunInHands ?? 'tommy', !!m.head, m.hp === 0);
        hitMark(1, { head: !!m.head, kill: m.hp === 0, limb: !m.head && shotZone.get(m.target) === 'limb' && m.why !== 'melee' });
        const r = remotes.get(m.target);
        if (m.hp === 0) eliminated(r?.name ?? '');
        if (r?.c && typeof m.hp === 'number') {
          const at = r.c.root.position.clone().setY(r.c.root.position.y + (m.head ? 1.65 : 1.15)), dir = at.clone().sub(camera.position).normalize();
          hitFx.hit(r, { at, dir, head: !!m.head, amount: m.dmg ?? 0, hpBefore: m.hp + (m.dmg ?? 0), kill: m.hp === 0, camera });
          if (m.hp === 0) killMoment(!!m.head);
          if (m.why === 'melee') { // (your strike: as offline, the body shoved, a takedown called out)
            r.c.hitKick?.(hero.root.position, m.fin ? 3 : 2);
            if (m.fin === 2) toast('TAKEDOWN', 1400);
            if (m.hp === 0 || m.fin) play('boneCrack', { volume: 0.8 });
          }
        }
      }
      if (m.target === me) {
        const from = m.from ? new THREE.Vector3(...m.from) : null;
        const lose = Math.max(0, vitals.hp - m.hp);
        if (lose > 0) hurt(lose, { why: m.why === 'grenade' ? 'grenade' : m.why === 'fall' ? 'fall' : m.why === 'melee' ? 'melee' : 'bullet', from, head: m.head, server: true });
        if (m.why === 'melee' && m.hp > 0) meleeHitMe(from, m.fin === 1); // (struck: shoved and staggered)
        if (lose > 0 && m.why === 'bullet' && remotes.get(m.by)?.lastGun === 'slime') acidScreen(); // (no slime gun now: kept for a plasma gun)
        vitals.hp = m.hp;
      }
      break;
    case 'kill':
      if (m.target !== me) { const r = remotes.get(m.target); if (r?.c?.root) deathKnock(r.c.root.position, false); }
      if (m.target !== me || m.by !== me) toast(m.by === null || m.by === m.target ? `${nameOf(m.target)} died` : `${nameOf(m.by)} ${m.why === 'melee' ? 'took down' : 'shot'} ${nameOf(m.target)}${m.head ? ' (head)' : ''}`, 2500);
      break;
    case 'shot': {
      const r = remotes.get(m.id);
      if (!r) break;
      const from = new THREE.Vector3(...m.from), dir = new THREE.Vector3(...m.dir);
      sense.gunfire(from, 'r' + m.id);
      forestLife?.noise(from, 28); forestLife?.shot(from, from.clone().addScaledVector(dir, Math.min(60, m.wall ?? 60)));
      { // (a shot passing within COVER_UI.near m of you: shot at)
        const me = hero.root.position, t = Math.max(0, _thr.subVectors(me, from).dot(dir));
        if (t > 0 && _thr.copy(from).addScaledVector(dir, t).distanceTo(me) < 4) ctl.threatAt(from);
      }
      const at = m.end < 300 ? from.clone().addScaledVector(dir, m.end) : null;
      indoor?.shot(from, dir.clone().normalize(), m.end ?? 300, false); // (what it hit in the rooms: theirs to tell where it went)
      if (m.gun !== 'toaster') nearMiss(from, dir.clone().normalize(), m.end ?? 300); // (passing close: its crack, and you're suppressed; not a slice of toast)
      const G = GUNS[m.gun] ?? GUNS.tommy;
      r.lastGun = m.gun; // (for their hits on you: the slime gun's acid, acidScreen)
      // (a gun with pellets sends each as a shot: the first of a shot, over 0.1 s after the last, makes the sound)
      const firstPellet = !G.pellets || performance.now() - (r.pelletAt ?? -1e9) > 100;
      if (G.pellets) r.pelletAt = performance.now();
      if (m.gun === 'toaster') gunFx.toast.fire({ from, dir: dir.clone().normalize(), stage: m.h ?? 0, vis: r.c.muzzle.getWorldPosition(new THREE.Vector3()), range: GUN.toaster.range, shooter: r, rifle: r.c.rifle }); // (their slice flies: it shows hitting whoever it reaches)
      else gunFx.shot(r.c.rifle, r.c.muzzle, dir, at, camera, { casing: !G.plasma && !G.heavy && !G.pellets, smoke: !!G.pellets && firstPellet, pellet: !!G.pellets, plasma: !!G.plasma, gun: m.gun });
      if (firstPellet) play(G.sound, { volume: G.volume * 0.8, rate: rand(0.97, 1.03) * G.rate, pos: from, camera, wet: 0.4, echo: 0.55 });
      break;
    }
    case 'boom': { const at = new THREE.Vector3(...m.at); effects.explode(at, camera); indoorRemote = true; blastMarks.blast(at); indoorRemote = false; break; }
    case 'props': indoor?.netProps(m.d); break;
    case 'tun': sofaIn?.net(m); break;
    case 'fl': forestLife?.net(m); break; // (the forest: someone's campfire, trap, chest) // (the sofa tunnel: someone's fan, breaker, wheel or tag) // (what someone else moved in the rooms, where it came to rest)
    // Someone struck (their pose and the swish; a hit it landed comes as 'hit').
    case 'melee': { const r = remotes.get(m.id); if (!r?.c) break; r.c.strike(m.kind === 'butt' ? 'butt' : 'punch', !!m.fin); play('swish', { volume: 0.7, pos: r.root.position, camera, delay: 0.06 }); break; }
    // The forest hurt (by anyone's shot or grenade, yours too): each piece's health now, as the server keeps it.
    case 'tree': {
      const from = new THREE.Vector3(...m.from), at = m.at ? new THREE.Vector3(...m.at) : null, live = forestBreak && loadMarks.world;
      for (const [i, hp] of m.d ?? []) { treeState.set(i, hp); if (live) forestBreak.net(i, hp, from, at, !!m.b); }
      break;
    }
    case 'go': treeState.clear(); forestBreak?.reset(); forestLife?.reset(); indoor?.reset(); break; // (a new match: the server's forest is whole again)
    case 'smoke': redSmoke.start(new THREE.Vector3(...m.at), null, camera); break; // (someone's Red Smoke)
    case 'spawn': if (m.id === me) { placeAt(m.spawn); if (mode === 'play') startDrop(); } break; // (back by plane)
    case 'fix': hero.root.position.set(...m.p); ctl.vy = 0; break;
    case 'hp': vitals.hp = m.hp; break;
    default: break;
  }
}
// Each frame online: send your state, move the others, keep your health in step with the server's.
const _thr = new THREE.Vector3();
const _onSt = { p: [0, 0, 0], f: 0, pi: 0, c: 'idle', u: null, k: 0, a: 0, g: 'tommy', hm: null, ar: null, sky: 0, o: 0 };
function updateOnline(dt) {
  const p = hero.root.position, up = hero.upper && !hero.upper.ending ? hero.upper.action.getClip().name : null;
  Object.assign(_onSt, {
    p: [p.x, p.y, p.z].map((n) => Math.round(n * 100) / 100), f: Math.round((ctl.sky?.phase === 'plane' ? Math.atan2(skyDrop.dir.x, skyDrop.dir.z) : ctl.facing) * 100) / 100, pi: Math.round(pitch * 100) / 100,
    c: ctl.dodge ? `roll_${ctl.dodge.kind}_${ctl.dodge.dir}` : ctl.sky?.phase === 'roll' && hero.currentName === 'dive_roll' ? 'land_roll' : hero.currentName || 'idle', u: up, k: ctl.prone || ctl.rollLow ? POSTURE.prone : ctl.crouched ? POSTURE.crouch : POSTURE.stand, // (mid-roll down low: as small as lying)
    a: ctl.input.aim || ctl.input.fire ? 1 : 0, g: hero.holstered || hero.rifleGone ? null : gunInHands ?? 'tommy',
    sky: ctl.sky ? (ctl.sky.phase === 'plane' ? 1 : 2) : 0,
    o: hero.holstered || hero.rifleGone ? 0 : (hero.rifle.userData.gun === 'smg' && sight !== '4x' ? 0 : hero.rifle.userData.opticMag ?? 0), // (the scope in use: others see it on your gun)
    ts: _onSt.g === 'toaster' ? toastState() : undefined, // (the Toastanator working: others see its dial, hatch, slap)
    pk: Math.round((hero.peekTarget ?? 0) * 10) / 10, // (leaning round a corner: others see it)
  });
  // (running low into cover, or the knee slide: others see it, cvl_ / cvs_ before the clip: net/remote.js)
  { const sl = (hero.slideTarget ?? 0) > 0.5, lo = (hero.lowRunTarget ?? 0) > 0.3;
    if ((sl || lo) && _onSt.c.length <= 36 && !_onSt.c.startsWith('roll_')) _onSt.c = (sl ? 'cvs_' : 'cvl_') + _onSt.c; }
  [_onSt.hm, _onSt.ar] = gearDrops?.wornIds() ?? [null, null];
  online.update(dt, _onSt); // (dead, the server keeps you where you fell)
  // The others: made when they first show up in a snapshot, gone when they leave.
  const t = online.viewTime(), seen = new Set();
  for (const id of online.others()) {
    seen.add(id);
    let r = remotes.get(id);
    if (!r) {
      const b = bodyFor(online.bodies.get(id));
      if (!b) continue; // (their character is still loading)
      r = makeRemote(id, online.names.get(id) ?? `Player ${id}`, b, online.looks.get(id)); remotes.set(id, r); scene.add(r.root);
    }
    const s = stateAt(online.snaps, id, t);
    r.viewFrom = camera.position;
    r.update(dt, s);
    if (s?.ts && s.g === 'toaster' && r.c.rifle?.userData.gun === 'toaster') gunFx.toast.remote(r.c.rifle, unpackToast(s.ts), r.c.bones?.LeftHand ?? null); // (their toaster working)
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { r.dispose(scene); remotes.delete(id); }
  // Health: the server's (unless you've just put on a bandage and its answer is on the way).
  const mine = online.mine();
  if (mine && performance.now() - healedAt > 1500 && mine[12] && Math.abs(mine[11] - vitals.hp) >= 1 && !ctl.dead) vitals.hp = mine[11];
  infoT -= dt;
  if (infoT <= 0) {
    infoT = 0.5;
    onlineInfo.textContent = online.connected ? `Room ${online.room} · ${remotes.size + 1} player${remotes.size ? 's' : ''} · ${Math.round(online.rtt)} ms` : onlineStatus;
    updateMatchHud();
  }
  if (inLobby()) updateLobby();
}
document.getElementById('onlineBtn').addEventListener('click', () => goOnline(newRoomCode()));
onlineEl.querySelector('[data-o="invite"]').addEventListener('click', inviteRoom);
onlineEl.querySelector('[data-o="leave"]').addEventListener('click', leaveMatch);

// ---- the device test (?bench; perf/bench.js) --------------------------------------------------------------
let bench = null;
const benchEl = document.createElement('div');
benchEl.id = 'bench';
benchEl.className = 'hidden';
document.body.appendChild(benchEl);
const benchPanel = (html) => { benchEl.innerHTML = `<div class="sheet">${html}</div>`; benchEl.classList.remove('hidden'); };
// After loading: what the test does, and Start.
function benchOffer() {
  benchPanel(`<div class="sheet-head"><span>Device test</span></div>
    <p>About 75 seconds. The game plays by itself: 60 m ahead with three enemy soldiers about, a look round, and back. Keep the phone still and the screen on.</p>
    <p class="note">At the end you can copy the report and paste it in a message. Nothing is sent anywhere.</p>
    <button data-b="start" class="primary">Start</button>`);
  benchEl.querySelector('[data-b="start"]').onclick = startBench;
}
async function startBench() {
  benchEl.classList.add('hidden');
  await loadWorld();
  setMode('play');
  respawn();
  hero.root.position.set(SPAWN.x, 0, SPAWN.z);
  ctl.vy = 0;
  bench = { running: true, s: { phase: 'north', i: 0, t: 0 }, ms: [], parts: { north: [], look: [], back: [] }, peak: { calls: 0, tris: 0 }, bots: enemies.length, skipped: 0 };
  setEnemyCount(BENCH.bots);
  for (const e of enemies) e.spawn();
}
// The device test's run: 60 m straight ahead from where you start, and back.
const BENCH_ROUTE = Array.from({ length: 7 }, (_, i) => [SPAWN.x, SPAWN.z - i * 10]);
const ASC_CAM = { turn: 5, up: -0.12, down: 0.3, zip: 0.12 }; // (on an ascender: how fast it turns; the pitch going up, coming down)
// Catching a ledge: the camera swings round straight behind the body (how fast), looking a little down at it
// (pitch), and stands further back (m) and centred (no over-the-shoulder offset), so the whole back is seen.
const HANG_CAM = { turn: 6, pitch: 0.12, back: 1.1 };
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function driveBench(dt, inp) {
  const o = benchStep(BENCH_ROUTE, bench.s, hero.root.position, dt);
  if (o.done) { finishBench(); return; }
  bench.phase = o.phase;
  if (o.yaw !== null) yaw += wrapAngle(o.yaw - yaw) * Math.min(1, dt * (o.phase === 'look' ? 20 : 5));
  pitch = 0.04;
  inp.moveX = 0; inp.moveY = o.move * 0.9; inp.sprint = inp.walk = false;
  inp.fire = o.fire;
  vitals.hp = MAX_HP; // (nobody dies during the test)
}
function benchFrame(ms) {
  if (bench.s.t < 1) return; // (the first second: things settling)
  if (ms > 1000) { bench.skipped++; return; } // (the page was hidden: not a real frame)
  bench.ms.push(ms);
  bench.parts[bench.phase]?.push(ms);
  const r = renderer.info.render;
  if (r.calls > bench.peak.calls) bench.peak.calls = r.calls;
  if (r.triangles > bench.peak.tris) bench.peak.tris = r.triangles;
}
function finishBench() {
  bench.running = false;
  ctl.input.fire = false; ctl.input.moveY = 0;
  setEnemyCount(bench.bots);
  const names = { north: 'out', look: 'look round', back: 'back' };
  const phases = Object.entries(bench.parts).filter(([, a]) => a.length).map(([k, a]) => ({ name: names[k], ...frameStats(a) }));
  const report = benchReport({
    device: deviceInfo(renderer),
    profile: PROFILE_NAMES[effectiveProfile(settings)] + (settings.profile === 'auto' ? ' (Auto)' : '') + (settings.gfxLite ? ', least memory' : ''),
    bots: BENCH.bots,
    load: loadMarks,
    stats: frameStats(bench.ms),
    phases,
    perf,
    peak: bench.peak,
    heap: performance.memory?.usedJSHeapSize,
    build: new URL(import.meta.url).pathname.split('/').pop(),
  }) + (bench.skipped ? `\nInterrupted: the page was hidden ${bench.skipped} time(s)` : '');
  benchPanel(`<div class="sheet-head"><span>Device test: done</span></div>
    <textarea readonly rows="12"></textarea>
    <div class="row"><button data-b="copy" class="primary">Copy report</button><button data-b="again">Run again</button><button data-b="close">Close</button></div>`);
  const ta = benchEl.querySelector('textarea');
  ta.value = report;
  benchEl.querySelector('[data-b="copy"]').onclick = (e) => {
    const done = () => { e.target.textContent = 'Copied'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(report).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
    else { ta.select(); document.execCommand('copy'); done(); }
  };
  benchEl.querySelector('[data-b="again"]').onclick = startBench;
  benchEl.querySelector('[data-b="close"]').onclick = () => benchEl.classList.add('hidden');
  console.log(report);
  window.__benchReport = report;
}

// The home screen: a plain grey backdrop (body.home-grey, styles.css), no character and no map behind the panel (and
// so nothing drawn); Customize character shows the character (once it's loaded), on its grey stage (homeStage).
const homeGrey = () => mode !== 'play' && !!charSel?.isConnected && !charSel.classList.contains('hm-out') && !(hero && charSel.classList.contains('hm-customizing')) && !document.getElementById('results');
// The ammo arc (#ammoArc, ui/hud.js): small, at the top right corner of the gun in your hands on the screen (the
// corner of its box seen from the camera), following it as it moves; kept on the screen.
const ARC_AT = { dx: 6, dy: -4, edge: 24 }; // (px: nudged off the corner; kept this far in from the screen's edges)
const _arcP = new THREE.Vector3(), ammoArcEl = document.getElementById('ammoArc');
let arcX = -1, arcY = -1;
// The gun's own box, in its space, from its vertices, once per model (some models' stored bounds are far too small).
function gunBox(g) {
  const inv = g.matrixWorld.clone().invert(), m = new THREE.Matrix4(), b = new THREE.Box3();
  g.traverse((o) => {
    const P = o.isMesh && !o.isSkinnedMesh && o.geometry.attributes.position;
    if (!P || o.name.startsWith('glow')) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < P.count; i++) b.expandByPoint(_arcP.fromBufferAttribute(P, i).applyMatrix4(m));
  });
  return b;
}
function placeAmmoArc() {
  const g = hero.rifle;
  if (!ammoArcEl || !g || hero.rifleGone) return;
  camera.updateMatrixWorld(); g.updateWorldMatrix(true, true); // (this frame's, not the last drawn)
  const box = g.userData.arcBox ??= gunBox(g);
  if (box.isEmpty()) return;
  let x = -Infinity, y = Infinity;
  for (let i = 0; i < 8; i++) {
    _arcP.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(g.matrixWorld).project(camera);
    if (_arcP.z > 1) continue; // (behind the camera)
    x = Math.max(x, (_arcP.x + 1) / 2 * innerWidth); y = Math.min(y, (1 - _arcP.y) / 2 * innerHeight);
  }
  if (!isFinite(x)) return;
  x = THREE.MathUtils.clamp(x + ARC_AT.dx, ARC_AT.edge, innerWidth - ARC_AT.edge); y = THREE.MathUtils.clamp(y + ARC_AT.dy, ARC_AT.edge, innerHeight - ARC_AT.edge);
  if (Math.abs(x - arcX) + Math.abs(y - arcY) < 0.5) return;
  arcX = x; arcY = y;
  ammoArcEl.style.left = x.toFixed(1) + 'px'; ammoArcEl.style.top = y.toFixed(1) + 'px';
}
function menuCovers() { return mode !== 'play' && ((!!charSel?.covers && charSel.isConnected && !charSel.classList.contains('hm-out')) || homeGrey()); }
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  renderer.info.reset(); // (counted over the whole frame: the composer renders several passes)
  // Under a screen that covers the game (a solid backdrop: `covers`) it isn't drawn: it goes on, but the GPU rests.
  // (The home panel covers nothing: the game is drawn under it.)
  const grey = homeGrey();
  if (grey !== document.body.classList.contains('home-grey')) document.body.classList.toggle('home-grey', grey);
  if (replay.playing) { replay.update(dt); occlusion?.update(camera, renderer); if (composer) composer.render(); else renderer.render(scene, camera); } // (the highlight: the game stopped, its soldiers posed from what was kept)
  else if (!window.__pause && !paused) { const t0 = performance.now(); tick(dt, !menuCovers()); perf.work(performance.now() - t0, gpuTimer.poll()); } // debugging: __pause freezes the game, __game.step() advances it
  perf.sample(raw * 1000, !paused && !window.__pause && mode === 'play');
  tel.frame(raw * 1000, !paused && mode === 'play');
  if (mode === 'play' && !paused) matchSecs += raw;
  if (bench?.running) benchFrame(raw * 1000);
  overlay?.update();
  requestAnimationFrame(frame);
}

// Footsteps: one as each foot touches down (STEP: the foot bone coming down to `contact` m over where it last
// touched, having lifted `lift` m since), so they keep time with the legs at any gait, with a gun or without;
// sounding like what's underfoot: the tile floor, a sofa's cushions, the TV unit's wood (the field's grass
// outside the room).
const STEP = { contact: 0.022, lift: 0.032, relax: 0.05, gap: 0.16 }; // (gap: s at least between two steps)
const stepFeet = [{ m: Infinity, armed: false }, { m: Infinity, armed: false }];
let gunAnim = null;
let stepAt = null, stepYaw = 0, crawlAcc = 0, stepGap = 0, stepCount = 0, stepKind = null; // (counted, for tests)
const _stepDown = new THREE.Vector3(0, -1, 0), _stepP = new THREE.Vector3(), _footP = new THREE.Vector3();
// What the top of something is made of, under a point on it (for the vault's dust): the bullets' surfaces.
const _tkP = new THREE.Vector3();
// Sliding along the floor (the controller's slide): dust off the floor at the feet as it goes, by the surface.
let slideDustT = 0;
const _hazeAt = new THREE.Vector3();
function slideDust(dt) {
  if (!ctl?.sliding || !ctl.grounded) { slideDustT = 0; return; }
  if ((slideDustT -= dt) > 0) return;
  slideDustT = 0.06;
  const at = hero.root.position, f = _tkP.set(Math.sin(hero.root.rotation.y), 0, Math.cos(hero.root.rotation.y));
  kickDust(effects.smoke, _wfx.copy(at).addScaledVector(f, 0.3), surfaceAt(at), { n: 1, power: 0.45, dir: f.multiplyScalar(0.6), up: 0.35, size: 0.8 });
}
// Under a roof (a ceiling within 7 m overhead): inside a building.
const _inP = new THREE.Vector3(), _inUp = new THREE.Vector3(0, 1, 0);
function indoors(p) { return solids.ray(_inP.copy(p).setY(p.y + 1.6), _inUp, 7, 'shot') < 7; }
// The street's own sounds where the camera is (world/street/: its character there, street.zoneAt): drips and the AC
// units' hum down the alleys, the far-off traffic on the main road, a stall sizzling in the market, the cranes and
// containers clanking far off in the yard; birds on the wires when it's been quiet a while (street.calm: they go
// quiet, and fly, at gunfire); a lit sign's buzz close by.
const AMB = { zone: 0, hum: 0, birds: 3, buzz: 0 }, _ambP = new THREE.Vector3(), _ambQ = new THREE.Vector3();
function streetAmbience(dt) {
  if (!street || !hero || paused) return;
  const c = camera.position;
  if (c.x < -36 || c.x > 48 || c.z < -30 || c.z > 38 || c.y > 22) return;
  const zone = street.zoneAt(c.x, c.z), calm = street.calm, near = (r) => _ambP.set(c.x + rand(-r, r), Math.max(0.3, c.y - 1), c.z + rand(-r, r));
  if ((AMB.zone -= dt) <= 0) {
    if (zone === 'alley') { play('drip', { volume: 0.2, rate: rand(0.9, 1.2), pos: near(5), camera, wet: 0.45, echo: 0.3 }); AMB.zone = rand(1.2, 3); }
    else if (zone === 'main') { play('traffic', { volume: 0.14, rate: rand(0.9, 1.05), wet: 0.3 }); AMB.zone = 3.7; }
    else if (zone === 'yard') { play('hit_metal', { volume: 0.1, rate: rand(0.3, 0.45), pos: near(25), camera, wet: 0.5, echo: 0.6 }); AMB.zone = rand(6, 12); }
    else if (zone === 'market') { play('spray', { volume: 0.05, rate: rand(1.8, 2.2), pos: near(3), camera, wet: 0.2 }); AMB.zone = rand(1.6, 2.4); }
    else { play('traffic', { volume: 0.07, rate: rand(0.85, 1), wet: 0.4 }); AMB.zone = 3.8; }
  }
  if ((AMB.hum -= dt) <= 0) { AMB.hum = 1.5; if (zone === 'alley' || zone === 'street') play('fridgeHum', { volume: 0.06, rate: 0.62, pos: near(3), camera, wet: 0.2 }); }
  if ((AMB.birds -= dt) <= 0) { AMB.birds = rand(2, 5); if (calm > 0.8) play('chirp', { volume: 0.2 * calm, rate: rand(0.9, 1.15), pos: near(12).setY(6), camera, wet: 0.3 }); }
  if ((AMB.buzz -= dt) <= 0) { AMB.buzz = 1.1; if (street.props.signs.some((sg) => _ambQ.copy(sg.centre).applyMatrix4(sg.m).distanceTo(c) < 3.5)) play('signBuzz', { volume: 0.1, rate: rand(0.98, 1.02), pos: _ambQ, camera, wet: 0.1 }); }
}
function surfaceAt(p) {
  const sofaK = sofaIn?.stepKind(p); if (sofaK) return sofaK;
  const flK = forestLife?.stepKind(p); if (flK) return flK; // (the forest's stream, pond and puddles: splashing) // (inside the sofa: what's underfoot there)
  const fs = roomForest?.surfaceAt(p); if (fs) return fs; // (the forest: its grass, or leaves and needles)
  const s = gunFx.surfaceAt(_stepP.copy(p).setY(p.y + 0.15), _stepDown);
  if (s?.kind === 'fabric' || s?.kind === 'wood') return s.kind;
  const sk = street?.groundKind(p); if (sk && !indoor?.insideAny(p)) return sk; // (the town's street: asphalt, paving slabs, a grate, a puddle)
  return indoor?.floorKind(p) ?? 'tile'; // (in a kit building: its room's floor, boards, tiles or bare concrete)
}
// Running and sprinting kick up a little dust off the floor and the play mat where each foot comes down: a
// few soft puffs, pale, low and gone in under a second (more and bigger on the sprint).
const STEP_DUST = { from: 4.5, sprint: 5.8, color: [0.76, 0.67, 0.54], color1: [0.88, 0.83, 0.74], alpha: 0.34, alphaSprint: 0.5 };
const _dustFwd = new THREE.Vector3();
function stepDust(p, foot, speed, kind = 'tile') {
  const D = DUST_OF[kind] ?? DUST_OF.tile; // (in the colour of what it's off, as much as that gives: fx/moveDust.js)
  const bone = foot ? hero.bones.RightFoot : hero.bones.LeftFoot;
  const at = bone ? bone.getWorldPosition(_footP) : _footP.copy(p);
  const sprint = speed > STEP_DUST.sprint;
  _dustFwd.set(Math.sin(hero.root.rotation.y), 0, Math.cos(hero.root.rotation.y));
  for (let i = 0, n = Math.max(1, Math.round((sprint ? 3 : 2) * D.k)); i < n; i++) {
    effects.smoke.spawn({
      pos: new THREE.Vector3(at.x + rand(-0.12, 0.12), p.y + 0.16, at.z + rand(-0.12, 0.12)), // (a little up: the soft edge fades a puff right on the floor)
      vel: new THREE.Vector3(-_dustFwd.x * rand(0.15, 0.45) + rand(-0.35, 0.35), rand(0.2, 0.5), -_dustFwd.z * rand(0.15, 0.45) + rand(-0.35, 0.35)), // (a little back, out to the sides and up)
      drag: 2.4, gravity: 0.03, size: rand(0.2, 0.3), size1: rand(0.7, sprint ? 1.2 : 0.9), grow: 0.5, life: rand(0.55, 0.9), frame0: 8, frame1: 50,
      color: kind === 'tile' ? STEP_DUST.color : D.c, color1: kind === 'tile' ? STEP_DUST.color1 : D.c1, alpha: (sprint ? STEP_DUST.alphaSprint : STEP_DUST.alpha) * D.a, fadeIn: 0.05, fadeOut: 0.5, wind: 0.2, spin: rand(-0.8, 0.8),
    });
  }
}
// How far through the reload clip (0..1), or null when not reloading.
function reloadProgress() {
  if (!ctl?.reloading) return null;
  if (ctl.reloading === 'prone_reloading') return Math.min(1, hero.actions.prone_reloading.time / hero.clips.prone_reloading.duration);
  const up = hero.upper;
  return up?.action ? Math.min(1, up.action.time / up.action.getClip().duration) : null;
}
// A kit building's furniture broken (world/townBreak.js): it falls apart (whoever's shot it was tells the others
// where its pieces knocked things: indoor), and the CPU soldiers' map opens up where it stood (the locked store
// room's door: the room behind it), a frame later, once its collision's gone.
const navReopen = [];
// A body going down (a while after the shot: as it hits the floor): what's round it knocked about (indoor.knock).
function deathKnock(p, mine) { const at = p.clone(); setTimeout(() => indoor?.knock(at.setY(at.y + 0.25), 1.0, mine), 650); }
function furnitureBroke(f, from, now) {
  if (now) indoor?.settleFurniture(f);
  else indoor?.breakFurniture(f, from, !!from && !!hero && from.distanceTo(hero.root.position) < 2.5);
  const [x0, , z0, x1, , z1] = f.box; navReopen.push([f.x + x0, f.z + z0, f.x + x1, f.z + z1]);
}
let indoorRemote = false; // (a blast someone else's game sent: what it moves is theirs to tell)
let pendingProps = null; // (online: the rooms as the server keeps them, come before the rooms were made)
let propsSendT = 0;
// What's in the kit buildings' rooms: shoved by whoever walks into it (the hero, the CPU soldiers, the other
// players), the doors swinging away from them (world/interior/indoor.js).
const _inSold = [], _inPool = Array.from({ length: 48 }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3() }));
function indoorTick(dt) {
  _inSold.length = 0;
  const add = (p, v, mine) => { if (_inSold.length >= _inPool.length || !indoor.insideAny(p)) return; const s = _inPool[_inSold.length]; s.pos.copy(p); if (v) s.vel.set(v.x, 0, v.z); else s.vel.set(0, 0, 0); s.mine = mine; _inSold.push(s); };
  if (mode === 'play' && hero && ctl && !ctl.sky) add(hero.root.position, ctl.vel, true);
  for (const e of enemies) if (!e.dead && e.root) add(e.root.position, e.ctl?.vel, true);
  for (const r of remotes.values()) if (r.alive && r.c?.root) add(r.c.root.position, null, false); // (theirs: their game tells where it went)
  indoor.update(dt, camera, _inSold);
  if (pendingProps) { indoor.netProps(pendingProps); pendingProps = null; }
  // (the CPU soldiers' map opened where furniture broke: ai/navgrid.js reopen)
  if (navReopen.length && nav?.ready) { const sample = solidsSampler(solids); for (const [x0, z0, x1, z1] of navReopen.splice(0)) nav.reopen(x0, z0, x1, z1, sample); }
  // Online: what you moved that's come to rest, for the others (net 'props'), a few times a second.
  if (online && (propsSendT -= dt) <= 0) {
    propsSendT = 0.25;
    const d = indoor.takeSettled();
    for (let i = 0; i < d.length; i += 40) online.send({ t: 'props', d: d.slice(i, i + 40) });
  }
}
function updateSteps(dt) {
  const p = hero.root.position;
  if (!stepAt) { stepAt = p.clone(); return; }
  const dx = p.x - stepAt.x, dz = p.z - stepAt.z, dist = Math.hypot(dx, dz);
  stepAt.copy(p);
  if (dist > 1e-4) stepYaw = Math.atan2(dx, dz);
  if (!ctl.grounded || ctl.move || dt <= 0 || dist > 1.5) { for (const f of stepFeet) f.armed = false; return; }
  const speed = dist / dt;
  let down = false, foot = 0;
  stepGap -= dt;
  for (const [i, bone] of [hero.bones.LeftFoot, hero.bones.RightFoot].entries()) {
    if (!bone) continue;
    const f = stepFeet[i], y = bone.getWorldPosition(_footP).y - p.y;
    f.m = Math.min(f.m + STEP.relax * dt, y); // (where it touches down, followed as the clips change)
    if (y > f.m + STEP.lift) f.armed = true;
    else if (f.armed && y < f.m + STEP.contact) { f.armed = false; down = true; foot = i; }
  }
  if (ctl.prone) { crawlAcc += dist; down = crawlAcc > 0.6 + speed * 0.11; } // (crawling: a shuffle every so far)
  if (!down || speed < 0.3 || stepGap > 0) return;
  crawlAcc = 0; stepGap = STEP.gap;
  const kind = stepKind = surfaceAt(p);
  stepCount++;
  // Walking, crouched or crawling: the surface alone, soft; running: the boot, the cloth and the gear; on the
  // sprint: heavier and quicker, the gear jumping (fx/audio.js foleyStep).
  const gait = ctl.prone || ctl.crouched || speed < 3 ? 'step_' : speed > 5.8 ? 'sprint_' : 'run_';
  if (gait !== 'step_') stepKick = Math.max(stepKick, gait === 'sprint_' ? STEP_KICK.sprint : STEP_KICK.run);
  const vol = gait === 'sprint_' ? 0.85 : gait === 'run_' ? 0.6 + (speed - 3) * 0.05 : Math.min(1, 0.2 + speed * 0.09) * (ctl.prone ? 0.25 : ctl.crouched ? 0.45 : 0.6);
  const inRoom = !!indoor?.insideAny(p); // (inside a kit building: the room rings a little)
  const sewer = inSofaRoom(p), hollow = blastMarks.inHollow(p) && !sewer; // (in a hole blown in the furniture: dull, boomy; down the left sofa's gutter: ringing off the brick)
  const low = (hero.lowRunTarget ?? 0) > 0.3; // (running low into cover: softer, quicker steps, the gear rattling: COVER_UI.step)
  play(gait + kind, { volume: vol * (low ? COVER_UI.step.vol : 1), rate: rand(ctl.prone ? 0.7 : 0.94, ctl.prone ? 0.8 : 1.06) * (low ? COVER_UI.step.rate : 1), wet: sewer ? 0.75 : hollow ? 0.5 : inRoom ? 0.2 : 0.04, echo: sewer ? 0.5 : hollow ? 0.3 : inRoom ? 0.06 : 0.02, muffle: hollow ? 1600 : 0 }); // crawling: a soft, low shuffle
  if (low) play('gear', { volume: COVER_UI.step.gear, rate: rand(1.05, 1.25), wet: 0.03, echo: 0 });
  if (sewer && kind === 'metal' && !ctl.crouched && !ctl.prone) { // (the gutter's catwalk rings out: louder, and the CPU soldiers near enough hear where you are)
    play('clang', { volume: 0.12 + vol * 0.15, rate: rand(1.7, 2.1), wet: 0.6, echo: 0.6 });
    for (const e of enemies) if (!e.dead && !isMate(e) && e.lastSeen && e.root.position.distanceTo(p) < 16) { e.lastSeen.copy(p); e.know = Math.max(e.know ?? 0, 1.5); }
  }
  const bits = blastMarks.debrisAt(p); // (treading on what it blew out)
  if (bits) play('crunch_' + bits, { volume: vol * (bits === 'wood' ? 0.7 : 0.5), rate: rand(0.9, 1.1), wet: 0.04, echo: 0.02 });
  if (kind !== 'sand' && kind !== 'water' && speed > STEP_DUST.from && !ctl.prone && !ctl.crouched) stepDust(p, foot, speed, kind); // (in the gutter's water: rings and spray instead, world/sofaInterior.js)
  if (speed > STEP_DUST.from && indoors(p)) ambient.stir(p, speed > STEP_DUST.sprint ? 3 : 2, 0.7); // (running about inside: dust up into the air, catching the light)
  // A print where the foot came down, if the boots picked something up (fx/footprints.js).
  if (!ctl.prone && kind !== 'water') {
    const fb = foot ? hero.bones.RightFoot : hero.bones.LeftFoot, at = fb ? fb.getWorldPosition(_footP) : _footP.copy(p);
    at.y = p.y;
    const dirt = bits ? 'dust' : effects.extras.scorchAt(at) ? 'scorch' : redSmoke.residueAt(at) ? 'red' : null;
    footprints.step(at, stepYaw, foot, dirt);
  }
  if (kind === 'sand' && speed > 4.5) {
    for (let i = 0; i < 2; i++) {
      effects.smoke.spawn({
        pos: new THREE.Vector3(p.x + rand(-0.2, 0.2), p.y + 0.12, p.z + rand(-0.2, 0.2)), vel: new THREE.Vector3(rand(-0.4, 0.4), rand(0.25, 0.6), rand(-0.4, 0.4)),
        drag: 1.6, gravity: 0.05, size: rand(0.22, 0.32), size1: rand(1.0, 1.5), grow: 0.4, life: rand(1.2, 1.8), frame0: 8, frame1: 50,
        color: [0.6, 0.53, 0.43], color1: [0.7, 0.65, 0.57], alpha: 0.3, fadeIn: 0.08, fadeOut: 0.6, wind: 0.3, spin: rand(-0.6, 0.6),
      });
    }
  }
}

// Each CPU soldier drawn and worked out only in as much detail as can be seen (player/soldierlod.js DETAIL):
// by its distance from the camera and whether it is in view, the light body, face and gun; animated every
// 2nd to 4th frame, without the fine touches; the cartoon outline; a shadow only for the nearest few. The one
// you watch once you're out (spectating) is always in full.
const _frus = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sph = new THREE.Sphere(), _casters = [];
function soldierDetail() {
  const L = DETAIL, cam = camera.position;
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); // (last frame's view: near enough)
  _frus.setFromProjectionMatrix(_pv);
  _casters.length = 0;
  for (const e of enemies) {
    const p = e.root.position;
    _sph.center.set(p.x, p.y + 0.9, p.z); _sph.radius = 1.3;
    const seen = e.root.visible && _frus.intersectsSphere(_sph), d = cam.distanceTo(_sph.center), full = spec === e;
    e.lod = full ? 0 : !seen ? (d < L.shadow ? 3 : L.hidden) : d > L.far ? 2 : d > L.mid ? 1 : 0;
    if (e.lod < e._lod0 && e._animN > e.lod) e._animN = e.lod; // (just come into view: animated this very frame)
    e._lod0 = e.lod;
    e.c.lite = !full && e.lod > 0;
    (e.detail ??= detail(e.c.model)).set(!full && d > L.low);
    const line = full || (seen && d < L.outline);
    if (e._line !== line) { e._line = line; e.c.model.traverse((o) => { if (o.userData.outline) o.visible = line; }); }
    if (!e.dead && d < L.shadow) _casters.push(e);
    e._d = d;
  }
  _casters.sort((a, b) => a._d - b._d);
  for (const e of enemies) {
    const i = _casters.indexOf(e), cast = spec === e || (i >= 0 && i < L.shadows);
    if (e._cast !== cast) { e._cast = cast; e.c.model.traverse((o) => { if (o.isMesh) { o.userData.cast0 ??= o.castShadow; o.castShadow = cast && o.userData.cast0; } }); }
  }
}


const _skyAt = new THREE.Vector3(), _skyV = new THREE.Vector3();
const enemyView = { pos: null, alive: true, crouched: false, prone: false, moving: false };
function tick(dt, render = true) {
  // A kill freezes the game for a split second (hit-stop); the hit effects themselves keep going.
  hitFx.update(dt, camera);
  if (mode === 'play' && hero) {
    senseSrc.length = 0;
    enemies.forEach((e, i) => { if (!isMate(e)) senseSrc.push({ key: 'e' + i, pos: e.root.position, dead: e.dead }); });
    for (const [id, r] of remotes) senseSrc.push({ key: 'r' + id, pos: r.root.position, dead: !!r.dead });
    sense.update(dt, senseSrc, hero.root.position);
  }
  updateSuppress(dt);
  updateAimAssist();
  captions.update(dt);
  updateNadeWarn();
  updateMelee(dt);
  if (hitFx.stop > 0) dt *= 0.05;
  else if (killStop > 0) { killStop -= dt; dt *= KILL_MOMENT.stopK; }
  else if (slowMo > 0) { slowMo -= dt; dt *= online ? 1 : KILL_MOMENT.slowK; }
  if (hero) {
    updateFocus(dt);
    if (mode !== 'play' || !ctl.input.fire) burstShots = 0;
    effects.update(dt, camera);
    shards.update(dt);
    gunFx.ads = ads;
    toastTick(dt);
    gunFx.toast.world ??= toastWorld; gunFx.toast.bodies ??= toastBodies; gunFx.toast.landed ??= toastHitWorld;
    gunFx.update(dt, camera, hero.muzzle);
    footprints.update(dt);
    gearDrops?.spin(dt, camera); // (the guns on the ground turning and glowing)
    decor?.update(dt, camera, renderer);
    updateGreenery(dt); // (the town's ivy and planter bushes in the wind)
    for (const k of kitBuildings) k.update(camera); // (their insides and details by distance: world/kit/building.js)
    const movers = kickMovers(dt);
    street?.update(camera, dt, sunLight, movers); // (its cloth in the wind, the birds, the cat, the litter, its lit signs)
    streetAmbience(dt);
    KICK.update(dt, movers); // (barrels, crates, boards and scooters shoved or tipped by whoever runs into them: world/kickables.js)
    if (forestLife && ctl && !ctl._flSpeed) { ctl._flSpeed = true; const was = ctl.terrainSpeed; ctl.terrainSpeed = (p) => { const k = forestLife.speedAt(p); return k < 1 ? k : (ctl._flWas ?? was)?.(p) ?? 1; }; } // (the stream and the pond: wading; a net: held)
    if (sofaIn && ctl && !ctl.terrainGrip) { ctl._flWas = (p) => sofaIn.speedAt(p); if (!forestLife) ctl.terrainSpeed = (p) => sofaIn.speedAt(p); ctl.terrainGrip = (p) => sofaIn.gripAt(p); ctl.terrainDrift = (p) => sofaIn.driftAt(p); } // (the sofa's gutter: slower in the water, slippery slime, carried by the surge)
    if (sofaIn) { const ppl = []; if (hero && ctl && !ctl.dead) ppl.push(hero.root.position); for (const e of enemies) if (!e.dead) ppl.push(e.root.position); for (const [, r] of remotes) if (r.root && r.root.visible !== false) ppl.push(r.root.position);
      const bodies = []; if (hero) bodies.push(hero.root); for (const e of enemies) bodies.push(e.root); for (const [, r] of remotes) if (r.root) bodies.push(r.root);
      const zm = ctl?.move?.kind === 'zip' ? ctl.move : null;
      sofaIn.update(dt, { camera, hero: hero ? hero.root.position : null, heroGrounded: ctl?.grounded, heroCrouch: !!ctl?.crouched, canCarry: !online, people: ppl, bodies, effects, shake: camShake,
        heroZip: zm?.z ?? null, heroGrip: zm ? hero?.climbPose?.grip ?? null : null, heroFire: !!(ctl && !ctl.dead && ctl.input.fire && mode === 'play'), isTouch, useKey: keyLabel('pickup'),
        tagName: settings.name || 'You', send: online ? (m) => online.send({ t: 'tun', ...m }) : null, swept: () => { if (inv.a !== null && dropSlot(inv.a)) toast('Swept off your feet: your gun is in the water!', 3500); } });
      if (gearDrops) sofaIn.floatItems(gearDrops.items, dt); { const dead = []; for (const e of enemies) if (e.dead) dead.push(e.root); if (dead.length) sofaIn.floatBodies(dead, dt); } } // (the sofa's insides alive: world/sofaInterior.js)
    for (const U of WALL_UNITS) { const f = U.seen.userData.fan; if (f && !U.stopped && Math.abs(U.pos.x - camera.position.x) + Math.abs(U.pos.z - camera.position.z) < 40) f.rotation.z -= dt * 16; } // (the wall units' fans running, till one's shot up)
    if (kitGlass) { // (a soldier climbing through a window breaks its glass)
      if (hero && ctl && !ctl.dead) kitGlass.touch(hero.root.position);
      for (const e of enemies) if (!e.dead) kitGlass.touch(e.root.position);
    }
    if (kitBuildings.length && (probeSweepT -= dt) < 0) { // (the soldiers' new guns and gear lit by them too)
      probeSweepT = 2;
      for (const e of enemies) probeLit(e.root);
      for (const r of remotes.values()) probeLit(r.c.root);
      if (lootBoxes) for (const b of lootBoxes.boxes ?? []) if (b.group) probeLit(b.group);
    }
    tickProbes(dt); // (what moves about inside a kit building lit by its light probes: world/kit/probes.js)
    if (scenery) { camera.updateMatrixWorld(); scenery.update(camera); } // (before it's drawn: which copies, near or far)
    if (occlusion && lootBoxes) for (const b of lootBoxes.boxes ?? []) if (b.group && !occLoot.has(b.group)) { occLoot.add(b.group); occlusion.add(b.group, { batch: !occlusion.noBatch }); } // (a match's loot boxes, hidden like the rest)
    occlusion?.update(camera, renderer); // (and what's hidden behind the buildings, containers and furniture: world/occlusion.js)
    if (roomForest) {
      roomForest.update(dt);
      forestBreak?.update(dt, camera);
      roofLife?.update(dt, camera, effects);
      // Its birds and rustling leaves (as far in among the trees as the camera is), and the grass brushing
      // against you as you push through it.
      const inPlay = mode === 'play' && hero && !paused, grass = inPlay && ctl && !ctl.sky ? roomForest.inGrass(hero.root.position) : 0;
      const sp = ctl ? Math.hypot(ctl.input.moveX, ctl.input.moveY) : 0;
      forestSound(inPlay ? roomForest.presence(camera.position) : 0, Math.min(1, grass * sp * (ctl?.prone || ctl?.crouched ? 0.5 : 1)));
      if (forestLife) {
        // (who's moving in the forest: you, the CPU soldiers, the others online; for the ferns, birds, deer and squirrels)
        const movers = forestMovers;
        movers.length = 0;
        if (inPlay && ctl && !ctl.dead && !ctl.sky) movers.push({ p: hero.root.position, moving: sp > 0.1, sprint: ctl._gaitNow === 'sprint', crouch: ctl.crouched || ctl.prone });
        for (const e of enemies) if (!e.dead && e.root) movers.push({ p: e.root.position, moving: true, sprint: e.ctl?._gaitNow === 'sprint', crouch: !!e.ctl?.crouched });
        for (const r of remotes.values()) if (r.c?.root) { const q = r.c.root.position, l = r._flLast ?? (r._flLast = q.clone()), v = l.distanceTo(q) / Math.max(dt, 1e-3); l.copy(q); movers.push({ p: q, moving: v > 0.5, sprint: v > 6.5, crouch: false }); }
        forestLife.update(dt, {
          hero: inPlay && ctl && !ctl.dead ? hero.root.position : null, ctl, camera, inPlay, online: !!online, movers, bots: enemies, viewH: renderer.domElement.height,
          presence: roomForest.presence(camera.position), heroAir: !ctl || !ctl.grounded || !!ctl.move,
          hurt: (amount, why = 'fire') => hurt(amount, { why, pierce: true }),
          alert: (at, r) => { for (const e of enemies) if (!e.dead && e.root.position.distanceTo(at) < r) { e.lastSeen?.copy(at); e.know = Math.max(e.know ?? 0, 1.5); e.alerted = 2; } },
        });
      }
    }
    updateMark();
    blastMarks.update(dt);
    roomClutter?.update(dt);
    if (indoor) indoorTick(dt);
    ripple?.update(dt, camera);
    grenades?.update(dt, camera);
    redSmoke.update(dt, camera);
    for (const f of flags) f.update(dt);
    for (const a of ascenders) a.rig.update(dt); // (the cables: hanging, swinging, held)
    // On an ascender the camera swings round behind the rider, on the room's side of the cable, looking a
    // little up the cable going up and down it coming down (looking away, it would end up inside the sofa,
    // pressed against the head). Still free to look round, it eases back.
    const am = (ctl?.move?.kind === 'ascend' || ctl?.move?.kind === 'zip') && ctl.move.phase !== 'off' ? ctl.move : null;
    if (am) {
      const e = 1 - Math.exp(-ASC_CAM.turn * dt);
      yaw += wrapAngle(ctl.facing - Math.PI - yaw) * e;
      pitch += ((am.kind === 'zip' ? ASC_CAM.zip : am.phase === 'down' ? ASC_CAM.down : ASC_CAM.up) - pitch) * e * 0.6;
    }
    // (hanging from a ledge, controller LEDGE: the camera free to look round and aim; turned to the wall only
    // once it climbs)
    const hm = (ctl?.move?.kind === 'hang' && !ctl.move.ledge?.on) ? ctl.move : null;
    if (hm) {
      const e = 1 - Math.exp(-HANG_CAM.turn * dt);
      yaw += wrapAngle(hm.dir ? Math.atan2(hm.dir.x, hm.dir.z) - Math.PI - yaw : 0) * e;
      pitch += (HANG_CAM.pitch - pitch) * e * 0.6;
    }
    skyDrop.update(dt, effects);
    // The room's ceiling (not in the menu's view from above).
    const ceil = mode === 'play';
    if (roomCeiling[0] && roomCeiling[0].visible !== ceil) for (const m of roomCeiling) m.visible = ceil;
    if (ctl) { const s = mode === 'play' ? ctl.sky : null, p = hero.root.position; _skyAt.set(p.x, p.y + 1, p.z); skyFx.update(dt, _skyAt, s?.vel ?? _skyV.set(0, -1, 0), s?.phase === 'fall' ? 0.35 + 0.65 * s.dive : 0, solids.groundAt(p.x, p.z, p.y)); }
    if (portraitDirty && mode !== 'play' && (drawPortrait.wait = (drawPortrait.wait ?? 0.3) - dt) < 0) { drawPortrait.wait = 0.3; drawPortrait(); }
    if (mode === 'play') { updatePlay(dt); updateSteps(dt); }
    else if (showcase) showcaseCam(dt);
    else {
      // Keep the orbit centred on the body as animations shift it.
      const dx = focus.x - orbit.target.x, dz = focus.z - orbit.target.z;
      orbit.target.x += dx; orbit.target.z += dz;
      camera.position.x += dx; camera.position.z += dz;
      orbit.update();
    }
    if (gunAnim) {
      if (ctl.input.fire || ctl.reloading || ctl.busy || ads > 0.3 || ctl.dead) gunAnim.stopInspect(); // (an inspect stops for anything else)
      gunAnim.update(dt, mode === 'play' ? reloadProgress() : null, ctl.reloadKind === 'tactical');
    }
    updateAfterShot(dt);
    hero.lookDir = mode === 'play' && ctl && !ctl.dead ? aimRay : null; // (not aiming, the head looks where you look)
    hero.update(dt);
    if (sofaIn) { sofaIn.wadePose(hero, hero.root.position); sofaIn.soak(hero, dt); } // (legs lifted through the gutter's water; clothes dark and dripping after the surge)
    if (enemies.length) soldierDetail();
    if (teamOn() && enemies.length) updateTeams(dt);
    else if (enemies.length) {
      const ip = ctl.input;
      enemyView.pos = hero.root.position; enemyView.alive = !ctl.dead && !ctl.sky; // (they don't go for you in the air)
      enemyView.crouched = ctl.crouched; enemyView.prone = ctl.prone;
      enemyView.moving = Math.hypot(ip.moveX, ip.moveY) > 0.15;
      enemyView.firing = !!ip.fire;
      enemyView.hp = vitals.hp;
      if (mode === 'play') planSquads(dt, [['solo', enemies, [enemyView], enemies.map(botCb)]]); // (all of them against you, as one squad)
      for (const e of enemies) e.update(dt, enemyView, mode === 'play'); // (they drop in too: ai/enemy.js)
    }
    if (online) updateOnline(dt);
    if (navBuild) stepNav();
    if (mode === 'play') placeCamera();
    if (spec && mode === 'play') spectateCamera(dt);
    if (mode === 'play') updateGlints(); // (after the camera: the lens glints toward where you look from)
    field.follow(spec ? spec.root.position : hero.root.position);
    fill.target.position.copy(hero.root.position);
  }
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 2, 0));
  flashLights.update(dt, camera.position); // (the CPU soldiers' muzzle flashes share a few lights)
  if (render && mode === 'play' && hero) placeAmmoArc();
  if (mode === 'play' && hero && !online) replay.record(dt);
  if (!render) return;
  shafts?.update(dt, renderer);
  ambient.update(dt, camera, renderer);
  roomLookFx?.update(dt);
  if (haze) { haze.tick(dt); const hot = hero && gunFx.heat > BARREL_HEAT.from && mode === 'play' && !ctl?.dead ? (gunFx.heat - BARREL_HEAT.from) / (1 - BARREL_HEAT.from) : 0; const sl = !hot && gunFx.toast.shimmer; haze.barrel(hot && hero.muzzle ? hero.muzzle.getWorldPosition(_hazeAt) : sl ? _hazeAt.copy(sl) : null, hot || (sl ? 0.5 : 0)); } // (or a hot slice of toast flying near: weapons/toastFx.js shimmer)
  sunTick(scene, camera, composer === postFx ? aoPass : null); // (the sun's direction for the haze, the smoke and the rays; the smoke's soft edges: fx/sunLit.js)
  if (scenery?.culler) scenery.culler.lodK = lodNow; // (the graphics profile's detail distance)
  gpuTimer.begin();
  if (composer) composer.render();
  else renderer.render(scene, camera);
  gpuTimer.end();
}
frame();

const onResize = () => {
  const [w, h] = viewSize();
  camera.aspect = w / h;
  fitFov();
  renderer.setSize(w, h, false);
  postFx?.setSize(w, h); fxaaFx?.setSize(w, h);
  if (settings.resolution !== 'auto') applyResolution(); // (the same picture height on the turned or resized screen)
};
addEventListener('resize', onResize);
// (and when the view's box changes without the window saying so: an iPad's toolbars, Stage Manager)
let viewWas = viewSize().join();
new ResizeObserver(() => { const v = viewSize().join(); if (v !== viewWas) { viewWas = v; onResize(); } }).observe(canvas);

createSettingsMenu({
  gfxState,
  resolution: { options: resolutionOptions, apply: applyResolution },
  onPeekMode: () => { peek = 0; },
  onBots: (n) => setEnemyCount(n),
  onTeam: () => { setupBots(); if (mode === 'play' && !online) newTeamOrSolo(); },
  onOpen: () => {
    document.exitPointerLock?.();
    if (ctl) resetInput();
  },
});

// Handy for debugging from the console.
window.__game = { noTvLog, get occlusion() { return occlusion; }, get indoor() { return indoor; }, get roomClutter() { return roomClutter; }, get sofaIn() { return sofaIn; }, get kits() { return kitBuildings; }, get kitGlass() { return kitGlass; }, get street() { return street; }, sampleProbe, ambient, get haze() { return haze; }, BAKED, SUN, get shafts() { return shafts; }, get town() { return town; }, sunTick: () => sunTick(scene, camera, aoPass), get godRays() { return godRays; }, aoDebug: (on = true) => { if (aoPass) aoPass.debug = on === 'raw' ? 'raw' : !!on; }, get aoPass() { return aoPass; }, gearSwap: (...a) => gearSwap(...a), tapScreen: (p, l) => tapScreen(p, l), get coverFx() { return coverFx; }, loader, blast, loadWorld, acidScreen, hudPro, footprints, get gunAnim() { return gunAnim; }, pickUp, equipFeel, inspectGun, reloadProgress, blastMarks, redSmoke, nadeSwitch, get nadeKind() { return nadeKind; }, get lootBoxes() { return lootBoxes; }, get gearDrops() { return gearDrops; }, soundLog, get steps() { return [stepCount, stepKind]; }, get furniture() { return furniture; }, get roomForest() { return roomForest; }, get forestLife() { return forestLife; }, get town() { return town; }, get forestBreak() { return forestBreak; }, get scenery() { return scenery; }, roomFree, ascenders, get gearDrops() { return gearDrops; }, get SIGHTS() { return SIGHTS; }, get camClear() { return clearPts && { n: clearPts.idx.length, push: clearPush.toArray() }; }, dropSlot, slotTap, get inv() { return inv; }, skyDrop, skyFx, skyAct, startDrop, endDrop, THREE, hitFx, sense, fxStyle: { hit: HIT_STYLE, gun: GUN_STYLE }, scene, camera, renderer, flags, solids, gunTap, gunFx, orbit, effects, get grenades() { return grenades; }, get hero() { return hero; }, get ctl() { return ctl; }, gren, grenadeDown, grenadeUp, trajectory, vitals, hurt, blast, toggleHeal, hud, setPeek(v) { peek = v; }, setSight, swapSight, GLINT, get sight() { return sight; }, hitMark, get ads() { return ads; }, setMode, previewClip, touch, setPaused, get paused() { return paused; }, composer, step(dt, n = 1, draw = true) { for (let i = 0; i < n; i++) tick(dt, draw && i === n - 1); }, setLook(y, p) { if (y !== undefined) yaw = y; if (p !== undefined) pitch = p; }, lookBy(dx, dy) { look(dx, dy, 0.006); }, get freeLook() { return freeLook; }, get dpr() { return renderer.getPixelRatio(); }, settings, perf, GFX, respawn, get enemy() { return enemies[0]; }, enemies, setEnemyCount, teamState: () => ({ round: { n: round.n, ...round.score, t: Math.round(round.t), brk: roundBreak }, zone: royale.zone && { r: +royale.zone.r.toFixed(1), wait: Math.round(royale.zone.wait), place: royale.place }, over: teamOver, spec: spec?.name ?? null, me: { dead: ctl.dead, hp: Math.round(vitals.hp) }, feed: feedEl.innerText.split('\n').filter(Boolean), bots: enemies.map((e) => [e.name, e.team, e.dead ? 'X' : Math.round(e.hp), e.target?.name ?? '-', e.root.position.x.toFixed(0) + ',' + e.root.position.z.toFixed(0)]) }), newTeamMatch, DETAIL, replay, watchHighlight, get nav() { return nav; }, get navSeeds() { return navSeeds; }, startBench, get bench() { return bench; }, loadMarks, get online() { return online; }, remotes, startOnline, leaveOnline, melee: { down: meleeDown, target: meleeTarget, hitMe: meleeHitMe, get aim() { return meleeAim; }, reset() { meleeReady = 0; meleeCombo = 0; meleeQueued = 0; } }, shootFeel: { nearMiss, killMoment, hitView, get suppress() { return suppress; }, get killStop() { return killStop; }, get slowMo() { return slowMo; }, get stunT() { return stunT; }, coverFrom } };
