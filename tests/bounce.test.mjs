// bounce.test.mjs — measure the ball's bounce like a real steel ball.
// (1) Flat-floor drop: the ball falls 350 px onto a flat floor (the real
// wall-reflect path with the real constants) and we record each rebound
// height. A heavy ball must lose clearly more energy per bounce: the
// first rebound must be < 8% of the drop height, and the ball must
// settle (speed < 30 px/s) within 2.5 s.
// (2) Trail: the TIDE light trail must read as a smooth, slower trail,
// not a fast flicker — it may hold at most 12 points and must span at
// least 150 ms of motion (points pushed at most every 4th substep).
// Run: node tests/bounce.test.mjs
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}: ${e.message}`); }
}

// A game whose table is one flat floor: isolates the wall restitution +
// gravity from the rest of the table furniture.
function floorGame() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  game.table.walls = [{ ax: 20, ay: 550, bx: 440, by: 550 }];
  game.table.oneWay = [];
  game.table.bumpers = [];
  game.table.targets = [];
  game.table.ramps = [];
  game.table.culverts = [];
  game.table.kickbacks = [];
  return game;
}

check('flat-floor drop: first rebound < 8% of drop height, settles < 2.5 s', () => {
  const game = floorGame();
  const ball = game.balls[0];
  const dropY = 200, floorY = 550, dropH = floorY - dropY;
  ball.x = 230; ball.y = dropY; ball.vx = 0; ball.vy = 0; ball.trail = [];
  // Loop 1: when does the ball settle (speed < 30 px/s)?
  let settledAt = null;
  let t = 0;
  for (let i = 0; i < Math.floor(4 / STEP); i++) {
    stepGame(game, {}, STEP);
    t += STEP;
    const b = game.balls[0];
    if (!b) break;
    if (settledAt === null && Math.hypot(b.vx, b.vy) < 30 && t > 0.5) settledAt = t;
  }
  // Loop 2: rebound heights — the apex of each rise after a floor hit.
  // The height is measured from the ball centre's contact position
  // (floor minus the ball radius), not from the floor itself.
  const heights = [];
  let falling = false;
  let apexY = dropY;
  let prevVy2 = 0;
  const game2 = floorGame();
  const ball2 = game2.balls[0];
  ball2.x = 230; ball2.y = dropY; ball2.vx = 0; ball2.vy = 0; ball2.trail = [];
  let t2 = 0;
  for (let i = 0; i < Math.floor(4 / STEP); i++) {
    stepGame(game2, {}, STEP);
    t2 += STEP;
    const b = game2.balls[0];
    if (!b) break;
    if (prevVy2 > 0 && b.vy < 0) { falling = true; apexY = b.y; }
    if (falling) {
      apexY = Math.min(apexY, b.y);
      // Only a real bounce counts: the resting ball centre sits 10 px
      // above the floor (its radius), so an apex at/below 12 px above
      // the contact point is just resting-contact jitter, not a bounce.
      const contactY = floorY - 10; // ball centre at contact
      if (b.vy > 0 && contactY - apexY > 2) { heights.push(Math.round(contactY - apexY)); falling = false; }
    }
    prevVy2 = b.vy;
  }
  const first = heights[0] ?? 0;
  console.log(`    drop=${dropH}px rebounds=${JSON.stringify(heights)} first=${first}px (${((first / dropH) * 100).toFixed(1)}% of drop) settledAt=${settledAt === null ? 'never' : settledAt.toFixed(2) + 's'}`);
  assert.ok(first < dropH * 0.08, `first rebound ${first}px is ${(first / dropH * 100).toFixed(1)}% of the ${dropH}px drop (must be < 8%)`);
  // No minimum bounce count: a heavy ball that settles in ONE bounce is
  // the success case, not a failure.
  assert.ok(settledAt !== null && settledAt < 2.5, `ball did not settle within 2.5 s (settledAt=${settledAt})`);
});

check('trail: at most 12 points, spanning >= 150 ms of motion', () => {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const ball = game.balls[0];
  // Horizontal launch across the open lower playfield (y=450): the
  // middle column is blocked by the middle pop bumper (230,255), so an
  // upward launch there gets kicked and can drain mid-measurement.
  ball.x = 230; ball.y = 450; ball.vx = 800; ball.vy = 0; ball.trail = [];
  // Record the ball position each substep for 0.4 s, then compare the
  // trail's oldest point against the history to measure its time span.
  const hist = [];
  for (let i = 0; i < Math.floor(0.4 / STEP); i++) {
    stepGame(game, {}, STEP);
    const b = game.balls[0];
    if (!b) break;
    hist.push({ x: b.x, y: b.y, trail: b.trail.length });
  }
  const ball2 = game.balls[0];
  assert.ok(ball2, 'ball drained during trail measurement');
  assert.ok(ball2.trail.length <= 12, `trail holds ${ball2.trail.length} points (max 12)`);
  // Time span: find the earliest history index whose position matches
  // the trail's oldest point (within 2 px); span = (last - first) * STEP.
  const oldest = ball2.trail[0];
  let firstIdx = -1;
  for (let i = 0; i < hist.length; i++) {
    if (Math.hypot(hist[i].x - oldest.x, hist[i].y - oldest.y) < 2) { firstIdx = i; break; }
  }
  assert.ok(firstIdx >= 0, 'trail oldest point not found in history');
  const spanMs = (hist.length - 1 - firstIdx) * STEP * 1000;
  console.log(`    trail points=${ball2.trail.length} span=${spanMs.toFixed(0)} ms`);
  assert.ok(spanMs >= 150, `trail spans only ${spanMs.toFixed(0)} ms (must be >= 150 ms)`);
});

console.log(failures ? `bounce: ${failures} FAILURES` : 'bounce: ALL PASS');
process.exit(failures ? 1 : 0);
