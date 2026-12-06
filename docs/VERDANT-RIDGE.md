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

Everything solid is added to `Solids`, so the player, camera, bullets, grenades and bot navigation work on the new map. (One change was needed after all, see 2.2: floors below `y = 0`.)

## 2. Phase 2: the map (December 2026)

### 2.1 Implemented

- `src/world/ridge/` as planned in 1.7, about 440 × 480 m of play area (`PLAY` in `plan.js`) with mountains beyond as scenery.
- **Districts:** Greenfield Forest in the middle (unchanged, flat at `y = 0`); Pinewood Village south; Central Market east (2.5 m terrace, plaza, fountain, stalls); Ridge Military Base north-east (8 m plateau, fence with two gates); Quarry Point north-west (a 14 m stepped pit with two haul ramps); Riverside west (river, ford, road bridge, footbridge). The ridge between quarry and base is the highest ground (about 20 m).
- **Buildings (procedural, `buildings.js`):** 15 types, 48 placed. Interiors and stairs: the two-storey house (16 steps), the shop's outside stair to its roof, the market block (two flights and a roof hut), the hangar catwalk, the warehouse mezzanine, watchtower decks. Glass panes break (merged per district, a collision quad each). Furniture throughout. 148 loot spots are recorded as they are built.
- **Props (`props.js`):** cars, trucks, jeeps, street lights, picket and chain fences, containers, stalls, benches, playground, barriers, sandbags, radar, comm tower, excavator, dump trucks, conveyor, boats, docks, bridges, boulders (noise-displaced icosahedra), bins, hydrants and signposts.
- **Terrain (`terrain.js`):** one heightfield, 2 m cells in 48 m chunks, with a hole under the forest's own ground. It is painted by a mask: asphalt with lane and edge markings, dirt tracks, gravel, sandy banks, wet mud at the water and rock on slopes. There is also a scrolling river shader and a far mountain ring.
- **Footsteps:** concrete or asphalt, gravel, water and metal sounds (`fx/audio.js`).
- **Trees:** 520 trees and 420 bushes from the forest's own models, kept off roads, pads and water.

### 2.2 Fixes to existing systems

