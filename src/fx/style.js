// Which hit and gunfire touches are on (set for a realistic look: the cartoon ones are off) (each can be switched on its own: __game.fxStyle in the
// console, or the screenshots that compare them).
export const HIT_STYLE = {
  flash: false, // the body flashes white for a moment when hit (warm yellow for a head shot)
  flinch: true, // it jolts back from the shot and recovers
  squash: false, // (and squashes as it does: cartoon)
  spark: false, // a spray of spikes out of the far side, the way the bullet went (in place of the star and ring)
  words: false, // a "POW!" / "BAM!" / "ZAP!" bubble on each hit
  healthBar: false, // a bar over its head after a hit; what the hit took drains away a moment later
  numbers: false, // the damage, popping up and arcing away
  kill: false, // a kill: the body pops in a cloud with dizzy stars, and the game freezes for a split second
  marker: true, // the hit X at the crosshair (a head shot and a kill marked too)
  toonMarker: false, // (drawn bold and cartoon: yellow with a ring for a head shot, red and bigger for a kill)
  boom: false, // the explosion picture plays where the bullet went in: a flash, a puff of fire, smoke (in place of the glow)
  glow: false, // a burst of light where the bullet went in: white core, blue ring opening out
  arc: false, // a blue arc sweeping over the head on every hit (gold for a head shot, red for a kill)
};
export const GUN_STYLE = {
  lightSmoke: false, // one small puff per shot, drifting back past you instead of hanging between you and the target
  softLight: false, // a weaker, shorter muzzle light (no glare on the shooter)
  toonCasings: false, // bigger casings with a black outline
  tracers: true, // draw the bullets in flight: a yellow streak with a dark outline
  tracerEvery: 3, // only every nth round of a gun draws its streak (the others fly unseen; their hits still land)
  tracerGuns: ['tommy'], // which guns' rounds draw streaks (the pistol's bolt and buckshot stay unseen)
  flashCycle: false, // the flash shapes in turn rather than at random, with a stretched first flash of a burst
  realHits: true, // hits on things done for real (fx/impacts.js: a flash, a jet of dust, bits, a hole) in place of the cartoon star and puffs
  dirtChips: false, // ground hits throw chips of dirt and a ring of dust instead of a cloud
};
