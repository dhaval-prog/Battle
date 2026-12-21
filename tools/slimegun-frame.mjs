// The slime gun's held frame (tools/pack-slimegun.mjs makes the model in it, tools/pack-slime-anims.mjs puts it
// in the hand by it). Source: the gun's own scene (barrel +X, top +Y, right side +Z, metres).
export const SLIME_GUN = {
  LONG: 0.766, // its length in the source
  // its length in the game: as long as the Cyborg's own clips hold it (his hips are 1.03 m high in the source and
  // the game's 1.026 m: tools/pack-slime-anims.mjs prints the hold's scale, 100 when this matches)
  SIZE: 0.761,
  GRIP: [-0.33, -0.02, 0], // where the right hand holds it (the held frame's origin)
};
