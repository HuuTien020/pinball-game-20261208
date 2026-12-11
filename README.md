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

- **Z** or **left Shift** — left flipper; **/**, **.** (or numpad **/**),
  or **right Shift** — right flipper. Flippers snap in ~70 ms and hold for
  a live catch. **Left / right mouse click** also flips (right-click never
  opens a menu on the table); on touch, hold the left / right half of the
  table to flip that side.
- **Space or middle mouse button** plunger: hold to charge, release to
  launch (release in the green zone for a skill shot). Dragging the plunger
  lane with the left mouse button does the same.
- **N** or **ArrowLeft / ArrowRight** nudge (3 fast nudges = TILT), **P**
  pause, mouse to start / play again.

## The game

- **TIDE CHAIN** — target hits, ramp entries and intentional flipper shots
  build the chain (x1 → x2 → x3 → x5, shown big on the HUD with a light
  trail behind the ball). Bumpers and slingshots never feed the chain.
  The chain fades after 6 s with no chain hit, or on drain.
- **7 lantern targets (L-A-N-T-E-R-N)** — light them all for the Lantern
  Bonus (+100,000). **Light 4 to open the DOCK** in the centre of the table: a ball
  entering the dock is LOCKED there, and **locking 3 balls starts the
  LANTERN FESTIVAL** — 3-ball multiball, x2 points, ball save at the start,
  ends at 1 ball. The dot-matrix always states the next step.
- **2 ramps** — Pier Ramp (left) and Lighthouse Ramp (right), 25,000 each;
  two ramps in a row re-light the outlane kickback. **3 ramps on one ball
  starts a 15 s RAMP RALLY** — every ramp during it pays double.
- **CULVERT** — a wormhole-style water culvert low on the table: the ball
  enters one mouth and pops out of the other with a flash, 15,000, and it
  feeds the chain like a ramp.
- **HARBOUR RANKS** — Deckhand → Mate → Pilot → Harbour Master, by score
  (150k / 400k / 800k). The current rank and a progress bar to the next
  one sit in the top bar, with a ticker line on rank-up.
- **3 pop bumper lanterns, 2 slingshots, kickback outlanes, skill-shot
  plunger, 3 balls per game, high-score table.**

## Screenshots

The four screenshots in `screenshots/` are **staged, deterministic
frozen states** (`game/src/render/shots.js`, opened as `?shot=1` …
`?shot=4` and captured by `shots/capture.mjs`), not captures of
organic play. Each frame is hand-placed so one feature reads clearly
(dock lock, Dragon Pearl countdown, Festival multiball, game over),
but every staged state is legal and reachable under the game rules:
score, Harbour rank, TIDE chain/multiplier, lanterns, dock locks,
balls left and Port Mission ticks are mutually consistent, and a
mission is only shown ticked once it is completed (for example the
Dragon Pearl mission is unticked while the mode is still running in
shot 2). The scores shown are part of the staging.

## Layout

```
game/
  index.html            page + canvas (1280x720)
  src/
    sim/                pure simulation — no DOM, no canvas, Node-testable
      vec.js            2D vector helpers
      physics.js        continuous collision detection (swept circle)
      table.js          table geometry (walls, bumpers, targets, ramps, dock, culvert)
      rules.js          TIDE chain, scoring, lanterns, dock/Festival, culvert, rally, ranks, tilt, high scores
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