- `Solids.ground()` assumed a floor at 0 everywhere. It now takes `solids.base(x, z)`: 0 over the forest's own ground and far below elsewhere, so the quarry pit (-9 m) and the river bed (-1.8 m) are walkable. This was checked in the browser at the pit floor, a ramp, the river bed, the ford, the bridge deck (1.6 m), the base (8 m), the summit (19.7 m) and the forest (0 m).
- Shot rays (yours and the soldiers') and the crosshair only stop at the plane `y = 0` over the forest. Grenades bounce off the terrain mesh elsewhere, so a grenade can roll into the pit.
- The old guard-rail border was removed. The edge is an invisible wall round `PLAY`.

### 2.3 Measurements (headless Chromium, SwiftShader, so GPU figures are counts, not frame rates)

- Map build while loading: 1.3–1.5 s. Plan heightfield: 145 ms.
- Nav grid: 1132 × 1196 cells (0.5 m), 1.32M walkable. A full build takes 4.4 s of CPU, spread over frames (6 ms a frame in the menu, 2 ms in play). Bots run straight at their goals until it is ready. Memory is about 32 MB of typed arrays after the search-mark change (from about 40 MB).
- Render counts, desktop High, one frame, after the ridge trees were moved to the pine that has a far model:

  | View | Draw calls (with shadows) | Triangles (with shadows) | Main pass | Trees | Ridge buildings and props | Terrain |
  |---|---|---|---|---|---|---|
  | Village street | 125 | 2.47M | 1.61M | 0.87M | 87k | 39k |
  | Market plaza | 236 | 3.24M | 1.98M | 0.97M | 120k | 64k |
  | Military base | 137 | 1.47M | 1.05M | 0.31M | 54k | 52k |
  | Forest road (spawn) | 260 | 5.03M | 2.92M | 1.86M | 117k | 63k |

  The new map's own geometry is light: 50–120k triangles for buildings and props, and 40–64k for terrain in view. Trees are the main cost everywhere. In the forest that is mostly the forest's own pines, which were there before this work. Medium and Low use the lite tree models and shorter tree distances, and the PerformanceManager steps down from there. Frame rates can't be measured here (software rendering); `?perf` on a device shows them.
- A match with 12 players crashed the software renderer in this headless test. 8 players ran through start, loot, zone damage, victory and back to the menu. On phones the sizes are 6, 8 and 10.

### 2.4 Remaining

- Trees dominate the triangle count (see 2.3). Phase 5 adds impostors for the far ones.
- Test on real phones with `?perf`: 10-player matches on mid-range devices are untested.
- Nav memory: 16-bit heights and regions would save about 8 MB more on phones.
- Buildings are procedural (1.5). Hand-made GLBs can replace any type with the same footprint.

## 3. Phase 3: map navigation

- **Minimap** (top right, under the free-look button; 92–150 px by screen height). It turns with the camera, shows 85 m to the edge with north marked, your view cone, the district you're in, the marker (pinned to the rim when off the minimap) and the safe zone. Redrawn at 30 Hz from one pre-drawn picture. It sits under the touch buttons in the stacking order, so a custom button layout still gets its taps.
- **Compass strip** (top centre): 110° of view, ticks every 5°, numbers every 15°, the eight directions, and the marker's bearing.
- **Full map** (M, or a tap on the minimap): north-up, drag to pan, pinch or wheel or +/− to zoom (from the whole map to 8 px per metre), ◎ re-centres, and a tap drops or clears a marker. It shows district names, the Ridge Mast, a 50 m grid, a scale bar, the marker's distance and the zone (current circle, next circle dashed). Opening it frees the mouse without pausing. Esc or M closes it.
- **The picture** (`drawMapPicture`): drawn once from the plan, at 2 px per metre. It has height and slope shading lit from the north-west, river and banks, roads with edges, the plaza, bridges, every tree, the base fence, every building footprint in its roof colour, and the forest's road, houses and towers.
- **Axes:** north is −z and east is +x (`bearingOf`, unit-tested together with the districts' compass directions).

## 4. Phase 4: battle royale (offline)

- **Lobby:** the menu has ⚔ Battle royale with Players 8 / 12 / 16 (6 / 8 / 10 on phones, saved in settings).
- **Start:** everyone starts spread over the districts, at least 38 m apart where possible (`pickSpawns`). You start light: 100 spare rounds, 1 grenade, 1 bandage.
- **Loot** (`game/loot.js`): seeded, about 80% of the 148 spots filled, weighted by district (the base has more armour and grenades, the village more first aid). Seven kinds: Thompson ammo, pistol rounds, bandages, first aid kit (+60 HP), grenade, vest, helmet. Each is a small model made in code, slowly turning over a coloured glow (rarer is warmer). Each kind is one instanced mesh, so about 8 draw calls for all loot. Walking over an item takes it if it is of use (the same floor only, not the floor above).
- **Armour** (`Vitals`): a vest soaks 55% of bullet and blast damage until its 100 points are gone. A helmet halves head hits. Falls, the zone and online server damage pierce it. A blue bar under health shows it.
- **Safe zone** (`game/zone.js`): six phases (wait, then shrink), each circle random inside the last, middles kept off the river and the summit, 412 s in total. Damage outside is 1, 2, 4, 7, 10 then 15 HP/s. It is seeded, so a server can produce the same circles. It is shown as a translucent banded wall in the world (one draw call), on both maps, and as a timer line with an "OUTSIDE" alert.
- **Soldiers:** they don't respawn in a match. They roam from building to building inside the current or next circle, and come for you when they see or hear you (within 55 m) or are shot. They take zone damage too.
- **End:** a kill feed by toast, players left and kills at the top. The result screen shows Victory or your place, kills and time survived, with Play again or Menu. Leaving restores free play (1–3 soldiers that come for you).
- **Tests:** `zone.test.mjs`, `loot.test.mjs` (also armour), `match.test.mjs`.

### 4.1 Not yet (plan)

- **Online battle royale.** The Durable Object (`server/`) would own the seed, run `SafeZone` (pure, so the same file) and `rollLoot`, rule on pickups (first claim wins) and apply zone damage. Clients would only draw. The server also needs the map's collision for its hit checks (today it trusts wall distance from the shooter).

## 5. Phase 5: far trees and soldiers fighting each other

### 5.1 Impostor trees (`src/world/impostor.js`, `src/world/instlod.js`)

- Each tree kind (the three pines and the maple) is rendered once while loading into a strip of pictures: the tall pine full, thinned, sparse and dead; the maple green, gold and orange-red; pine-a and pine-b one each. The pictures are 256 × 512 on High desktop and 128 × 256 elsewhere, half-float linear colour with mip levels. Total GPU memory is about 3 MB on phones and about 13 MB on High.
- The bake uses the game's own lights. The sun shines from the side, so each picture is half in sun. The camera-side fill light shines from the picture's camera, as it does in play. Colour is stored times coverage and divided back out in the shader, so edges and small mip levels don't darken.
- Past the `impostor` distance (55 / 70 / 90 / 110 m by quality level) each tree is a quad. The quad stands at the tree's place, is scaled to the tree's own size, turns about its vertical axis to face the camera, is alpha-cut and fogged, and casts no shadow. Each tree uses the picture nearest its own leaf amount or tint. All trees of a kind are one draw call.
- Check (isolated trees at 150 m, no fog, mean colour where the two renders differ): impostor vs model within about 5% on red and green. Blue is about 8 points lower, from the sky light seen at other angles. In the overview the switch is hard to see past 110 m. The canopy shape changes a little at the switch (no cross-fade).

### 5.2 Soldiers fight each other (match only)

- `chooseTarget` (`game/match.js`, tested): whoever hit it in the last 3 s while they stand, else the nearest of the two closest it can see, else the nearest (it hunts within 55 m, roams beyond). Each soldier re-picks every 0.45–0.65 s, staggered: at most two sight rays per soldier per pick.
- A shot at a soldier uses the same odds as a shot at you (distance, moving, crouched, prone), and a wall or the ground stops it. Hits go through `damage(amount, from, by)`, so the victim turns on its attacker. The kill feed tells soldier-on-soldier kills apart, and only your kills count for you.
- In free play the soldiers still all come for you.
- Browser check (8-player match, two soldiers 22 m apart in the village, you at the base): they targeted each other, traded fire (100 → 69 and 100 → 46 HP), and one fell. The feed read "A soldier was taken out by another in Pinewood Village". `lastBy` named the killer, your kills stayed 0, and the survivor then turned to you. Soldiers parked 12 m apart in the quarry also killed each other. In one of two runs the village pair had no line of sight between them and stood without closing in. Hunting a target it can't see needs a better search (see 5.4).

### 5.3 Measurements (same views as 2.3, triangles, one frame)

| View | High, impostors off | High, impostors at 90 m | Low distances (18 / 135 m), off | Low, impostors at 55 m |
|---|---|---|---|---|
| Village: trees | 0.77M | 0.44M | 0.27M | 0.18M |
| Market: trees | 1.15M | 0.60M | 1.01M | 0.27M |
| Base: trees | 0.23M | 0.05M | 0.02M | 0.01M |
| Forest: trees | 1.55M | 1.29M | 0.98M | 0.36M |
| Forest: all, with shadows | 4.44M | 4.11M | 3.42M | 2.27M |

Draw calls are unchanged (one more per tree kind in view). On the Low distances the market and forest views lose 64–74% of their tree triangles. These are the pine-a and pine-b models, which have no lighter model. The Low columns use High's models with Low's distances, so they show only what the distances do.

### 5.4 Remaining

- A soldier that can't see its target only goes to where it last knew it to be. It should circle round cover or switch to someone it can see.
- No cross-fade at the impostor switch.
- Next: weapon kinds (AR, SMG, shotgun, sniper, pistol) with impact effects per surface.

## 6. Phase 6: countdown and drop-in (`src/game/drop.js`)

- **Countdown:** a match starts with everyone hanging 110 m over their start (soldiers ±6 m) for 5 s. A big number counts down, with the hint "steer with the move controls · Jump opens the canopy", then GO. The camera starts looking down at the map, and the gun is put away (Fire takes it out once you're down). The zone's clock starts at GO.
- **Drop:** free fall settles at 28 m/s while you steer at 14 m/s. The canopy opens by itself 40 m above whatever is below, or earlier with Jump. Under it you come down at 5.5 m/s and steer at 9 m/s. You land with no fall damage. From the default height you can reach about 100 m across, so where you land is a real choice. There's no shooting, throwing or healing in the air.
- **Soldiers** drop the same way and steer for open ground near their start (no roof or water; `openGroundNear`). They fight once they land.
- **Canopy:** made in code, a ribbed, striped dome with eight lines. It is one shared geometry and material, unfolds over half a second, and casts a shadow.
- **Code:** `Chute` is pure and tested (`tests/drop.test.mjs`: held still, opens by itself near the ground, lands at canopy speed, an early pull takes longer and goes further, reach). PlayerController reads `ctl.chute` for the fall speed and steering speed, blocks firing and throwing, takes Jump as the pull, and keeps the fall height at zero.
- **Browser check (8-player match):**
  - Hanging still through the count; GO at 5 s.
  - Holding forward carried you 55 m.
  - The canopy opened at 36 m over the ground and you landed at 5.5 m/s with 100 HP.
  - All 7 soldiers landed 1.7–2.2 m from their targets, at full health.
  - Zone clock 70 → 69.4 s at GO.
- **Tree detail from above:** trees near the player were kept at full detail for their shadows, judged across the ground only, so trees 110 m below kept their full models. Height above a tree's top now counts too (`instlod.js`). Settled, the view looking down from 110 m draws 2.0M triangles with every tree as an impostor (on the ground: 1.9–2.5M).
- **Headless test limit:** each character has 5 skinned meshes, each with its own skeleton, so with 8 characters in view each render pass uploads 40 bone textures (120 a frame with the shadow and AO passes). The drop puts every soldier in view at once. In the software renderer each upload leaves megabytes of temporary memory, which a forced collection reclaims (page process back to 0.6–0.9 GB). Without forced collection, long headless runs hit the container's memory limit. The old build does the same with soldiers on screen. On a GPU these are small uploads, but sharing one skeleton per character would cut them 5×; that's future work. Untested on real phones.
- **Not done:** there is no skydiving animation clip, so the body falls in the jump pose. No aircraft: everyone starts over their own spot.
