// Team match (Settings > Mode: Team 3v3 or Team 5v5; offline only): you and your CPU teammates (Blue) against
// CPU enemies (Red). Nobody comes back: once a team has nobody left standing, the other team wins, even if only
// one of it is still alive. This file is the part that isn't main.js's glue:
//  - the teams' names and colours;
//  - armbands in the team's colour on both upper arms (every soldier, you too), and a name tag over each
//    teammate's head that shows through walls (enemies never do);
//  - who each CPU soldier goes for: whoever hit it last (for a few seconds), else the nearest enemy it can see,
//    else the nearest one;
//  - how many are left on each side, and who has won.
// The values are design choices (estimated), not measurements.
import * as THREE from 'three';

export const TEAMS = {
  blue: { name: 'Blue', color: 0x2f7dff, css: '#4a95ff' },
  red: { name: 'Red', color: 0xe0352b, css: '#ff5a4a' },
};
// Sizes for each mode: [your teammates, enemies].
export const TEAM_SIZES = { team3: [2, 3], team5: [4, 5] };
export const TEAM = {
  pick: 0.5, // s between choosing a target again
  grudge: 3, // s it keeps going for whoever hit it last
  sight: 70, // m: as far as a soldier sees (ai/enemy.js SIGHT)
  follow: [22, 10], // m: a teammate this far from you comes back towards you (until this close)
};
// Which body each CPU soldier wears (n of them, from `bodies`): at random, drawn from a shuffled bag of all of
// them (refilled when empty), so with two or more bodies to choose from they're never all the same.
export function botLineup(n, bodies, rnd = Math.random) {
  const out = [];
  let bag = [];
  while (out.length < n && bodies.length) {
    if (!bag.length) {
      bag = bodies.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    out.push(bag.pop());
  }
  // (shuffled again across the bags, so a team isn't always one of each in turn)
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// Made-up call signs.
export const NAMES = {
  blue: ['Ravi', 'Sami', 'Tariq', 'Noor'],
  red: ['Kade', 'Brann', 'Vasko', 'Dorn', 'Ilyas'],
};

// Armbands: a short open band round each upper arm, 40% of the way to the elbow. Sized in world units from the
// arm's own length, so it fits every character. Returns { set(team or null) }.
export function armbands(character) {
  const bands = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x000000 });
  for (const side of ['Left', 'Right']) {
    const arm = character.model.getObjectByName('mixamorig1' + side + 'Arm'), fore = character.model.getObjectByName('mixamorig1' + side + 'ForeArm');
    if (!arm || !fore) continue;
    character.model.updateMatrixWorld(true);
    const s = arm.getWorldScale(new THREE.Vector3()).x || 1;
    const len = fore.position.length(); // (the arm's length in its own units)
    const lenW = len * s; // (in metres)
    const r = (0.05 * lenW / 0.28) / s, h = (0.075 * lenW / 0.28) / s; // (about 5 cm round and 7.5 cm wide on a 28 cm upper arm)
    const g = new THREE.CylinderGeometry(r, r * 0.96, h, 14, 1, true);
    const m = new THREE.Mesh(g, mat);
    m.material.side = THREE.DoubleSide;
    // Along the arm: the cylinder's axis (y) turned onto the bone's direction to the elbow.
    const axis = fore.position.clone().normalize();
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    m.position.copy(axis).multiplyScalar(len * 0.4);
    m.castShadow = false;
    m.visible = false;
    arm.add(m);
    bands.push(m);
  }
  return {
    set(team) {
      for (const b of bands) b.visible = !!team;
      if (team) { mat.color.setHex(TEAMS[team].color); mat.emissive.setHex(TEAMS[team].color).multiplyScalar(0.25); }
    },
  };
}

// A teammate's name over their head, in the team's colour, with a small marker under it; drawn over everything
// (no depth test), so it shows through walls.
export function teamTag(text, css) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  g.font = '700 28px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 128, 22);
  g.fillStyle = css; g.fillText(text, 128, 22);
  g.beginPath(); g.moveTo(116, 46); g.lineTo(140, 46); g.lineTo(128, 64); g.closePath();
  g.lineWidth = 4; g.stroke(); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, fog: false }));
  s.scale.set(1.1, 0.31, 1);
  s.position.y = 2.15;
  s.renderOrder = 20;
  return s;
}

const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3();
// Can a soldier standing at `from` (feet) see `to` (feet)? (Walls, the ground and the trees stop it.)
export function canSee(solids, from, to, crouched = false) {
  _e.set(from.x, from.y + (crouched ? 1.05 : 1.55), from.z);
  _t.set(to.x, to.y + 1.2, to.z);
  _d.subVectors(_t, _e);
  const dist = _d.length();
  if (dist > TEAM.sight) return false;
  if (dist < 0.5) return true;
  _d.divideScalar(dist);
  return solids.ray(_e, _d, dist, 'see') >= dist - 0.4;
}

// Who a soldier (at `pos`) goes for among `foes` ({ pos, alive, ... }): whoever hit it in the last few seconds,
// else the nearest it can see, else the nearest. null if none is left.
export function pickTarget(solids, pos, foes, grudge = null, crouched = false) {
  if (grudge?.alive) return grudge;
  let seen = null, seenD = Infinity, near = null, nearD = Infinity;
  for (const f of foes) {
    if (!f.alive) continue;
    const d = Math.hypot(f.pos.x - pos.x, f.pos.z - pos.z);
    if (d < nearD) { nearD = d; near = f; }
    if (d < seenD && canSee(solids, pos, f.pos, crouched)) { seenD = d; seen = f; }
  }
  return seen ?? near;
}

// How many are left on each side, and the winner (null while both have someone).
export function standing(list) {
  const left = { blue: 0, red: 0 };
  for (const c of list) if (!c.out) left[c.team]++; // (out: killed; in the plane or the air still counts)
  const winner = left.blue === 0 ? (left.red === 0 ? 'none' : 'red') : left.red === 0 ? 'blue' : null;
  return { left, winner };
}
