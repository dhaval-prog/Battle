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

## Measured so far (no real phone yet)

These figures are from a headless Chromium with software rendering, in a phone-sized landscape view (800 × 360) on Balanced, in a battle royale with 19 CPU soldiers alive. Rendering was in software, so the frame times show how heavy the frame is, not what a phone's GPU would do. The 4× CPU slowdown roughly stands in for a mid-range phone's CPU.

| | Normal speed | 4× CPU slowdown |
|---|---|---|
| Game logic per tick (no drawing) | 6.9 ms (14.3 ms before the fix below) | 47 ms |
| Whole frame, median (software rendering) | 15.5 ms | 98 ms |
| Draw calls | 230 ✓ | 234 ✓ |
| Triangles | 680k ✓ | 692k ✓ |
| JavaScript memory | 273 MB ✓ | 273 MB ✓ |
| Shader programs / textures / geometries | 296 / 351 / 537 | |
| Playable after | 9.5 s (local dev server) ✓ | |

**Found and fixed:** keeping each palm from sinking into its gun cast a ray against every triangle of the gun, for both hands of every soldier, every frame. That was 27% of all CPU time in a full match. Far soldiers no longer do it, because the correction there is under a centimetre. Near ones recompute it every third frame and keep the result in between. The hero's reload still recomputes it every frame, because the hand travels along the gun then (`PUSH_EVERY` in `src/player/character.js`).

**Still over:** the game's logic. With 20 players it is over 5 ms even at normal speed, so on a mid-range phone it will take a large share of the frame. From the profile, the biggest costs left are:
- collision against walls (`solids.js`: `pushWalls`, `rayTri`, `_near`), for every soldier's movement and for the bots' paths;
- `crossTick` in `main.js`;
- three.js matrix updates for the soldiers' skeletons.

The next steps, in order:
1. Measure on a real phone with the device test, so the next changes rest on real numbers.
2. Give far soldiers a cheaper collision step (one ray rather than the full wall push), like the cheaper animation they already get.
3. Spread the bots' thinking over frames (a few soldiers per frame), the way their animation is already spread out.

These two numbers are not what a phone would do:
- The figures in the logic row come from running many ticks in a row, which gives the browser's layout work more turns than it gets in play, so they lean high.
- The 4× slowdown is applied on top of this container's CPU, which is slower than a desktop. So the 47 ms is a pessimistic guess for a mid-range phone, not a measurement of one.

## How to measure

- **On a phone:** open the game with `?bench` (see `docs/DEVICE-TESTING.md`). The report ends with the budget line.
- **In a desktop browser:** in Chrome DevTools, open the Performance panel and set CPU to "4× slowdown". Then run `?bench`, or play a battle royale with the frame readout on (Settings, Stats).
- **Headless:** with Playwright, set CDP `Emulation.setCPUThrottlingRate` to 4. Time `__game.step(1/60, 61)` against `__game.step(1/60, 1)`; `step` draws only on its last tick, so the difference over 60 is the game logic per tick. Read `renderer.info` right after a `renderer.info.reset()` and one `step`, since it is otherwise only reset by the page's own frame loop.

Testing on a real low-end Android phone needs the device itself. It can't be done from the build machine.
