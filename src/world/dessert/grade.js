// Dessert, Phase 8 (step 2): the tone curve and the colour grade.
//
// One function turns the scene's light into screen colours: the tone curve (three.js's AgX or ACES filmic),
// then the grade (a gentle S-curve of contrast, saturation, cool teal shadows and warm highlights, and a
// lifted black). It is installed as three.js's CustomToneMapping, so it runs wherever three.js tone maps: in
// every material when the game draws straight to the screen, in the background (the sky), and in the output
// pass when it draws through post-processing (High graphics). Everything on screen gets the same grade,
// whatever the graphics setting, and it costs no extra pass. A soft vignette darkens the corners as a CSS
// overlay above the canvas (no GPU cost at all).
//
// The same curve and grade are written below in JavaScript (gradeColor): three.js mixes the fog in after tone
// mapping when it draws straight to the screen, so there the fog's colour has to be given already graded, to
// match the sky's horizon (sky.js hazeFor).
import * as THREE from 'three';

export const GRADE = {
  curve: 'aces', // 'aces' (punchy, warm: kept) or 'agx' (neutral, but it greys the sand and plaster: tried, see PHASE-8)
  exposure: 0.88, // (a little under 1: the sunlit plaster off the curve's shoulder, where ACES bleaches it white)
  contrast: 0.17, // 0: none; the S-curve's share (round mid grey, in screen values)
  saturation: 0.97, // (muted: naturally warm, no heavy orange)
  shadows: [0.008, 0.004, -0.004], // added to the dark tones: neutral to warm (no teal)
  highlights: [0.024, 0.014, -0.012], // added to the bright tones: warm cream sunlight
  lift: 0.018, // the black point raised a little (dust in the air never lets shade go fully black)
  vignette: { strength: 0.22, size: 0.62, color: '40, 26, 12' }, // (CSS overlay: rgba of the corners, where the darkening starts)
};

// The step-1 look, for comparison: three.js's ACES filmic alone (no grade, no vignette).
export const PLAIN_ACES = { curve: 'aces', exposure: 1.0, contrast: 0, saturation: 1, shadows: [0, 0, 0], highlights: [0, 0, 0], lift: 0, vignette: { strength: 0, size: 1, color: '0, 0, 0' } };

const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const v3 = (a) => `vec3( ${a.map(f).join(', ')} )`;

// The GLSL: CustomToneMapping for three.js's tonemapping_pars_fragment.
export function gradeGLSL(G = GRADE) {
  const curve = G.curve === 'aces' ? 'ACESFilmicToneMapping' : 'AgXToneMapping';
  return /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
	// (Dessert, grade.js) the curve, then the grade in screen values
	vec3 c = ${curve}( color );
	vec3 g = pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.2 ) );
	g = mix( g, g * g * ( 3.0 - 2.0 * g ), ${f(G.contrast)} );
	float l = dot( g, vec3( 0.2126, 0.7152, 0.0722 ) );
	g = mix( vec3( l ), g, ${f(G.saturation)} );
	g += ${v3(G.shadows)} * ( 1.0 - smoothstep( 0.0, 0.55, l ) ) + ${v3(G.highlights)} * smoothstep( 0.45, 1.0, l );
	g = ${f(G.lift)} + g * ( 1.0 - ${f(G.lift)} );
	return pow( clamp( g, 0.0, 1.0 ), vec3( 2.2 ) );
}
`;
}

// ---- the same in JavaScript ([r, g, b] linear in, [r, g, b] linear screen out) ----
// (GLSL mat3(a, b, c) takes columns: M * v = a * v.x + b * v.y + c * v.z)
const mul = (cols, v) => [0, 1, 2].map((i) => cols[0][i] * v[0] + cols[1][i] * v[1] + cols[2][i] * v[2]);
const sat = (x) => Math.min(1, Math.max(0, x));
function aces(c, exposure) {
  const IN = [[0.59719, 0.076, 0.0284], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]];
  const OUT = [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]];
  let v = mul(IN, c.map((x) => (x * exposure) / 0.6));
  v = v.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  return mul(OUT, v).map(sat);
}
function agx(c, exposure) {
  const TO2020 = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956]];
  const FROM2020 = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]];
  const INSET = [[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]];
  const OUTSET = [[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]];
  const lo = -12.47393, hi = 4.026069;
  let v = mul(INSET, mul(TO2020, c.map((x) => x * exposure)));
  v = v.map((x) => sat((Math.log2(Math.max(x, 1e-10)) - lo) / (hi - lo)));
  v = v.map((x) => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; });
  v = mul(OUTSET, v).map((x) => Math.pow(Math.max(0, x), 2.2));
  return mul(FROM2020, v).map(sat);
}
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function gradeColor(c, G = GRADE) {
  const t = G.curve === 'aces' ? aces(c, G.exposure) : agx(c, G.exposure);
  let g = t.map((x) => Math.pow(Math.max(0, x), 1 / 2.2));
  g = g.map((x) => x + (x * x * (3 - 2 * x) - x) * G.contrast);
  const l = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  g = g.map((x) => l + (x - l) * G.saturation);
  const sh = 1 - smooth(0, 0.55, l), hl = smooth(0.45, 1, l);
  g = g.map((x, i) => x + G.shadows[i] * sh + G.highlights[i] * hl);
  g = g.map((x) => G.lift + x * (1 - G.lift));
  return g.map((x) => Math.pow(sat(x), 2.2));
}
// The scene light that the grade turns into a given screen colour (linear [r, g, b] out): found by steps.
export function lightFor(screen, G = GRADE) {
  let L = screen.slice();
  for (let i = 0; i < 200; i++) {
    const s = gradeColor(L, G);
    L = L.map((x, k) => Math.max(1e-5, x * Math.pow(screen[k] / Math.max(s[k], 1e-6), 0.7)));
  }
  return L;
}

// ---- putting it on ----
const STOCK = THREE.ShaderChunk.tonemapping_pars_fragment;
const STOCK_CUSTOM = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
// Installs the grade and switches the renderer to it (before the first frame: materials compile with it).
export function applyGrade(renderer, G = GRADE) {
  if (!STOCK.includes(STOCK_CUSTOM)) throw new Error('three.js has changed: CustomToneMapping was not found');
  THREE.ShaderChunk.tonemapping_pars_fragment = STOCK.replace(STOCK_CUSTOM, gradeGLSL(G));
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = G.exposure; // (the curves read it)
  return G;
}
// The vignette: a soft darkening towards the corners, as a CSS overlay just above the canvas (the HUD stays
// on top of it). Returns the element.
export function addVignette(canvas, G = GRADE) {
  if (typeof document === 'undefined' || !canvas) return null;
  const v = G.vignette, el = document.createElement('div');
  el.id = 'dessertVignette';
  el.style.cssText = `position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at center, rgba(${v.color},0) ${Math.round(v.size * 100)}%, rgba(${v.color},${v.strength}) 100%);`;
  canvas.after(el);
  return el;
}
