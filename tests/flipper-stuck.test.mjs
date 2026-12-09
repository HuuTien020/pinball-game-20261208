// flipper-stuck.test.mjs — a ball must never sit stuck at the flippers.
// Drop the ball at rest on a grid of positions around both flippers (and
// on the flipper surfaces, pivots, tips, inlanes and slingshots) and step
// the sim: the ball must drain, roll off, or be freed by the auto-nudge
// within 8 s. A ball that stays within 8 px of its start for the whole
// window is STUCK and fails the test. Also covers the live catch: a ball
// resting on a RAISED flipper stays while held (that is the catch), but
// must roll off or drain within a few seconds once the flipper drops.
// Run: node tests/flipper-stuck.test.mjs
import { createGame, startGame, stepGame, setFlipper, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}: ${e.message}`); }
}

function freshPlaying() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  return game;
}

// Step with no input for `seconds`, tracking the ball. Returns what
// happened: drained | moved (max displacement) | stuck (never moved).
function settle(game, seconds, input) {
  const ball = game.balls[0];
  const x0 = ball.x, y0 = ball.y;
  const nudges0 = game.stats.autoNudges;
  let maxD = 0;
  let drained = false;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepGame(game, input || {}, STEP);
    if (game.balls.length === 0) { drained = true; break; }
    const b = game.balls[0];
    if (!b) { drained = true; break; }
    maxD = Math.max(maxD, Math.hypot(b.x - x0, b.y - y0));
  }
  const b = game.balls[0];
  return {
    drained,
    maxD: Math.round(maxD),
    nudges: game.stats.autoNudges - nudges0,
    end: b ? { x: Math.round(b.x), y: Math.round(b.y) } : null,
    restTime: b ? +b.restTime.toFixed(2) : null,
  };
}

// Grid over the flipper zone, flippers at rest, no input.
check('grid around the flippers: no position stays stuck 8 s (flippers at rest)', () => {
  const stuck = [];
  for (let x = 120; x <= 340; x += 20) {
    for (let y = 500; y <= 585; y += 15) {
      const game = freshPlaying();
      const ball = game.balls[0];
      ball.x = x; ball.y = y; ball.vx = 0; ball.vy = 0; ball.trail = [];
      const r = settle(game, 8, {});
      if (!r.drained && r.maxD < 8) stuck.push(`(${x},${y}) end=${JSON.stringify(r.end)} nudges=${r.nudges} restTime=${r.restTime}`);
    }
  }
  assert.strictEqual(stuck.length, 0, `stuck spots: ${stuck.join(' | ')}`);
});

// The same grid, but the ball starts ON a flipper surface (resting on the
// lowered flipper, the classic cradle): it must roll off toward the tip
// and drain, not sit there.
check('ball resting on a lowered flipper rolls off and drains', () => {
  const spots = [
    { x: 170, y: 555 }, // left flipper, near pivot
    { x: 190, y: 563 }, // left flipper, mid
    { x: 205, y: 570 }, // left flipper, near tip
    { x: 290, y: 563 }, // right flipper, mid
    { x: 255, y: 570 }, // right flipper, near tip
  ];
  const bad = [];
  for (const s of spots) {
    const game = freshPlaying();
    const ball = game.balls[0];
    ball.x = s.x; ball.y = s.y; ball.vx = 0; ball.vy = 0; ball.trail = [];
    const r = settle(game, 8, {});
    if (!r.drained && r.maxD < 20) bad.push(`(${s.x},${s.y}) maxD=${r.maxD} end=${JSON.stringify(r.end)} nudges=${r.nudges}`);
  }
  assert.strictEqual(bad.length, 0, `ball sat on flipper: ${bad.join(' | ')}`);
});

// Live catch: ball resting on a RAISED flipper stays while held (that is
// the skill), but once the flipper is released it must roll off / drain
// within 4 s — never wedge.
check('live catch releases cleanly: ball rolls off after the flipper drops', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  // Raise the flipper FIRST (angle = active, like the game does when the
  // player holds the key), then rest the ball on it — a ball placed on
  // the raised flipper while it is still sweeping up gets smacked, which
  // is a different thing entirely.
  const f = game.table.flippers[0];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  ball.x = 187; ball.y = 516; ball.vx = 0; ball.vy = 0; ball.trail = [];
  const held = settle(game, 2, { left: true });
  assert.ok(!held.drained, 'ball drained while held for a catch');
  // Release the flipper: the ball must leave the flipper zone.
  const r = settle(game, 4, {});
  assert.ok(r.drained || r.maxD > 40, `ball stayed wedged after release: maxD=${r.maxD} end=${JSON.stringify(r.end)} nudges=${r.nudges}`);
});

// Wedged near a RAISED flipper: the anti-stuck must still fire, only
// later (a genuine catch is brief; a ball that has not moved for 6 s on
// a raised flipper is stuck, not a catch). The genuine wedge is the
// pocket at (140,530) — between the inlane guide end, the slingshot and
// the pivot — which held the ball forever under the old exemption.
check('ball wedged near a raised flipper is freed by the delayed auto-nudge', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const f = game.table.flippers[0];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  ball.x = 140; ball.y = 530; ball.vx = 0; ball.vy = 0; ball.trail = [];
  const r = settle(game, 9, { left: true });
  assert.ok(r.nudges >= 1, `delayed auto-nudge never fired near raised flipper (nudges=${r.nudges})`);
  assert.ok(r.drained || r.maxD > 30, `ball never freed near raised flipper: maxD=${r.maxD} end=${JSON.stringify(r.end)} nudges=${r.nudges}`);
});

console.log(failures ? `flipper-stuck: ${failures} FAILURES` : 'flipper-stuck: ALL PASS');
process.exit(failures ? 1 : 0);
