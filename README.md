# Lantern Labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/nidieys9-cell/best-maze-game-01/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/nidieys9-cell/best-maze-game-01/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern-lit maze game for desktop Chrome. Five seeded labyrinths, one guttering
lantern, and a glowing exit portal worth finding.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Any static file server pointed at `game/` works too. The game loads nothing over
the network: all art is drawn on a canvas and all sound is synthesised with WebAudio.

## How it plays

- **Explore** — your map (right panel) fills in as you walk; explored halls stay
  readable in the gloom beyond your lantern's circle.
- **Find the brass key** hidden in a dead end, open the barred gate on the route
  out, then step through the **EXIT portal**. Holding the key marks the exit on
  your map and lights a compass arrow at the edge of the view.
- **Gems** (+150) and **oil flasks** reward detours into dead ends. Your lantern
  burns oil the whole run — dawdling and wrong turns cost light, running
  (Shift) burns it faster, and an empty lantern ends the run.
- **Ember sentries** patrol the halls and chase when they see you; a touch costs
  a heart and adds 8 seconds to your clock.
- Every run is **timed and counted**: elapsed time, steps, gems, explored share
  of the map and score, with a par time, time bonus and oil bonus at the portal.

Controls: WASD / arrow keys move · click a corridor to walk there · Shift runs ·
P or Esc pauses · R restarts · M mutes · 1–5 pick an unlocked level on the menu.

Levels grow from 13×9 to 25×16 cells with more sentries each time; finishing one
unlocks the next. Mazes are generated from a seed (`?seed=ember-7` shares one,
`?level=3` jumps to a level), lightly braided so loops exist, and the key is
always placed where it can be reached without crossing the gate — every level is
solvable by construction.

## Layout

- `game/index.html`, `game/style.css` — page frame (one 1280×720 canvas)
- `game/src/maze.js` — seeded generation, BFS pathfinding, key/gate/gem placement
- `game/src/game.js` — state and rules: movement, oil, sentries, scoring
- `game/src/render.js` — world, minimap, HUD and screens, all canvas-drawn
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — WebAudio sound effects, no audio files
- `game/src/rng.js` — deterministic seeded randomness
- `game/src/main.js` — boot, loop, screen flow, `?shot=` demo states
- `main.ts` — hand-in: copies `game/` + `screenshots/` to the output directory
  and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (first is the cover)

## Hand-in check

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
