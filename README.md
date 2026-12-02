# Sunset Coast GP 🏁

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/suoyawangluo/sunset-coast-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/suoyawangluo/sunset-coast-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A tiny grand prix by the sea: three laps around a hand-drawn island circuit,
four cars nose to tail, a hairpin that rewards braking early, boost pads on
the straights, and a drift button for the brave. Built for the
[best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000)
on [make.fun](https://make.fun/bounty/best-racing-game-20261202-2000).

## Play

Open `game/index.html` in desktop Chrome, or serve it locally:

```sh
node serve.ts
# then open http://localhost:8080
```

No build step, no network requests: every file the game loads lives under
`game/`, and all sound is synthesised with WebAudio.

- **Arrows / WASD** — drive · **Space** — handbrake drift · **R** — restart · **M** — mute
- Pick your car on the title screen: **Comet** (balanced), **Falcon** (top
  speed, loose in corners), **Turtle** (grippy, launches off the line).
- Beat **Mara**, **Vex** and **Pip** over 3 laps. Off the asphalt you are slow,
  on the cyan boost pads you are very fast, and the lighthouse hairpin is
  where races are won.

## How it is built

- `game/src/track.js` — the island loop: a Catmull-Rom spline centreline,
  lap checkpoints, the AI racing line, boost pads.
- `game/src/car.js` — arcade physics: throttle, brake, steering, drift,
  off-road drag, boost, soft walls.
- `game/src/opponents.js` — three AI rivals that brake early for corners and
  stay close with a gentle rubber band.
- `game/src/render.js` — canvas drawing: sea, beach, palms, kerbs, the
  checkered start line, cars, smoke, HUD and minimap.
- `game/src/game.js` — the race: menu, countdown, laps, positions, results.
- `game/src/audio.js` — synthesised engine, skid and countdown sounds.
- `game/src/input.js` — keyboard plus on-screen touch buttons.
- `game/src/main.js` — the fixed-step loop and the deterministic shot mode.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json`.

## Screenshots

`1-start.jpg` is the grid at the green light, `2-battle.jpg` the pack on the
beach straight, `3-drift.jpg` a handbrake drift through the lighthouse
hairpin, `4-finish.jpg` the results table. All four are real renders of the
game's own code, staged with `?shot=start|battle|drift|finish`.

## License

MIT — see [LICENSE](LICENSE).
