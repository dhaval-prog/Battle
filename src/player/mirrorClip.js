// A clip mirrored left to right (a Mixamo skeleton: bones named ...Left... / ...Right...): each bone's track moved
// to its twin on the other side, its turns mirrored across the body's middle (the x of the turn axis kept, y and z
// turned the other way; the bones' own axes are mirror images on the two sides) and the hips' moves sideways
// turned round. Used for the cover clips, made looking or stepping one way only (player/coverAnim.js).
import * as THREE from 'three';

const twin = (name) => name.replace(/Left|Right/g, (m) => (m === 'Left' ? 'Right' : 'Left'));

export function mirrorClip(clip, name = clip.name + '_m') {
  const tracks = clip.tracks.map((t) => {
    const v = Float32Array.from(t.values), path = t.name.slice(t.name.lastIndexOf('.') + 1);
    if (path === 'quaternion') for (let i = 0; i < v.length; i += 4) { v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2]; }
    else if (path === 'position') for (let i = 0; i < v.length; i += 3) v[i] = -v[i];
    const T = t.constructor;
    return new T(twin(t.name), Float32Array.from(t.times), v);
  });
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
