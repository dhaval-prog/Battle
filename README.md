# Battle

Browser battle-royale shooter (20 players: real people + CPU bots), built with three.js + Vite, deployed on Vercel.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173. Viewer mode lets you orbit the soldier and switch animations; **Walk around** gives third-person WASD + mouse look.

## Adding Mixamo models / animations

1. Download from Mixamo as FBX Binary, 30 fps, keyframe reduction none ("In Place" for locomotion).
2. Put the files in `raw/` (git-ignored): `character.fbx`, `rifle_idle.fbx`, `rifle_run.fbx`, …
3. Add the clip to the `clips` list in `tools/convert.mjs`, start `npx vite`, then run `node tools/convert.mjs`.
   This writes `public/models/soldier.glb` (character + all clips, textures shrunk to 1024px).

## Roadmap

1. ~~Soldier model + idle/run on an empty field~~
2. Field: terrain, buildings, cover
3. Shooting, health, more animations (walk, crouch, aim, fire, death)
4. CPU bots filling the 20 slots
5. Login + multiplayer (Vercel + realtime service)
