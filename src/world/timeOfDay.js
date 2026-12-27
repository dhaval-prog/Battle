// Times of day (Settings › Time of day), each tuned by hand for the room map (the one map: the town and the forest
// inside it): the sun's colour, strength and height (its height sets how long the shadows run), the sky and
// camera fill, the exposure, the haze towards and away from the sun, the room's distance haze, the player's rim
// light, and the warm grade every smoke and dust takes (fx/fxLook.js). The sun stays on the window side, so its
// shafts still come in through the window and the balcony door.
// Lighting that never moves is baked once a match (fx/bakedAO.js: the ambient occlusion and contact shadows under
// furniture, props and buildings); the sun's shadows are drawn live, so they follow the time of day.
// Applied once, before the lights are made (a change takes effect on the next load).
import { LOOK } from './look.js';
import { SUN } from '../fx/sunLit.js';
import { DECOR } from './decor.js';
import { FX_LOOK } from '../fx/fxLook.js';

export const TIMES = {
  // The game's own: a warm, low sun about 43° up, long crisp shadows across the room.
  afternoon: null,
  // Morning: a paler, higher sun (about 55° up), shorter shadows, a cooler, brighter sky, little haze.
  morning: {
    sun: { color: 0xfff0d8, intensity: 3.9, offset: [-18, 42, -24] },
    sky: { color: 0xdbe6ff, ground: 0x6f6658, intensity: 1.0 },
    fill: { color: 0xc8daff, intensity: 0.33 },
    exposure: 1.0,
    rim: 0xfff0d6,
    warm: { r: 1.0, g: 0.9, b: 0.76 }, cool: { r: 0.9, g: 0.96, b: 1.06 },
    haze: 0xe4e2dc,
    grade: [1.0, 0.985, 0.96],
  },
  // Dusk: an orange sun about 25° up, very long shadows, a violet sky in the shade, a warm haze.
  dusk: {
    sun: { color: 0xff9a5c, intensity: 3.5, offset: [-30, 17, -23] },
    sky: { color: 0xb4b6e6, ground: 0x4c3d38, intensity: 0.78 },
    fill: { color: 0xa2b4ff, intensity: 0.42 },
    exposure: 1.06,
    rim: 0xffb27a,
    warm: { r: 1.0, g: 0.68, b: 0.42 }, cool: { r: 0.8, g: 0.86, b: 1.12 },
    haze: 0xe6c2a2,
    grade: [1.0, 0.93, 0.84],
    lights: 1, // (the street's lights on: world/street/index.js, lamps, windows)
  },
};
export const TIME_NAMES = ['afternoon', 'morning', 'dusk'];
// How much the town's own lights are on (0 by day, 1 at dusk): the street's signs and lit faces, the lamps' glow,
// the windows' rooms (read when they're made)
export const LIGHTS = { k: 0 };

// Pick the time (a name, or 'random') and put it into the look. Returns the time used.
export function applyTimeOfDay(name = 'afternoon', random = Math.random) {
  const t = name === 'random' ? TIME_NAMES[Math.floor(random() * TIME_NAMES.length)] : TIMES[name] !== undefined ? name : 'afternoon';
  const T = TIMES[t];
  LIGHTS.k = T?.lights ?? 0;
  if (!T) return t;
  Object.assign(LOOK.sun, T.sun);
  Object.assign(LOOK.sky, T.sky);
  Object.assign(LOOK.fill, T.fill);
  LOOK.exposure = T.exposure;
  LOOK.rim.color = T.rim;
  Object.assign(SUN.warm, T.warm); Object.assign(SUN.cool, T.cool);
  DECOR.haze.color = T.haze;
  FX_LOOK.grade = T.grade;
  return t;
}
