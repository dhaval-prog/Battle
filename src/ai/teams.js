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
  // A dressed soldier (Customize character) wears the team's colour as a stripe painted round its top's sleeves.
  if (character.outfit) return { set(team) { character.outfit?.setTeam(team ? TEAMS[team].color : null); } };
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

// A team match is played in rounds (Settings > Mode: Team 3v3 / 5v5): a round ends when one team has nobody left
// standing (or, at the time limit, with more of them standing, then more health between them); the match is up
// to `max` rounds and the team with more round wins takes it, decided as soon as the other can't catch up.
export const ROUNDS = {
  max: 10,
  time: 180, // s a round lasts at most
  gap: 4, // s between rounds (the round's result on screen)
};
// The winner of a round that ran out of time: more standing, then more health; 'none' if even.
export function roundTimeout(list) {
  const n = { blue: 0, red: 0 }, hp = { blue: 0, red: 0 };
  for (const c of list) if (!c.out && n[c.team] !== undefined) { n[c.team]++; hp[c.team] += Math.max(0, c.hp ?? 100); }
  if (n.blue !== n.red) return n.blue > n.red ? 'blue' : 'red';
  if (Math.abs(hp.blue - hp.red) >= 1) return hp.blue > hp.red ? 'blue' : 'red';
  return 'none';
}
// score: { blue, red } round wins; played: rounds over. The match's winner ('blue' | 'red' | 'draw'), or null
// while it goes on (one side can still catch up).
export function matchResult(score, played, max = ROUNDS.max) {
  const left = max - played;
  if (score.blue > score.red + left) return 'blue';
  if (score.red > score.blue + left) return 'red';
  if (left <= 0) return score.blue === score.red ? 'draw' : score.blue > score.red ? 'blue' : 'red';
  return null;
}

// Battle royale (Settings > Mode: Battle Royale): you and 19 CPU soldiers, everyone for themselves, all in by
// plane; the safe zone shrinks in stages and outside it you lose health; the last one standing wins.
export const ROYALE = {
  players: 20,
  // Each stage: s before it starts closing, s it takes to close, its radius as a share of the room's half-width,
  // and the health lost each second outside it meanwhile.
  stages: [
    { wait: 75, close: 35, r: 0.62, dps: 2 },
    { wait: 50, close: 30, r: 0.38, dps: 4 },
    { wait: 40, close: 25, r: 0.2, dps: 7 },
    { wait: 30, close: 25, r: 0.06, dps: 11 },
  ],
  start: 1.45, // the first circle's radius, share of the half-width (the whole room inside it)
  boxes: 10, // loot boxes more than the usual, on the floor round the room
  reach: 28, // m to the side of the plane's line a CPU soldier picks to land at (it jumps as the plane passes)
  lead: 1.2, // s before the plane is level with it that it jumps (it glides on forwards)
  spacing: 10, // m at least between the spots the CPU soldiers pick to land at
  calm: 20, // s after everyone has landed when they only fight someone within calmR m (or whoever shoots them): looting first
  calmR: 9,
  aim: 0.6, // a CPU soldier's shots at another hit this much as often as in a team match
  engage: 35, // m: a CPU soldier goes for the nearest within this (or whoever shot it); otherwise it moves on through the zone
};
export const ROYALE_NAMES = ['Ash', 'Bex', 'Cole', 'Dara', 'Ezra', 'Fynn', 'Gale', 'Hux', 'Iris', 'Jett', 'Knox', 'Lark', 'Mako', 'Nyx', 'Orin', 'Pike', 'Quinn', 'Rook', 'Sage'];
// The zone at time t (s since the match started): { x, z, r } now, the next circle { nx, nz, nr }, the stage, the
// s until it next starts closing (or 0 while closing) and dps outside. circles: [{ x, z, r }] (the first, then one
// per stage, each inside the one before; zoneCircles).
export function zoneAt(t, circles, stages = ROYALE.stages) {
  let at = 0;
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i], a = circles[i], b = circles[i + 1];
    if (t < at + s.wait) return { x: a.x, z: a.z, r: a.r, nx: b.x, nz: b.z, nr: b.r, stage: i, wait: at + s.wait - t, closing: false, dps: i ? stages[i - 1].dps : 1 };
    at += s.wait;
    if (t < at + s.close) {
      const k = (t - at) / s.close;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, r: a.r + (b.r - a.r) * k, nx: b.x, nz: b.z, nr: b.r, stage: i, wait: 0, closing: true, dps: s.dps };
    }
    at += s.close;
  }
  const z = circles[circles.length - 1];
  return { x: z.x, z: z.z, r: z.r, nx: z.x, nz: z.z, nr: z.r, stage: stages.length, wait: 0, closing: false, dps: stages[stages.length - 1].dps + 4 };
}
// The circles for a match in a room of half-width `half`: each next one wholly inside the one before, its
// centre at random (rnd), kept inside the room. ok(x, z): a centre to accept (somewhere to stand), if given.
export function zoneCircles(half, rnd = Math.random, ok = null, stages = ROYALE.stages) {
  const out = [{ x: 0, z: 0, r: half * ROYALE.start }];
  for (const s of stages) {
    const prev = out[out.length - 1], r = half * s.r, room = Math.max(0, Math.min(prev.r, half * 1.05) - r);
    let x = prev.x, z = prev.z;
    for (let k = 0; k < 20; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * room * 0.85;
      x = prev.x + Math.sin(a) * d; z = prev.z + Math.cos(a) * d;
      const lim = half - r * 0.5; // (most of it inside the room)
      x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
      if (Math.hypot(x - prev.x, z - prev.z) + r <= prev.r + 1e-6 && (!ok || ok(x, z))) break;
      x = prev.x; z = prev.z;
    }
    out.push({ x, z, r });
  }
  return out;
}
// How many are still in a battle royale, and the winner (the one left) once there's only one (or 'none').
export function royaleStanding(list) {
  const live = list.filter((c) => !c.out);
  return { left: live.length, winner: live.length === 1 ? live[0] : live.length === 0 ? 'none' : null };
}

// How many are left on each side, and the winner (null while both have someone).
export function standing(list) {
  const left = { blue: 0, red: 0 };
  for (const c of list) if (!c.out) left[c.team]++; // (out: killed; in the plane or the air still counts)
  const winner = left.blue === 0 ? (left.red === 0 ? 'none' : 'red') : left.red === 0 ? 'blue' : null;
  return { left, winner };
}
