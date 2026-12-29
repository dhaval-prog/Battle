# Adaptive graphics profiles: audit and design

What the game drew before the profiles, what it costs, the design, and (section 5) what was built and measured.

## 1. What exists today

The game is plain Three.js (r17x) with no React. There is one `WebGLRenderer`, one scene and one camera, all in `src/main.js`.

### Graphics levels

There are already four levels (`settings.graphics`), chosen in Settings › Graphics:

| Level (UI name) | Key | What it sets at load |
|---|---|---|
| High | `high` | Full models and textures; post-processing composer (MSAA 4x render target, SSAO, god rays, heat haze, bloom, explosion ripple, sprint edge blur); shadow map 4096 on desktop, 1024 on phones; pixel ratio up to 2 (1.5 on phones) |
| Balanced | `medium` | Full models and textures; no composer, hardware MSAA; shadows 2048 on desktop, 1024 on phones; pixel ratio starts at 1.5 (1.25 on phones) |
| Performance | `low` | `-lite` models; no MSAA on phones (FXAA pass instead); shadows 1024; pixel ratio 1 |
| Very Low | `verylow` | Low plus: no shadow pass, Lambert shading on scenery, textures capped at 512, pixel ratio 0.85, light soldier LODs without outlines, bots animated every 2nd/3rd frame from 6/14 m, fewer small effects, no paper wash, no light shafts |

Every level is read once at load into constants (`GFX`, `HIGH`, `MEDIUM`, `FULL`, `VLOW`), and about 45 places in `main.js` plus 16 other modules (`scenery`, `impostor`, `occlusion`, `roomForest`, `forestLife`, `bushes`, `ambient`, `ao`, `godRays`, `sunLit`, `forestSun`, `enemy`, `remote`, `character`...) take it as a build-time `quality` or `lite` option. **Changing the level reloads the page.**

### Already adaptive at runtime

