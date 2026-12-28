# Performance budget

The aim is a steady frame rate on a mid-range phone. Smoothness matters more than graphics: when a phone can't keep up, the game lowers the resolution and then the quality (`src/perf/PerformanceManager.js`) before it lets the frame rate drop.

## The budget

For a mid-range Android phone (for example a Galaxy A5x or a Pixel 6a) on the profile it picks by itself (**Balanced**), in the heaviest match: a battle royale with 20 players.

| What | Budget | Why |
|---|---|---|
| Frame rate | 60 fps (16.7 ms a frame), average within 5% | The target. |
| 1% low | 30 fps or better | The slowest frames are what players feel. |
| Slow frames | under 5% of frames over 33 ms | No steady judder. |
| Stalls | at most 2 frames over 100 ms in the device test | A stall is seen every time. |
| Draw calls | 250 in the busiest frame | Phone GPUs and drivers are slow per call. |
| Triangles | 750k in the busiest frame | |
| JavaScript memory | 300 MB | Browsers on 3–4 GB phones close heavy tabs. |
| Time to playable | 12 s on Wi-Fi | |
| Game logic | 5 ms a frame on the phone (not drawing) | Leaves about 11 ms for drawing. |

These numbers are in the code, in `src/perf/budget.js` (`PERF_BUDGET`). The device test (`?bench`, `docs/DEVICE-TESTING.md`) checks its report against them and ends with a line such as `Budget: all 8 within` or `Budget: over on 1% low fps 22 (≥ 30)`.

### Each kit building

Kit buildings have their own budget, `BUDGET.building` in `src/world/kit/metrics.js`. `tests/kitBuildings.test.mjs` checks it.

| What | Near (inside drawn) | Far (shell only) |
|---|---|---|
| Triangles | 60k | 14k |
| Draw calls | 24 | 6 |

Measured near: the corner block (two storeys) about 30k triangles and 11 draw calls, BLDG 2 about 28k and 13, BLDG 4 about 24k and 12, BLDG 1 about 21k and 12, BLDG 3 about 20k and 12, the garage about 17k and 13, the middle-left wing about 14k and 13. Add one draw call each for the window glass (always drawn). Far, each is about 2–3k triangles and 5 draw calls: the shell's three, the fake rooms behind the windows (one, drawn only while the real rooms aren't) and the glass. It is built and baked at load in about 0.4 s on a desktop, light probes included. The probes cost a grid lookup per lit object a frame and copies of the soldiers' materials (one set each, so each has its own light).

## Measured so far (no real phone yet)

These figures are from a headless Chromium with software rendering, in a phone-sized landscape view (800 × 360) on Balanced, in a battle royale with 19 CPU soldiers alive. Rendering was in software, so the frame times show how heavy the frame is, not what a phone's GPU would do. The 4× CPU slowdown roughly stands in for a mid-range phone's CPU.

| | Normal speed | 4× CPU slowdown |
|---|---|---|
| Game logic per tick (no drawing) | 3.4 ms ✓ (6.9 ms, then 14.3 ms, before the fixes below) | 18 ms (47 ms before) |
| Whole frame, median (software rendering) | 15.5 ms | 98 ms |
| Draw calls | 230 ✓ | 234 ✓ |
| Triangles | 680k ✓ | 692k ✓ |
| JavaScript memory | 273 MB ✓ | 273 MB ✓ |
| Shader programs / textures / geometries | 296 / 351 / 537 | |
| Playable after | 9.5 s (local dev server) ✓ | |

**Found and fixed:** keeping each palm from sinking into its gun cast a ray against every triangle of the gun, for both hands of every soldier, every frame. That was 27% of all CPU time in a full match. Far soldiers no longer do it, because the correction there is under a centimetre. Near ones recompute it every third frame and keep the result in between. The hero's reload still recomputes it every frame, because the hand travels along the gun then (`PUSH_EVERY` in `src/player/character.js`).

**Logic back under budget** (3.4 ms against the 5 ms budget, same scene, 19 soldiers kept alive throughout; the last commit before these changes measured 3.9–8.4 ms on the same script, depending on how many soldiers were in view):
- **Far soldiers' collision.** Beyond the near range a soldier is pushed out of walls with one sphere in one pass (`BODY_FAR` in `src/world/solids.js`), rather than three heights in up to three passes. Every push now gathers the nearby wall faces once, instead of walking the grid again for each sphere of each pass (`pushWalls`).
- **The bots' thinking is spread over frames.** Each squad plans on its own staggered clock (`planSquads` in `src/main.js`), so a few squads plan each frame instead of all of them together. In a battle royale the foe list (a sort) is built only for the squad that is planning; before, it was built for all 19 every frame.
- **The walking grid is built off the main thread** (`src/ai/navWorker.js`), from the live collision triangles: 0.5 s in all. Before, it cost up to 2 ms of every frame until done, which took a minute or more on a slow device. It makes the same grid as the main-thread build, and falls back to that build if the worker fails.
- Soldiers out of view and beyond shadow range animate every 8th frame (`DETAIL.hidden`), and go back to full rate on the next frame once in view. Only soldiers within 25 m of the camera throw out shell casings. Impact bits look up the floor only after they move. Bullet holes are rewritten only when the list changes. The crosshair's size is written only when it changes, and the window size is read on resize.
- With every soldier treated as in view (the worst case), logic is 3.5 ms (18–23 ms at 4×).

What's left is three.js work on the soldiers' skeletons (`updateMatrixWorld`, world rotations for aiming and foot placement), about a third of the logic.

**The street and code-built containers** (`src/world/street/`) add about 12 draw calls to the town: the street's kerbs, pavements, decals, debris, contact shadows, props, sign faces, shutters, puddles and light pools, plus three meshes for all the containers. That replaced one or more draw calls per scanned container model. The geometry is about 175k vertices for the containers, 37k for the props and under 10k for the kerbs and shutters. Building it all, outdoor probes included, takes about 0.4–0.5 s while the map loads (on Very Low the outdoor probes are skipped). Measured in the same headless setup; not yet on a phone.

The next step is a real phone: open the game with `?bench` on a low-end Android (see `docs/DEVICE-TESTING.md`), so these estimates are replaced by numbers from the device.

These two numbers are not what a phone would do:
- The figures in the logic row come from running many ticks in a row, which gives the browser's layout work more turns than it gets in play, so they lean high.
- The 4× slowdown is applied on top of this container's CPU, which is slower than a desktop. So the 4× figures are a pessimistic guess for a mid-range phone, not a measurement of one.

Occlusion culling, screen-size culling and static batching (`src/world/occlusion.js`) are what bring the town and the room within the draw-call budget. Before-and-after counts for every view, and what could come next, are in `docs/OCCLUSION.md`.

## How to measure

- **On a phone:** open the game with `?bench` (see `docs/DEVICE-TESTING.md`). The report ends with the budget line.
- **In a desktop browser:** in Chrome DevTools, open the Performance panel and set CPU to "4× slowdown". Then run `?bench`, or play a battle royale with the frame readout on (Settings, Stats).
- **Headless:** with Playwright, set CDP `Emulation.setCPUThrottlingRate` to 4. Time `__game.step(1/60, 60, false)` and divide by 60: with `false` it runs the game's ticks without drawing, which gives the game logic per tick. Read `renderer.info` right after a `renderer.info.reset()` and one `step`, since it is otherwise only reset by the page's own frame loop.

Testing on a real low-end Android phone needs the device itself. It can't be done from the build machine.
