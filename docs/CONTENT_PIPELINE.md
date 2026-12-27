# Content pipeline

This is the one route for getting characters, animation clips, buildings and props into the game. Every model ends up as a `.glb` under `public/models/`. Before you commit one, check it with `tools/check-assets.mjs`.

## The check

```bash
node tools/check-assets.mjs            # table of every model, and any budget it breaks
node tools/check-assets.mjs --strict   # the same, but exits 1 if anything is over budget
node tools/check-assets.mjs public/models/new-thing.glb
```

The script reads only each file's header and the image headers inside it: no browser and no extra packages. For each model it reports:
- file size
- triangle count
- the largest texture's longest side
- its size in metres, as placed in the file
- its clips

It then checks the model against the budget for its kind (`KIND` in the script). The kind is worked out from where the file lives and its name:

| Kind | Texture (px) | Triangles | File (MB) | Height (m) |
|---|---|---|---|---|
| character | 2048 | 60 000 | 12 | – |
| characterLite (`-lite`) | 1024 | 40 000 | 5.5 | – |
| clips (clip packs) | none allowed | none allowed | 8 | – |
| lite / far stand-ins | 1024 | 40 000 | 6 | – |
| building | 2048 | 150 000 | 16 | 2–40 |
| map (room, forest) | 2048 | 400 000 | 24 | – |
| prop | 2048 | 80 000 | 10 | – |

It also flags:
- textures that aren't a power of two (they get no mipmaps on older phones)
- clip packs that carry meshes or textures
- clips with no length

A model whose bounds read over 1 km is in its source units (centimetres or millimetres) and is scaled when the game loads it. The script notes these and doesn't fail them. Check their size in the game instead.

Every model is within budget. The four that were over were brought in like this:
- `room.glb`: the play mat's print went from 1360 × 2240 to 1024 × 2048 (a power of two, within the 2048 limit), re-encoded as UASTC KTX2 with mipmaps. The geometry's meshopt compression is kept.
- `vera.glb` (70 000 → 58 944 triangles) and `vera-lite.glb` (70 000 → 38 438): `node tools/simplify-char.mjs <in> <out> Body=40000 Face=19000 unlock:Body,Face`, with per-mesh targets. The skin, UVs and textures are kept. `unlock:` lets the simplifier move UV-seam edges, which a body with many seams needs to get under about 41 000 triangles; the error stays at 0.2%.
- `forest-lite.glb` (60 690 → 38 502): `node tools/thin-leaves.mjs <in> <out> leaves 0.6` keeps 60% of the leaf cards, spread evenly. Flat cards can't be simplified edge by edge, so whole cards are dropped, the usual way to thin foliage for a lower detail level. The game doesn't load this file (the forest is built from the separate tree models), but it stays within budget anyway.

## Characters

1. Rig the model in Mixamo (or anywhere else that gives Mixamo bone names), then export it as `.glb` in metres.
2. Over about 60 k triangles, shrink it first: `node tools/simplify-skinned.mjs in.glb out.glb <triangles>`.
3. Pack it onto the soldier's rig: `node tools/pack-character.mjs raw/chars/<file>.glb <name>`. This writes `public/models/<name>.glb` (2048 px textures) and `<name>-lite.glb` (1024 px). It re-poses the model to the soldier's T-pose and scales its hips to the soldier's height. The soldier's clips then play on it.
4. Compress the textures: `node tools/ktx2.mjs public/models/<name>.glb public/models/<name>-lite.glb`.
5. Add its name to `isCharacter` in `tools/check-assets.mjs`, then run the check.
6. In the game, check it at the character creator (`src/ui/creator*`) and in a match. Watch the feet on the ground, the hands on the gun, and the head hidden in the over-the-sight view.

## Animation clips

1. Use Mixamo FBX "without skin" at 30 fps, in `raw/` (not in the repo).
2. Add an entry to the mode table in `tools/convert.mjs`: source file, clip name, and whether to strip root motion. Run `node tools/convert.mjs <mode>`, which writes `public/models/<pack>.glb`.
3. Run the check. A clip pack must carry no meshes and no textures.
4. Hook it up:
   - Register the name where its pack is loaded in `src/player/character.js`.
   - Pick it in `src/player/locomotion.js` (for movement) or the controller (for a one-shot).
   - If it moves the body, take its travel out (`rootMotion`) so the controller does the moving.
