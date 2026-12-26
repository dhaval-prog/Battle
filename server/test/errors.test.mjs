import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorLog, ERRORS, ErrorLogObject, errorsRoute } from '../src/errors.js';
import { telemetry } from '../src/telemetry.js';

const H = 3600e3;
test('errors are added up by kind, most common first, with their hours and devices', () => {
  const L = new ErrorLog(), t0 = 1000 * H;
  L.add({ msg: 'a is undefined', at: 'src/main.js:10' }, { touch: true, gfx: 'low' }, t0);
  L.add({ msg: 'a is undefined', at: 'src/main.js:10' }, { touch: false, gfx: 'high' }, t0 + H);
  L.add({ msg: 'a is undefined', at: 'src/main.js:10' }, { gfx: 'low' }, t0 + H + 5);
  L.add({ msg: 'b failed', at: 'src/x.js:2' }, {}, t0 + 2 * H);
  const s = L.summary(t0 + 2 * H);
  assert.equal(s.total, 4); assert.equal(s.kinds, 2);
  const a = s.items[0];
  assert.equal(a.msg, 'a is undefined'); assert.equal(a.n, 3); assert.equal(a.touch, 1);
  assert.deepEqual(a.gfx, { low: 2, high: 1 });
  assert.equal(a.first, t0); assert.equal(a.last, t0 + H + 5);
  assert.equal(a.hours.length, ERRORS.hours);
  assert.deepEqual(a.hours.slice(-3), [1, 2, 0]); // (two hours ago 1, an hour ago 2, this hour 0)
  assert.deepEqual(s.hourly.slice(-3), [1, 2, 1]);
  // saved and loaded back the same
  assert.deepEqual(new ErrorLog(JSON.parse(JSON.stringify(L.save()))).summary(t0 + 2 * H), s);
  // not a report: nothing; odd device fields ignored
  assert.equal(L.add(null), null);
  L.add({ msg: 'c', at: '' }, { gfx: 'NOT valid!' }, t0);
  assert.deepEqual(L.summary(t0).items.find((e) => e.msg === 'c').gfx, {});
});

test('kept to ERRORS.keep kinds: the one seen longest ago goes; old hours drop off', () => {
  const L = new ErrorLog();
  for (let i = 0; i < ERRORS.keep + 5; i++) L.add({ msg: 'e' + i, at: '' }, {}, i * 1000);
  assert.equal(L.items.size, ERRORS.keep);
  assert.ok(!L.items.has('e0\u0000') && L.items.has('e' + (ERRORS.keep + 4) + '\u0000'));
  const M = new ErrorLog();
  M.add({ msg: 'x', at: '' }, {}, 0); M.add({ msg: 'x', at: '' }, {}, (ERRORS.hours + 10) * H);
  assert.equal(M.summary((ERRORS.hours + 10) * H).hourly.reduce((a, b) => a + b, 0), 1);
});

test('the store and the route: added through POST /t, read with the key only', async () => {
  const mem = new Map();
  const obj = new ErrorLogObject({ storage: { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } } });
  const env = { DASH_TOKEN: 'secret-key', ERRORS: { idFromName: () => 'id', get: () => ({ fetch: (u, o) => obj.fetch(new Request(u, o)) }) } };
  let sent = null;
  const body = JSON.stringify({ v: 1, sid: 'ab12cd34', dev: { touch: true, gfx: 'medium' }, r: [{ k: 'err', msg: 'boom', at: 'src/a.js:1' }, { k: 'fps', fps: 60, low: 50, n: 10 }] });
  const res = await telemetry(new Request('https://w/t', { method: 'POST', body }), () => {}, (errs, dev) => { sent = { errs, dev }; });
  assert.equal(res.status, 204);
  assert.deepEqual(sent, { errs: [{ msg: 'boom', at: 'src/a.js:1' }], dev: { touch: true, gfx: 'medium' } });
  await obj.fetch(new Request('https://errors/add', { method: 'POST', body: JSON.stringify({ reports: sent.errs, dev: sent.dev }) }));
  assert.ok(mem.get('log'));
  assert.equal((await errorsRoute(new Request('https://w/errors'), env, {})).status, 401);
  assert.equal((await errorsRoute(new Request('https://w/errors', { headers: { Authorization: 'Bearer wrong-key!' } }), env, {})).status, 401);
  const ok = await errorsRoute(new Request('https://w/errors', { headers: { Authorization: 'Bearer secret-key' } }), env, {});
  assert.equal(ok.status, 200);
  const j = await ok.json();
  assert.equal(j.total, 1); assert.equal(j.items[0].msg, 'boom'); assert.equal(j.items[0].touch, 1);
  assert.equal((await errorsRoute(new Request('https://w/errors'), { ERRORS: env.ERRORS }, {})).status, 404); // (no key set: off)
});
