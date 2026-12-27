// The AC units on the town's walls (world/wcBuilding.js, world/street/props.js put them up): each solid now, a box
// in world/solids.js, and a piece that breaks (world/townBreak.js: it sparks and arcs when shot, and broken it drops
// off the wall in a shower of electric sparks and smokes). Listed here as they're built, read by townBreakables.
//   WALL_UNITS: [{ sub: 'wall', seen, solid, pos (its foot, world), foot: [half w, half d, yaw], h, r, yaw, color }]
export const WALL_UNITS = [];
