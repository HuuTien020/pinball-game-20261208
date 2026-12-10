// resting-target.test.mjs — resting-ball-on-target farm (fixed 2026-12-10).
//   - A ball balanced exactly on a target used to rest there: the contact
//     normal is vertical, so gravity is fully supported and the ball
//     re-triggered the target every 0.25 s (~13-22 hits / ~200,000-425,000
//     in 6 s, until the auto-nudge cleared it at ~3.5 s). Dropping the
//     ball from 40 px above a target balanced it the same way (+17-23
//     hits). Offsetting by 1 px made it roll off at once (2 hits).
//   - The fix (sim.js, target loop): a slow ball in near-vertical contact
//     with the crown of a target is pushed sideways toward the table
//     centre, so it rolls off instead of resting. Normal hits (hundreds
//     of px/s) are untouched.
//   - Regression bar: balanced or dropped on ANY target, the ball must
//     roll off on its own — no auto-nudge may fire (a nudge firing means
//     the ball rested 3.5 s somewhere) and at most a handful of
//     legitimate moving hits may land in 6 s (before the fix: 15-23 hits
//     and exactly 1 nudge in every case).
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  PASS ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`  FAIL ${name}: ${e.message}`);
  }
}

function run6s(setup) {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const ball = game.balls[0];
  setup(game, ball);
  const hitsBefore = game.stats.targetHits;
  const steps = Math.floor(6 / STEP);
  for (let i = 0; i < steps; i++) {
    stepGame(game, {}, STEP);
    if (!game.balls[0]) break;
  }
  return {
    hits: game.stats.targetHits - hitsBefore,
    nudges: game.stats.autoNudges,
  };
}

for (let i = 0; i < 7; i++) {
  const letter = game0Letter(i);
  check(`ball balanced exactly on ${letter} rolls off, does not farm`, () => {
    const r = run6s((game, ball) => {
      const t = game.table.targets[i];
      ball.x = t.x; ball.y = t.y - t.r - ball.r; ball.vx = 0; ball.vy = 0;
      ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
    });
    console.log(`    ${letter}: +${r.hits} hits, ${r.nudges} auto-nudges in 6 s (before fix: 15-23 hits, 1 nudge)`);
    assert.strictEqual(r.nudges, 0, `ball rested long enough for the auto-nudge (${r.nudges})`);
    assert.ok(r.hits <= 8, `target farm: +${r.hits} hits in 6 s balanced on ${letter}`);
  });
  check(`ball dropped from 40 px above ${letter} does not balance and farm`, () => {
    const r = run6s((game, ball) => {
      const t = game.table.targets[i];
      ball.x = t.x; ball.y = t.y - t.r - ball.r - 40; ball.vx = 0; ball.vy = 0;
      ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
    });
    console.log(`    ${letter} drop: +${r.hits} hits, ${r.nudges} auto-nudges in 6 s (before fix: 17-23 hits, 1 nudge)`);
    assert.strictEqual(r.nudges, 0, `ball rested long enough for the auto-nudge (${r.nudges})`);
    assert.ok(r.hits <= 8, `target farm: +${r.hits} hits in 6 s dropped above ${letter}`);
  });
}

check('ball offset 1 px from the centre of T still rolls off (control)', () => {
  const r = run6s((game, ball) => {
    const t = game.table.targets[3];
    ball.x = t.x + 1; ball.y = t.y - t.r - ball.r; ball.vx = 0; ball.vy = 0;
    ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
  });
  console.log(`    +1 px offset: +${r.hits} hits, ${r.nudges} auto-nudges in 6 s`);
  assert.strictEqual(r.nudges, 0, `ball rested long enough for the auto-nudge (${r.nudges})`);
  assert.ok(r.hits <= 8, `unexpected farm: +${r.hits} hits in 6 s`);
});

function game0Letter(i) {
  return ['L', 'A', 'N', 'T', 'E', 'R', 'N'][i];
}

console.log(failures ? `resting-target: ${failures} FAILURES` : 'resting-target: ALL PASS');
process.exit(failures ? 1 : 0);
