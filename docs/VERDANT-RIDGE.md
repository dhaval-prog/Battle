# Verdant Ridge transformation

This file covers the transformation of D Battle Ground into a battle royale on one map, **Verdant Ridge**, with six districts. It starts with the audit (Phase 0). Each phase then adds a record of what changed, what was measured and what is left.

The earlier mobile-first overhaul, with its phases 1 to 9 (performance, assets, input, camera, animation, graphics profiles, bots, device testing and multiplayer), is recorded in `docs/OVERHAUL.md`. This work builds on it and does not repeat it.

## 1. Phase 0: audit (December 2026)

### 1.1 What exists and works

| Area | Where | State |
|---|---|---|
| Engine | three.js 0.184 + Vite 8, plain ES modules, no React | Solid. Kept as is. |
| Renderer, loop, HUD wiring | `src/main.js` (about 2,000 lines) | Works. Too large: new systems go in their own modules and are wired in with a few lines. |
| Map | `src/world/*`: one photogrammetry-style forest (`forest.glb`, 96 m square, hills up to 8.7 m), a dirt road, two enterable wooden houses, a radio mast, watch towers and water towers, about 140 instanced pines, bushes, grass and forest-floor scatter. Everything else is a flat 400 m plane. | Detailed, but it is one district on a flat plane. An invisible wall and a guard rail ring the forest. |
| Collision | `src/world/solids.js`: every solid triangle sits in a 2 m grid. It handles ground height, walls (pushing the body out), the camera's room, and rays for shots and grenades. Glass panes break. | Good, general and fast. **Any mesh added to it becomes walkable or solid**, so new terrain and buildings plug straight in. |
| Player | `player/controller.js` (movement, stance, ladders, vaulting, prone), `player/character.js` (mixer, aim IK, DQ skinning), `player/locomotion.js` (hysteresis), `player/camera.js` (collision, shoulder, ADS) | Mature. Kept. |
| Weapons | Thompson SMG and plasma pistol with recoil, a red dot and a 4x scope, tracers, brass, muzzle flash, impacts. `gunfx.js` already supports shotgun pellets. | Works. There is **no assault rifle, sniper or shotgun model**. |
| Grenades | Long-press aiming, arc, X cancel, cook timer, bounce physics, layered explosion (flash, fireball, smoke, sparks, shockwave ripple, scorch) | Already matches Part 7. |
| Bots | `ai/enemy.js` + `ai/navgrid.js`: same controller as the player, an A* path over a 0.5 m walkable grid that is flood-filled over frames, cover and reload | Works. The grid is sized to the `Solids` box, so it grows with the map automatically. **1 to 3 bots only.** |
| Multiplayer | `server/` on Cloudflare Durable Objects: server-checked hits with lag compensation, rate limits, movement speed checks; `src/net/*` interpolation | Step 1 works locally. **Not deployed** (needs the owner's Cloudflare account). Walls are not checked on the server. |
| Mobile controls | `ui/touch.js`, `ui/layout.js`: joystick, look, run lock, 2-, 3- and 4-finger presets, drag, resize, opacity and hide, three saved layouts | Matches Part 10. Not touched. |
| Graphics profiles | High, Balanced and Performance; `perf/PerformanceManager.js` steps resolution and quality on measured frame time; `?perf` overlay; `?bench` device test | Matches Part 9.1. |
| Assets | GLB with KTX2 (Basis) textures, welded skinned meshes, tree LOD (`instlod.js`) | Good pipeline. |
| Audio | `fx/audio.js`: everything synthesised in code (guns, explosion, glass, footsteps on sand, needles, grass and wood), with an outdoor reverb, speed-of-sound delay and positional panning | Works. There are no water, metal or concrete steps and no ambience loop. |
| Tests | `npm test`: 52 Node tests (nav, camera, touch math, locomotion, perf, bench, online, server room) | All pass. |

### 1.2 Reusable as is

`Solids`, `PlayerController`, `Character`, `NavGrid` and `Enemy`, `Grenades` and `Trajectory`, `GunFx`, `Effects`, the PerformanceManager, the KTX2 loader, the foliage, grass and tree LOD code, the touch layout editor, the net protocol and the server. The forest becomes the **Greenfield Forest** district unchanged: it is the most detailed thing in the game.

### 1.3 Bottlenecks and limits relevant to the new map

1. **The map is flat outside the forest.** The ground plane is `y = 0`, and `Solids.ground()` falls back to 0 where it finds no triangle.
2. **The play area is fenced round the forest** by a guard rail and an invisible wall that follow `BORDER` in `layout.js`. Both must go so the districts are reachable.
3. **Fog ends at 125 m.** That is fine for a forest, but districts can't be recognised from a distance.
4. **Bot count (1 to 3) and match flow.** There is no lobby, countdown, zone, loot, armour or winner screen.
5. **The nav grid at 0.5 m over a 420 m map** is 700k cells, about 10 times the forest's. It is built over frames, so it costs time, not stalls. Measured in Phase 2.
6. **`main.js` size.** Wiring new systems in adds risk, so each new system is a module with a small interface.

### 1.4 Missing (against the brief)

- **Map:** terrain with elevation, five districts (village, military base, quarry, riverside, market), river and water, a bridge, buildings with interiors, vehicles and street props.
- **Navigation:** a minimap, a compass and a full map.
- **Battle royale:** a safe zone, loot and inventory, armour, a match lifecycle with countdown and winner screen, and more bots.
- **Combat:** assault rifle, sniper and shotgun **models** (the code paths partly exist), and impact effects that depend on the surface hit (metal, concrete, wood, water).
- **Environment:** doors that open, breakable crates, explosive barrels, and footsteps on water, metal and concrete.

### 1.5 Asset constraint (important)

This build environment can reach only the npm registry and raw GitHub files. Poly Haven, Kenney, Quaternius, Sketchfab and similar asset stores are blocked. The licensed asset packs the brief asks for can't be downloaded from here. The Verdant Ridge buildings, vehicles and props are therefore **built procedurally in code**: modular walls with real door and window openings, floors, stairs, roofs, trims, furniture and glass, with procedural PBR-style textures (colour plus normal maps from canvas). This is original work, has no licence issues, costs no download size and merges into few draw calls. The design is modular, so any building can later be swapped for a hand-made GLB with the same footprint (see 1.7).

### 1.6 Risks

| Risk | Mitigation |
|---|---|
| Phone GPU load from a 10× larger visible world | Buildings are merged per district and material (a handful of draw calls each), terrain is split into culled chunks, fog distance is set per profile, and the PerformanceManager keeps stepping quality. |
| Phone memory from procedural textures | Shared materials (one set for the whole map), 512 px canvases on Performance, mipmapped. |
| Nav grid build time | It is built over frames, as before. The time is measured, and the walkable grid is also used for loot spawns. |
| Breaking the existing forest gameplay | The forest, its houses, towers and the road stay where they are. The terrain is exactly `y = 0` around them. |
| Server spawn points | `SPAWNS` in `net/protocol.js` stay valid: they are inside the forest, which is unchanged. |

### 1.7 Architecture for the new map

```
src/world/ridge/
  plan.js        pure data + height function (no three.js; unit-tested in Node, usable by the server later)
                 districts, roads, river, pads, building placements, map border
  terrain.js     terrain chunks from plan.heightAt, splat-coloured ground shader, water surface
  texgen.js      procedural PBR textures (plaster, brick, planks, tiles, concrete, metal, asphalt)
  kit.js         geometry builder: boxes and walls with openings, merged per material
  buildings.js   house, two-storey house, shop, garage, warehouse, hangar, barracks, guard hut, tower...
  props.js       cars, street lights, fences, stalls, containers, excavator, boats, docks, rocks...
  index.js       buildRidge(scene, solids, opts): builds everything and adds the solids
```

Everything solid is added to `Solids`, so the player, camera, bullets, grenades and bot navigation work on the new map with no changes to those systems.
