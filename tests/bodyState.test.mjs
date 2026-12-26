// The body's state as one answer (src/player/bodyState.js): stateOf's order, the ENTER table, and that the table
// lets each move start exactly where the controller's own checks did before it (the old checks are copied here),
// over every consistent mix of the controller's fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, subOf, can, ENTER, BodyState, STATES } from '../src/player/bodyState.js';

// The controller's own checks before the table (the state parts only: cooldowns, reloading and the like stay in the
// start functions, untouched).
const OLD = {
  dash: (c) => !(!c.grounded || c.busy || c.move || c.prone || c.cover || c.dodge || c._slide || c.dead || c._fall || (c._stumble && c._stumble.tier !== 'step')),
  roll: (c) => !(!c.grounded || c.busy || c.move || c.dodge),
  slide: (c) => c.grounded && !c.prone && !c.cover && !c.busy && !c.move && !c.dodge,
  fall: (c) => !(c.dead || c.sky || c.move || c._fall || c.prone || !c.grounded),
  trip: (c) => !(c.dead || c.sky || c.move || c.prone || c._fall),
  prone: (c) => !(!c.grounded || c.busy || c.move || c.dead),
  wind: (c) => c.grounded && !c.busy,
};
// Mixes that can't reach the start function (update() deals with them first, or returns before it), where the old
// check said yes and the table says no: not a change in play.
const UNREACHED = {
  roll: (c) => c.cover || c._slide, // (update leaves cover and ends the slide before the roll)
  slide: (c) => c._slide, // (sliding, update returns before the crouch input)
  prone: (c) => c.dodge || c._slide || c.prone, // (rolling or sliding update returns first; lying down, Z gets up)
  wind: (c) => c.dodge, // (rolling, update returns before the jump input)
};

// Every consistent mix: each field on or off, kept to what the controller can be in (knocked down is busy 'fall'; a
// climb is busy 'climb'; dead is busy 'dead'; in the sky, off the ground).
function* mixes() {
  const keys = ['dead', 'sky', '_fall', 'dodge', '_slide', 'move', 'action', 'prone', 'cover', 'air', '_wind', '_dash', 'stumble', 'land'];
  for (let n = 0; n < 1 << keys.length; n++) {
    const on = (k) => !!(n & (1 << keys.indexOf(k)));
    // (each a pair the controller never holds together: a slide is on the feet at a sprint, ended by a roll; a roll
    // leaves cover and ends off the ground; cover is left in the air, lying down, climbing or in the sky)
    if (on('_slide') && (on('prone') || on('cover') || on('dodge') || on('air'))) continue;
    if (on('dodge') && (on('cover') || on('air'))) continue;
    if (on('cover') && (on('air') || on('prone') || on('move') || on('sky'))) continue;
    for (const tier of on('stumble') ? ['step', 'stumble', 'knock'] : [null]) {
      const c = {
        dead: on('dead'), sky: on('sky'), _fall: on('_fall') ? {} : null, dodge: on('dodge') ? {} : null, _slide: on('_slide') ? {} : null,
        move: on('move') ? { kind: 'vault' } : null, prone: on('prone'), cover: on('cover') ? {} : null, grounded: !on('air') && !on('sky'),
        _wind: on('_wind') ? {} : null, _dash: on('_dash') ? {} : null, _stumble: tier ? { tier } : null, _landSlow: on('land') ? {} : null,
        busy: on('dead') ? 'dead' : on('_fall') ? 'fall' : on('move') ? 'climb' : on('action') ? 'prone_up' : null,
      };
      yield c;
    }
  }
}

test('stateOf: the first that holds, in STATES\' order', () => {
  assert.equal(stateOf({ grounded: true }), 'free');
  assert.equal(stateOf({ grounded: false }), 'air');
  assert.equal(stateOf({ grounded: true, dead: true, dodge: {} }), 'dead');
  assert.equal(stateOf({ grounded: true, dodge: {}, _dash: {} }), 'roll');
  assert.equal(stateOf({ grounded: true, _dash: {}, _stumble: { tier: 'step' } }), 'dash');
  assert.equal(stateOf({ grounded: true, _dash: {}, _stumble: { tier: 'knock' } }), 'stumble');
  assert.equal(stateOf({ grounded: true, _landClip: 0.2 }), 'land');
  assert.equal(subOf({ grounded: false, move: { kind: 'hang' }, busy: 'climb' }), 'hang');
  assert.equal(STATES.at(-1)[0], 'free');
});

test('the ENTER table: each move starts exactly where the old checks let it (bar mixes update never lets through)', () => {
  let n = 0;
  for (const c of mixes()) {
    for (const to of Object.keys(ENTER)) {
      const was = OLD[to](c), now = can(c, to);
      if (was === now) continue;
      assert.ok(was && !now && UNREACHED[to]?.(c), `${to} from ${stateOf(c)} ${JSON.stringify(c)}: was ${was}, now ${now}`);
    }
    n++;
  }
  assert.ok(n > 5000, `${n} mixes`);
});

test('BodyState follows the state: time in it, the one before, a hook on each change', () => {
  const B = new BodyState(), seen = [], c = { grounded: true };
  B.onChange = (to, from) => seen.push(`${from}>${to}`);
  B.sync(c, 0.1); B.sync(c, 0.1);
  assert.equal(B.state, 'free'); assert.ok(Math.abs(B.t - 0.2) < 1e-9);
  c._dash = {}; B.sync(c, 0.1);
  c._dash = null; c._stumble = { tier: 'stumble' }; B.sync(c, 0.1);
  c._stumble = null; c.grounded = false; B.sync(c, 0.1);
  c.grounded = true; c.move = { kind: 'hang' }; c.busy = 'climb'; B.sync(c, 0.1);
  assert.deepEqual(seen, ['free>dash', 'dash>stumble', 'stumble>air', 'air>climb']);
  assert.equal(B.sub, 'hang'); assert.equal(B.prev, 'air');
  assert.throws(() => can(c, 'teleport'));
});
