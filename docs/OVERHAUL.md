# D Battle Ground: mobile-first overhaul

This file records the audit, the phases, what each changed, what was measured, and what is still to do. It is updated at the end of every phase.

## 1. Audit (December 2026)

### 1.1 What the game is built on

| Area | What is there now |
|---|---|
| Engine | Plain three.js 0.184 with Vite 8. There is **no React**, and the game doesn't need it. A React layer would only be worth adding for menus or the HUD, never for the render loop. |
| Size | About 9,000 lines of JavaScript in `src/`. `main.js` (1,585 lines) holds the renderer, the frame loop, the camera, shooting, the HUD wiring and the asset loading. |
| Player | `player/controller.js` (movement and the state logic) and `player/character.js` (animation mixer plus procedural layers: aim, IK, dual-quaternion skinning, ladder and prone fixes). |
| Bot | `ai/enemy.js`: one CPU soldier, driven by the **same PlayerController** as the player. That is already a shared player simulation, which is a good base for more bots and for networked players. |
| Multiplayer | **None.** There is no server and no networking code, and the site is static hosting on Vercel. An authoritative server needs a separate host that can keep WebSocket connections open. |
| Input | `ui/touch.js`: a floating joystick and a look zone on touch events, with per-finger tracking (multi-touch works). `ui/layout.js` is a button-layout editor (move, resize, fade or hide buttons; three saved layouts). Page scrolling is blocked with `touch-action: none`. |
| Camera | `placeCamera()` in `main.js`: PUBG-style, over-the-shoulder and centred modes, sight and 4x scope aiming, recoil and FOV kick. |
| Graphics profiles | Low, Medium and High (Settings). Phones start on **Medium**. If a load crashes, the next load starts a profile lower. |
| Quality scaling | Only Medium scales: `dynamicResolution()` changes the pixel ratio from 1 to 1.75 based on frames per second. High and Low don't adapt, and nothing other than resolution ever changes. |
| Assets | GLB files with KTX2 (Basis) textures for the characters and houses. The trees have plain PNG/JPEG textures. No Meshopt. `memory.js` frees each picture's copy in page memory once it is on the graphics card, and the game restarts if the graphics context is lost. |

### 1.2 Measured baseline (Medium profile, which phones use)

Measured in headless Chromium with software rendering (SwiftShader), standing at the north end of the forest road. These counts (draw calls, triangles, memory) are exact. Frame times from software rendering are **not** what a phone gets, so they are only used to compare before and after.

| Measure | Value |
|---|---|
| Draw calls per frame | 96 (Low: 123) |
| Triangles per frame, camera view only | 787k |
| Tree triangles in the scene | **about 1.86 million** (142 instanced trees) |
| Grass triangles | 482k (8,028 clumps) |
| Bush triangles | 277k |
| Texture memory (GPU) | about 62 MB, **35 MB of it tree textures** |
| Mesh memory (GPU) | about 58 MB |
| JavaScript memory | about 97 MB |
| Download | about 40 MB |

### 1.3 Bottlenecks, worst first

1. **Trees: no distance detail and no per-tree culling.** Each tree model is one InstancedMesh, so either every tree of that kind is drawn or none is. Each is drawn at full detail at any distance:
   - Meshy tall pine: 40,000 triangles × 28 trees = 1.12M;
   - "Pine tree 01": 20,000 × 19;
   - pine-b: 8,700 × 33;
   - maple: 20,000 each.

   All of them also **cast shadows**, so the shadow pass draws them all a second time, even though the shadow map only covers 15–26 m around the player. Trees beyond the fog (125 m) are drawn too, though they can't be seen.
2. **Skinned characters are not indexed.** The soldier's body is 47,376 vertices for 15,800 triangles (3 vertices per triangle, none shared). The face, hair and eyes are the same. Every vertex is skinned with dual quaternions in the vertex shader, for both the player and the bot. Welding shared vertices should cut the skinning work about 3–5×.
3. **Resolution scaling is Medium-only and the steps are coarse.** It only looks at whole-second FPS, and no other setting (shadows, grass distance, tree detail) ever adapts.
4. **High uses a heavy post-processing chain on any device**: GTAO plus bloom plus ripple, rendered through a 4× MSAA half-float target. The AO pass also walks the whole scene every frame. Phones start on Medium, but anyone who switches to High gets all of it.
5. **Tree textures are uncompressed** (PNG/JPEG decoded to RGBA): 35 MB of GPU memory where KTX2 would be about 6–9 MB.
6. **Houses**: tin roof 27k vertices with tangents, glass panes as 17 separate meshes per house. (Corrected in phase 2: the two houses already share one copy of their geometry and textures; only their draw calls are doubled. The panes must stay separate: each breaks on its own when shot.)
7. **There is no on-screen performance readout**, so tests on real phones can't report numbers.

### 1.4 Order of work

| Phase | Content | Why in this order |
|---|---|---|
| **1** | **PerformanceManager**: frame-time monitor; adaptive resolution and quality on every profile, based on measured frame times; tree LOD with per-tree culling and near-only shadows; welded character meshes; an on-screen performance readout | Biggest measured costs; no gameplay change |
| 2 | Asset pipeline: KTX2 for the tree textures; house mesh clean-up (shared copies, merged glass); load essentials first, then stream the rest; release unused assets | Memory and load time |
| 3 | Mobile input rework: pointer events with capture, separate move and look zones, sensitivity curves | Touch feel; builds on the existing layout editor |
| 4 | CameraController: collision, shoulder switch, separate scope sensitivity, jump and landing smoothing | Depends on 3 |
| 5 | PlayerController state machine and blending clean-up | Animation is mostly done; formalise it |
| 6 | Graphics profiles (Performance, Balanced, High), lighting, materials, effects | After performance headroom exists |
| 7 | Bots (more of them, navigation, cover); multiplayer architecture | Multiplayer needs a server host: a decision for you |
| 8 | Device testing | Needs real phones: you run them, with the readout from phase 1 |

### 1.5 Risks

- **No real devices here.** I can't measure phone frame rates. Phase 1 adds a readout (`?perf` in the address) so you can read FPS, frame time, resolution and quality level on your phones.
- **Multiplayer** needs a server that is always on; Vercel's static hosting can't run one. Choosing a host is your decision, and it may cost money.
- **Package installs**: an earlier `npm i` of Meshopt tooling was refused in this environment. Meshopt compression may need you to allow it, or it can wait.
- **Tree LOD** swaps a tree's model at a distance. If the switch distance is too short, the change is visible; it is set beyond where the detail difference shows.

## 2. Phase record

| Phase | State | Notes |
|---|---|---|
| Audit | done | above |
| 1 PerformanceManager | **done** | section 3 |
| 2 Asset pipeline | **done** | section 4 |
| 3 Mobile input | **done** | section 5 |
| 4 CameraController | **done** | section 6 |
| 5 PlayerController | **done** | section 7 |
| 6 Graphics profiles | **done** | section 8 |
| 7 Bots, multiplayer | **done** (bots; multiplayer planned, waiting for your choice of host) | section 9 |
| 8 Device testing | **tools done**; waiting for results from real phones | section 10, `docs/DEVICE-TESTING.md` |
| 9 Multiplayer, step 1 | **done and tested locally**; the server isn't deployed yet (needs your Cloudflare account) | section 11, `server/` |
| 10 Multiplayer, step 2: walls and ground on the server | **done and tested locally** | section 12 |

## 3. Phase 1: PerformanceManager, tree LOD, welded characters

### 3.1 What changed