5. Check it in the game. The feet mustn't slide (foot locking), the hands must stay on the gun (the grip IK), and it must blend in and out (the fades in the controller).

## Buildings and props

1. Use Sketchfab or Blender `.glb` / glTF in `raw/`, under a licence that allows use and keeps the credit.
2. Pack it with the packer for its kind:
   - houses: `tools/pack-house.py`
   - towers: `tools/pack-towers.mjs`
   - roadside props: `tools/pack-props.mjs`
   - scanned pieces: `tools/pack-scans.mjs`
   - forest: `tools/pack-forest.mjs`
   - room: `tools/pack-room.mjs`

   They simplify the mesh, cap the textures at 1024–2048 px and weld vertices. `tools/meshopt-glb.mjs` and `tools/ktx2.mjs` compress further.
3. Run the check. A building must stand 2–40 m tall as placed. If it reads in centimetres, scale it in the packer, not in the game.
4. Place it on the map (`src/world/*`) and add collision. The server needs it too: rerun `node tools/export-map.cjs` to rewrite `server/map/collision.bin`.
5. Apply the art style. The town's house models take the full watercolour (`watercolourModel` in `src/world/wcBuilding.js`; add the model's name to `ART.houses` in `src/world/artStyle.js`). Props, cover and anything else placed on the map take the lighter pass, `paperWash(root, ART.wash.props)`, which keeps their own colours under the shared pigment wash and paper grain. Run it after `toonify` and the outline.

## Kit buildings (made in code)

