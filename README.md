# apex-velocity-gp

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/hanxianqing/apex-velocity-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/hanxianqing/apex-velocity-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Apex Velocity GP — a top-down grand-prix racing championship that runs entirely from static files. Twelve circuits, six machines, a full championship with points, a garage full of upgrades, time trials, medals, AI rivals, weather and night racing — keyboard and mouse, no network, no build step.

## Run it

```sh
Serve game/ with any static server and open game/index.html in desktop Chrome. No build step, no network requests, all sound synthesised in code.
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static server)
and drive with WASD / arrow keys. Shift fires nitro, Space is the handbrake,
Esc pauses, R puts you back on the road.

## Modes

- **Championship** — twelve rounds, points for places 1–7, a standings table.
- **Single Race** — one circuit against six AI rivals.
- **Time Trial** — alone against the clock; beat the par time for a medal.
- **Garage** — spend race credits on cars and upgrades (engine, tyres, aero, nitro).

## Build

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
