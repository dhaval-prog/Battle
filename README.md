# Battle

Browser battle-royale shooter (20 players: real people + CPU bots), built with three.js + Vite, deployed on Vercel.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173. Viewer mode lets you orbit the soldier and switch animations; **Walk around** gives third-person WASD + mouse look.

## Controls

- **Desktop:** WASD move · Shift sprint · Alt walk · C crouch · Space jump · left mouse fire · right mouse aim · R reload (you can keep moving; crouched: crouch reload) · H bandage · Q / E peek left / right · V red dot / 4x scope · hold X look around · K helmet off / on · 1 rifle onto the back / back into the hands · F pick up the nearest thing on the ground · B (or Tab) open the bag, Esc closes it · hold G to aim a grenade, let go to throw, right mouse cancels · Esc pauses
- **Phone:** left thumb joystick (a faint ring shows where it last was; push to the edge to sprint), right thumb look. Icon buttons, arranged round the right thumb by how often they're used: Fire (amber) in the corner; Aim, Crouch and Jump one small move away; Reload a deliberate reach further. Also a fire button on the left and peek left / right. Top right: the eye (free look: tap, drag to look all round the player and the surroundings, tap again and the camera swings back; you keep aiming where you were). The bag button sits at the bottom, just left of the health bar (tapping the bag on the character's back opens it too). Grenade, Bandage, Helmet and the sight switch (1× red dot / 4× scope) are hidden in the default layout, since the bag does all four; show any of them in a layout (Customize buttons → Show). Buttons shrink and brighten when pressed (short vibration on Android, Settings → Vibration), sit at 70% opacity and fade to 50% when untouched for 3 s. Dragging a finger that is holding any button also turns the camera (Settings → Turn camera while holding a button).
- **Pause:** the ‖ button top left (Esc on desktop) pauses: Resume, Settings, Exit to menu (tap Exit twice, so a stray touch can't end the match).
- **Peek:** Settings → Peek: Tap (tap to lean, tap again to straighten up) or Hold (lean while the button, or Q / E, is held).
- **Button layouts (phone):** Settings → Layout 1 / 2 / 3 picks the layout in use. Customize buttons, over a live view of the game with the easy thumb-reach areas shaded green: start from a preset (2-finger, 3-finger claw, 4-finger claw), drag buttons anywhere, tap one to change its size (60–180%) and opacity (20–100%), Hide it or Reset it to its default place; Undo steps back; Snap lines buttons up with each other (yellow guide line) or a 16 px grid; Lock stops buttons moving while you adjust size and opacity; ⇅ moves the editor bar to the other edge. Save keeps all three layouts.
- **Health:** bar at the bottom centre: white above 50, yellow, then red below 25 HP (the number pulses too); the part you just lost flashes red and drains away, a green part shows what a bandage being applied will add, and below 25 HP the screen edges pulse red. The blue bar under it (vest icon) is your vest: it takes 40% of each hit until it is used up. Beside it, the dark blue bar (helmet icon) is the helmet: while worn it takes 15% of a blast and most of a head hit until it breaks; it dims while the helmet hangs on the belt.
- **Bag:** a panel at the bottom of the screen over the blurred game, in three groups. **Resources:** cash, the helmet (tap: take it off / put it on; shows its durability) and the body armour you're wearing (LV 1 or LV 2). **Loadout items:** the M416 (rounds left in total; tap: it goes onto the back, barrel up, and the hands drop to the sides, on the left of the back as the M4 Super 90 is on the right; tap again, or Fire, to take it out), the M4 Super 90 shotgun carried on the right of the back, grenades (tap: the bag closes, the pin comes out and the character holds the throwing pose with the arc showing; the Throw button, Fire or a click throws, ✕ puts it away), and two free slots. **Small backpack:** bandages (tap: put one on; the bag closes), the sight that isn't on the rifle (tap: swap it, so the bag then holds the other one), the body armour level you're not wearing (tap: wear it), and a free slot. Long press any item until it lifts, then flick it (or drag it) out of the panel: it is dropped on the ground in front of you (a whole stack of grenades or bandages at once). Walk up to things on the ground and a Pick up box shows for each (up to three, nearest first; F on a desktop): tapping it puts the item straight back, worn, in the hands, on the back or in the bag. Tap anywhere outside the panel to close it; the game keeps running behind it.
- **Body armour:** level 1 is a plate-carrier vest; level 2 is the vest and combat gloves. You start in level 1 with level 2 in the bag. The vest takes 40% of each hit (level 2: 50%) until it's used up. Both are rigged to the skeleton, so the vest bends with the body and the gloves close round the grip with the fingers; the bag sits on the vest's back. Dropped armour (long press and flick it out of the bag) is picked up straight back: worn if you have none on, otherwise into the bag.
- **Wounds:** a bullet or grenade fragments tear the suit where they land (only where it shows, not under the vest or the bag; a bullet also leaves an exit wound on the far side, so a shot from the front bleeds on the back too) (a ragged hole showing skin, frayed darker edge) and blood soaks out round it, running downwards; the more health you have lost, the further the blood has spread. A bandage clears the blood, but the torn cloth stays until you respawn. While bandaging on a phone, a ring fills round the + button (desktop shows a small progress bar). Red arcs round the crosshair show which way a hit came from.
- **Damage:** grenades (yours too) do full damage within 2 m, falling to nothing at 7 m; a grenade going off in your hand always kills. Falls from higher than 3.5 m hurt (nothing in the world is that high yet).
- **Supplies:** 30-round magazine plus 120 spare (shown on the reload button, or bottom right on desktop; an empty magazine reloads when you pull the trigger), 4 grenades, 5 bandages. A bandage takes 4 s, heals 15 HP, halves your speed, and shooting stops it (tap again to stop too). Respawning refills everything.
- **Grenade aiming:** hold the grenade button. After a moment a red arc shows where it will land (aim with the camera: higher = further), a 5 s timer starts and an ✕ appears above the button. Let go to throw along the arc, or drag onto ✕ to cancel and put the grenade away. The 5 s fuse starts when the pin comes out: whatever is left when you let go is the fuse in the air, and if the countdown reaches 0 while you're still holding, it explodes in your hand and you die (Respawn to carry on). The grenade flies with gravity and light air drag, bounces and rolls

## Adding Mixamo models / animations

1. Download from Mixamo as FBX Binary, 30 fps, keyframe reduction none ("Without Skin" for animations).
2. Put the character in `raw/character.fbx` and the animations in `raw/anims/` (git-ignored). The file name becomes the clip name (`run forward left.fbx` -> `run_forward_left`).
3. Start `npx vite`, then run `node tools/convert.mjs`. This writes `public/models/soldier.glb` (character + every clip, textures shrunk to 1024px).

## Graphics and effects

- **Character:** the upper body turns so the rifle points at the crosshair, the head looks there too, and the left hand stays on the front grip (IK). The legs stand less sideways when still. Breathing, leaning into turns, bouncing hair, softer skin and fabric sheen (High).
- **Aiming through the sight:** Aim moves the view in 0.18 s (out in 0.12 s) with a click and a light buzz. With the red dot the eye sits back over the right shoulder (helmet and shoulder in view) and the zoom is light (1.1×) so the surroundings stay in view. The dot is drawn where the rifle actually points, so recoil and a slow breathing sway move it (steadier crouched, more while moving), and shots go where the dot is. The edges darken a little, the white crosshair hides, Jump / Bandage / Grenade fade back, low ammo (9 or fewer) shows under the dot, and peeking tilts the view. Reloading, bandaging, throwing or jumping leaves the sight and it comes back afterwards. Settings: Aim tap or hold, aiming view (through the sight, or the over-the-shoulder zoom), aim sensitivity, and red / green / yellow dot.
- **Sights:** a red dot or a 4× scope on the rail (switch with the 1× / 4× button or V; the choice is remembered). Aiming down the 4× scope shows the scope picture: outside the lens the view is blurred (more than the red dot's edge) and darkened with the same fade, a fine crosshair and a lit chevron in the dot colour, 4× zoom, more sway and slower turning.
- **Helmet:** the helmet button (K): the left hand lifts it off (the hair shows) and clips it to the right of the belt, on the hip just under the vest, where it hangs on a short strap and swings as you move; again puts it back on.
- **Bandage (+ / H):** the rifle goes onto the right of the back beside the bag, barrel straight up at the sky; the right hand reaches over the shoulder into the bag for a roll, the left forearm comes up and the roll is wound round it (a white wrap grows on the arm and stays a while), then the rifle comes back to the hands. You can walk at half speed meanwhile; firing or pressing + again stops it and everything goes back quickly.
- **Gear:** helmet, bag on both shoulders, sight on the rifle (a compact 4x scope, its mount sunk into the rail), the M4 Super 90 on the back.
- **Gun:** recoil (the rifle kicks, the aim climbs and partly settles back), muzzle flash variants, brass casings, tracers, dust and holes where bullets land, barrel smoke after a burst.
- **Grenade:** flash, animated fireball and smoke flipbooks, sparks, dirt column, dust shockwave ring, screen ripple (High), lingering smoke drifting in the wind, scorch mark, camera shake.
- **Bloom** (High) makes fire, flashes and tracers glow.
- **Sound** is synthesized in code (gunshot, explosion, casings, bullet hits) with an outdoor reverb and echo. Far sounds arrive later (speed of sound) and are quieter.
- **Loading on phones:** the detailed bag (2048 textures) is for desktops only, as an iPhone tab can run out of memory with it. If a load ever doesn't finish (the browser reloads a tab that ran out of memory), the next start switches to Low graphics and says so. While loading, the screen shows the percentage, or the megabytes received when the server doesn't give the size.
- **Camera:** over the shoulder (player left of the crosshair) or centred. Change it in Settings.

The fire/smoke flipbooks in `public/fx/` are rendered by a small ray-marching shader: start `npx vite`, then run `node tools/flipbook.mjs` (needs Python 3 + Pillow).

## Roadmap

1. ~~Soldier model + idle/run on an empty field~~
2. ~~Full rifle animation set: 8-way walk/run/sprint, crouch, jump, aim, fire, reload, grenade, deaths~~
3. Field: terrain, buildings, cover
4. Bullets, health, damage, death
5. CPU bots filling the 20 slots
6. Login + multiplayer (Vercel + realtime service)

## Credits

- M416: ["Toon_M416"](https://sketchfab.com/3d-models/toon-m416-41f3d37aa5c147499814a62983f92d93) by [faroface](https://sketchfab.com/faroface), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: toon outline removed, rescaled, textures resized (`node tools/convert.mjs gun`). The credit is also shown in the in-game Settings.
- MK2 grenade: ["MK2 Grenade"](https://sketchfab.com/3d-models/mk2-grenade-9e0d986eeea849c78bcfae3474d85fa0) by [Pixel](https://sketchfab.com/stefan.lengyel1), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled, textures resized (`node tools/convert.mjs grenade`).
- Red dot sight: ["Aimpoint Reddot Scope"](https://sketchfab.com/3d-models/aimpoint-reddot-scope-915c970ce01644bab68579cf06cddf6d) by assassin_47, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled, textures resized (`node tools/convert.mjs scope`).
- Bag: ["Hunting Bag"](https://sketchfab.com/3d-models/hunting-bag-72cce306844c43828463f22931644b13) by Harrison Sikora, [Sketchfab Standard licence](https://sketchfab.com/licenses). Modified: shoulder strap and side pouches removed, simplified to about 5,700 triangles (Low) or 20,000 with 2048 textures (High on desktops; phones keep the lighter bag), textures resized (`node tools/convert.mjs bag` / `bag-hd`). Shoulder straps are drawn in the game: nylon webbing with stitching, a chest buckle and a slider.
- Shotgun: ["M4 Super 90 (JW2) Brand-Friendly version"](https://sketchfab.com/3d-models/m4-super-90-jw2-brand-friendly-version-7e472e24152246708cac8b6f1613c7a8) by 8sianDude, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: loose shell left out, rescaled to 1 m, textures resized to 1024 (`node tools/convert.mjs shotgun`).
- 4x scope: ["Scope"](https://sketchfab.com/3d-models/scope-74a317bd8f2c458a9ab89c9a188900e4) by Dries Deryckere, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled, textures resized (`node tools/convert.mjs scope4x`); shown at 72% of that size on the rifle.
- Font: [Saira Condensed](https://fonts.google.com/specimen/Saira+Condensed) by Omnibus-Type, licensed [SIL Open Font License 1.1](https://openfontlicense.org) (bag panel).
- Body armour: ["Military Armor 3D Model"](https://sketchfab.com/3d-models/military-armor-3d-model-7cab57de2b844a60a43af4fd8b61a4a4) and gloves: ["Tactical Combat Gloves 3D Model"](https://sketchfab.com/3d-models/tactical-combat-gloves-3d-model-fda69c63c472449f8ded80a9e6d91562), both by Exactly, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: textures resized, fitted and rigged to the soldier (`node tools/convert.mjs armor`, `gloves`, then `armour-fit`).
- Helmet: ["Recon Helmet"](https://sketchfab.com/3d-models/recon-helmet-7de7e0104b2249ed98bb437f760dffec) by McCarthy3D, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled, textures resized (`node tools/convert.mjs helmet`).
- Bandage: ["Bandage Roll"](https://sketchfab.com/3d-models/bandage-roll-dd33fad87aec468daeb0398ea4a6389f) by Tactical_Gamer, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: rescaled, textures resized (`node tools/convert.mjs bandage`).
- Character and animations: [Mixamo](https://www.mixamo.com).
