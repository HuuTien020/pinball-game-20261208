// tunnel.test.mjs — a very fast ball must never tunnel through a wall, a
// flipper, or the one-way plunger gate. Run: node tests/tunnel.test.mjs
import { createGame, startGame, launchBall, stepGame, setFlipper, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  PASS ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL ${name}: ${e.message}`);
  }
}

function freshPlaying() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const ball = game.balls[0];
  return { game, ball };
}

// A: max-speed ball fired horizontally at the left wall must stay in bounds.
check('fast ball vs left wall (1100 px/s) does not tunnel', () => {
  const { game, ball } = freshPlaying();
  // Start clear of the Pier ramp mouth (118,330, capture radius 34): the
  // old start (120,300) sat inside the mouth, so the ball rode the ramp
  // instead of reaching the wall and the bounce assertion was vacuous.
  // The bounce is detected when it happens, not at the arbitrary end.
  ball.x = 60; ball.y = 450; ball.vx = -1100; ball.vy = 0;
  let minX = Infinity;
  let bounced = false;
  let wasNeg = false;
  for (let i = 0; i < 240; i++) {
    stepGame(game, {}, STEP);
    if (game.balls.length === 0) break;
    if (ball.vx < 0) wasNeg = true;
    if (wasNeg && ball.vx > 0) bounced = true;
    minX = Math.min(minX, ball.x);
  }
  // The wall is at x=20, the ball centre can never get closer than its radius.
  assert.ok(minX >= 20 + ball.r - 0.6, `ball crossed the wall: minX=${minX.toFixed(2)}`);
  assert.ok(bounced, 'ball never bounced off the wall');
});

// B: max-speed ball dropped straight onto the middle of a raised flipper.
check('fast ball vs raised flipper (1100 px/s) does not tunnel', () => {
  const { game, ball } = freshPlaying();
  const f = game.table.flippers[0];
  setFlipper(game, 'left', true);
  // Let the flipper rise first.
  for (let i = 0; i < 30; i++) stepGame(game, { left: true }, STEP);
  assert.ok(Math.abs(f.angle - f.active) < 0.01, 'flipper did not rise');
  ball.x = 185; ball.y = 300; ball.vx = 0; ball.vy = 1100;
  let crossed = false;
  let bounced = false;
  for (let i = 0; i < 480; i++) {
    stepGame(game, { left: true }, STEP);
    if (game.balls.length === 0) break;
    // Flipper line at the ball's x (raised flipper, active angle).
    const t = (ball.x - f.pivot.x) / (Math.cos(f.angle) * f.len);
    if (t >= 0 && t <= 1) {
      const lineY = f.pivot.y + Math.sin(f.angle) * f.len * t;
      if (ball.y - lineY > ball.r + 5 + 1.5) crossed = true; // centre past surface + radii
    }
    if (ball.vy < -50) bounced = true;
  }
  assert.ok(!crossed, 'ball tunneled through the raised flipper');
  assert.ok(bounced, 'ball never bounced off the flipper');
});

// C: the one-way plunger gate blocks a playfield ball from falling into the lane.
// The gate's invariant is that the ball NEVER enters the lane band
// (x > 408, y 170-560, behind the divider) — checked continuously, not
// just at the end. (Phase D step 3, 2026-12-10: the ball now legitimately
// drains through the flippers inside the 2 s window — the moved R target
// (286,215) bounces it via the right bumper and sling to the drain — so
// "must not drain" is no longer asserted; a drain is normal play, not a
// gate failure. Every probed start in this region drains in 289-448
// steps and none enters the lane.)
check('one-way gate blocks playfield ball from the plunger lane', () => {
  const { game, ball } = freshPlaying();
  ball.x = 398; ball.y = 110; ball.vx = 60; ball.vy = 120;
  let enteredLane = false;
  for (let i = 0; i < 480; i++) {
    stepGame(game, {}, STEP);
    if (game.balls.length === 0) break; // drained via the flippers: legitimate, see note above
    if (ball.x > 408 && ball.y > 170 && ball.y < 560) enteredLane = true;
  }
  assert.ok(!enteredLane, 'ball entered the plunger lane through the gate');
});

// D: a ball launched up the plunger lane at full power passes the gate.
check('full-power plunger launch passes the gate and reaches the arch', () => {
  const game = createGame(null);
  startGame(game);
  game.plungerPower = 1;
  game.plungerHeld = true;
  const res = launchBall(game);
  assert.ok(res, 'launch failed');
  assert.strictEqual(game.state, 'playing');
  let maxY = -Infinity; // highest point reached (smallest y)
  let minY = Infinity;
  for (let i = 0; i < 480; i++) {
    stepGame(game, {}, STEP);
    if (game.balls.length === 0) break;
    minY = Math.min(minY, game.balls[0].y);
  }
  void maxY;
  assert.ok(minY < 140, `ball never reached the arch: minY=${minY.toFixed(1)}`);
  assert.ok(game.balls.length === 1, 'ball drained right after launch');
});

console.log(failures === 0 ? 'tunnel: ALL PASS' : `tunnel: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
