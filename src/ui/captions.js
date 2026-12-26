// Sound captions (Settings › Sound captions): the sounds that matter in a fight, written at the bottom of the view
// with where they came from: "Gunfire · behind left", "Footsteps · right", "Grenade beeping · ahead".
// Only sounds out in the world (with a place); your own gun, steps and the menus are left out. One line per kind:
// a repeat refreshes it (and its direction) instead of stacking.
import { soundHook } from '../fx/audio.js';

// Which sounds get a caption, and what it says. (Prefix matches end in '_'.)
export const CAPTIONS = {
  gun: 'Gunfire', pistol: 'Gunfire', smg: 'Gunfire', toaster: 'Toast popping', sniper: 'Sniper shot', shotgun: 'Shotgun',
  boom: 'Explosion', boomNear: 'Explosion', boomFar: 'Distant explosion',
  beep: 'Grenade beeping', pinPull: 'Grenade pin pulled', nadeBounce: 'Grenade bouncing', stickSlap: 'Sticky grenade',
  whiz: 'Bullet passing', crack: 'Bullet passing',
  step_: 'Footsteps', run_: 'Running', sprint_: 'Sprinting',
  magOut: 'Reloading', rackBack: 'Reloading', slideBack: 'Reloading', boltUp: 'Reloading', shellIn: 'Reloading', cellOut: 'Reloading',
  glass: 'Glass breaking', treeFall: 'Tree falling', collapse: 'Something collapsing', rockBreak: 'Rock breaking',
  inject: 'Someone healing', rollThud: 'Someone rolling', land: 'Someone landing',
};
const LIFE = 2.2; // s a caption stays after its sound
const NEED_PLACE = new Set(['whiz', 'crack', 'boom', 'boomNear', 'boomFar']); // (these also without a place)

// The caption for a sound name, or null.
export function captionOf(name) {
  if (CAPTIONS[name]) return CAPTIONS[name];
  for (const k in CAPTIONS) if (k.endsWith('_') && name.startsWith(k)) return CAPTIONS[k];
  return null;
}

// Where a place is, seen from the camera: 'ahead', 'behind left', 'right' ... (8 ways). cam: { position, matrixWorld }.
export function directionOf(pos, camera) {
  const e = camera.matrixWorld.elements; // column 0: right, column 2: back
  const dx = pos.x - camera.position.x, dz = pos.z - camera.position.z, d = Math.hypot(dx, dz);
  if (d < 1.5) return 'close';
  const r = (dx * e[0] + dz * e[2]) / d, f = -(dx * e[8] + dz * e[10]) / d;
  const a = Math.atan2(r, f) * 180 / Math.PI; // 0 ahead, + right
  const ways = ['ahead', 'ahead right', 'right', 'behind right', 'behind', 'behind left', 'left', 'ahead left'];
  return ways[((Math.round(a / 45) % 8) + 8) % 8];
}

export function createCaptions(layer = document.body, isOn = () => true) {
  const box = document.createElement('div');
  box.id = 'captions';
  box.setAttribute('aria-live', 'polite');
  layer.appendChild(box);
  const lines = new Map(); // caption -> { el, life }
  soundHook.fn = (name, pos, camera) => {
    if (!isOn()) return;
    const text = captionOf(name);
    if (!text || (!pos && !NEED_PLACE.has(name))) return;
    const where = pos && camera ? directionOf(pos, camera) : '';
    let l = lines.get(text);
    if (!l) { const el = document.createElement('div'); el.className = 'cap'; box.appendChild(el); l = { el, life: 0 }; lines.set(text, l); }
    l.el.textContent = where ? `${text} · ${where}` : text;
    l.life = LIFE;
    l.el.classList.remove('fade');
  };
  return {
    update(dt) {
      for (const [k, l] of lines) {
        if ((l.life -= dt) <= 0) { l.el.remove(); lines.delete(k); } else if (l.life < 0.5) l.el.classList.add('fade');
      }
    },
    reset() { for (const l of lines.values()) l.el.remove(); lines.clear(); },
  };
}