| File | Change |
|---|---|
| `src/perf/PerformanceManager.js` (new) | Measures every frame while playing (ignores paused, menu and hidden time and the first frames back). Judges each second (or each 5 frames on a very slow device) against the screen's rate (60, 90 or 120 Hz, measured). Two slow seconds (average over 1.2× the target frame time, or more than 1 frame in 20 over 2×) step down: resolution by 0.125 to 1×, then quality level, then resolution to 0.75×. Eight good seconds and 30 s since the last drop step back up, the same way in reverse, never above the profile's top. Waits 0.3 s after a resolution change and 0.8 s after a quality change before judging again. Also `perfOverlay()`, the on-screen readout. |
| `src/main.js` | Replaces the Medium-only `dynamicResolution()` with the manager on every profile. Quality levels (`QUALITY`): 0 = 512 shadows, grass 60 %, full trees to 18 m, none past 95 m; 1 = 1024 shadows, grass 80 %, 26 m / 115 m; 2 = the profile's own shadows and grass, 34 m (High 45 m) / 130 m, bloom on High; 3 (High only) = ambient occlusion too. The composer follows resolution changes (before, High never changed resolution). Draw calls and triangles are counted over the whole frame (`renderer.info.autoReset = false`). `?perf` shows the readout. The characters' skinned meshes are welded on load (`mergeVertices`, after `deinterleaveGeometry`). The far tree models load with the others. |
| `src/world/instlod.js` (new) | `InstancedLOD`: per-object frustum and distance culling for instanced objects, with a lighter model past `near`, shadows only from full-detail objects, and objects near the player kept (for their shadows) even out of view. The objects drawn are packed to the front of each InstancedMesh each frame. |
| `src/world/tallpines.js`, `src/world/bushes.js` | Build their instanced trees and bushes through `InstancedLOD`. They now return the LOD objects (nothing else used the return values). |
| `src/world/field.js` | Returns the sun, so its shadow map size can change. |
| `tools/simplify/pack-far.sh` (new), `glb2bin.cjs` | Writes `tall-pine-far.glb` (3k triangles, 0.15 MB) and `maple-far.glb` (5k, 0.27 MB) from the lite models. `glb2bin.cjs` now reads 16-bit indices. |
| `tests/perf.test.mjs` (new), `package.json` | `npm test`: 8 tests of the manager's decisions on made-up frame times (Node's own test runner, no new packages). |

Nothing was removed from gameplay. The one behaviour change: Medium's resolution steps used to be the only adaptation. Now every profile adapts, and High can lose bloom and ambient occlusion on a device that can't hold its frame rate (they come back when it can).

### 3.2 Measured before and after

Same spot as the audit (forest road, X −14.2, Z −22.7, looking down the road), 640×300 at 1× resolution, headless Chromium with SwiftShader. Triangles include the shadow pass.

