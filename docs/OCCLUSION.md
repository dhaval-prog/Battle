# Occlusion culling and static batching

The aim: the town, the room and the forest drawn within the phone budget (`docs/PERF_BUDGET.md`: 250 draw calls, 750k triangles) without changing how the game looks. The code is in `src/world/occlusion.js` and is set up in `setupOcclusion` in `src/main.js`. `tests/occlusion.test.mjs` tests it.

## What was costing the most

Before this work, the camera's frustum was the only thing that stopped three.js drawing a mesh. Draw calls at 960×540 with nothing culled:

| View | Very Low | High |
|---|---|---|
| Street, standing | 1373 | 2765 |
| Street, the other way | 1425 | 2842 |
| Alley | 440 | 1717 |
| Forest floor | 2558 | 4175 |
| On the sofa | 2602 | 4246 |
| Behind a building | 1756 | 3322 |
| Over the town | 2234 | 3851 |
| Container yard | 1572 | 2958 |
| Crouched behind a wall | 680 | 2113 |
| Room floor | 1866 | 3388 |
| Beside the TV unit | 1178 | 2519 |

Where the calls went:

1. **Hundreds of small static pieces**: street props, furniture, shop-front detail, kit building trim, wall clutter, rubble, containers, the TV unit's decor. Each is its own mesh, so each is one call, or two with its outline. Most share one of a few dozen materials.
2. **Everything behind the buildings**: from the street, the buildings hide most of the town. All of it was drawn anyway: other streets, the yard, building interiors behind walls, and the room past the town.
3. **Pieces a few pixels across**: from far away or high up, a can or a bolt covers less than a pixel but still costs a call, plus another for its outline.
4. **Outlines**: every outlined mesh is drawn twice.
5. **Shadows**: the shadow pass draws the casters again. It must keep doing so for anything whose shadow can be seen.

## The design

### 1. Software occlusion culling (CPU, same frame)

Each frame, before drawing, a small depth buffer is filled on the CPU. It is 128 pixels wide, and its height follows the screen's shape (40–128). Only a few big, simple shapes are drawn into it, the **occluders**:

- **Kit buildings**: each building's box, made smaller (0.35 m in on each side, 1.3 m off the top for the parapet, 0.05 m up from the ground). A building only counts while its shell is drawn and its rooms are not (`parts.far.visible && !parts.inside.visible`), and while no breach hole is in it.
- **Closed containers** (the town's yard and the forest's): each as a turned box a little inside its steel. A box stops counting when a door is shot off or a hole is blown in it.
- **The room's furniture**: the sofa's, TV unit's and other furniture's collision boxes. One of these stops counting while the furniture near it fades for the camera, while a hole is near it, or once a part of it is broken off.

Boxes are clipped at the near plane and drawn with perspective-correct depth. The buffer is then made conservative with a 3×3 max filter, which absorbs the small mismatch between the buffer and the screen. Then it is turned into a max pyramid (HiZ).

Every managed mesh, the **occludees**, is then tested by its bounding box. It is hidden only if its nearest corner is farther than the farthest depth over the rectangle it covers. A box that crosses the near plane always counts as visible. Pieces are grouped in 10 m cells, and a hidden cell hides its pieces without testing each one.

It costs about 1–1.5 ms a frame on a software GPU (headless Chromium's SwiftShader, which is slower than a phone's CPU). There is no GPU readback, so there is no frame of lag and no popping.

### 2. Hidden by layer, not by `visible`

A culled mesh keeps `visible = true`. Only its layers change:

- **Behind something**: only `OCC_LAYER` (29). The main camera doesn't draw it, but the lights' shadow cameras do, so a hidden tree still shades the street in front of it.
- **Too small**: only `TINY_LAYER` (28). Nothing draws it.

The Raycaster is patched to test both layers, so bullets, the camera's collision, cover checks and pickups still hit hidden pieces. Game code that reads `visible` sees nothing different. The AO pass (`fx/ao.js`) skips meshes with layer 0 off.

### 3. Screen-size culling

A piece whose bounding radius is under a few pixels is not drawn:

| Quality | Piece hidden below | Its outline hidden below |
|---|---|---|
| High | 0.9 px | 4 px |
| Balanced | 1.4 px | 6 px |
| Performance | 2.0 px | 8 px |
| Very Low | 2.8 px | 10 px |

Outlines go first: at a few pixels across, an outline is a smudge. A piece comes back only once it is 1.3 times bigger than where it went, so it doesn't flicker at the edge.

### 4. Optimistic static batching

