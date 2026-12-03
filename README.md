# Apex Velocity GP

A top-down grand-prix racing championship that runs entirely from static files.
Twelve circuits, six machines, a full championship with points, a garage full of
upgrades, time trials, medals, AI rivals, weather and night racing — keyboard and
mouse, no network, no build step.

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