- `src/perf/PerformanceManager.js` measures frame times while playing (1 s windows, two slow seconds step down, eight good seconds and 30 s since the last drop step up, follows 60, 90 or 120 Hz screens). It steps the pixel ratio by 0.125, then a quality level (shadow map 512 → 1024 → profile's → bloom and god rays → SSAO), then the pixel ratio again.
- Settings › Resolution (auto or fixed) and Settings › Ambient occlusion apply live.
- `src/memory.js`: textures are freed from page memory after upload and capped at 1024 px on phones (512 on Very Low); a lost WebGL context restarts the game and drops one level next time.
- Crash fallback: a load that never finished, or a match the phone killed, starts one level lower next time.
- `weakPhone()` (`src/settings.js`) puts 2x-screen iPhones and Android phones reporting 4 GB or less on Very Low the first time.
- `src/perf/bench.js`: a scripted benchmark run.

### Systems by area

| Area | What there is | Controllable live today? |
|---|---|---|
| Renderer | ACES tone mapping, sRGB output, `PCFShadowMap`, MSAA via context (Balanced) or render target (High), FXAA on Low | Pixel ratio yes; antialias no (context flag) |
| Lighting | 9 lights: sun (directional, shadow), hemisphere/ambient, muzzle-flash point lights (shared pool), explosion lights, interior lights, flashlights; a baked AO term (`fx/bakedAO.js`); a PMREM room environment | Sun shadow size yes; the rest no |
| Shadows | One sun shadow map following the player (`world/field.js`), 53 `castShadow` sites | Map size yes; on/off no (shader variants); extent no |
| Environment | Room, town, sofa interior, forest (instanced trees, bushes, ferns), impostors with a GPU horizon cull (`world/impostor.js`, `Culler`), occlusion batching, water, weather and wildlife (`forestLife.js`) | LOD distance no; density no |
| Characters | Full and `-lite` glTF bodies (KTX2), soldier LODs (`player/soldierlod.js`, `DETAIL`, `LIGHT`), toon outlines, animation rate by distance | `DETAIL` is a plain object, so it could be changed live |
| Effects | Particles, smoke, explosions, muzzle flashes, footprints, scorch, dust | Mostly fixed per load |
| Post | SSAO, god rays, heat haze, bloom, ripple, speed blur (High only) | Bloom, god rays and AO toggle live; the composer only exists on High |

## 2. Measured cost

Headless Chromium with the SwiftShader software renderer, 640 x 360, the same three views on each level (the room start, the forest by the cabin, the forest's west side). Draw calls and triangles include the shadow pass.

| Level | Draw calls (3 views) | Triangles (3 views) | Textures | Geometries | Shader programs | JS heap | Load to playable |
|---|---|---|---|---|---|---|---|
| High | 981 / 892 / 1423 | 1.50 M / 1.42 M / 2.16 M | 192 | 1616 | 333 | 321 MB | 28.7 s |
| Balanced | 957 / 878 / 1409 | 1.50 M / 1.42 M / 2.15 M | 171 | 1617 | 297 | 339 MB | 21.8 s |
| Performance | 914 / 837 / 1367 | 1.44 M / 1.36 M / 1.70 M | 169 | 1604 | 274 | 304 MB | 19.7 s |
| Very Low | 445 / 163 / 318 | 0.66 M / 0.52 M / 0.85 M | 166 | 980 | 247 | 264 MB | 15.4 s |

What this shows:

1. **High, Balanced and Performance draw almost the same scene.** They differ in resolution, post-processing and texture size, not in how much geometry is drawn. Draw calls and triangles only fall on Very Low, by 55–88%.
2. **The shadow pass is the biggest single geometry cost.** Very Low's main difference is no shadow pass, and it roughly halves both numbers. Every caster is drawn twice, including scenery far from the player that casts into a shadow area only 15–26 m wide.
3. **2 million triangles in a forest view is heavy for a phone.** The forest's west side is the worst view on every level.
4. Shader programs (247–333) are many. Each is a compile stall the first time it is seen, which matters on iOS.
5. Frame times from SwiftShader are CPU rasterisation and say nothing about a phone's GPU, so none are given. CPU vs GPU time, real FPS and thermal behaviour need real iOS and Android devices (see section 4).

## 3. Design

### Principles

- **Build on what's there.** There is one renderer and one `PerformanceManager`, and the existing systems take their settings from one table instead of from `GFX`/`HIGH`/`VLOW` constants. No second renderer and no duplicate systems.
- **Live where possible, at next launch where not.** Anything that is a number or a toggle applies live: pixel ratio, shadow map size, shadow extent, shadow casters, shadow update rate, post passes, LOD distances, vegetation density, particle density, animation update distances, impostor distance. Two things depend on which files were downloaded and compiled: the model and texture set (full or lite) and the WebGL context's antialias flag. A change to those applies at the next launch, and the menu says so. The game is never reloaded in the middle of a match.
- **Readability first.** Characters, weapons, projectiles and pickups keep their outlines and silhouettes on every profile. The player's own shadow and nearby characters' shadows stay on in Performance, using a small shadow area instead of none.

### Modules (`src/gfx/`)

| Module | Job |
|---|---|
| `profiles.js` | The table below: every setting's value for each profile. Pure data, unit-tested. |
| `GraphicsProfileManager` | Holds the chosen profile (Auto, Ultra, Balanced, Performance) and the live adjustment level. Applies a settings object to the registered systems, and saves the choice. |
| `GraphicsDeviceDetector` | WebGL 2, max texture size, compressed formats (ASTC, ETC2, BC), `deviceMemory`, `hardwareConcurrency`, screen pixels, the GPU string (a hint only), and a 2 s warm-up measurement on the home screen. Gives a score and a recommended profile. |
| `GraphicsPerformanceMonitor` | The existing `PerformanceManager`, extended: it times CPU work per frame and, where `EXT_disjoint_timer_query_webgl2` exists (Android Chrome, desktop; not iOS Safari), GPU time, so a slow frame is classed as CPU-bound or GPU-bound. |
| `GraphicsQualityController` | Turns monitor verdicts into steps. GPU-bound: pixel ratio, then shadows, then post, then vegetation distance. CPU-bound: animation update distances, bot LOD distances, particle density, shadow update rate. Keeps the existing hysteresis and cooldowns, and adds a cap on changes per minute. |
| `GraphicsResourceManager` | Disposes of render targets, shadow maps and composer passes when a profile turns them off, and builds them on demand when one turns them on. Shared textures and geometries are never disposed. |

Systems register an `apply(settings)` hook with the manager (`scenery`, `impostor`, `roomForest`, `forestLife`, `field` shadows, particles, `soldierlod`, composer), replacing the build-time `quality` argument where the setting can change live.

### Proposed settings table (to be tuned on devices)

| Setting | Ultra | Balanced | Performance |
|---|---|---|---|
| Max pixel ratio (phone / desktop) | 1.5 / 2 | 1.25 / 1.5 | 1.0 / 1.0 (adaptive down to 0.7) |
| Antialiasing | MSAA 4x (render target) | Hardware MSAA | FXAA |
| Shadow map | 2048 phone / 4096 desktop | 1024 | 1024 over a smaller area |
| Shadow extent around the player | 26 m | 18 m | 10 m |
| Shadow casters | All within extent | Characters, buildings, big props, nearby trees | Characters and weapons only |
| Shadow update | Every frame | Every frame for characters, static casters every 2nd frame | Every 2nd frame |
| Models and textures | Full, up to 2048 px (1024 on phones) | Full, 1024 px | Lite, 512 px |
| Texture filtering | Anisotropic 8x | 4x | 2x |
| Tree and bush detail distance (impostor switch) | 1.0x | 0.8x | 0.55x |
| Vegetation density (ferns, grass, small bushes) | 100% | 75% | 45% |
| Small props and decals | 100% | 80% | 50% |
| Particles (smoke, dust, sparks, casings) | 100% | 70% | 40% |
| Explosions | Full: debris, light, ripple, haze | Debris and light | Simplified debris, no light |
| Lighting | Sun, environment map, flash and explosion lights | Same, fewer flash lights | Sun and ambient only, Lambert on scenery |
| Post | SSAO, bloom, god rays, haze, ripple | Bloom only (phone: none) | None |
| Water | Animated with reflections | Animated, no reflections | Flat animated |
| Bot animation every frame within | 20 m | 12 m | 6 m |
| Frame rate target | Screen rate | 60 | 30, steady |

Today's High maps to Ultra and Balanced stays Balanced. Performance takes over Very Low's savings: no scenery shadows, lite assets, light LODs. It keeps character shadows and outlines, so the separate Very Low level goes away and Performance becomes the floor.

### Auto and adaptive adjustment

- **Auto** picks the profile from the detector's score the first time, then lets the controller move within it and step to a lower profile after a sustained shortfall (30 s or more below target). It steps back up only after 2 minutes of headroom, at most once per match, and never during a fight (no shots fired or taken for 10 s).
- **Adjust automatically** is a separate switch. When it's off, the chosen profile stays fixed, and only the existing resolution slider adapts if Resolution is set to Auto.
- The crash and context-loss fallbacks stay as they are.

### Settings UI

Settings › Graphics becomes: Auto, Ultra, Balanced, Performance, with a one-line description each; an **Adjust automatically** switch; and a status line showing the active profile, the recommended one, the current FPS, and "applies at next launch" when a choice changes the model or texture set.

## 4. Testing plan

- Unit tests: the profile table (every setting defined for every profile, values in range), the detector's scoring, the controller's hysteresis and cooldowns, and a manual choice never being overridden.
- Headless (here): switch profiles in a match and check that position, camera, health, ammo, weapon and online connection are unchanged and nothing reloads. Record draw calls, triangles, textures, geometries and programs on each profile at fixed views, and over 3 matches in a row for leaks.
- **Real devices (needs you):** an in-game readout (Settings › Show stats, extended) logs average and 1% low FPS, CPU ms, GPU ms where available, draw calls and heap. Run it on an iPhone and an Android phone for each profile.

## 5. What was built, and results

| Part | Where |
|---|---|
| Profile table, Auto scoring, migration from the old levels, stepping down and up | `src/gfx/profiles.js` (tests: `tests/gfxProfiles.test.mjs`) |
| Live switching: resolution, shadow map, shadow area, shadow casters, screen effects, tree detail distance, particles, character animation distances | `applyProfile` in `src/main.js`; `field.around` (`src/world/field.js`), `Culler.lodK` (`src/world/cull.js`), `Particles.density` (`src/fx/particles.js`), `DETAIL` (`src/player/soldierlod.js`) |
| GPU time where the browser allows it | `src/gfx/gpuTimer.js` |
| Processor-bound steps, Adjust automatically off, Auto's 30 s / 2 min profile steps | `src/perf/PerformanceManager.js` |
| Settings: Auto / Ultra / Balanced / Performance, Adjust automatically, status line (in use, fps, 1% low, next-launch note) | `index.html`, `src/ui/settingsMenu.js` |
| Readout (`?perf`): adds 1% low fps, CPU ms, GPU ms, which one holds it up, the processor step | `perfOverlay` |

Switching mid-match in the forest (headless, SwiftShader, 640 x 360), with no reload, the player where they were, and no errors:

| Profile | Draw calls | Triangles | Shadow casters |
|---|---|---|---|
| Ultra | 952 | 2.29 M | 1931 |
| Balanced | 934 | 2.56 M | 1931 |
| Performance | 223 | 1.31 M | 19 |

Switching Performance → Ultra brings every caster back. Textures and geometries stay level across switches (111–125 and 776–804).

Differences from the plan above:
- The 2 s warm-up measurement on the home screen was left out: the PerformanceManager already corrects a wrong first guess within seconds of play, and Auto then moves the profile.
- Texture filtering (anisotropy) is not switched live: it needs the picture uploaded again, and the page's own copy is freed after upload to save memory (`src/memory.js`).
- The least-memory tier (old Very Low) keeps its no-shadow, no-effects setup until the next launch, even after switching to a fuller profile, so a phone with little memory is never pushed into building the screen effects mid-match.
- Water and explosion detail are not separate profile settings yet.

Not done here: real devices. FPS, 1% lows, heat over a long match and CPU/GPU time need an iPhone and an Android phone: open the game with `?perf` and play a match on each profile.
