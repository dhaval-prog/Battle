// The original cyborg, with the home screen's Customize character choices on it (the CPU soldiers get them at
// random). What can be chosen is in player/lookData.js; here it's put on a character:
//
//   dressUp(root, look, { model, limbs }) -> api: api.set(look) changes it all at once; api.setTeam(hex | null) puts the
//   team's armband on (or takes it off); api.setHidden(on) hides the Rookie's hair (the camera over the sight);
//   api.update() does nothing.
//
// The cyborg's own hair, face, skin and clothes are always as they are; on top of them:
//  - robot or human limbs (player/lookLimbs.js): a geometry per mix, shared;
//  - painted on the body in its shader (player/lookPaint.js): the metal's finish and the team's armband;
//  - the Rookie's hair, clothes and shoes (player/wear.js: on the body already, hidden; shown as picked).
import { fixLook, option, ROBOT_PARTS, wearOf } from './lookData.js';
import { wearLook } from './wear.js';
import { lookUniforms, patchLook } from './lookPaint.js';
import { limbGeometry } from './lookLimbs.js';

export * from './lookData.js';

const FINISH_ROUGH = { gunmetal: 0.8, chrome: 0.35, black: 0.7, gold: 0.45 };

// limbs: the robot or human limbs are swapped (only on the original cyborg, the model player/lookLimbs.js is made for:
// it takes the robot parts to be its left arm and left shin, and mirrors a shin or arm across from the other side).
// Any other character keeps its own arms and legs; only the finish and the armband are painted on.
export function dressUp(root, look, { model = root, limbs = true } = {}) {
  const U = lookUniforms();
  let body = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !o.userData.outline && /body/i.test(o.name)) body ??= o; });
  if (!body) return null;
  // The paint on the body's own materials (not its outline's: it has nothing to paint).
  const done = new Set();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.outline || o.geometry !== body.geometry) return;
    for (const m of [].concat(o.material)) if (!done.has(m)) { done.add(m); patchLook(m, U); }
  });
  let robotKey = '', teamHex = null;
  let wears = false; root.traverse((o) => { if (o.userData.wear) wears = true; });
  const showWear = () => {
    wearLook(model, wearOf(api.look));
    if (api.hidden) model.traverse((o) => { if (o.userData.wear?.startsWith('hair')) o.visible = false; });
  };

  const api = {
    look: null,
    hidden: false,
    set(l) {
      l = fixLook(l);
      api.look = l;
      // Robot or human limbs: another geometry for the body (and its outline and silhouette), and the light one
      // for far away (player/soldierlod.js) made again for it.
      const rk = ROBOT_PARTS[l.robot].join('');
      if (limbs && rk !== robotKey) {
        robotKey = rk;
        const old = body.geometry, next = limbGeometry(body, ROBOT_PARTS[l.robot]);
        if (next !== old) {
          root.traverse((o) => { if (o.isMesh && (o.geometry === old || o.geometry.userData?.lowOf === old)) o.geometry = next; });
          model.userData.detail?.swap?.(old, next);
        }
      }
      if (wears) showWear();
      const fin = option('finish', l.finish);
      U.lkFinishOn.value = fin.color ? 1 : 0; if (fin.color) U.lkFinish.value.set(fin.color); U.lkFinishRough.value = FINISH_ROUGH[l.finish] ?? 1;
    },
    setTeam(hex) {
      teamHex = hex ?? null;
      U.lkTeamOn.value = teamHex == null ? 0 : 1;
      if (teamHex != null) U.lkTeam.value.setHex(teamHex);
    },
    get team() { return teamHex; },
    setHidden(on) { api.hidden = on; if (wears) showWear(); }, // (the camera over the sight: the Rookie's hair goes with the face)
    update() {},
  };
  api.set(look);
  return api;
}