The pieces under the static roots (the town, kit buildings, containers, street props and furniture, shop fronts, the cover props, the TV unit's decor and the skyline) are baked into one mesh per **10 m cell × material × shadow flags × AO flag × render order × vertex layout**. These are the proxies. A street of a few hundred pieces becomes a few dozen calls. The proxies are culled like any other piece.

The originals stay in the scene, on `TINY_LAYER`, for raycasts and game logic. Each frame, every batched piece is checked against its snapshot: its world matrix (as 64-bit floats), its material or materials, and whether it and its parents are visible. If any of these has changed (it was kicked, scarred with a swapped material, hidden or knocked off), its triangles in the proxy are folded into nothing with a partial index upload. The piece is then drawn and culled on its own. When it is back as it was, as after a new round, it rejoins its batch.

A piece is not batched if it is:

- see-through;
- skinned, instanced or morphing;
- drawn with its own `onBeforeRender`;
- an outline shell on a scaled piece;
- alone in its group;
- a piece with several materials of which only some parts can be batched.

A piece and its outline shell are batched together or not at all.

### 5. Results

Draw calls at 960×540, culling and batching on:

| View | Very Low: before | Very Low: after | High: before | High: after |
|---|---|---|---|---|
| Street, standing | 1373 | 657 | 2767 | 1332 |
| Street, the other way | 1425 | 686 | 2849 | 1412 |
| Alley | 440 | 304 | 1717 | 894 |
| Forest floor | 2558 | 232 | 4189 | 604 |
| On the sofa | 2602 | 878 | 4260 | 1987 |
| Behind a building | 1756 | 757 | 3331 | 1578 |
| Over the town | 2234 | 904 | 3862 | 1766 |
| Container yard | 1572 | 723 | 2962 | 1408 |
| Crouched behind a wall | 680 | 385 | 2117 | 1022 |
| Room floor | 1866 | 665 | 3396 | 1349 |
| Beside the TV unit | 1178 | 580 | 2526 | 1233 |

These counts include shadow and AO passes, so the camera's own draw is a fraction of them. About 3,200 meshes are managed and about 1,950 of them are batched.

### Checked for correctness

On one page and one frame, the full pipeline (occlusion and batching, screen-size culling off) was compared with plain drawing, pixel by pixel. The numbers above came from the same run:

- **Occlusion alone:** 0 pixels differ in all 11 views.
- **Occlusion and batching:** 0–99 pixels differ out of 518,400. These are on triangle edges, because baked world positions round a little differently from model matrices.
- **Screen-size culling:** a few hundred pixels differ, as intended, where sub-pixel pieces stop being drawn.

`tests/occlusion.test.mjs` covers these cases:

- a hidden piece keeps its shadow;
- a piece beside the wall, in front of it, above it, or peeking round its edge stays drawn;
- a turned box occludes, and a piece that moves is followed;
- an occluder that doesn't count, or one the camera is inside, hides nothing;
- near-plane clipping;
- tiny pieces and outlines are hidden on Very Low;
- with culling off, everything is drawn again;
- raycasts hit hidden pieces;
- a piece leaves its batch when moved or hidden and rejoins when back;
- a multi-material piece is batched part by part;
- a piece and its outline are batched together.

## Debugging

- `?noocc` in the address turns occlusion and batching off.
- `?nobatch` keeps occlusion but turns batching off.
- In the console, `__game.occlusion` is the culler:
  - `.enabled`, `.tiny` and `.batching` can be switched while playing;
  - `.stats` gives `{ managed, occluders, active, tested, behind, tiny, outlines, cellsBehind, ms, msAvg }`;
  - `.debugImage()` gives the depth buffer as an image.

## What could come next

- **Fewer unique materials.** The town has about 40 materials, and kit decals and loot crates use cloned materials. Each material is its own batch in every cell. A shared trim atlas, or vertex colours on one toon material, would roughly halve the batched calls.
- **Loot crates**: each crate clones its materials. Shared materials would let crates batch, or be instanced.
- **The TV unit's decor**: 53 materials, 16 of them unique, and many see-through. Atlasing it is the biggest single win left in the room.
- **Outlines**: still double the calls of every outlined piece that isn't batched. On Very Low, outlines could be left off pieces under about 1 m.
- **Draw distance on Very Low**: a 60–80 m far plane with fog would cut the town's far side when seen from the sofa.
- **Real phones**: the numbers above come from SwiftShader. Run `?bench` (`docs/DEVICE-TESTING.md`) on a mid-range Android phone and an iPhone 11 to confirm the budget.
