// The cyborg made your own (the home screen's Customize character panel; the CPU soldiers get looks at random).
// What a look can be is in player/lookData.js; here it's put on a character:
//
//   dressUp(root, look, { model }) -> api: api.set(look) changes it all at once; api.setTeam(hex | null) puts the
//   team's armband on (or takes it off); api.update(dt, lite) moves the hair (lite: a soldier far away, drawn
//   simpler); api.setHidden(on): first person (what's on the head isn't drawn).
//
//  - painted on the body and face in their shaders (player/lookPaint.js): skin, tattoos, beard, eyes, hair colour,
//    the clothes and their patterns, footwear, gloves, the armband, the metal's finish, the build;
//  - robot or human limbs (player/lookLimbs.js): a geometry per mix, shared;
//  - meshes (player/lookParts.js): the hair, headwear, glasses, the face cover, a watch, dog tags, a collar and
//    rolled cuffs, each fixed to its bone; their shapes are made once and shared by every soldier;
//  - the height: the model a little smaller or bigger (only how it looks: the body that's shot is the same).
import * as THREE from 'three';
import { FIELDS, fixLook, option, ROBOT_PARTS } from './lookData.js';
import { lookUniforms, patchLook } from './lookPaint.js';
import { limbGeometry } from './lookLimbs.js';
import { skull, toBone, hairMaterials, hairGeometry, headwearGeometry, glassesGeometry, watchGeometry, tagsGeometry, collarGeometry, cuffGeometry, faceCover } from './lookParts.js';

export * from './lookData.js';

const INDEX = (k, v) => Math.max(0, FIELDS.find((f) => f.key === k).options.findIndex((o) => o.key === v));
const SHAVED = new Set(['buzz', 'mohawk', 'spiky', 'bald', 'crew']); // (the model's own hair shaved off under these)
const UNDER_HAT = new Set(['mohawk', 'spiky', 'afro']); // (hidden under a cap, beanie or bandana)
const HEIGHT = { short: 0.95, average: 1, tall: 1.05 };
const BUILD = { slim: -1, regular: 0, bulky: 1 };
const FINISH_ROUGH = { gunmetal: 0.8, chrome: 0.35, black: 0.7, gold: 0.45 };
const BEARD = { own: 0, none: 1, stubble: 2, full: 3, goatee: 4 }, TATTOO = { both: 3, left: 1, right: 2, none: 0 };

