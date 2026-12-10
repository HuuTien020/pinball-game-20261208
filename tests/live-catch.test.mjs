// live-catch.test.mjs — a held live catch must never be auto-nudged away.
//   - Tien (2026-12-10): when the player HOLDS a flipper key to catch the
//     ball, the ball rests on the flipper and the auto-nudge used to push
//     it off after ~1.4 s of stillness (playtest). A live catch is a
//     deliberate skill, not a stuck ball.
//   - The fix (sim.js, auto-nudge): a ball resting ON a flipper that is
//     currently PRESSED (held by the player) is never auto-nudged — the
//     nudge is skipped entirely while the key is held. A ball wedged in
//     the pivot pocket beside a held flipper is still freed by the
//     delayed nudge (flipper-stuck test), because it is NEAR the flipper,
//     not ON it.
//   - Acceptance test: hold the left flipper to catch the ball and keep
//     it held for 5 s — the ball must stay still (position change < 5 px,
//     0 auto-nudges) for the full 5 s. This FAILS on the old code (the
//     raised-flipper 6 s threshold still fires inside a longer hold, and
//     a catch that starts on a lowering flipper is nudged at 3.5 s) and
//     PASSES on the fix.
// Run: node tests/live-catch.test.mjs
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';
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

// Hold a live catch for `seconds` with the flipper key held the whole
// time. Returns displacement, nudges, and whether the ball drained.
function holdCatch(game, seconds, input) {
  const ball = game.balls[0];
  const x0 = ball.x, y0 = ball.y;
  const nudges0 = game.stats.autoNudges;
  let maxD = 0;
  let drained = false;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepGame(game, input, STEP);
    if (game.balls.length === 0) { drained = true; break; }
    const b = game.balls[0];
    if (!b) { drained = true; break; }
    maxD = Math.max(maxD, Math.hypot(b.x - x0, b.y - y0));
  }
  const b = game.balls[0];
  return {
    drained,
    maxD: Math.round(maxD * 10) / 10,
    nudges: game.stats.autoNudges - nudges0,
    end: b ? { x: Math.round(b.x), y: Math.round(b.y) } : null,
  };
}

// The acceptance test: ball caught on the raised left flipper, key held
// for 5 s. The ball must stay put (a live catch), with zero auto-nudges.
check('live catch held 5 s: ball stays still, 0 auto-nudges', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const f = game.table.flippers[0];
  // Raise the flipper FIRST (angle = active, like the game does when the
  // player holds the key), then rest the ball on it.
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  ball.x = 187; ball.y = 516; ball.vx = 0; ball.vy = 0; ball.trail = [];
  ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
  const r = holdCatch(game, 5, { left: true });
  console.log(`    held 5 s: maxD=${r.maxD}px nudges=${r.nudges} drained=${r.drained} end=${JSON.stringify(r.end)}`);
  assert.ok(!r.drained, 'ball drained while held for a catch');
  assert.strictEqual(r.nudges, 0, `auto-nudge fired during a held live catch (${r.nudges})`);
  assert.ok(r.maxD < 5, `ball moved ${r.maxD}px during a held live catch (must stay < 5px)`);
});

// Same catch on the right flipper.
check('live catch held 5 s on the right flipper: ball stays still, 0 nudges', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const f = game.table.flippers[1];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  // Right flipper, raised: pivot (307,548), tip ~ (248,519). Ball on it.
  ball.x = 273; ball.y = 516; ball.vx = 0; ball.vy = 0; ball.trail = [];
  ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
  const r = holdCatch(game, 5, { right: true });
  console.log(`    held 5 s (right): maxD=${r.maxD}px nudges=${r.nudges} drained=${r.drained} end=${JSON.stringify(r.end)}`);
  assert.ok(!r.drained, 'ball drained while held for a catch (right)');
  assert.strictEqual(r.nudges, 0, `auto-nudge fired during a held live catch, right (${r.nudges})`);
  assert.ok(r.maxD < 5, `ball moved ${r.maxD}px during a held live catch, right (must stay < 5px)`);
});

// Control: a ball wedged in the pivot pocket with NO key held must still
// be freed by the auto-nudge (anti-stuck behaviour is not broken). The
// pocket at (140,530) — between the inlane guide end, the slingshot and
// the pivot — held the ball forever before the anti-stuck nudge existed.
// Flippers at rest, no input: the lowered-flipper threshold is 3.5 s.
check('ball wedged in the pivot pocket with no key held is freed by the nudge', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  ball.x = 140; ball.y = 530; ball.vx = 0; ball.vy = 0; ball.trail = [];
  ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
  const r = holdCatch(game, 8, {});
  console.log(`    pocket, no key held, 8 s: maxD=${r.maxD}px nudges=${r.nudges} drained=${r.drained} end=${JSON.stringify(r.end)}`);
  assert.ok(r.nudges >= 1, `auto-nudge never fired for a wedged ball with no key held (nudges=${r.nudges})`);
  assert.ok(r.drained || r.maxD > 30, `ball never freed with no key held: maxD=${r.maxD}`);
});

console.log(failures ? `live-catch: ${failures} FAILURES` : 'live-catch: ALL PASS');
process.exit(failures ? 1 : 0);