| Measure | Before | After |
|---|---|---|
| Triangles per frame, Medium | 5.01 M | **1.93 M** (−61 %) |
| Triangles per frame, Low | 3.29 M | **1.33 M** (−60 %) |
| Triangles per frame, High | 12.8 M | **5.53 M** (−57 %) |
| Tree triangles, main view, Medium | 1.86 M | **559 k** (−70 %) |
| Bush triangles, main view | 277 k | **39 k** (−86 %) |
| Player's skinned vertices (skinned every frame) | 107,934 | **22,841** (−79 %) |
| Mesh memory on the GPU, Medium | ~58 MB | **~30 MB** |
| Draw calls, Medium | 141 | 142 (unchanged: the LOD levels add a few) |
| Texture memory | ~62 MB | ~65 MB (the far trees' maps; tree textures go KTX2 in phase 2) |
| Download | | +0.42 MB (the two far models) |
| Frame time, software rendering (median) | Medium 5–6 ms, Low 7 ms, High 10 ms | Medium 4 ms, Low 4 ms, High 9 ms |

Software-rendered frame times only show the direction; they are not phone frame rates.

The manager was also checked running in the real page (`?perf`). Headless runs at about 1 fps, and after the slow seconds it stepped to quality 1: shadow map 2048 → 1024, grass 80 %, trees nearer. The readout showed the change.

### 3.3 Checks

- `npm run build`: passes.
- `npm test`: 8/8.
- No page errors loading Low, Medium or High, or with each body (soldier, Rock, Twin).
- Screenshots before and after at three spots in the forest: the same trees and bushes, and the switch to the far models isn't visible through the haze.
- Close-ups of the welded soldier, Rock and Twin: unchanged.

### 3.4 Known issues and what's left

- **Not measured on real phones.** Please open `?perf` on your Android and iPhone and send the readout (fps, ms, res, quality) after a minute of play.
- Draw calls didn't go down (about 140 on Medium). The biggest remaining are the houses (17 glass panes each, two copies) and the per-kind grass cells. Planned for phase 2.
- The full-detail tall pines near the player are still 40k triangles each (8 in view = 320k). A mid-distance level (12k, the lite model) would cut that further; it can be added as a level in `InstancedLOD`.
- Tree textures are still uncompressed (35 MB+). Phase 2: KTX2.
- The readout's draw calls and triangles cover the whole frame, including the shadow pass and, on High, the post-processing passes.

## 4. Phase 2: asset pipeline

### 4.1 What changed

| File | Change |
|---|---|
| `public/models/{tall-pine,pine-a,pine-b,maple}*.glb` (10 files) | Textures converted to KTX2 (ETC1S) with the existing `tools/ktx2.mjs`. You approved a dev-only install of `ktx2-encoder` and `@gltf-transform/*` (`npm i --no-save`, not in package.json, not shipped). Files 13.8 → 10.3 MB. |
| `public/models/soldier.glb`, `soldier-lite.glb` | Welded offline by the new `tools/weld-glb.mjs`: 107,934 → 22,841 vertices (the same result as Phase 1's weld at load, which stays as a fallback for unwelded models). Animations, nodes, skins and materials unchanged. 10.12 → 5.57 MB and 8.76 → 4.20 MB. |
| `src/main.js` | Trees, towers, poles and guard rail start downloading once the character is in (`afterCharacter`), not alongside it. The loading screen waits for the same things as before. |
| `src/world/instlod.js` | The trees' and bushes' vertex data is freed from page memory once uploaded (`onUpload`). They're never ray-cast. |
| `tools/weld-glb.mjs` (new), `tools/simplify/pack-far.sh`, `README.md` | Tool and notes. |

Not changed, on purpose: the houses. Both already share one copy of their geometry and textures, and the 17 glass panes per house stay separate meshes because each one breaks on its own. Merging them would remove that.

### 4.2 Measured before and after

| Measure | Before (end of phase 1) | After |
|---|---|---|
| Texture memory on the graphics card, Medium | 65 MB | **33 MB** |
| Time until playable, Medium, 10 Mbit/s, production build | 37.2 s | **25.3 s** (−32 %) |
| Time until playable, Low, 10 Mbit/s | 29.8 s | **16.9 s** (−43 %) |
| Trees and towers in, Medium | 54 s | 40 s |
| Total download, Medium | 39.9 MB | **33.5 MB** |
| Total download, Low | 31.9 MB | **26.8 MB** |
| JS heap after loading and rendering, after GC, Medium | 74 MB | **70 MB** |
| Triangles and draw calls | unchanged | unchanged |

"Until playable" is when the loading screen goes, recorded inside the page. It's measured in headless Chromium with software rendering (slow at parsing and compiling shaders), on a throttled 10 Mbit/s, 40 ms connection. A phone on Wi-Fi or 5G is faster, but the share saved is the useful number. On SwiftShader the KTX2 textures came out as ETC2, the format phones use. Desktops get BC.

### 4.3 Checks

- `npm run build` passes; `npm test` 8/8.
- No page errors on Low, Medium or High.
- Close-ups and forest views before and after: the trees look the same with KTX2, and the soldier is unchanged.
- High, measured once the trees and towers are in: 285 calls, 5.53M triangles, the same as phase 1.

### 4.4 Known issues and what's left

- The trees and towers now appear a few seconds after the menu instead of being there when it opens. On a fast connection it's about a second; on slow ones, longer. You're still in the menu or viewer at that point.
- Draw calls are still about 140 on Medium (houses 24, grass cells 13, tree and bush LOD levels). Reducing them further would need texture atlases for the houses. Not planned unless phone tests show it matters.
- `oldhouse1.glb` (5.2 MB) is now the biggest download with the soldier. Its tin roof carries 27k vertices with tangents. Simplifying it is possible but changes how it looks, so it's left for a decision.
- Meshopt geometry compression was not added. It would need a runtime decoder (a new dependency in the game itself).

## 5. Phase 3: mobile input

### 5.1 What was found

- The joystick had a fixed 55 px radius on every screen and no dead zone: any offset moved the player, so a resting thumb crept.
- Turning was a fixed 0.006 rad per pixel. There was no sensitivity setting other than the one for aiming.
- When the phone switched app or the page lost focus mid-touch, a finger's lift was sometimes never reported. The stick kept its last push, and a held button (Fire, Aim, Grenade) stayed "taken" until it was pressed again. `resetInput()` cleared the button's action but not which finger held it.
- Multi-touch was already correct: each finger is followed by its own touch id. Kept as touch events, not rewritten as pointer events. Touch events already tie each finger to the element it came down on, as pointer capture would, on iOS and Android. Rewriting them would risk the 14 buttons and the layout editor for no gain on a phone.

### 5.2 What changed

| File | Change |
|---|---|
| `src/ui/touchmath.js` (new) | The arithmetic: stick radius by screen (15 % of the short side, 50–75 px); 12 % dead zone, rescaled so the move grows from 0 at its edge; the run-lock zone (1.6 radii straight up); look acceleration (gain 1 below 0.5 px/ms, rising smoothly to 1.5× at 2.5 px/ms, speed smoothed over moves). |
| `src/ui/touch.js` | Uses it. Run lock: drag up past the ring (the "Lock" tag lights) and let go to keep going forwards; touch the stick again to stop. On each new touch, fingers no longer on the screen are let go. `reset()` also ends the run lock. |
| `src/main.js` | One look path for the empty right side and for fingers on buttons (Settings → Look sensitivity × aim sensitivity, plus the acceleration curve, each finger measured on its own). Every held button, the stick and the run lock are let go on blur, page hide and the page going hidden, and on any `resetInput()` (pause, death). The joystick ring comes back when the page does. A button whose finger is no longer on the screen takes a new press. |
| `src/settings.js`, `src/ui/settingsMenu.js`, `index.html`, `src/styles.css` | Settings: Look sensitivity (30–200 %, default 100 %, also the mouse) and Look acceleration (on/off, default on, phones). The run-lock tag. |
| `tests/touch.test.mjs` (new) | 6 tests of the arithmetic. |

### 5.3 Checks

- `npm test`: 14/14.
- `npm run build` passes.
- No page errors on a phone-sized page or on desktop.
- End-to-end on a phone-sized page with real touch events (Chrome DevTools protocol, several fingers):

| Check | Result |
|---|---|
| Dead zone (4 px) | stick 0, 0 |
| Half push (R/2) | forward 0.43 |
| Stick held while another finger turns | stays 0.43 |
| Slow 60 px drag | 0.360 rad, exactly the old speed |
| Same drag at 200 % sensitivity | 0.720 rad |
| Quick 60 px flick, acceleration on / off | 0.384 / 0.360 rad |
| Run lock | the tag lights past the ring; locked, the player moved 6.3 m in 1.5 s with no finger down; a touch on the stick unlocks |
| Fire held, then the page loses focus | fire off; a new press works and lifts normally |
| Stick held, then focus lost | centred, no finger followed |

### 5.4 Known issues and what's left

- Feel can only be judged on real phones. The defaults keep slow turning exactly as before; acceleration and sensitivity are in Settings if a flick feels too fast.
- With a gun in the hands a full push (and so the run lock) runs; sprinting stays for the guns put away, as before. The lock tag says "Lock", not "Sprint", for that reason.
- The joystick isn't part of the button-layout editor (it floats where the thumb lands, as before).

## 6. Phase 4: CameraController

### 6.1 What was found

- The camera's height was the feet's height, unsmoothed (`updateFocus` in `src/main.js`): every 14 cm stair step moved the whole view 14 cm in one frame, a jump moved the view exactly with the body, and a landing stopped it dead.
- Wall collision used three rays side by side from the head to the camera, and the camera stopped at the middle one of the three. Nothing looked above or below, so a ceiling or the upper floor over the camera, or a ledge under it, went unseen; nothing looked beside the camera, so sliding along a wall let the near plane cut into it. In 160 poses round and inside the blue house, 19 to 25 had a wall within 10 cm of the camera.
- Each of those rays cost about 65 µs inside the house: the ray walk tested every face in each 2 m grid cell, the floor above and the roof included.
- There was no shoulder switch, and the 4× scope's turning speed was fixed at 45% of the aim sensitivity.

### 6.2 What changed

- **`src/player/camera.js` (new)**, which `main.js` uses:
  - `CameraHeight` keeps the camera's height as the feet's height plus an offset that eases back to zero:
    - a step on the ground becomes offset and eases in over about 0.16 s;
    - 60% of a jump's rise is followed at once, and the rest eases in;
    - falls, including the frame that lands, and climbing are followed with no lag;
    - the offset is never more than 0.35 m;
    - a jump of over 3 m at once (respawn) snaps.
  - Landing dip: a hard landing dips the camera by up to 8 cm (1.4 cm for each m/s over 2.5 m/s), through a critically damped spring. The spring is stepped exactly, so it is the same at 30, 60 and 120 fps.
  - `Shoulder` handles the switch: it glides in about 0.3 s.
- **Shoulder switch:** the T key, or a new R / L "SIDE" button (top left, next to the sight button; it is in the layout editor and can be hidden). It mirrors the camera's side offset, aiming's extra step included. Aiming through the sight is unchanged.
- **4× scope sensitivity:** a new slider in Settings → Aiming, `settings.scopeSens`.
  - It defaults to `null`, which means aim sensitivity × 0.45: exactly the old behaviour, and it keeps following the aim slider.
  - "Match the zoom" sets it back to that.
  - The 0.45 is now one constant (`SCOPE_MATCH` in `src/settings.js`), used by both the game and the settings sheet.
- **Collision:**
  - Four rays the shape of the view's edges (left, right, above, below); the camera stops 0.25 m short of the nearest hit.
  - Then `solids.roomFor()`, one pass over the faces near the camera, steps it up to 18 cm off any wall, ceiling or floor nearer than that. The step is taken only if the head can still see the new spot.
  - The existing eased pull-out is kept.
  - If the camera still ends up within 0.5 m of the head in third person, the head is hidden (with a 10 cm margin before it shows again, so it doesn't flicker), as aiming through the sight already did.
- **Faster rays for everything (`src/world/solids.js`):** each face now stores its lowest point as well as its highest. In each grid cell the ray walk skips faces wholly above or below the heights the ray passes through there. Skipped faces are not marked as seen, so a later cell still tests them. Shots, the crosshair ray, line of sight and the camera all use this.

### 6.3 Measured before and after

Measured with headless Chromium at 844×390, Low graphics, 60 fps steps, by driving `__game`. "Main" is `origin/main`, served from a worktree.

| | Main | Phase 4 |
|---|---|---|
| Camera move in the frame of a 14 cm step | 0.138 m | 0.029 m |
| Jump: biggest change in the camera's speed between frames | 0.095 m/frame² | 0.070 |
| Jump: camera rise (the body rises 0.95 m) | 0.95 m | 0.85 m |
| 3 m fall: biggest change in the camera's speed between frames | 0.145 | 0.098 |
| Landing dip: plain jump / 3 m fall | 0 / 0 | 5.2 cm / 8.5 cm, no overshoot |
| Poses (of 160) with a wall within 10 cm of the camera | 19–25 | 8–13 |
| Poses (of 160) with a wall within 5 cm of the camera | 10–17 | 5–9 |
| Camera collision cost per frame inside the house (desktop CPU) | 191–206 µs | 97 µs |
| One 3 m ray inside the house | about 65 µs | about 15 µs |

The clearance figures are ranges over 2–3 runs, because where the body settles after being placed varies a little from run to run. All 24,000 test rays (`solid`, `cam` and `see` modes round both houses) gave identical distances on main and on Phase 4.

### 6.4 Checks

- `npm test`: 22 pass. That includes 8 new camera tests in `tests/camera.test.mjs`: standing still, jump lag, hard landing dip without bounce, no dip on a small hop, smooth stairs, teleport snap, ladder, and the shoulder glide.
- `npx vite build`: clean.
- Shoulder switch:
  - the button on the phone moved the camera from 0.56 m right of the player to 0.54 m left, and the label changed to L;
  - T did the same on the desktop.
- 4× scope sensitivity, tested with real touch drags:
  - the default ("matched") turns 0.081 rad for a 60 px drag, as before;
  - 45% turns 2× that and 90% turns 4×;
  - the red dot is unchanged.
- The Phase 3 touch test reads the same: a 60 px slow drag turns 0.360 rad, 0.720 at 200%, and 0.381 on a flick.
- No page errors on the phone or desktop profiles (the same two pre-existing WebGL / `THREE.Clock` warnings).

### 6.5 Known issues and what's left

- Some poses still put the camera within 5 cm of a wall: in tight corners, where stepping off one wall would take it through another, or out of the head's sight, the step is refused.
- The landing dip and the height easing are tuned by numbers in `HEIGHT` (`src/player/camera.js`). They should be judged on a phone.
- The shoulder choice isn't saved between visits; it starts on the right, as before.

## 7. Phase 5: PlayerController state machine and blending

### 7.1 What was found

- **One large decision function.** `PlayerController.update()` (`src/player/controller.js`, about 250 lines) did everything in one pass: triggers, gait, direction, movement, falling, shooting, posture and the clip choice. The clip choice could not be tested on its own.
- **No hysteresis on gait.** The gait changed at a single stick amount: walk below 0.55, sprint above 0.97. A phone thumb resting near 0.55 flipped walk and run, and the speed with them, 4.5 times a second.
- **No hysteresis on direction.** The 8 directions changed at the exact 22.5° sector edges. Running at about 67° (between forward-right and right) flipped `run_forward` and `run_right` 3.5 times a second.
- **Blending popped.** `Character.play()` used three.js `crossFadeTo`, and that always fades the incoming clip in from 0 and the outgoing one out from 1. A clip played again while still fading out was reset: it jumped to its start, its weight jumped to 0, and the outgoing clip jumped to full weight. Leg bones jumped up to 40° in one frame (a straight run peaks at 19°).

### 7.2 What changed

- **`src/player/locomotion.js` (new, pure functions, unit-tested).** `update()` now calls it; climbing, prone, one-shots, shooting and posture are as they were.
  - `pickGait`:
    - Walk/run/sprint with hysteresis: walk goes to run above 0.60, run goes back to walk below 0.50, sprint holds down to 0.93.
    - The old rules are unchanged: sprint only forwards, only with the hands empty, and not while firing, reloading, bandaging or peeking. A run throw keeps running.
  - `pickDir`: the 8-way direction, kept until the move is 10° past the edge of its sector.
  - `locomotionClip`: the legs' clip and playback speed for standing, moving, aiming strafes, turning on the spot and the air. It is moved out of `update()` unchanged.
  - The pace and clip-speed tables (`SPEED`, `AIM_STRAFE`, `clipScale`) now live here.
- **Blending (`Character.play` / `_applyBlend` in `src/player/character.js`).**
  - Each sounding clip has its own weight. The clip played moves up from the weight it has now, and the others move down, over the fade time.
  - The weights are scaled to add up to 1 every frame.
  - A looping clip played again while still fading out carries on from where it is.
  - The bind pose can't show through mid-fade.
  - `fade: 0` and `restart` behave as before.
  - The bot uses the same `Character` class, so it gets this too.

### 7.3 Measured before and after

Measured with headless Chromium, Low graphics, at 60 fps. The bot was frozen, and the stick was scripted through `__game.touch.stick`. "Bones" means the hips, spine, neck, head, legs and arms. A jerk is how much a bone's per-frame rotation changes from one frame to the next: a pop shows as a big jerk.

| 6 s scenario | Main: clip switches/s | Main: biggest jerk | Main: frames with jerk over 6° | Phase 5: clip switches/s | Phase 5: biggest jerk | Phase 5: frames with jerk over 6° |
|---|---|---|---|---|---|---|
| Straight run (reference) | 0.2 | 18.7° | 110 | 0.2 | 18.7° | 110 |
| Thumb wobbling round walk/run (0.55 ± 0.045) | 4.5 | 34.2° | 57 | 0.2 | 8.6° | 3 |
| Running at 67° ± 8° (forward-right / right edge) | 3.5 | 40.2° | 95 | 0.2 | 18.7° | 110 (all from the run itself) |
| Walk / run every 0.125 s (beyond any hysteresis) | 8 | 21.1° | 114 | 8 | 20.2° | 60 |
| Forward / right every 0.125 s | 8 | 17.6° | 140 | 8 | 13.7° | 70 |
| Run / stop every 0.4 s | 2.5 | 12.0° | 39 | 2.5 | 12.0° | 39 |

(The 0.2 switches/s in the edge rows is the single switch from idle into moving.)

### 7.4 Checks

- `npm test`: 27 pass, 5 of them new locomotion tests. They cover:
  - gait choice as before away from the edges, and every sprint rule;
  - no flipping round the walk/run edge, and sprint holding;
  - the 8 directions, the hysteresis and the ±180° seam;
  - every clip choice and its playback speed.
- The build is clean.
- Animation regression (`main` vs Phase 5, bot frozen, full health): identical clip sequences for 16 actions:
  - jump, crouch, crouch-walk, stand up;
  - reload (upper body), prone, crawl, get up;
  - grenade throw, fire, stop firing;
  - ladder climb, letting go at the top, death, respawn;
  - the bot.
- Screenshots of mid-blend poses look natural: idle into run, run into walk and back, a turn to the right, stopping. No bind pose shows.
- The Phase 3 touch test reads the same (0.360 / 0.720 rad; a flick 0.384, timing noise).
- No page errors.

### 7.5 Known issues and what's left

- The hysteresis margins (0.05 on the stick, 10° on direction) are numbers in `locomotion.js`. They should be judged on a phone: a wider band makes a gait change need a firmer push.
- The rest of `update()` (prone, climbing, one-shots, shooting, posture) is still one function. It works and is covered by the regression run above. Splitting it further would only move code: there is no measured problem it would fix.

## 8. Phase 6: graphics profiles, lighting, materials, effects

### 8.1 What was found

- **Profiles.** There were already three: High, Medium and Low.
  - Each has its own models, textures, shadow map, post-processing and resolution.
  - Phase 1's PerformanceManager adapts the resolution and quality levels within each.
  - The names didn't say who each was for, and the Settings sheet didn't say which suits the device.
- **High on a phone.** High always started at its top quality level, with ambient occlusion on, even on a phone. AO is the biggest optional piece of High's chain (GTAO + bloom + ripple through a 4× MSAA half-float target). Measured in SwiftShader at 900×420:
  - turning AO off saves about 13% of the frame;
  - bloom costs about 1.5%;
  - MSAA about 10%.

  SwiftShader renders on the CPU, so these are only proportions, not phone timings. On the same view, Medium took about 0.44× as long as High.
- **Lighting.** Every profile's `scene.environment` was three.js's `RoomEnvironment`: an indoor studio with box lamps, at 0.4. In this outdoor scene, skin, cloth, the guns and the ground reflected grey studio lights instead of the sky.
- **Materials and effects.** The material setup is already consistent: standard materials, KTX2 textures from phase 2, and the skin/cloth shading from earlier work. The effects are already split by profile: bloom and the ripple are on High; particles, flipbooks and the muzzle flash are on all profiles. I found nothing measurable to fix there.

### 8.2 What changed

- **Profile names.** Settings now shows **High**, **Balanced** and **Performance**, with new descriptions. The profile for this kind of device is marked "Recommended for this device": Balanced on phones and tablets, High with a mouse.
  - The saved values are unchanged (`high`, `medium`, `low`), so nobody's setting changes.
  - The two automatic messages (the first visit on a phone, and falling back after a load that didn't finish) use the new names.
- **High on phones.** On a touch device, High starts at quality level 2: everything except ambient occlusion. The PerformanceManager may step up to level 3, turning AO on, only after 8 smooth seconds, and drops it again if frames slow down. Desktop High is unchanged and starts at level 3. There is a new unit test for this.
- **Outdoor sky lighting** (`src/world/skyenv.js`).
  - The new environment is a dome: blue overhead, the bright haze at the horizon, the field's green-brown below, and a warm glow towards the sun (the direction now comes from `createField`).
  - It is rendered once at load into the PMREM. There is no per-frame cost, and it replaces `RoomEnvironment` on every profile.
  - Its intensity, 1.2, was calibrated so the frames are as bright as before, within 1%.

### 8.3 Measured before and after

Same views on `main` and on Phase 6: average brightness (0–255) of four frames, three close-ups of the player and one wide view.

| | Main | Phase 6 |
|---|---|---|
| Balanced (front, side, back, wide) | 179.4, 186.4, 188.4, 194.8 | 178.7, 187.3, 189.5, 195.5 |
| High (front, side, back, wide) | 172.1, 180.8, 182.7, 189.7 | 171.3, 181.6, 183.8, 190.4 |
| Draw calls / triangles: Performance | 138 / 1,328k | 137 / 1,329k |
| Draw calls / triangles: Balanced | 142 / 1,925k | 142 / 1,927k |
| Draw calls / triangles: High | 273 / 5,531k | 285 / 5,533k |
| Geometries / textures held: Balanced | 120 / 90 | 107 / 89 |
| High on a phone at start: quality level, AO | 3, on | 2, off (on later only with time to spare) |
| High on a desktop at start | 3, on | 3, on |

- The draw-call counts move by a few from run to run, depending on how many trees the LOD has switched at that moment.
- The look changes only a little, but in the right direction: dark cloth and metal pick up a cool sky from above and a dark green bounce from below, not grey studio highlights.
- SwiftShader frame times are not shown: they are CPU rendering and say nothing about a phone's GPU.

### 8.4 Checks

- `npm test`: 28 pass, including the new phone-High PerformanceManager test.
- The build is clean.
- Phone context on High: level 2, AO off, the sky environment in place. Desktop on High: level 3, AO on.
- I checked the Settings sheet on a phone: the three names, and Balanced marked "Recommended for this device".
- Screenshots of all three profiles on main and on Phase 6.
- No page errors.

### 8.5 Known issues and what's left

- Whether AO turns on for High on a given phone can only be seen on the phone. The `?perf` readout shows the quality level.
- The new sky lighting is subtle by design (the same brightness, a different colour). If you want a stronger outdoor look, the colours are in `SKY_ENV`.
- Balanced still has no bloom: it would need the post-processing chain that Balanced leaves out to save phone time.

## 9. Phase 7: bots (navigation, cover, more of them); multiplayer architecture

### 9.1 What was found

- **One CPU soldier** (`src/ai/enemy.js`). It is moved by the same `PlayerController` as the player.
- **Hunting.** It ran in a straight line at where it thought you were. When it was stuck, it stepped aside and jumped. It had no pathfinding: walls, house corners and the forest's trunks cost it time, and sometimes the whole trip.
- **Fighting.** It strafed in the open. It had no cover, and its gun never ran dry, so it never reloaded.
- **Wiring.** `main.js` held one `enemy` and used it for the player's shots, grenades, respawn and updates. `solids.blockers` is unused; the tree trunks are solids.

### 9.2 What changed

- **Walkable grid** (`src/ai/navgrid.js`, new).
  - 0.5 m cells over the map: 293 × 285 = 83,505 cells, 60,331 of them walkable.
  - It is found by a flood fill from where you and the soldiers start. Each step goes from one cell to the next as a soldier would walk: up at most 0.6 m, down at most 2 m, and only where the 26 cm body isn't pushed out of a wall or a trunk.
  - So it follows the hills, the houses' steps and the towers' pads, and leaves out roofs and closed-in spots.
  - Cells beside a wall cost a little more, so paths keep to the middle of doorways.
  - Connected parts get a region number, so a way to somewhere unreachable isn't searched for at all.
- **Spread over frames.** The grid is built after the map and everything on it is in place, 2 ms per frame while playing and 6 ms before. Until it's ready, the soldiers run straight at you, as before.
- **Paths.** A* over the grid, with corners cut where the straight way is clear.
  - The search counts the remaining distance double. This makes the longest search on the map 5.4 ms → 0.7 ms, for ways about 1.5% longer.
  - Only one soldier starts a new path in a frame.
- **Hunting.** The soldier follows its path and finds a new one:
  - every 2.5–3.5 s;
  - when its idea of where you are moves 3 m;
  - when it gets stuck.

  It still steps aside and jumps when stuck. At the end of a path (a goal up a tower or upstairs, off the grid) it goes straight on, as before.
- **Cover.** It looks for cover in a fight when:
  - a hit leaves it below 55 HP; or
  - its drum is down to 8 rounds.

  It picks the best nearby walkable spot (within 14 m, near, and not towards you) where your eye can't see a crouched soldier's head. It runs there, crouches, reloads and waits 2–3.5 s, then comes out to fight or hunt. Behind something low (standing up there, its head is in sight), it pops up and shoots for 3–5 s, ducking for a moment when hit. It doesn't look for cover again for 7 s.
- **Ammo** (behaviour change). The soldier's Thompson now has the same 50-round drum as yours, and it reloads with the reload animation when the drum is empty or in cover.

  Before, it never ran dry. This was needed for "go to cover to reload", and it gives you a moment to push it.
- **More soldiers.** Settings → **Enemy soldiers**: One (the default, as before), Two or Three. The change takes effect at once, with no reload.
  - The second starts by the water tower at the forest's west side, the third by the one at its north-west.
  - `main.js` now keeps an `enemies` list. Your shots hit the nearest soldier on the line, grenades hurt every soldier in range, and respawning puts them all back.
  - "Enemy down" names where the next one comes from.
- **Unit tests** (`tests/nav.test.mjs`, 9 tests). They cover these pure functions on small paper maps:
  - ways round walls and through gaps;
  - closed rooms;
  - steps and drops;
  - corners not cut;
  - the build yielding;
  - unreachable goals;
  - cover behind a tall wall, a low wall to peek over, and none in the open.

### 9.3 Measured before and after

Headless Chromium on this machine (the scripts drive the game in steps of 1/30 s). The CPU costs are desktop JavaScript times, not phone times.

**Navigation.** 14 trips, from seeded starts to seeded goals round the map. The "player" is 80 m above each goal, so the bot hunts towards it without fighting. Each trip has a 60 s limit, and "there" means within 6 m.

| | Main | Phase 7, run 1 | Phase 7, run 2 |
|---|---|---|---|
| Got there | 13 of 14 | 14 of 14 | 14 of 14 |
| Time stuck (moving under 0.5 m/s), all trips | 31.9 s | 7.1 s | 3.7 s |
| Mean time, trips that got there | 15.6 s | 19.2 s | 16.7 s |
| Red house → blue house (109 m) | 37.0 s | 34.9 s | 27.8 s |
| Blue house → far north (129 m) | not there in 60 s | 34.5 s | 34.8 s |

The bot's idea of where you are has ±6 m of noise, so single trips vary from run to run. Phase 7's means include the long trip that main never finished.

**Cover.** 12 staged fights at 6 places: the bot is hit for 50, or its drum drops to 6 rounds, 1 s after it first sees you.

| | Main | Phase 7 |
|---|---|---|
| Fights where it went to cover | 0 | 9 of 12 (none within 14 m in the other 3; it fought on and reloaded when empty) |
| Reached the cover | n/a | 9 of 9 |
| Time crouched in cover / time out of your sight there | n/a | 34.9 s / all of it (43.3 s out of sight, counting time behind low cover) |
| Popping up over low cover | n/a | 8.4 s in 2 fights |
| Reloads | 0 (it never ran dry) | 8 |

**Cost.**

| | Main | Phase 7 |
|---|---|---|
| A bot's update (think, controller, animation), mean / 99th percentile, ms per frame | 0.38 / 1.4 (1 bot) | 1 bot: 0.36–0.44 / 1.3–1.8; 3 bots: 0.20–0.36 / 0.5–1.2 each |
| A new path: mean / longest | none | 0.1–0.4 ms / 0.7–1.3 ms (the very first, 6 ms, is the JavaScript engine warming up, once) |
| Looking for cover | none | 0.4–0.9 ms (up to 30 rays), at most once per 7 s per bot |
| Building the grid | none | about 0.8 s of CPU in all, about 290 frames at 2 ms (about 5 s at 60 fps) |

### 9.4 Checks

- `npm test`: 37 pass (9 new).
- The build is clean.
- The animation regression run: the player's clip sequence for 16 actions is identical to main.
- The real-touch test (joystick, sprint lock, two fingers, letting go on blur) passes.
- Settings → Enemy soldiers on a phone-sized page:
  - Three puts 3 soldiers in the scene and is saved;
  - One takes 2 out;
  - I checked a screenshot of the sheet.
- 3 bots for 60 s: all three start on walkable ground, find you and fight.
- No page errors in any run.

### 9.5 Multiplayer: the plan (nothing built yet)

The site is static files on Vercel. Real multiplayer needs a server that stays connected to every player, so **the first decision is yours: where it runs.** Nothing below is built, because each option means an account and possibly a bill.

**Options**

| | What it is | For | Against |
|---|---|---|---|
| A. Authoritative room server (recommended) | A small Node program. Each match is a room that runs the game's rules at 20–30 Hz, and players connect over WebSocket. | Cheating is hard: the server decides hits and health. It can reuse this code: `solids.js`, `navgrid.js` and the bots' logic are plain JavaScript. | Needs a host that keeps connections open. Some cost once people play. |
| B. Hosted realtime relay (Ably, Pusher, Supabase Realtime and similar) | Clients send each other their state through the service. | Little to run. | No referee: any client can claim hits. Each message goes through the relay, adding delay. Bots would have to run on one player's phone. |
| C. Peer-to-peer (WebRTC) | Phones talk to each other directly. | No game server. | Many phone networks block direct connections (a relay is needed anyway). 20 players means 19 connections each. One player's phone hosts. |

**Recommended design (option A)**

- **Host.** Two good fits for a room-per-match server in JavaScript:
  - **Cloudflare Durable Objects** (each room is one object holding its WebSockets; scales by itself);
  - **Fly.io** (an ordinary Node server in a region near the players).

  Either keeps Vercel for the page.
- **Shared code.** Split `PlayerController` into a movement core (no animation; runs on server and client) and the animation part (client only). Server and client share `solids.js`, `navgrid.js` and the map layout (`world/layout.js`), loaded from the same collision data the client builds today.
- **Messages** (binary, small).
  - Client → server, 30 times a second: input (sequence number, stick, look angles, buttons).
  - Server → client, 20 times a second: a snapshot (each player's and bot's position, facing, posture, clip state, health), sent as changes since the last one, and only for what's near enough to matter.
- **Feel.**
  - You move at once: the client predicts with the shared movement core, then corrects to the server's answer (reconciliation).
  - Other players are shown about 100 ms in the past, eased between snapshots (interpolation).
  - Shots are checked by the server against where targets were when you fired (rewound up to about 200 ms, lag compensation).
- **Bots.** They run on the server, with the same code as now, to fill a room up to 20 players. The Phase 7 per-bot cost (about 0.2–0.4 ms) means 20 bots fit in a fraction of one core per room.
- **Login and matchmaking.** Leave these out at first: a room code or link to join. Accounts can come later from any auth provider.
- **Order of work, once you pick a host:**
  1. Split out the movement core.
  2. A room server with 2 players moving.
  3. Prediction and interpolation.
  4. Server-side shooting and health.
  5. Bots on the server.
  6. Lobby and room links.
  7. Load testing with bots.

### 9.6 Known issues and what's left

- **One floor per cell.** Where floors stack (the houses' upper floors), the grid keeps the lower one. A soldier going after you upstairs walks to the nearest spot below, then straight on, as before. Tower ladders aren't on the grid either.
- **Moving and breaking things don't change the grid.** Glass breaking is the only such change, and windows aren't walked through.
- **Cover choice uses straight-line distance.** A spot just round a wall can be a longer walk. Getting there is given 8 s, after which it gives up and fights on.
- On a phone the grid takes longer to build (an estimated 10–15 s of play at 2 ms a frame, less if you sit in the menu first). Until then the bots move as before.
- Multiplayer: host chosen (Cloudflare Durable Objects); step 1 is in section 11.

## 10. Phase 8: device testing

### 10.1 What was found

- **Readout only.** The only tool for real phones was the `?perf` readout: frame rate, p95, resolution, quality, draw calls. You had to read it off the screen while playing by hand.
- **Nothing comparable.** There was no fixed route, so two phones (or two runs) couldn't be compared, and nothing recorded load times, the worst moments (1% lows, stalls), the GPU or memory.
- **I have no phones.** Every measurement in phases 1–7 was in a desktop browser rendering on the CPU (SwiftShader). Those runs give exact counts (draw calls, triangles, memory), but their frame times are not a phone's.
- **Phone handling in the code** (checked):
  - the notch and home-bar insets (`env(safe-area-inset-*)`) are used for every on-screen control;
  - `viewport-fit=cover` and the home-screen app manifest are set;
  - the vibration calls are guarded (iPhones have none);
  - a lost graphics context restarts the game;
  - sound starts on the first tap.
- **One bug: sound after a call (iPhone).** Safari leaves the sound system "interrupted", not "suspended", after a call or a switch to another app, and the game only resumed it from "suspended". So the sound could stay off until a reload.

### 10.2 What changed

- **The device test** (`?bench`; `src/perf/bench.js`, new, wired up in `main.js`).
  - After loading, a sheet explains the test and waits for **Start**. The game then plays itself for about 75 s:
    - running up the dirt road with three enemy soldiers, firing a burst every 6 s;
    - an 8 s look all round at the red house;
    - back down the road.
  - You can't die during it, and the readout is on. The PerformanceManager works as usual, so the report shows both how smooth it was and where it had to settle.
  - At the end, a report: the device (browser, GPU, cores, memory, screen), the profile, the load times, frame statistics (average, median, 1% and 5% lows, frames over 33 ms and 100 ms, the worst) overall and for each part, the final resolution and quality with each change, the busiest frame, and JavaScript memory.
  - **Copy report** puts it on the clipboard (with a fallback for browsers without clipboard access). **Run again** repeats it. The number of enemy soldiers goes back to your setting afterwards.
- **Load times.** These are now recorded for the report:
  - **playable:** the loading screen gone;
  - **whole map:** every model and everything on the ground in place;
  - **bots' map:** the walkable grid ready.
- **Sound after a call (iPhone).** It is resumed from any state but running.
- **`docs/DEVICE-TESTING.md`.** Which phones to use, how to run the test on each profile and again after 10 minutes (heat), a by-hand checklist, and what to send.
- **Unit tests** (`tests/bench.test.mjs`, 4 tests):
  - the frame statistics;
  - the route (up, look all round, back, the end);
  - the bursts of fire;
  - the report's lines, including unknown values.

### 10.3 Checks

- `npm test`: 41 pass (4 new).
- The build is clean.
- The whole test ran in a phone-sized headless Chromium: Start, the three parts, the end after 75.5 s, the report, Copy, and the soldier count back to 1. There were no page errors.
- I checked screenshots of the Start sheet and the report.

### 10.4 What's left (waiting for you)

- **Results from real phones** (`docs/DEVICE-TESTING.md`). With the reports, the next step is to tune each profile's starting resolution and quality, and the PerformanceManager's thresholds, from real numbers, and to fix whatever the checklist turns up.
- **What a browser can't report:**
  - Safari gives neither the device's memory nor JavaScript memory;
  - some browsers hide the GPU's name;
  - heat and battery show only as a slower second run.
- I couldn't test Safari here: only Chromium is installed. The iPhone checks rely on you.

## 11. Phase 9: multiplayer, step 1 (Cloudflare Durable Objects)

### 11.1 What was found

- **No networking at all.** The game is static files on Vercel, and Vercel can't keep WebSocket connections open, so the server needs a host of its own. You chose **Cloudflare Durable Objects**: one small server object per room, created on demand near the first player, which keeps WebSocket connections and state in memory. It runs on the Workers Free plan (with SQLite-backed objects).
- **What the game had to share.** Movement, shooting and health were all local:
  - the hit test was against the CPU soldiers' meshes;
  - the damage numbers lived in `main.js`;
  - grenades hurt whatever was near them on your own device.
  For a server to decide hits, the damage numbers and the body shape a bullet is tested against had to move to one place that both sides use.
- **Plan of 9.5 versus a first step.** The full plan moves the movement code and the map's collision to the server. That's a large change. This step does everything else first: it keeps the movement on each player's device and has the server check it for speed. It also leaves walls to the shooter's device (see 11.5).

### 11.2 What changed

**Files**

| File | Change |
|---|---|
| `src/net/protocol.js` (new) | The messages (all listed at the top), rates and numbers both sides use: up to 20 players, 20 updates a second each way, others shown 100 ms back, shots rewound up to 250 ms, respawn after 3 s, 100 HP, head ×2.2, the guns' damage and rate of fire (the Thompson 22 per 0.085 s, the pistol 28 per 0.18 s, taken from here by `main.js` too, so nothing changed for offline play), bandages (15 HP, 5, 3.5 s apart), the body a bullet is tested against (`bodyHit`: a capsule standing, crouched or lying, with the top 0.14 of it the head) and 12 spawn points spread over the map. |
| `server/src/room.js` (new) | The room's rules, in plain JavaScript with no Cloudflare code, so it is unit-tested in Node. See "The server decides" below. |
| `server/src/index.js` (new) | The Worker. `/room/<CODE>` (3–16 letters or digits) opens a WebSocket to that room's Durable Object (`idFromName`, so everyone with the code reaches the same one). It only accepts pages from the site (`ALLOWED_ORIGINS`) or localhost. Messages over 2 KB are dropped. A snapshot is sent 20 times a second while anyone is connected, and the timer stops when the room empties. `/health` answers "ok". |
| `server/wrangler.toml`, `server/package.json` (new) | The Worker's settings (the `ROOMS` binding, the v1 migration with `new_sqlite_classes`, the allowed origin) and its scripts: `npm run dev` (local, port 8787) and `npm run deploy`. Wrangler is a dev dependency of `server/` only. The game's `package.json` gains nothing but the tests in its test script. |
| `src/net/online.js` (new) | The connection. It connects, retries up to 5 times if the connection drops, and sends your state 20 times a second plus a ping every 2 s (the median of the last 5 is shown). It keeps the last 1.5 s of snapshots and gives each other player's state as it was 100 ms ago, eased between the snapshots either side: positions and turning are eased, and a jump of over 5 m (a respawn) is not. The server's clock is matched from the snapshots that arrive soonest. |
| `src/net/remote.js` (new) | Another player: a copy of the soldier (low-detail shaders) with a name over their head. It plays the clip their game plays, at the matching pace, plus their upper-body clip (reload, grenade, hit) and their aim, and it falls when they die. |
| `src/net/config.js` (new) | The server address: `VITE_MP_SERVER` at build time, or `?server=wss://…` in the page address. |
| `src/main.js` | See "In the game" below. |
| `index.html`, `src/styles.css` | The **Play online** button on the menu, the online bar, and the messages moved below the bar while online. |
| Tests | `server/test/room.test.mjs` (8) and `tests/online.test.mjs` (3). `npm test` runs both folders. |

**In the game (`main.js`)**

- **Play online** makes a new 5-character room code (letters and digits that can't be confused). It connects, puts the code in the page address, and starts play.
- Opening a link with `?room=CODE` joins that room straight after loading.
- The bar at the top shows the room, how many players are in it and your ping, with:
  - **Invite**: the share sheet on a phone, a copied link on a computer;
  - **Leave**: back to playing alone, with your bots back.
- Online:
  - there are no CPU soldiers (they will come back as server bots, 11.5);
  - your shots, grenades, falls, bandages and respawns are sent to the server, and your health is what the server says;
  - other players' shots show their muzzle flash, tracer and sound, and their grenades show the blast;
  - kills appear as a short message ("You shot Player 2", "Player 1 shot you").
- Offline play is unchanged.

**The server decides**

- **Movement.** Each position you send must be within 10.5 m/s of the last (the sprint is 7.6 m/s), with 1.5 m of slack. Otherwise you're put back (`fix`). Your first position after a spawn must be at the spawn point.
- **Shots.**
  - It checks that you're alive, the gun is one you have, and the shot starts within 2.5 m of you.
  - Shots are limited to the gun's rate of fire, plus 15 %.
  - The target you say you hit is tested against the same body shape, where they were when you fired: rewound by half your ping plus the 100 ms you see others behind, at most 250 ms, with 0.2 m to spare, or where they are now.
  - A shot that passes takes the gun's damage (×2.2 for the head) off their health. One that doesn't pass does nothing.
- **Grenades.** At most 4 a life, landing within 45 m of you. Damage is by distance, as offline.
- **Falls** and **bandages** go through the server too. Bandages are limited to 5 a life, 3.5 s apart.
- **Death.** It tells everyone and respawns you after 3 s at a spawn point away from the others (the furthest of 4 picked at random).

### 11.3 Measurements

All of these are local: wrangler dev (the same `workerd` runtime Cloudflare runs) on this machine.

| What | Result |
|---|---|
| Two game pages in one room | Each sees the other exactly where they are (to the centimetre, 100 ms behind). A shot B from 14 m: B went 100 → 0 and died, and A saw "You shot Player 2". B respawned at another spawn point with 100 HP. When B left, A's bar went to "1 player" and B's soldier went away. No page errors. |
| Data, 2 players | About 2.9 KB/s in and 1.4 KB/s out per player. |
| Data, 20 players (load test, 20 scripted clients moving and shooting) | 31.1 KB/s in and 3.1 KB/s out per player. A snapshot of 20 players is about 1.5 KB. |
| Snapshot timing, 20 players | One every 52 ms at the median; 95 % within 54 ms; the worst 76 ms. |
| Server CPU, 20 players | About 4.5 % of one core (0.92 s over 20.5 s). |

A phone on mobile data copes with 31 KB/s, but it is the main thing to cut next (11.5).

### 11.4 Checks

- `npm test`: 52 pass. That's 11 new: the room's rules (join and full, the movement check, hits, head shots, misses, a wall in the way, the dead, the rate limit, lag compensation, grenades, falls, respawn, snapshots, the body shape, bandages) and the client's easing and room codes.
- The build is clean.
- Offline, nothing changed. The phone-sized checks from earlier phases all pass with no errors:
  - the enemy soldier count setting;
  - the touch controls;
  - every animation, including the bot's.
- Bug found and fixed while testing: opening an invite link showed the start menu on top of the game, because loading finished after online play had started. The menu now stays hidden when you're already playing.

### 11.5 Known issues and what's next

- **Not deployed yet.** The server needs your Cloudflare account (free):
  1. In `server/`, run `npx wrangler login` and then `npm run deploy`. That prints an address like `https://battle-server.<you>.workers.dev`.
  2. Set `VITE_MP_SERVER=wss://battle-server.<you>.workers.dev` in Vercel's environment variables and redeploy.
  3. Until then, **Play online** says that online play isn't switched on yet.
- ~~**Walls aren't checked by the server.**~~ Done in step 2 (section 12).
- ~~**Movement is checked only for speed.**~~ Walls and the ground are checked since step 2 (section 12).
- **Other players always carry the Thompson** on your screen (the pistol's shots and damage are right; only their model shows the rifle).
- **Others' grenades** show only the blast, not the throw and flight.
- **No CPU bots online yet** (the server bots of 9.5).
- **JSON messages.** Binary messages with only what changed would cut the 31 KB/s to a fraction.
- **Ping shown when first joining** can read high for a few seconds if the page is still busy loading. It settles after the next pings.
- **No accounts or lobby.** Rooms are by code and link only. Everyone is "Player N" for now: there's no name setting yet (the server already accepts a name).
- Tested only in Chromium and in Node, not on phones or on Cloudflare itself (that needs the deploy).

## 12. Phase 10: multiplayer, step 2: walls and ground on the server

### 12.1 What was found

- **All of the map that stops you is in one place.** `world/solids.js` holds it as triangles in a 2 m grid: the houses, towers, hills, the border wall, tree trunks, bush stems, fences and glass. The game uses it for walking, shots, the camera and the bots.
- **Size:** 114,998 triangles in use, plus 8 ladders. (The grid also keeps 5,346 old triangles that it no longer uses: the ground levelled under the towers.)
- **The same on every graphics setting.** Hashed piece by piece, Low and High hold exactly the same triangles. Only the order the pieces load in changes.
- **The server can't build the map itself.** Building it means loading the game's models and textures, which needs a browser. So the server needs a copy of the result.
- **Scripted moves.** Some of the game's movement ignores walls on purpose:
  - **ladders:** climbers go up walls, over edges and through hatches;
  - **ledge climbs and vaults:** the body is carried over the top edge of what it climbs, and the feet briefly sit below that edge.
  A server rule that ignored this would yank players back mid-climb.

### 12.2 What changed

| File | Change |
|---|---|
| `src/net/mapdata.js` (new) | The map file's format and code. Triangles are kept to the centimetre as 16-bit numbers, with whether each is solid, a grille or glass, plus each ladder's path (foot, up the rungs, the way off at the top). The triangles are sorted so the same map always gives the same bytes, and `mapHash` gives the map's fingerprint. |
| `tools/export-map.cjs` (new) | Opens the game in a headless browser, waits for the whole map, and writes `server/map/collision.bin` (2.1 MB; 627 KB compressed) and `collision.json` (its fingerprint and counts). Run it after any change to the map, then deploy the server again. It needs Playwright, which is not a dependency of the game. |
| `src/world/solids.js` | Additions only, with the game's behaviour unchanged (the exported fingerprint is identical before and after): `addTriangles()` loads triangles from numbers (`add()` now shares its per-triangle code); `ray()` gains two modes for the server. `'body'` meets walls and grilles, not floors or glass (glass may have been broken in someone's game). `'wall'` meets only solid walls. |
| `server/src/map.js` (new) | Loads the file into the game's own `Solids` class, so the server's answers come from the same code. It provides how far a shot goes (`shotRange`), whether a line is clear, the floor under a point, and whether a point is near a ladder. |
| `server/src/room.js` | The new rules (12.3). Without a map, the rules are as before, so the old tests still describe that case. |
| `server/src/index.js`, `server/wrangler.toml` | The map file is bundled with the Worker as data and loaded once per server instance (about 50–80 ms). The welcome message carries the map's fingerprint. |
| `src/main.js` | When online and the whole map has loaded, the game packs its own map, compares fingerprints, and warns ("The server's map is out of date…") if they differ. |

### 12.3 The new rules

**Shots**
- A shot goes as far as the server's map says: the first wall or the ground, through grilles and glass, as in the game.
- A hit further than that, by more than 0.3 m, does nothing.
- The tracer others see ends there too.
- **Grazing:** where the shot only skims what stopped it (under about 3.4°), rounding to the centimetre can move that point by a metre. There the server doesn't hold the wall against the shooter.
- **Gun through a wall:** a shot whose muzzle is on the far side of a solid wall from the shooter's eyes (stood against a wall, or a cheat) hits nothing.

**Moves**
- **Through walls:** a move that crosses a wall or grille at the body's height (0.95 m; 0.6 m lying down) is put back. The one exception is a wall that a line 2 m above the feet also clears: that's a ledge or low wall the game can climb (up to 1.75 m).
- **Rising:** rising more than 4 m above the floor last stood on is put back to that floor. A jump rises 1.6 m, and catching a ledge out of a jump and climbing it carries the body up to about 3.8 m.
- **Time off the ground:** being off the ground for more than 4 s is put back to that floor. The longest fall, off a water tower, takes about 2 s.
- **Under the field:** falling below it is put back.
- **Ladders:** within 1.5 m of a ladder's path only the speed counts, and the ladder counts as the floor last stood on.

**Unchanged:** grenades still hurt by distance only, as offline (the game's own grenades don't stop at walls either).

### 12.4 Measurements

| What | Result |
|---|---|
| The server's map against the game's own collision (20,000 random shots, 20,000 floor heights, 20,000 short body moves, in the game in a browser) | **Floors:** 6 differ. **Shots:** 47 differ (0.2 %), almost all by a few centimetres, from rounding to the centimetre. A few rays that run almost along a surface differ by up to a metre: the grazing rule covers those. **Body moves:** 5 differ. |
| False alarms in real play: every position at 20 a second, replayed through the server's rules | **0 in 30,025 positions.** That covers: all 8 ladders up to the top and back down; letting go halfway; walking off a water tower roof (a 19 m fall); 25 vaults (windows and low walls) and 25 ledge climbs; 3 bots chasing you for 2 minutes across 8 places, upstairs included; and the 80 s device-test run. |
| Cheats on the real map | A shot through a house wall: refused. The same shot with the target on this side: hits. A walk through the wall: put back. |
| Server cost | Map load: 50–80 ms, once per server instance. Memory: about 45 MB (the Durable Object limit is 128 MB). A state message: 16 µs; a shot: 17 µs. 20 players sending 20 states and 10 shots a second each: about 10 ms of CPU a second (1 % of a core). |
| Worker size | 2.6 MB, 738 KB compressed (the free plan allows 3 MB compressed). |
| The game packing its map for the fingerprint | 69 ms in a desktop browser, once, when online and the map has loaded. |

### 12.5 Checks

- `npm test`: 62 pass (10 new):
  - packing (centimetres, the same bytes in any order, ladders, removed triangles);
  - `addTriangles` against `add` on 2,000 random rays in every mode;
  - the server's map on a small made-up map and on the real file (its fingerprint, and shots measured in the game);
  - the room's rules with a map: walls, low walls, a gun through a wall, rising, hanging in the air, a ladder, under the field;
  - a shot and a walk through a real house wall.
- The build is clean.
- The local Worker (wrangler dev) loads the map, and the two-player test passes:
  - B walked about 50 m to A with the game's own controls (steered along the bots' route), and was never put back;
  - A saw B exactly where B was, and shot B dead;
  - respawn and leave worked;
  - neither page reported an error or a map-fingerprint mismatch.
- A test script that moved B by setting its position directly (straight through bush stems) was put back at every step: the server refusing what the game itself wouldn't allow.
- Offline, nothing changed. The bot count setting, touch controls and every animation pass with no errors.

### 12.6 Known issues and what's next

- **Glass doesn't stop bodies on the server.** Each player breaks glass in their own game only. So the server lets bodies through windows, which the game vaults through anyway.
- **Going down through a floor isn't checked.** Only rising is. This is small: you can't get under the map, and the drop is at most one storey.
- **Grenades** still go through walls, as they do offline.
- **The map file must follow map changes.** After changing the map, run `tools/export-map.cjs` and deploy the server. If they differ, the game warns when it goes online.
- **Next steps:**
  - bots on the server (they can use this same map for their navigation grid);
  - smaller binary messages;
  - other players' weapon and grenade throws shown.
