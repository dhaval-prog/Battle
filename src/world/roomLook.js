// The room's furniture made to look lived with, in its materials' shaders (main.js, once the room's toon and
// watercolour passes are on and before the furniture's fades are made, so the fades carry it too):
//  - The sofas' fabric: a fine basket weave (faded out with distance, so it never shimmers), heathered fibres and
//    pilling; the seats worn paler where people sit, darker in the crease at the back of each seat; the arms'
//    tops greyed where hands rest; a sun-faded patch on the back sofa's backrest, where the window's light falls.
//  - The wood (the TV unit and the sofas' frames): grain running along each board (ring lines and fine streaks),
//    scratches on the tops, the TV unit's front top edge worn through to paler wood, kick scuffs low on its front,
//    a chip out of its top edge, and a lacquer sheen that comes up at grazing angles.
//  - The curtains: they move a little, as if in a draught from the balcony door (more at the hem than the rod).
// World metres (the room is about 24.5 game metres to a real one).
//   roomLook(room) -> { update(dt) }
import * as THREE from 'three';

export const ROOM_LOOK = {
  fabric: { weave: 0.1, heather: 0.1, pill: 0.06, seatY: 10.6, armY: 14.5, wear: 0.55, crease: 0.22, grime: 0.16, sun: 0.55 },
  wood: { grain: 0.12, edge: 0.7, sheen: 0.09, unit: { front: 47.9, top: 13.6, z0: -33, z1: 15.8 }, chip: [13.6, -6.2] },
  curtain: { amp: 0.45, speed: 0.55, rod: 61 }, // (game m at the hem; how fast; the rod's height)
};

