// Dessert, Phase 7: what is drawn into the sun's shadow map. Every mesh casts by default; a seen-only one
// (userData.ghost) that is flat on the ground (a mark, a patch, a lane's worn strip), so small its shadow is
// under a texel of the shadow map (or under its own neighbours), or hidden down a well, is left out of the
// shadow pass. It still receives shadows and is drawn as before: only the cost of drawing it a second time, for
// a shadow nobody could see, goes. Solid things (walls, roofs, trunks, poles, stalls) always cast.
import * as THREE from 'three';

export const SHADOW_RULE = {
  flat: 0.08,  // m: a seen-only mesh no taller than this lying on the ground (marks, rugs, patches, paving) casts
               // nothing (a row of window sills, as flat but up a wall, still casts)
  ground: 0.12, // m: how near its underside is to the ground for that
  small: 0.22, // m: nor one whose largest side is under this (pegs, hinges, insulator pins, pebbles)
  hidden: /_(water|lining)_trim$/, // (down a well's shaft)
};

const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3();
// Whether a mesh should cast a shadow (by the rule above). heightAt(x, y): the ground (plan metres).
export function casts(m, heightAt = () => 0, R = SHADOW_RULE) {
  if (!m.userData.ghost) return true;
  if (R.hidden.test(m.name) || /_mark(_trim)?$/.test(m.name)) return false;
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).getSize(size);
  box.getCenter(mid);
  if (size.y <= R.flat && box.min.y - heightAt(mid.x, -mid.z) < R.ground) return false;
  return Math.max(size.x, size.y, size.z) >= R.small;
}

// Applies the rule to everything under `obj` (the village, or one rebuilt building, tree or item).
// Returns { casting, dropped }.
export function pruneShadows(obj, heightAt, R = SHADOW_RULE) {
  let casting = 0, dropped = 0;
  obj.traverse((m) => {
    if (!m.isMesh || !m.castShadow) return;
    if (casts(m, heightAt, R)) casting++; else { m.castShadow = false; dropped++; }
  });
  return { casting, dropped };
}
