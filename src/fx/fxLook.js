// One look for the effects (smoke, dust, flashes, sparks), so they belong to the same late-afternoon world
// (world/look.js LOOK.sun: warm, low): every smoke and dust colour goes through the same warm grade, the dust a
// bullet kicks off a surface is the dust a foot kicks off it (fx/moveDust.js DUST_OF), and every flash (muzzle,
// blast, sparks) runs through the same hot ramp, white to amber to orange.
export const FX_LOOK = {
  grade: [1.0, 0.965, 0.9], // the warm sunlight every smoke and dust colour is seen in
  smoke: {
    dense: [0.97, 0.955, 0.93], // a smoke grenade's thick middle
    thin: [0.8, 0.79, 0.775], // as it thins out
    barrel: [0.9, 0.885, 0.86], // a gun's barrel smoke
  },
  impactLift: 0.55, // a bullet's puff: how far from the surface's dust towards its lighter fading colour
  flash: {
    ramp: [[0, [255, 252, 240], 1], [0.12, [255, 238, 200], 0.95], [0.35, [255, 205, 120], 0.45], [0.7, [255, 160, 64], 0.12], [1, [255, 140, 48], 0]],
    light: 0xffd2a0, // a blast's flash light
    glow: 0xff7a30, // and the fire's glow after it
  },
};

export const grade = (c) => c.map((v, i) => +(v * FX_LOOK.grade[i]).toFixed(3));
export const mix = (a, b, t) => a.map((v, i) => +(v + (b[i] - v) * t).toFixed(3));
// The flash ramp as canvas gradient stops: [[offset, 'rgba(...)'], ...].
export const flashStops = () => FX_LOOK.flash.ramp.map(([o, [r, g, b], a]) => [o, `rgba(${r},${g},${b},${a})`]);
