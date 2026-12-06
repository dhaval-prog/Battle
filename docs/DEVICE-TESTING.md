# Device testing

This is how to test D Battle Ground on real phones and tablets and send back the results. The changes in phases 1–7 were measured in a desktop browser that renders on the CPU. Only real devices show the real frame rate, heat, memory and touch feel.

## Which devices

Use as many of these as you can. One of each kind of row matters more than many of the same kind.

| Kind | Example | Browser |
|---|---|---|
| Low-end Android (3–4 GB memory) | Galaxy A1x / A2x, Redmi | Chrome |
| Mid or high Android | Pixel 6–9, Galaxy S2x | Chrome (and Samsung Internet, if it's the phone's main browser) |
| Older iPhone | iPhone 11 / XR / SE (2nd generation) | Safari |
| Recent iPhone | iPhone 13 or later | Safari |
| Tablet (optional) | iPad, Android tablet | Safari / Chrome |

## 1. The device test (about 2 minutes per run)

1. Open **https://dbattle-ground.vercel.app/?bench** with the phone held sideways (landscape).
2. Wait for it to load, then tap **Start**. Put the phone down, screen on, and don't touch it for about 75 seconds. The game plays by itself:
   - it runs up the road with three enemy soldiers about;
   - it looks round at the red house;
   - it runs back.
3. At the end, tap **Copy report** and paste the report into a message. Nothing is sent anywhere by the game.
4. Do this on the profile the phone chose, which is **Balanced** on phones. Then do it once on **High** and once on **Performance**: Settings, pick it, and the game reloads into the test.
5. **Heat:** play normally for 10 minutes, then run the test again. A phone that gets hot slows down, and the second report shows by how much.

The report gives:
- the browser, GPU, number of cores and memory (Safari doesn't say how much memory);
- the screen size;
- how long loading took;
- the average frame rate, and the 1% and 5% lows (how bad the worst moments were);
- how many frames were slow;
- where the automatic resolution and quality settled, and each change it made on the way;
- the busiest frame's draw calls and triangles;
- JavaScript memory (Chrome only).

## 2. By hand (about 10 minutes, once per phone)

Tick each one, and note anything that feels wrong, with the phone and browser it was on.

- [ ] **Loading:** it finishes without the tab reloading. If it reloads, the next start says "Graphics set to …": note that.
- [ ] **Joystick:** moving and running feel right. A resting thumb doesn't make you creep. Pushing up past the ring locks running.
- [ ] **Looking:** drag on the right side. Slow drags aim finely, quick flicks turn further. Try Settings → Look sensitivity.
- [ ] **Two thumbs at once:** move and look together, and move while holding Fire.
- [ ] **Buttons:** Fire, Aim (red dot and 4x scope), Crouch, Prone, Jump, Reload, Grenade (hold, aim, let go), Bandage, Change gun, Shoulder switch, Peek. Each does what it says, first time.
- [ ] **Climbing:** a ladder (a house or a water tower) and the watchtower stairs.
- [ ] **Sound** starts after the first tap.
- [ ] **Sound after a call:** switch to another app, or take a call, then come back. Sound should come back after the next tap. This was fixed in this phase for iPhone; check it.
- [ ] **Switching away mid-move:** switch app while holding the stick or Fire. Coming back, nothing should still be held.
- [ ] **Rotation:** turn to portrait and back. The game and buttons should fit again. Nothing should sit under the notch or the home bar.
- [ ] **Vibration** on button presses and hits (Android only; iPhones don't allow it in browsers).
- [ ] **Home screen:** Share → Add to Home Screen (iPhone) or Install (Android). Open it from there and check it fills the screen.
- [ ] **Enemy soldiers:** set Three in Settings and play a fight. Note whether the frame rate holds and whether they move sensibly (round houses and trees, taking cover).
- [ ] **Battery and heat** after 10 minutes: warm is normal, too hot to hold is not.

## 3. What to send

For each phone:
- the model;
- the iOS or Android version;
- the reports from part 1;
- your notes from part 2.

Screenshots or a short screen recording of anything that looks wrong help a lot.
