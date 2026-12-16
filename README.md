# Avalanche Rescue

Watch Léo ski first. When the slab breaks, keep him in sight. Use the equipment you brought to find him under the snow.

![Léo setting off down the slope, seen from the player's position](docs/descent.webp)

A first-person, single-player browser game built with TypeScript, Three.js and Web Audio. The slope is a fictional scene inspired by Val d’Anniviers, Switzerland. New rescues vary the skier’s line, burial location, depth and time available.

## Play

Use a recent browser with WebGL 2. The game supports keyboard and mouse, touch controls and reduced camera motion.

- **With a standalone copy**, open `avalanche-rescue.html` in a browser. All images, code, fonts and sounds are local.
- **From the repository**, install Node.js 22.13 or newer and run the following commands. Open the local address Vite prints.

```sh
git clone https://github.com/asierbayon/avalanche-rescue.git
cd avalanche-rescue
npm ci
npm run dev
```

**Start rescue** plays the descent. When the snow settles, you start on the ridge facing downhill. Your beacon starts in **Send**. Select it with **1**, then press **M** to switch to **Search**. Sweep across the debris to pick up a signal.

Guided mode suggests actions and marks the probe and digging position. Switch it off to choose when to check the slope, call and change tools on your own. The field guide and pause menu stop the clock. The call is simulated and never contacts a real service.

After a rescue, open **Review search route and timeline**. Scrub the replay to see the blue strips swept in **Search** up to the first signal. Pink marks gaps between passes. The estimate counts 1 m² squares of debris between tracks and excludes the outer edges. The game uses a 20 m practice strip for this slope, independent of the simulated beacon’s reception range.

## Try the forgotten-pack exercise

1. Check the slope, call for help and set the beacon to search. On the ridge press **4** to take off your pack, then **4** again to open it.
2. Take just the probe with **2**. Switch back to the beacon with **1** and head downhill, leaving the open pack behind.
3. Find Léo and get a probe strike. Press **1** then **M** to switch back to **Send**. Try to take the shovel with **3**. It’s still uphill. Select **Find pack** and walk back while the burial clock runs.
4. Take the shovel from the open pack and return to the planted probe. Finish the rescue. In **Review search route and timeline**, compare **Tool missing** with **Back at pack** to see how long the climb took.
5. Select **Retry slope**. This time, take both tools or put the pack back on before you leave the ridge. Compare the burial times in the debrief.

| Following the beacon                                                                       | Opening the pack                                                             |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| ![The handheld transceiver shows direction and distance over the debris](docs/beacon.webp) | ![The open pack with the folded probe and shovel inside](docs/backpack.webp) |

## Controls

| Action                                      | Keyboard and mouse         | Touch                                      |
| ------------------------------------------- | -------------------------- | ------------------------------------------ |
| Move                                        | W A S D                    | Drag the left stick                        |
| Hurry                                       | Hold Shift while moving    | Pull beyond the ring until it turns orange |
| Look around                                 | Drag or use the arrow keys | Swipe the view                             |
| Use the action shown or stop work           | E                          | Tap the action or Stop                     |
| Check the slope and call for help           | X and C                    | Safety and Call                            |
| Select the beacon without changing its mode | 1                          | Beacon                                     |
| Change mode with the beacon in hand         | M                          | Tap Send or Search                         |
| Take out the probe or shovel                | 2 or 3                     | Probe or Shovel                            |
| Take off, open, put on or locate the pack   | 4                          | Pack button                                |
| Look downhill                               | R                          | Compass button                             |
| Field guide and pause                       | H and Escape               | Book and pause icons                       |
| Skip the opening                            | Space                      | Skip intro                                 |

The beacon stays with you. To get a tool out of the pack, take the pack off, open it and select the tool. Each tool you take stays with you when you switch equipment. If you move out of reach, **Find pack** turns you toward the pack.

The beacon has a limited range. Follow falling readings. Below 3 m the arrow disappears. Move slowly along two crossing lines while keeping the beacon pointed the same way. Look for the lowest reading, then probe in a tight spiral. The ring shows where the probe will enter.

A strike leaves the probe in the snow. Léo is the only person buried in this scenario, so the transceiver search is complete. Select the beacon and switch back to **Send** before digging. Both mode changes appear in the review timeline.

Take the shovel and move downhill of the probe. Digging there is faster. You can stop, move and resume without losing progress. Uncover Léo’s face, check his breathing and make sure help has been called.

## The clocks and outcomes

Burial time starts when Léo disappears and stops when you clear his face. Rescue time continues until you check breathing and have called for help. Skipping the opening preserves the same initial time under snow. Switching away from the tab pauses play.

The default rescue clock runs at **5×**. Choose **1×** or **8×** in Settings before starting. Movement and tool actions are condensed for play. The action indicator counts down in seconds of play. The burial and rescue clocks show simulated minutes and seconds.

The game assigns a fictional oxygen budget of 22–29 simulated minutes. The status changes to low oxygen at 38% of the budget, then possible brain injury at 62%. If that budget runs out while the airway is covered, Léo dies in the scenario. These values are game mechanics. Real outcomes depend on factors including airway patency, air pockets and trauma.

**Never use a game timer to decide whether to continue a real rescue.** Get certified avalanche rescue training before travelling in avalanche terrain. In an emergency, protect yourself, contact local emergency services and follow their instructions.

## Build and verify

```sh
npm run build
npm run preview
```

The build type-checks the game and tests, then writes two playable formats.

- Serve `dist/` from any static host with `index.html` as the entry point. Its URLs are relative, so a subdirectory works. The 3D engine loads when a rescue starts.
- Copy `dist/avalanche-rescue.html` alone for offline play. This version also embeds the third-party notices. If local HTML files are blocked on your device, use the served build.

```sh
npm test
npm run test:browser
```

The browser suite uses Chromium. It accepts a `CHROMIUM_PATH` environment variable, detects `/usr/bin/chromium`, or uses Playwright’s installed browser. Run `npx playwright install chromium` once if needed. The tests drive the production build through keyboard and touch events, including the opening, a successful rescue, a pack detour, a critical rescue, a fatal delay, pauses, retries, the route replay and a complete run with networking disabled.

## Project structure

- `src/sim/` models the terrain, search readings, gear, player movement, work, timing and route history.
- `src/world/` renders the skier, avalanche, snow deformation, tracks, handheld equipment and excavation.
- `src/ui/`, `src/input.ts` and `src/main.ts` connect the simulation to the browser. Only preferences are saved in local storage.
- `src/sound.ts` synthesizes wind, avalanche noise, movement, tool and beacon sounds.
- `src/assets/` contains the original AI-generated menu artwork, mountain panorama, tree atlas and rock texture, plus the game mark. The skier, gear and moving snow are built in code.
- `scripts/portable.mjs` produces the standalone game and `dist/THIRD_PARTY_NOTICES.txt` for Three.js, Lucide, the fonts and the Vite runtime.
