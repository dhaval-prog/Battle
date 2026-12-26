// What the body is doing, as one state (stage one of a state machine for the controller, src/player/controller.js).
//
// The controller still keeps its own fields for each move (dodge, _slide, move, _fall, _dash, _stumble, _wind,
// _landSlow, busy, cover, prone, grounded...) and still runs them in its priority chain in update(). What this adds:
//  - stateOf(ctl): the one state the body is in, worked out from those fields in a fixed order (STATES: the first
//    that holds wins), so there is a single answer to "what is it doing" (no two moves can each think they have
//    the body);
//  - ENTER: for each busy state, the states it may start from: the one table the start functions ask (can) in
//    place of each keeping its own list of flags. Conditions that aren't the body's state (a cooldown, reloading,
//    healing, crouched, a clip missing) stay in the start functions;
//  - BodyState: follows the state frame to frame (sync), with its time in the state, the one before, and a hook
//    on each change (entered and left), for the body's layers, sounds and debugging.
// Cover, the ascender and the ledge (climb) and prone keep their own logic; here they are only states others
// can or can't start from.

// In order: the first that holds is the state. (sub: the kind of climb, the stumble's tier, the one-shot's name.)
export const STATES = [
  ['dead', (c) => !!c.dead],
  ['sky', (c) => !!c.sky],
  ['fall', (c) => !!c._fall], // knocked down: pitching over, lying, getting up
  ['climb', (c) => !!c.move], // a vault, a ledge (hang), the ascender, a zip-line
  ['action', (c) => !!c.busy], // a one-shot that holds the legs (getting up from prone, a throw...)
  ['roll', (c) => !!c.dodge],
  ['slide', (c) => !!c._slide],
  ['prone', (c) => !!c.prone],
  ['cover', (c) => !!c.cover],
  ['air', (c) => !c.grounded],
  ['stumble', (c) => !!c._stumble && c._stumble.tier !== 'step'], // off balance (a catch step doesn't count)
  ['wind', (c) => !!c._wind], // the push off the ground before a jump
  ['dash', (c) => !!c._dash],
  ['step', (c) => !!c._stumble], // a catch step: still in control
  ['land', (c) => !!c._landSlow || c._landClip > 0], // the knees taking a landing
  ['free', () => true],
];

export function stateOf(ctl) {
  for (const [name, holds] of STATES) if (holds(ctl)) return name;
  return 'free';
}

// What it is in more detail: the climb's kind, the stumble's tier, the one-shot's name.
export function subOf(ctl, state = stateOf(ctl)) {
  if (state === 'climb') return ctl.move?.kind ?? null;
  if (state === 'stumble' || state === 'step') return ctl._stumble?.tier ?? null;
  if (state === 'action') return ctl.busy;
  return null;
}

// What holds the body up, whatever it is doing: 'ground' (on its feet), 'air', 'lying' (prone: a roll or getting
// up lying down too) or 'lyingAir' (prone over an edge, crawled off it: nothing starts from that).
export function supportOf(ctl) { return ctl.prone ? (ctl.grounded ? 'lying' : 'lyingAir') : ctl.grounded ? 'ground' : 'air'; }

// On the feet and in control, more or less: what most moves can start from.
const ON_FEET = ['free', 'land', 'step', 'dash', 'wind', 'stumble'];
// Each busy state: the states it may start from (from), and on what (on).
export const ENTER = {
  // the dash: on the feet, not off balance (a catch step is fine); not from cover, prone, a roll or a slide
  dash: { from: ['free', 'land', 'step', 'dash', 'wind'], on: ['ground'] },
  // a roll: on the feet, or lying down (the prone roll); cover and a slide are left first (update), so not from them
  roll: { from: [...ON_FEET, 'prone'], on: ['ground', 'lying'] },
  // the slide: on the feet at a sprint (crouched, cover and the rest are the start function's own)
  slide: { from: ON_FEET, on: ['ground'] },
  // knocked down: on the feet, mid-roll, sliding, in cover or a one-shot (each ended first); not in the air or lying
  fall: { from: [...ON_FEET, 'roll', 'slide', 'cover', 'action'], on: ['ground'] },
  // a stumble or a catch step: as a knockdown, and in the air too (thrown, it lands that way)
  trip: { from: [...ON_FEET, 'roll', 'slide', 'cover', 'action', 'air'], on: ['ground', 'air'] },
  // lying down: on the feet or in cover (left first)
  prone: { from: [...ON_FEET, 'cover'], on: ['ground'] },
  // the push before a jump: on the feet, in cover (left first), sliding, lying down (it gets up instead: update)
  wind: { from: [...ON_FEET, 'cover', 'slide', 'prone'], on: ['ground', 'lying'] },
};

export function can(ctl, to, from = stateOf(ctl)) {
  const E = ENTER[to];
  if (!E) throw new Error(`no such move: ${to}`);
  return E.from.includes(from) && E.on.includes(supportOf(ctl));
}

// The state frame to frame: `t` s in it, `prev` the one before; onChange(to, from, sub) on each change.
export class BodyState {
  constructor() {
    this.state = 'free'; this.sub = null; this.prev = null; this.t = 0; this.onChange = null;
    this.log = []; // (the last few changes: [state, sub, time in the one before], for debugging)
  }
  sync(ctl, dt) {
    const s = stateOf(ctl), sub = subOf(ctl, s);
    if (s !== this.state || sub !== this.sub) {
      const from = this.state;
      this.log.push([s, sub, +this.t.toFixed(2)]); if (this.log.length > 12) this.log.shift();
      this.prev = from; this.state = s; this.sub = sub; this.t = 0;
      this.onChange?.(s, from, sub);
    } else this.t += dt;
    return s;
  }
}
