# flight-game-1219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/a5044673838-gif/flight-game-1219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/a5044673838-gif/flight-game-1219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Lantern Run - Sky Courier** is a chase-view flight game in one static
page. You fly a little red-and-cream mail plane over patchwork fields, a
winding river, villages and snow-capped mountains, threading glowing
target rings in order against the clock. Guard your fuel and hull, dodge
balloons, masts and bird flocks, ride the crosswind, and finish every
route with a clean landing on the lit home strip.

The cockpit panel is always lit: airspeed, attitude and altimeter gauges,
a compass strip, and a big ALT / SPD / HDG readout. Engine hum, wind and
ring chimes are generated in code - no audio files, no network requests,
no libraries. Everything under `game/` runs offline in desktop Chrome.

## How to play

- Fly through the gold rings in order. Dead centre pays 350 points, a
  clean pass 200, and every ring adds 8 seconds. Miss and you lose 4.
- Green fuel lanterns refill the tank (+34) and pay 120.
- Balloons, radio masts and bird flocks cost hull. Hull at zero ends
  the route, and so does the timer.
- Slow plus nose-high stalls the wing: drop the nose, add power.
- After the last ring, land on the runway: lined up with the strip,
  under 124 kt, sinking gently. A greaser pays 600.
- Wind pushes you sideways and gusts harder on later routes; the NEXT
  readout always points at the current ring (or the runway) with range.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Pitch and roll |
| Mouse position | Steer (bank and climb toward the pointer) |
| Shift / Ctrl or + / - | Throttle up / down |
| Space | Boost (burns extra fuel) |
| 1 / 2 / 3 | Start route 1 / 2 / 3 |
| Enter | Start / refly |
| P | Pause |
| R | Restart route |
| H | Help |
| M | Mute |

## Levels

1. **Dawn Coast** - 6 wide rings over the waking shore, gentle wind,
   the sea on your right.
2. **River Valley** - 8 rings threading the river bends, balloons
   drifting low, a steadier crosswind.
3. **Dusk Mountains** - 10 narrow rings in last light, gusting wind,
   more traffic, and a landing to earn.

## Run it

Play locally (Node 22, nothing to install):

```sh
node serve.ts
# open http://localhost:8080
```

Hand the game in the way the grader does - copy `game/` and
`screenshots/` to an output directory and write `dossier.json`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Deterministic screenshot scenes are built in: open
`http://localhost:8080/?shot=flight`, `?shot=title`, `?shot=rings` or
`?shot=landing` (see `shots.json`).

## Screenshots

- `screenshots/1-flight.jpg` - dusk chase view, gold ring dead ahead,
  river and mountains below, full HUD and instruments.
- `screenshots/2-title.jpg` - title screen and the three routes.
- `screenshots/3-rings.jpg` - banking onto a ring, centre bonus popup,
  balloon traffic nearby.
- `screenshots/4-landing.jpg` - final approach over the approach lights
  to the home strip.

## Layout

- `game/index.html`, `game/style.css` - page shell, 1280x720 canvas.
- `game/src/main.js` - flight model, controls, rings, hazards, landing.
- `game/src/render.js` - sky, terrain, plane, rings, runway, HUD.
- `game/src/world.js` - seeded routes, river, terrain classification.
- `game/src/audio.js` - generated engine, wind and chimes.
- `main.ts` - hand-in program; `serve.ts` - local static server.
- `vendor/makefun-game.ts` - the kit dossier library, unchanged.

## License

MIT - see `LICENSE`.