// Shapes made once per model (by its base geometry) and shared by every soldier: key -> geometry in its bone's frame.
const shared = new WeakMap();
function sharedShape(body, key, make) {
  const base = body.geometry.userData.lookBase ?? body.geometry;
  let m = shared.get(base);
  if (!m) shared.set(base, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key);
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();

export function dressUp(root, look, { model = root } = {}) {
  const U = lookUniforms();
  let body = null, face = null;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData.outline) return;
    if (/body/i.test(o.name)) body ??= o;
    else if (/face/i.test(o.name)) face ??= o;
  });
  if (!body) return null;
  // The paint on the body's and face's own materials; the outlines take the build too.
  const done = new Set();
  root.traverse((o) => {
    if (!o.isMesh || (o.geometry !== body.geometry && o.geometry !== face?.geometry)) return;
    for (const m of [].concat(o.material)) if (!done.has(m)) { done.add(m); patchLook(m, U, !o.userData.outline); }
  });
  const bones = body.skeleton.bones, bone = (n) => bones.find((b) => b.name.endsWith(n));
  const B = { head: bone('Head'), chest: bone('Spine2'), armL: bone('LeftArm'), armR: bone('RightArm'), foreL: bone('LeftForeArm'), foreR: bone('RightForeArm') };
  const S = skull(body);
  const baseScale = model.scale.clone();
  // Materials: this soldier's own (colours change in place).
  const hm = hairMaterials();
  const cloth = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const gear = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.12, metalness: 0.6 });
  const parts = { head: [], body: [], small: [] }; // (head: hidden in first person; small: hidden far away)
  let sig = '', robotKey = '', teamHex = null, hairStrands = null;

  const mesh = (geo, mat, parent, group, shadow = true) => {
    if (!geo || !parent) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = 'look_part'; m.castShadow = shadow; m.receiveShadow = false; m.frustumCulled = false; m.renderOrder = 2; // (with the body: after the player's silhouette)
    m.raycast = () => {}; // (shots hit the body)
    parent.add(m); parts[group].push(m);
    return m;
  };
  const clear = () => {
    for (const list of Object.values(parts)) { for (const m of list) m.parent?.remove(m); list.length = 0; }
    hairStrands = null;
  };

  function build(l) {
    clear();
    const hat = l.headwear !== 'none' && l.headwear !== 'headband';
    const balaclava = l.mask === 'balaclava';
    // The hair.
    if (B.head && l.hair !== 'own' && l.hair !== 'bald' && !balaclava && !(hat && UNDER_HAT.has(l.hair))) {
      const h = sharedShape(body, 'hair:' + l.hair, () => {
        const g = hairGeometry(l.hair, S);
        for (const k of ['strands', 'cap', 'solid']) if (g[k]) toBone(g[k], body, B.head);
        return g;
      });
      hairStrands = mesh(h.strands, hm.strands, B.head, 'head');
      mesh(h.cap, hm.cap, B.head, 'head');
      mesh(h.solid, hm.solid, B.head, 'head');
    }
    // On the head.
    if (B.head && l.headwear !== 'none' && !balaclava) mesh(sharedShape(body, 'hw:' + l.headwear, () => toBone(headwearGeometry(l.headwear, S), body, B.head)), gear, B.head, 'head');
    if (B.head && l.glasses === 'shades') {
      const g = sharedShape(body, 'glasses', () => { const x = glassesGeometry(S); toBone(x.lens, body, B.head); toBone(x.frame, body, B.head); return x; });
      mesh(g.lens, dark, B.head, 'head', false); mesh(g.frame, metal, B.head, 'head', false);
    }
    if (face && l.mask !== 'none') {
      const geo = sharedShape(body, 'cover:' + l.mask, () => faceCover(face, l.mask, S));
      const m = new THREE.SkinnedMesh(geo, gear);
      m.bind(face.skeleton, face.bindMatrix);
      m.name = 'look_part'; m.castShadow = true; m.frustumCulled = false; m.renderOrder = 2; m.raycast = () => {};
      face.parent.add(m); parts.head.push(m);
    }
    // On the arms and chest.
    if (B.foreL && l.watch === 'watch') {
      const w = sharedShape(body, 'watch', () => { const x = watchGeometry(); for (const k in x) toBone(x[k], body, B.foreL); return x; });
      mesh(w.strap, gear, B.foreL, 'small', false); mesh(w.face, metal, B.foreL, 'small', false); mesh(w.glass, dark, B.foreL, 'small', false);
    }
    if (B.chest && l.tags === 'tags') mesh(sharedShape(body, 'tags', () => toBone(tagsGeometry(), body, B.chest)), metal, B.chest, 'small', false);
    if (B.chest && (l.top === 'shirt' || l.top === 'rolled')) mesh(sharedShape(body, 'collar', () => toBone(collarGeometry(), body, B.chest)), cloth, B.chest, 'body');
    // The sleeves' rolled ends: a T-shirt's on the upper arms, rolled shirt sleeves on the forearms.
    const cuff = l.top === 'tshirt' ? { x: 33, y: 144.2, z: -2.6, ry: 5.3, rz: 6.9, L: B.armL, R: B.armR } : l.top === 'rolled' ? { x: 55, y: 143.8, z: -2.8, ry: 4.9, rz: 5.3, L: B.foreL, R: B.foreR } : null;
    if (cuff) for (const [s, b] of [[1, cuff.L], [-1, cuff.R]]) {
      mesh(sharedShape(body, `cuff:${l.top}:${s}`, () => toBone(cuffGeometry(s * cuff.x, cuff.y, cuff.z, cuff.ry, cuff.rz), body, b)), cloth, b, 'small', false);
    }
    for (const m of parts.head) m.visible = !api.hidden;
  }

  const api = {
    look: null,
    hidden: false,
    set(l) {
      l = fixLook(l);
      api.look = l;
      // Robot or human limbs: another geometry for the body (and its outline and silhouette), and the light one
      // for far away (player/soldierlod.js) made again for it.
      const rk = ROBOT_PARTS[l.robot].join('');
      if (rk !== robotKey) {
        robotKey = rk;
        const old = body.geometry, next = limbGeometry(body, ROBOT_PARTS[l.robot]);
        if (next !== old) {
          root.traverse((o) => { if (o.isMesh && (o.geometry === old || o.geometry.userData?.lowOf === old)) o.geometry = next; });
          model.userData.detail?.swap?.(old, next);
        }
      }
      // The paint.
      U.lkTop.value = INDEX('top', l.top); U.lkTopPat.value = INDEX('topPattern', l.topPattern); U.lkTopColor.value.set(l.topColor);
      U.lkBottom.value = INDEX('bottom', l.bottom); U.lkBottomPat.value = INDEX('bottomPattern', l.bottomPattern); U.lkBottomColor.value.set(l.bottomColor);
      U.lkHairColor.value.set(l.hairColor);
      U.lkShave.value = SHAVED.has(l.hair) || l.mask === 'balaclava' ? 1 : 0;
      U.lkSkinOn.value = l.skin === 'own' ? 0 : 1; U.lkSkin.value.set(option('skin', l.skin).color);
      U.lkEyeOn.value = l.eyes === 'own' ? 0 : 1; U.lkEye.value.set(option('eyes', l.eyes).color);
      U.lkBeard.value = l.mask === 'balaclava' ? 0 : BEARD[l.beard]; U.lkTattoo.value = TATTOO[l.tattoos];
      U.lkShoes.value = INDEX('shoes', l.shoes); U.lkShoeColor.value.set(l.shoeColor);
      U.lkGloves.value = INDEX('gloves', l.gloves); U.lkGearColor.value.set(l.gearColor);
      const fin = option('finish', l.finish);
      U.lkFinishOn.value = fin.color ? 1 : 0; if (fin.color) U.lkFinish.value.set(fin.color); U.lkFinishRough.value = FINISH_ROUGH[l.finish] ?? 1;
      U.lkBuild.value = BUILD[l.build];
      model.scale.copy(baseScale).multiplyScalar(HEIGHT[l.height]);
      // Colours of the meshes.
      hm.color(l.hairColor); cloth.color.set(l.topColor); gear.color.set(l.gearColor);
      // The meshes, made again only when what's worn changes.
      const s = ['hair', 'headwear', 'glasses', 'mask', 'watch', 'tags', 'top'].map((k) => l[k]).join('|');
      if (s !== sig) { sig = s; build(l); }
    },
    setTeam(hex) {
      teamHex = hex ?? null;
      U.lkTeamOn.value = teamHex == null ? 0 : 1;
      if (teamHex != null) U.lkTeam.value.setHex(teamHex);
    },
    get team() { return teamHex; },
    setHidden(on) { api.hidden = on; for (const m of parts.head) m.visible = !on; },
    // The hair's sway: a spring lagging the head, in the head's own frame; far away (lite), the strands and the
    // small things aren't drawn (the hair's cap is).
    update(dt, lite) {
      for (const m of parts.small) m.visible = !lite;
      if (hairStrands) hairStrands.visible = !lite && !api.hidden;
      if (lite || !B.head || dt <= 0 || !hairStrands) return;
      const h = (api._spring ??= { p: null, v: new THREE.Vector3(), last: new THREE.Vector3(), wave: 0 });
      const head = B.head.getWorldPosition(_v1);
      if (!h.p) { h.p = head.clone(); h.last.copy(head); }
      const vel = _v2.subVectors(head, h.last).divideScalar(dt);
      h.last.copy(head);
      const acc = _v3.subVectors(head, h.p).multiplyScalar(150).addScaledVector(_v4.subVectors(h.v, vel), -8);
      h.v.addScaledVector(acc, dt); h.p.addScaledVector(h.v, dt);
      const off = _v3.subVectors(h.p, head).addScaledVector(vel, -0.006);
      if (off.length() > 0.06) { off.setLength(0.06); h.p.copy(head).add(off); }
      // (into the head bone's frame: the world offset with its turn and scale taken out)
      const inv = (api._inv ??= new THREE.Matrix3()).setFromMatrix4(B.head.matrixWorld).invert();
      hm.U.uSway.value.copy(off).applyMatrix3(inv);
      const speed = Math.hypot(vel.x, vel.z);
      h.wave += (Math.min(1, speed / 5) - h.wave) * Math.min(1, dt * 4);
      hm.U.uWave.value.set(0.012 * h.wave, 0, 0.006 * h.wave).applyMatrix3(inv);
      hm.U.uT.value += dt;
    },
  };
  api.set(look);
  return api;
}
