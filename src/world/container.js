// The shipping containers standing about the map: built in code (world/street/containers.js: corrugated steel,
// doors with their locking bars, corner castings, a made-up shipping line's name, rust and chips), in their colours.
// The town builds all of its own as one yard (town.js); the forest's three are built here, one yard between them.
//   buildContainer(scene, solids, { x, z, w, l, yaw, y, color })  (x, z required) -> THREE.Box3 (its footprint, for roomFree)
//   buildContainers(scene, solids, specs, opts) -> the yard (street/containers.js buildContainerYard)
// x, z: the middle of its footprint; w: across (x), l: along (z), before the turn yaw; its doors at the +z end.
// l over CONTAINER.l * 1.5: two containers end to end (the town's long ones), their doors at either end.
// Its collision: one invisible box (metal: sparks and a ping) as tall as the box; an open one (open: true) its
// walls, roof and floor, to walk into.
import { buildContainerYard, containerMaterials } from './street/containers.js';

// room: its middle in the room's own metres (main.js scales it with the room, so it stays in its corner when the
// room grows round smaller characters); w, l, h in game metres, the characters' own, so it keeps to their size.
export const CONTAINER = { room: [1.9084, 1.8857], w: 2.5, l: 6.1, h: 2.59 };

const COLOURS = [0x345c96, 0xb04030, 0x8a8f92, 0x427c48];
export function buildContainers(scene, solids, specs, opts = {}) {
  return buildContainerYard(scene, solids, specs.map((s, i) => ({ w: CONTAINER.w, l: CONTAINER.l, color: COLOURS[i % COLOURS.length], ...s })), { footprintL: CONTAINER.l, ...opts });
}
export function buildContainer(scene, solids, spec) { return buildContainers(scene, solids, [spec], { name: 'container' }).boxes[0]; }
export function buildOpenContainer(scene, solids, spec) { return buildContainers(scene, solids, [{ ...spec, open: true }], { name: 'container_open' }).boxes[0]; }
// Their textures (sent to the GPU while loading, not mid-match): the names' atlas.
export const containerTextures = () => [containerMaterials().logo];