Buildings you play in are made from a kit of parts in code (`src/world/kit/`), not modelled. Every town building with rooms is made this way: BLDG 1–4, the middle-left wing, the garage and the corner block. For more than one storey, give `levels` (each floor's height) and `storeys` (one layout per storey: walls, rooms, rest, props, lamps, stairStrip). The stairs (`stairs: 'e'` or `'w'` on the `BUILDINGS` entry) climb one flight per storey, alternating between the column against the wall and the one beside it, so keep both columns clear on upper storeys. Each window gets a fake room behind it for far views, four panes of breakable glass, and the building gets light probes; all of it comes from the layout, with nothing more to give. How to make one:

1. **Write its layout** in `src/world/kit/layouts.js`. A layout gives:
   - the size, storey heights and wall thickness;
   - the outside doors;
   - the partitions, with their doorways and hatches;
   - the rooms, each with a floor finish and a lower-wall finish (`panel` wainscot or `tile`);
   - the props, with kind, place, size, height, cover and solid;
   - the lamps and the outside trims (plinth, band, cornice, pilasters, awning).

   Work on a 5 cm grid. Name the building in `KIT_LAYOUTS` and set `kit: true` on its `BUILDINGS` entry in `src/world/town.js`.
2. **Check the measurements.** Run `npm test`. `tests/kitBuildings.test.mjs` runs `checkLayout`, which tests the layout against `METRICS` (`src/world/kit/metrics.js`):
   - doorways 1.2–1.8 m wide and at least 2.2 m high;
   - corridors at least 2.5 m wide;
   - low cover 0.9–1.15 m and high cover 1.5–2.1 m;
   - storeys 2.8–4.6 m;
   - 1 m kept clear in front of every doorway and along the stairs.

   Also put the building's `BUILDINGS` entry (size, doors, parapet gaps) in the test's `TOWN` table. The same test builds the building, checks that its ground-floor loot spot is clear of solid props, and checks that it stays within `BUDGET.building` (see `docs/PERF_BUDGET.md`), that its collision stays inside its walls, that its doorways are open, and that its light is baked.
3. **Collision.** The outside walls, floors, roof and stairs still collide from `town.js`. They are hidden there and the kit draws them. Partitions and solid props add hidden boxes too. Rerun `node tools/export-map.cjs` so the server has them.
4. **What the kit draws** (`src/world/kit/assemble.js`):
   - walls with real window and door reveals;
   - chamfered trims (plinth, band, two-step cornice, coping, pilasters, sills and lintels);
   - metal window frames set back, with a cross of mullions;
   - door casings and open leaves, and an awning;
   - inside, each room's floor and wall finishes, skirting, a dado rail, a crown cornice, the ceiling with its hatch hole, lamps and props;
   - decals: rain streaks, cracks, damp, soot, posters, a menu board, stains and scuffs.

   All the trims and props use one trim sheet (`STRIPS`: 16 strips in one texture), so they cost one draw call for each part.
5. **Light** (`src/world/kit/bake.js`). At load, each vertex inside gets ambient occlusion and light from the sky through the windows and doors, plus the lamps. Partitions and tall props block that light. There are no lightmap textures.
6. **Drawing by distance** (`src/world/kit/building.js`). The shell is always drawn. The detail part shows within 55 m. The inside shows only within 26 m or when the camera is inside. The kit is added after the toon and wash passes and brings its own watercolour materials (`src/world/kit/materials.js`).

## The street and the containers (made in code)

The street (`src/world/street/`) and the shipping containers (`src/world/street/containers.js`) are built in code too, like the kit buildings, and need no files. To change them:

1. **Where things go** comes from the buildings' boxes and the containers (`streetLayout` in `layout.js`). Move a building or a container in `src/world/town.js` and the pavements, kerbs, roads, poles, signs and grime follow. Anything new on the pad that the street should keep clear of goes in its `obstacles` (the road barriers are passed in from `src/main.js`).
2. **Sizes and amounts** are the constants at the top of each file: `STREET`, `SURFACE`, `CONTACT`, `PROPS`, `STREET_LIGHT`, `BREAK`, `CONTAINER_KIT`. Placement is seeded, so the same build always gives the same street.
3. **Names on signs and containers** are made up: `SHOPS` in `props.js` and `LOGOS` in `containers.js`. Keep them original: no real shops, brands or shipping lines.
4. **Collision.** The raised pavements, the poles, the crate stacks over half a metre, the containers (closed: one box; open: walls, roof, floor, pallet) are solid. They are the same on every graphics setting. After a change to any of them, rerun `node tools/export-map.cjs` and deploy the server again.
5. **Cost.** Each part is one mesh, so the street is about ten draw calls and the containers three, however many there are. `node --test tests/street.test.mjs` checks the layout, the yard and the breakables.

## The structures (made in code)

The bridge, the deck and its flights, the wing's roof terrace, the water tower and the courtyard walls are built in code (`src/world/structures/`), with no model files. To change them:

1. **Where they stand** comes from `town.js` (`BRIDGE`, `DECK`, `TANK`, `COURTYARD`, the wing's `BUILDINGS` entry). Move one there and the structure, its collision and the street's keep-clear zone follow (`town.structures.obstacles`).
2. **Shape and layout** are the constants at the top of each file: `BRIDGE_KIT`; `DECK_KIT` and `DECK_LAYOUT`; `WING_ROOF`; `TOWER_KIT` and `TOWER_LAYOUT`; `WALL_KIT` and `COURTYARD_LAYOUT`. Furniture (tables, chairs, benches, sandbags, planters, crates, drums) comes from `furniture.js`. Each piece returns its footprint so you can add a solid box for it.
3. **Look.** Use `structMaterials()` (`mats.js`): `plain` takes vertex colours; `textured` adds the wall atlas (`atlasUv(ATLAS.brick)` and so on); `glow` is for lamps. Mark seen meshes `userData.ghost` and `userData.kit`, and return them in the outline list.
4. **Collision.** Add it to the structure's own hidden mesh (`M.hidden`). Set `userData.see` for grilles that shots pass through and `userData.metal` for metal hits. Walls must stay as `panels` (`{seen, solid, x, y, z, len, h, thick, yaw, file}`) to break. After any change, rerun `node tools/export-map.cjs` and deploy the server again.

## Credits

Every outside asset needs its source and licence listed in the README's credits section in the same commit that adds it.
