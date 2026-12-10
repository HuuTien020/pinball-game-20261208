// bumper.test.mjs — Space Cadet pop bumpers.
//   - A ball hitting a cap is kicked away with a strong fixed impulse
//     (speed after the hit >= 400 px/s, directed away from the cap).
//   - The hit pays a FLAT 1,000 points and NEVER feeds the TIDE chain
//     (hard rule from Tien's prompt: only targets/ramps/intentional
//     flipper shots build the chain).
//   - The hit sets the flash (flashUntil ahead of game.time) so the
//     light ring and cap light up, and a 'bumper' event fires (sound).
//   - The 0.15 s cooldown stops machine-gun scoring from a ball resting
//     on a cap.
//   - The bot reaches the bumpers in real play (covered by bot.test.mjs).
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

function freshPlaying() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  return game;
}

check('pop bumper kicks the ball away with a strong fixed impulse', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const b = game.table.bumpers[0]; // left bumper (140,280) — the middle bumper has a target directly above it, so a drop onto it lands on the target first
  // Drop the ball onto the cap from above, slowly, so the kick is the
  // bumper's impulse and not the fall speed.
  ball.x = b.x; ball.y = b.y - b.r - 11; ball.vx = 0; ball.vy = 60; ball.trail = [];
  let maxSpeed = 0;
  for (let i = 0; i < Math.floor(0.5 / STEP); i++) {
    stepGame(game, {}, STEP);
    const bb = game.balls[0];
    if (!bb) break;
    maxSpeed = Math.max(maxSpeed, Math.hypot(bb.vx, bb.vy));
  }
  console.log(`    kick: max speed after hit=${Math.round(maxSpeed)} px/s`);
  assert.ok(maxSpeed >= 400, `ball not kicked hard enough: max speed ${Math.round(maxSpeed)} px/s (must be >= 400)`);
});

check('pop bumper pays flat 1,000 and NEVER feeds the TIDE chain', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const b = game.table.bumpers[0]; // left bumper (140,280)
  const scoreBefore = game.rules.score;
  const chainBefore = game.rules.chain;
  const multBefore = game.rules.mult;
  ball.x = b.x; ball.y = b.y - b.r - 11; ball.vx = 0; ball.vy = 60; ball.trail = [];
  // Read the chain/mult the moment the FIRST bumper hit lands: the
  // bumper's own hit must not feed the chain. (Phase D step 3: a rebound
  // can later carry the ball into a target — that target hit legitimately
  // feeds the chain, and with the triangles the left bumper's second
  // rebound reaches N (174,215) — so the chain must be read at the first
  // hit, not at the end of the window. Before the triangles, A (134,215)
  // sat directly above this bumper and capped the rebound, so the
  // end-of-window read happened to be equivalent.)
  let checkedFirstHit = false;
  let scoreAfterFirstHit = null;
  for (let i = 0; i < Math.floor(0.5 / STEP); i++) {
    stepGame(game, {}, STEP);
    if (!checkedFirstHit && game.stats.bumperHits >= 1) {
      checkedFirstHit = true;
      scoreAfterFirstHit = game.rules.score;
      assert.strictEqual(game.rules.chain, chainBefore, `bumper fed the chain (${chainBefore} -> ${game.rules.chain}) — forbidden`);
      assert.strictEqual(game.rules.mult, multBefore, `bumper changed the multiplier (x${multBefore} -> x${game.rules.mult}) — forbidden`);
      assert.strictEqual(scoreAfterFirstHit - scoreBefore, 1000, `first bumper hit paid ${scoreAfterFirstHit - scoreBefore}, not the flat 1,000`);
    }
  }
  const gained = game.rules.score - scoreBefore;
  console.log(`    score +${gained} (first hit +${scoreAfterFirstHit - scoreBefore}), chain ${chainBefore} -> ${game.rules.chain}, mult x${multBefore} -> x${game.rules.mult}`);
  assert.ok(game.stats.bumperHits >= 1, 'bumper hit was not counted');
  // A kicked ball can ricochet into a second bumper within the window —
  // that is the Space Cadet behaviour — so the gain is a multiple of
  // 1,000, not necessarily exactly one hit. (It can also ricochet into a
  // target: that target pays its own points, so the total gain need not
  // stay a multiple of 1,000 — with the triangles the rebound reaches N.
  // The flat bumper payment itself is covered by the first-hit check above.)
  assert.ok(checkedFirstHit, 'bumper hit was not observed');
  assert.ok(gained >= 1000, `bumper paid ${gained}, expected at least the flat 1,000`);
});

check('pop bumper hit sets the flash and fires a bumper event (sound)', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const b = game.table.bumpers[2]; // right bumper (320,280)
  ball.x = b.x; ball.y = b.y - b.r - 11; ball.vx = 0; ball.vy = 60; ball.trail = [];
  for (let i = 0; i < Math.floor(0.3 / STEP); i++) stepGame(game, {}, STEP);
  assert.ok(b.flashUntil !== undefined && b.flashUntil > game.time - 0.3, `flash not set (flashUntil=${b.flashUntil}, time=${game.time.toFixed(2)})`);
  const ev = game.events.find((e) => e.kind === 'bumper');
  assert.ok(ev, 'no bumper event fired (no sound cue)');
  console.log(`    flashUntil=${b.flashUntil.toFixed(2)} (time ${game.time.toFixed(2)}), bumper event present`);
});

check('pop bumper cooldown stops machine-gun scoring from a resting ball', () => {
  const game = freshPlaying();
  const ball = game.balls[0];
  const b = game.table.bumpers[0]; // left bumper (140,280)
  // Pin the ball against the cap: it keeps touching, but the score must
  // advance by at most ~7 hits in 1 s (one per 0.15 s cooldown).
  ball.x = b.x; ball.y = b.y - b.r - 10; ball.vx = 0; ball.vy = 0; ball.trail = [];
  const scoreBefore = game.rules.score;
  for (let i = 0; i < Math.floor(1 / STEP); i++) {
    // Hold the ball on the cap each substep (it would otherwise be
    // kicked away — this is the worst case for machine-gunning).
    const bb = game.balls[0];
    if (!bb) break;
    bb.x = b.x; bb.y = b.y - b.r - 10; bb.vx = 0; bb.vy = 0;
    stepGame(game, {}, STEP);
  }
  const gained = game.rules.score - scoreBefore;
  console.log(`    score +${gained} in 1 s pinned on the cap (max 7,000 = 7 hits)`);
  assert.ok(gained <= 7000, `machine-gun scoring: +${gained} in 1 s pinned on one bumper`);
});

console.log(failures ? `bumper: ${failures} FAILURES` : 'bumper: ALL PASS');
process.exit(failures ? 1 : 0);
