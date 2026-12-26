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

## Credits

Every outside asset needs its source and licence listed in the README's credits section in the same commit that adds it.
