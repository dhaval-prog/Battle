// Dessert, Phase 7: the audit (tools/dessert/audit.mjs), held as tests. Each number is measured on the built
// scene: the labelled footprints, the lanes, the market, the courtyard and the wells to the brief's metres;
// nothing overlapping, nothing on a lane, nothing past the edge; one connected road network; the drawn density.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAudit, BRIEF } from '../tools/dessert/audit.mjs';
import * as P from '../src/world/dessert/masterplan.js';

const A = runAudit();

test('7.1 the site: sheet 02\'s 60 x 52.5 m (the user\'s choice), the brief\'s 42.5 x 38 m when brought to its scale', () => {
  assert.equal(A.site.scale, 'sheet02');
  assert.ok(Math.abs(A.site.built.w - 60) < 1.5 && Math.abs(A.site.built.d - 52.5) < 1.5, JSON.stringify(A.site.built));
  // the shape is the drawing's: at the brief's scale its box is within 3% of 42.5 x 38
  assert.ok(Math.abs(A.site.atLabelledScale.w / BRIEF.site.w - 1) < 0.03 && Math.abs(A.site.atLabelledScale.d / BRIEF.site.d - 1) < 0.03, JSON.stringify(A.site.atLabelledScale));
});

test('7.1 every footprint is built to its plan size and rotation (labelled ones to their labels)', () => {
  assert.equal(A.footprints.length, P.BUILDINGS.length);
  for (const f of A.footprints) {
    // (a balcony's rail stands just past its wall line, as drawn: the North-East Fort's, the Balcony House's)
    const tol = f.extras.includes('balcony') ? 0.15 : 0.06;
    assert.ok(Math.abs(f.dw) <= tol && Math.abs(f.dd) <= tol, `${f.id}: built ${f.built} for ${f.plan}`);
    assert.ok(Math.abs(f.rot - f.builtRot) < 0.01, `${f.id}: turned ${f.builtRot}, planned ${f.rot}`);
  }
});

test('7.1 lanes are their measured widths all along', () => {
  for (const id of Object.keys(BRIEF.lanes)) {
    const l = A.lanes.find((q) => q.id === id);
    assert.equal(l.within, 1, `${id}: ${l.core} for ${l.spec}`);
    assert.ok(l.core[0] >= BRIEF.lanes[id][0] - 0.01 && l.core[1] <= BRIEF.lanes[id][1] + 0.01, `${id}: ${l.core}`);
  }
});

test('7.1 the market square, the central courtyard and the wells are their measured sizes, clear of buildings', () => {
  for (const [id, [w, d]] of Object.entries(BRIEF.spaces)) {
    const s = A.spaces.find((q) => q.id === id);
    assert.deepEqual(s.built, [w, d], id);
    assert.equal(s.clear, 1, `${id}: ${s.clear} clear`);
  }
  for (const w of A.wells) {
    assert.ok(Math.abs(w.built - BRIEF.wellDia) <= 0.05, `${w.id}: ${w.built} m across`);
    assert.ok(w.reachedBy.length >= 1, `${w.id}: reached by a lane`);
  }
  assert.ok(A.wells.find((w) => w.id === 'WELL01').reachedBy.includes('WELLPATH'), 'the well access path reaches the south-east well');
});

test('7.2 no building overlaps another, stands past the edge or on a lane; the lanes are one network', () => {
  assert.deepEqual(A.spacing.overlaps, []);
  for (const e of A.edge) assert.ok(e.inside && e.clearance > 1, `${e.id}: ${e.clearance} m from the edge`);
  assert.deepEqual(A.lanesThroughBuildings, []);
  assert.ok(A.connections.connected, JSON.stringify(A.connections.graph));
  // (the two drawn dead ends: the North Alley's west end, the Well Access Path's start)
  assert.deepEqual(A.connections.deadEnds.map((e) => `${e.lane}:${e.end}`).sort(), ['LANE2:end', 'WELLPATH:start']);
});

test('7.2 trees and poles: inside, off the walls, and within a few metres of where they are drawn', () => {
  assert.equal(A.trees.length, P.TREES.length + P.POLES.length);
  for (const t of A.trees) {
    assert.ok(t.inside && t.toBuilding >= 0.55, `${t.id}: ${t.toBuilding} m from a wall`);
    assert.ok(t.moved < 4.5 && (t.moved < 0.01 || t.why), `${t.id}: moved ${t.moved} m${t.why ? '' : ' without a recorded reason'}`);
  }
});

test('7.3 nothing missing; the silhouette and the density are the drawing\'s', () => {
  const c = A.counts;
  assert.equal(c.buildings.labelled + c.buildings.unlabelled, c.buildings.plan);
  assert.equal(c.buildings.labelled, 16);
  assert.equal(c.lanes.built, c.lanes.plan);
  assert.ok(c.stalls >= 7 && c.wells === 2 && c.trees === P.TREES.length && c.poles === P.POLES.length && c.wires === P.WIRES.length);
  assert.ok(A.silhouette.meanOff < 0.6 && A.silhouette.within1m > 0.85 && A.silhouette.maxIn < 0.5, JSON.stringify(A.silhouette));
  assert.ok(Math.abs(A.openSpace.builtCover - A.openSpace.drawnCover) < 0.03, JSON.stringify(A.openSpace));
});
