// Prone (lying down) clips: public/models/prone.glb (tools/convert.mjs prone, from Prone.Animation.zip in the
// Map-Oldhouse1 release), added to the soldier's own clips by bone name.
//  crouch_to_prone            getting down (played backwards to get up)
//  prone_idle                 lying still, rifle up
//  prone_lookaround_left_turn a look round now and then while lying still
//  prone_forward              crawling (backwards: played in reverse)
//  prone_left_turn / _right_  turning on the spot
//  prone_firing_rifle         shooting the rifle (short kick, quick shots)
//  prone_firing_rifle_2       shooting the shotgun (a bigger kick, slower)
//  prone_reloading            changing the magazine
//  prone_throw_grenade        throwing a grenade from the ground (throw_grenade in the file)
import * as THREE from 'three';

// Crawl: the clip moves 0.58 m in 2.33 s (0.25 m/s); played faster to match the game's crawl speed.
export const PRONE = { crawl: 0.42, clipCrawl: 0.25, turnRate: 1.6, lookEvery: 8 };
// Grenade throw timing in prone_throw_grenade (clip seconds): the right hand reaches the belt, the arm
// is drawn back (it waits there while the button is held), lets go at the top of the swing.
export const PRONE_TOSS = { grab: 0.5, hold: 1.7, release: 2.05 };

const _q0 = new THREE.Quaternion(), _qN = new THREE.Quaternion(), _d = new THREE.Quaternion(), _q = new THREE.Quaternion(), _I = new THREE.Quaternion();

// Renames the throw, and makes the turning clips loop without a jump: the hips end the clip turned a
// little from where they started, so that turn is taken out bit by bit (the game turns the body itself).
export function prepareProneClips(clips) {
  for (const c of clips) {
    if (c.name === 'throw_grenade') c.name = 'prone_throw_grenade';
    if (!/turn/.test(c.name)) continue;
    const t = c.tracks.find((k) => /Hips\.quaternion$/.test(k.name));
    if (!t) continue;
    const v = t.values, n = v.length / 4, T = t.times, dur = T[n - 1] || 1;
    _q0.fromArray(v, 0); _qN.fromArray(v, (n - 1) * 4);
    _d.copy(_q0).multiply(_qN.invert()); // takes the last frame back to the first
    for (let i = 0; i < n; i++) {
      _q.fromArray(v, i * 4);
      _q.premultiply(_I.identity().slerp(_d, T[i] / dur));
      _q.toArray(v, i * 4);
    }
  }
  return clips;
}
