import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReports, telemetry } from '../src/telemetry.js';
import { errorReport, fpsSummary, deviceClass } from '../../src/net/telemetry.js';

test('reports are cleaned to the known fields; anything else is dropped', () => {
  const body = JSON.stringify({ v: 1, sid: 'ab12cd34', dev: { touch: true, cores: 8, ua: 'Mozilla/5.0 secret', gpu: 'Adreno 650' },
    r: [{ k: 'fps', fps: 58, low: 41, n: 3500, name: 'someone' }, { k: 'err', msg: 'x is undefined', at: 'src/main.js:12' }, { k: 'evil', a: 1 },
      { k: 'weap', mode: 'solo', w: { tommy: { s: 40, h: 12, hs: 2, k: 1, where: [1, 2] }, 'not a gun!': { s: 1 } } }] });
  const r = readReports(body);
  assert.deepEqual(r.dev, { touch: true, cores: 8 }); // (no user agent, no GPU)
  assert.deepEqual(r.reports.map((x) => x.k), ['fps', 'err', 'weap']);
  assert.equal(r.reports[0].name, undefined);
  assert.deepEqual(r.reports[2].w, { tommy: { s: 40, h: 12, hs: 2, k: 1 } });
  assert.equal(readReports('{"v":2}'), null);
  assert.equal(readReports('x'.repeat(7000)), null);
  assert.equal(readReports(JSON.stringify({ v: 1, sid: 'has space', r: [] })), null);
});

test('POST /t logs one line per report and answers 204', async () => {
  const lines = [], body = JSON.stringify({ v: 1, sid: 'zz99', dev: {}, r: [{ k: 'quit', mode: 'solo', secs: 95, alive: true }] });
  const res = await telemetry(new Request('https://x/t', { method: 'POST', body }), (l) => lines.push(JSON.parse(l)));
  assert.equal(res.status, 204);
  assert.deepEqual(lines, [{ tel: 'quit', sid: 'zz99', dev: {}, k: 'quit', mode: 'solo', secs: 95, alive: true }]);
  assert.equal((await telemetry(new Request('https://x/t'))).status, 405);
});

test('the client sends no identifying detail: error frames trimmed, coarse device, fps summary', () => {
  const e = errorReport('bad at https://dbattle.example/src/main.js?v=12', 'TypeError\n    at f (https://dbattle.example/assets/index-abc.js?x=1:120:33)', 'https://dbattle.example');
  assert.equal(e.at, 'assets/index-abc.js:120');
  assert.ok(!e.msg.includes('dbattle.example') && !e.msg.includes('?v='));
  const d = deviceClass({ hardwareConcurrency: 7, deviceMemory: 3, userAgent: 'secret' }, { devicePixelRatio: 2.6, matchMedia: () => ({ matches: false }) });
  assert.deepEqual(d, { touch: false, cores: 6, mem: 2, dpr: 2.5 });
  assert.deepEqual(fpsSummary([16, 16, 17, 16, 33, 16, 16, 16, 16, 16, 50, 16, 16, 16, 16, 16, 16, 16, 16, 16]), { fps: 63, low: 20, n: 20 });
});
