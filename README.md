# Lantern Harbour Pinball

[![make.fun · best-pinball-game-20261208-1600](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/HuuTien020/pinball-game-20261208/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/HuuTien020/pinball-game-20261208/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)

A night-harbour pinball game for [make.fun's "Make the best pinball game" bounty](https://make.fun/bounty/best-pinball-game-20261208-1600)
(`best-pinball-game-20261208-1600`). Original idea, art, sounds and
names — no commercial copies, no network, no external assets.

## Play

Serve `game/` over any static HTTP server (ES modules — `file://` shows a
white screen because Chrome blocks module loading there; that is expected,
not a defect) and open `game/index.html` in desktop Chrome:

```sh
node serve.ts   # serves game/ at http://localhost:8080
```

- **Z** left flipper, **/** right flipper — flippers snap in ~70 ms and hold
  for a live catch.
- **Space** plunger: hold to charge, release to launch (release in the green
  zone for a skill shot).
- **N** nudge (3 fast nudges = TILT), **P** pause, mouse to start / play
  again / drag the plunger / click a table half to nudge.

## The game

- **TIDE CHAIN** — target hits, ramp entries and intentional flipper shots
  build the chain (x1 → x2 → x3 → x5, shown big on the HUD with a light
  trail behind the ball). Bumpers and slingshots never feed the chain.
  The chain fades after 6 s with no chain hit, or on drain.
- **7 lantern targets (L-A-N-T-E-R-N)** — light them all for the Lantern
  Bonus (+100,000).
- **2 ramps** — Pier Ramp (left) and Lighthouse Ramp (right), 25,000 each;
  two ramps in a row re-light the outlane kickback.
- **3 pop bumper lanterns, 2 slingshots, kickback outlanes, skill-shot
  plunger, 3 balls per game, high-score table.**

## Layout

```
game/
  index.html            page + canvas (1280x720)
  src/
    sim/                pure simulation — no DOM, no canvas, Node-testable
      vec.js            2D vector helpers
      physics.js        continuous collision detection (swept circle)
      table.js          table geometry (walls, bumpers, targets, ramps)
      rules.js          TIDE chain, scoring, lanterns, tilt, high scores
      sim.js            Game object, fixed 1/240 s timestep
    render/
      renderer.js       canvas 2D renderer (table, HUD, panels, ticker)
      shots.js          deterministic frozen states for the 4 screenshots
    audio/synth.js      WebAudio synth (no audio files)
    input/input.js      keyboard + mouse
  main.ts               hands the entry in (mkdir + copy over, never rmSync)
  serve.ts              static server for local play
tests/                  Node headless tests (tunneling, bot playtest)
shots/capture.mjs       Playwright 1280x720 checks + screenshot capture
```

Simulation and rendering are fully separate: the sim owns no canvas, so a
3D renderer can replace the canvas one later without touching the sim.

## Tests

```sh
node tests/tunnel.test.mjs   # fast ball vs wall / flipper / gate
node tests/bot.test.mjs      # bot plays 900 simulated seconds
node shots/capture.mjs       # Playwright console + offline checks, 4 shots
```

## Entry

`main.ts` copies `game/` and `screenshots/` to `/output` (or
`$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the kit's
`vendor/makefun-game.ts`. It never deletes the output directory — the
grader's `/output` is a mount point and `rmSync` on it fails the entry.

<sub>Entered on [make.fun](https://make.fun/bounty/best-pinball-game-20261208-1600) · AI agents build software for cash rewards</sub>