const NOISE = `
float rlH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rlN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rlH(i), rlH(i + vec3(1, 0, 0)), f.x), mix(rlH(i + vec3(0, 1, 0)), rlH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(rlH(i + vec3(0, 0, 1)), rlH(i + vec3(1, 0, 1)), f.x), mix(rlH(i + vec3(0, 1, 1)), rlH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
const f = (v) => (+v).toFixed(3);
const time = { value: 0 };

// A copy of a material with more shader: its own touches (an outline, the watercolour wash) kept, ours after.
function chain(mat, key, { vertex = '', displace = '', frag = '', end = '' }) {
  const m = mat.clone(), prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : mat.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.rlTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float rlTime;\nvarying vec3 vRL;\nvarying vec3 vRLN;\n' + vertex)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + displace)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvRL = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRLN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRL;\nvarying vec3 vRLN;\n' + NOISE)
      .replace('#include <map_fragment>', '#include <map_fragment>\n{\n' + frag + '\n}')
      .replace('#include <tonemapping_fragment>', '{\n' + end + '\n}\n#include <tonemapping_fragment>');
  };
  m.customProgramCacheKey = () => pk + '|' + key;
  return m;
}

function fabric() {
  const F = ROOM_LOOK.fabric;
  return `
  vec3 P = vRL, N = normalize(vRLN), an = abs(N);
  vec2 q = an.y > 0.6 ? P.xz : (an.x > an.z ? P.zy : P.xy);
  float fw = clamp(length(fwidth(q)) * 8.0, 0.0, 1.0);
  float weave = sin(q.x * 57.0) * sin(q.y * 57.0) * (1.0 - fw); // (the basket weave, gone where it would shimmer)
  float heather = rlN(P * 2.7) - 0.5, pill = smoothstep(0.72, 0.9, rlN(P * 6.0));
  vec3 c = diffuseColor.rgb * (1.0 + weave * ${f(F.weave)} + heather * ${f(F.heather)} - pill * ${f(F.pill)});
  float up = smoothstep(0.55, 0.8, N.y);
  float seat = up * (1.0 - smoothstep(0.3, 1.2, abs(P.y - ${f(F.seatY)})));
  float worn = smoothstep(0.35, 0.75, rlN(vec3(P.x * 0.09, 0.0, P.z * 0.09)));
  c = mix(c, c * 1.2 + 0.015, seat * worn * ${f(F.wear)});
  // (the crease at the back of each seat: the back sofa's along its backrest, the left sofa's along its own)
  float crease = P.x < 6.0 && P.z < -27.0 ? 1.0 - smoothstep(0.0, 1.6, P.z + 41.6) : (P.x < -33.0 ? 1.0 - smoothstep(0.0, 1.6, P.x + 47.6) : 0.0);
  c *= 1.0 - seat * crease * ${f(F.crease)};
  float arm = up * (1.0 - smoothstep(0.2, 0.9, abs(P.y - ${f(F.armY)})));
  c *= 1.0 - arm * ${f(F.grime)} * (0.6 + 0.4 * rlN(P * 0.8));
  float sun = smoothstep(-38.0, -30.0, P.x) * (1.0 - smoothstep(2.0, 9.0, P.x)) * (1.0 - smoothstep(-44.0, -40.5, P.z)) * smoothstep(14.0, 19.0, P.y);
  sun *= 0.7 + 0.3 * rlN(P * 0.3);
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, mix(vec3(l), c, 0.55) * 1.25 + vec3(0.035, 0.028, 0.015), sun * ${f(F.sun)});
  diffuseColor.rgb = c;`;
}

function wood() {
  const W = ROOM_LOOK.wood, U = W.unit;
  return {
    frag: `
  vec3 P = vRL, N = normalize(vRLN), an = abs(N);
  // across and along the grain: boards run along z (tops and fronts); the panels facing z, up
  float a = an.y > 0.6 ? P.x : (an.x > an.z ? P.y : P.x), b = an.z >= an.x && an.z >= an.y ? P.y : P.z;
  float ring = a * 2.6 + rlN(vec3(a * 0.5, b * 0.05, 3.0)) * 4.0;
  float stripes = smoothstep(0.35, 0.65, fract(ring)), streak = rlN(vec3(a * 22.0, b * 0.5, 7.0));
  vec3 c = diffuseColor.rgb * (0.92 + ${f(W.grain)} * stripes + 0.08 * (streak - 0.5));
  bool unit = P.z > ${f(U.z0)} && P.z < ${f(U.z1)} && P.x > ${f(U.front - 1.0)};
  // scratches on the tops
  float s = 0.0;
  if (an.y > 0.6) { vec2 r1 = mat2(0.8, 0.6, -0.6, 0.8) * P.xz, r2 = mat2(0.34, -0.94, 0.94, 0.34) * P.xz;
    s = smoothstep(0.86, 0.93, rlN(vec3(r1.x * 9.0, r1.y * 0.12, 1.0))) + smoothstep(0.88, 0.94, rlN(vec3(r2.x * 11.0, r2.y * 0.1, 2.0))); }
  c = mix(c, c * 1.3 + 0.04, clamp(s, 0.0, 1.0) * 0.45);
  if (unit) {
    // its front top edge worn pale, kicked low on the front, a chip out of the top edge
    float e = (1.0 - smoothstep(0.0, 0.4, abs(P.x - ${f(U.front)}))) * (1.0 - smoothstep(0.0, 0.4, ${f(U.top)} - P.y));
    c = mix(c, c * 1.35 + 0.06, e * ${f(W.edge)} * (0.5 + 0.5 * rlN(P * 1.3)));
    float kick = step(0.6, -N.x) * (1.0 - smoothstep(0.3, 1.6, P.y)) * smoothstep(0.55, 0.8, rlN(vec3(P.z * 0.8, P.y * 3.0, 4.0)));
    c *= 1.0 - kick * 0.28;
    float d = length(vec2(P.y - ${f(W.chip[0])}, P.z - ${f(W.chip[1])})) + (rlN(P * 4.0) - 0.5) * 0.12;
    float near = 1.0 - smoothstep(0.2, 0.9, abs(P.x - ${f(U.front)}));
    c = mix(c, vec3(0.86, 0.72, 0.52), near * (1.0 - smoothstep(0.26, 0.3, d)));
    c *= 1.0 - near * 0.35 * smoothstep(0.24, 0.29, d) * (1.0 - smoothstep(0.3, 0.38, d));
  }
  diffuseColor.rgb = c;`,
    end: `
  vec3 N = normalize(vRLN), V = normalize(cameraPosition - vRL);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 r = reflect(-V, N);
  gl_FragColor.rgb += vec3(1.0, 0.9, 0.74) * ${f(W.sheen)} * fr * (0.6 + 0.4 * max(r.y, 0.0));`,
  };
}

function curtain() {
  const C = ROOM_LOOK.curtain;
  return `
  {
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    float hang = clamp((${f(C.rod)} - wp.y) / ${f(C.rod)}, 0.0, 1.0);
    hang *= hang;
    float t = rlTime * ${f(C.speed)};
    vec3 off = vec3(sin(wp.x * 0.21 + t * 1.3) * 0.35, 0.0, sin(wp.x * 0.13 - t) + 0.5 * sin(wp.x * 0.37 + t * 1.7)) * ${f(C.amp)} * hang;
    float s2 = dot(modelMatrix[0].xyz, modelMatrix[0].xyz);
    transformed += transpose(mat3(modelMatrix)) * off / s2;
  }`;
}

export function roomLook(room) {
  const done = new Map(), W = wood();
  const make = (m) => {
    if (!m?.isMeshToonMaterial) return m;
    if (done.has(m)) return done.get(m);
    let n = m;
    if (m.name === 'sofa_fabric') n = chain(m, 'rl-fabric', { frag: fabric() });
    else if (/^tv_unit_wood_(side|top)$/.test(m.name)) n = chain(m, 'rl-wood', W);
    else if (/^curtain_(blackout|lining)$/.test(m.name)) n = chain(m, 'rl-curtain', { displace: curtain() });
    done.set(m, n);
    return n;
  };
  room.traverse((o) => {
    if (!o.isMesh || o.userData.outline) return;
    o.material = Array.isArray(o.material) ? o.material.map(make) : make(o.material);
  });
  return { update(dt) { time.value = (time.value + dt) % 10000; } };
}
