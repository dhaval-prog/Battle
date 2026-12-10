// Dessert, Phase 8 (step 2): the tone curve and colour grade (grade.js). Checked without a GPU: the GLSL is
// three.js's CustomToneMapping, built on its own ACES or AgX; the JavaScript copy behaves as the grade should
// (black lifted, white held, mid grey near mid grey, warm highlights, cool shadows, a gentle contrast curve);
// installing it switches the renderer to it; the game uses it on the Dessert only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GRADE, PLAIN_ACES, gradeGLSL, gradeColor, lightFor, applyGrade } from '../src/world/dessert/grade.js';

const screen = (c) => c.map((x) => Math.pow(x, 1 / 2.2));

test('the GLSL: three.js\'s CustomToneMapping on its own curve, then the grade', () => {
  const g = gradeGLSL();
  assert.ok(/^\s*vec3 CustomToneMapping\( vec3 color \)/m.test(g));
  assert.ok(g.includes(GRADE.curve === 'aces' ? 'ACESFilmicToneMapping( color )' : 'AgXToneMapping( color )'));
  assert.ok(gradeGLSL({ ...GRADE, curve: 'agx' }).includes('AgXToneMapping( color )'));
  assert.ok(!/NaN|undefined/.test(g));
  // every number of the grade is in it
  for (const v of [GRADE.contrast, GRADE.saturation, GRADE.lift, ...GRADE.shadows, ...GRADE.highlights]) assert.ok(g.includes(String(v)), String(v));
});

test('plain ACES (the comparison) is three.js\'s ACES exactly', () => {
  // (three.js: c *= exposure / 0.6; ACES input matrix; RRT + ODT fit; output matrix; clamp)
  const grey = gradeColor([0.18, 0.18, 0.18], PLAIN_ACES);
  assert.ok(Math.abs(grey[0] - grey[2]) < 1e-3 && Math.abs(screen(grey)[0] - 0.495) < 0.01, `mid grey -> ${screen(grey)}`);
  assert.ok(gradeColor([1e4, 1e4, 1e4], PLAIN_ACES).every((x) => x > 0.99), 'white is white');
});

test('the grade: black lifted, white held, neutral-to-warm shadows, warm highlights, gentle contrast, muted colour', () => {
  const black = screen(gradeColor([0, 0, 0])), white = screen(gradeColor([1e4, 1e4, 1e4]));
  assert.ok(black.every((x) => x < 0.04) && black[0] > 0.01 && black[0] >= black[2], `black: lifted, not blue: ${black}`);
  assert.ok(white.every((x) => x > 0.95), `white: ${white}`);
  const dark = screen(gradeColor([0.03, 0.03, 0.03])), bright = screen(gradeColor([1.2, 1.2, 1.2]));
  assert.ok(dark[0] >= dark[2], `shadows neutral to warm, no teal: ${dark}`);
  assert.ok(bright[0] > bright[2], `highlights lean warm: ${bright}`);
  // contrast: a dark grey darker, a light grey lighter than plain ACES gives them (exposure aside)
  const plain = { ...PLAIN_ACES, exposure: GRADE.exposure };
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.ok(lum(screen(gradeColor([0.06, 0.06, 0.06]))) < lum(screen(gradeColor([0.06, 0.06, 0.06], plain))) + 0.012, 'darks no lighter');
  assert.ok(lum(screen(gradeColor([0.6, 0.6, 0.6]))) > lum(screen(gradeColor([0.6, 0.6, 0.6], plain))), 'lights lighter');
  // colour: naturally warm, not an orange filter: sand no more saturated than plain ACES gives it (a little warmth aside)
  const sat = (c) => Math.max(...c) - Math.min(...c);
  assert.ok(sat(screen(gradeColor([0.5, 0.36, 0.2]))) < sat(screen(gradeColor([0.5, 0.36, 0.2], plain))) + 0.03, 'muted');
});

test('lightFor inverts the grade (the haze\'s light)', () => {
  for (const c of [[0.77, 0.66, 0.49], [0.3, 0.4, 0.6], [0.9, 0.9, 0.85]]) {
    const back = gradeColor(lightFor(c));
    assert.ok(back.every((x, i) => Math.abs(x - c[i]) < 1e-4), `${c} -> ${back}`);
  }
});

test('installing it: the renderer\'s CustomToneMapping; on the Dessert only, with a vignette', () => {
  const stock = THREE.ShaderChunk.tonemapping_pars_fragment;
  const r = { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 };
  applyGrade(r);
  assert.equal(r.toneMapping, THREE.CustomToneMapping);
  assert.equal(r.toneMappingExposure, GRADE.exposure);
  assert.ok(THREE.ShaderChunk.tonemapping_pars_fragment.includes('(Dessert, grade.js)'));
  assert.ok(THREE.ShaderChunk.tonemapping_pars_fragment.includes('vec3 ACESFilmicToneMapping( vec3 color )'), 'the stock curves stay');
  THREE.ShaderChunk.tonemapping_pars_fragment = stock;
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(/if \(DESSERT_MAP\) \{ applyDessertGrade\(renderer\); addDessertVignette\(renderer\.domElement\); \}/.test(src));
  assert.ok(src.indexOf('applyDessertGrade(renderer)') < src.indexOf('applyDessertSky(scene'), 'graded before the sky is drawn (its haze is matched to the grade)');
  assert.ok(GRADE.vignette.strength > 0 && GRADE.vignette.strength < 0.5);
});
