// dock.test.mjs — the ball-lock -> Festival flow (phase C).
// A ball dropped into the open dock is locked and a fresh ball is served
// (no ball lost); the 3rd lock starts the Festival (3 balls, x2); a
// Festival ball drained inside the save window is dropped back in; the
// Festival ends when 1 ball remains. A closed dock is flush with the
// playfield — the ball rolls over it, nothing is locked.
// Run: node tests/dock.test.mjs
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function freshPlayingGame() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  return game;
}

// Drop the current ball into the dock from just above it (dock at 230,340).
function dropIntoDock(game) {
  const ball = game.balls[0];
  ball.x = 230;
  ball.y = 318;
  ball.vx = 0;
  ball.vy = 60;
  ball.inLane = false;
  ball.inCulvert = null;
  return ball;
}

function stepUntil(game, cond, maxSteps = 1200) {
  for (let i = 0; i < maxSteps; i++) {
    stepGame(game, { left: false, right: false }, STEP);
    if (cond(game)) return i;
  }
  return -1;
}

// 1. Closed dock: the ball rolls over it (flush, no collision), nothing
//    is locked.
{
  const game = freshPlayingGame();
  game.rules.dockOpen = false;
  dropIntoDock(game);
  stepUntil(game, (g) => g.balls[0].y > 400, 1200);
  check('closed dock does not lock', game.rules.lockedBalls === 0 && game.balls.length === 1,
    `locks=${game.rules.lockedBalls} balls=${game.balls.length}`);
}

// 2. Open dock: first lock serves a fresh ball, no ball lost.
let game;
{
  game = freshPlayingGame();
  game.rules.dockOpen = true;
  dropIntoDock(game);
  const n = stepUntil(game, (g) => g.rules.lockedBalls === 1, 1200);
  check('open dock locks the ball', n >= 0 && game.rules.lockedBalls === 1,
    `locks=${game.rules.lockedBalls} after ${n} steps`);
  check('lock serves a fresh ball (no ball lost)',
    game.balls.length === 1 && game.state === 'serving' && game.rules.ballsLeft === 3,
    `balls=${game.balls.length} state=${game.state} ballsLeft=${game.rules.ballsLeft}`);
}

// 3. Second lock, then the third lock starts the Festival with 3 balls.
{
  game.state = 'playing';
  dropIntoDock(game);
  stepUntil(game, (g) => g.rules.lockedBalls === 2, 1200);
  check('second lock', game.rules.lockedBalls === 2, `locks=${game.rules.lockedBalls}`);
  game.state = 'playing';
  dropIntoDock(game);
  stepUntil(game, (g) => g.rules.festival, 1200);
  check('third lock starts the Festival', game.rules.festival === true,
    `festival=${game.rules.festival}`);
  check('Festival releases 3 balls', game.balls.length === 3, `balls=${game.balls.length}`);
  check('Festival ball save window is armed',
    game.rules.festivalSaveUntil > game.rules.time,
    `saveUntil=${game.rules.festivalSaveUntil} time=${game.rules.time}`);
}

// 4. A Festival ball drained inside the save window is dropped back in.
{
  const saved = game.balls[0];
  saved.y = 605; // past the drain line
  saved.vy = 100;
  stepGame(game, { left: false, right: false }, STEP);
  check('Festival ball save re-drops the ball',
    game.balls.length === 3 && game.balls.includes(saved) && saved.y < 400,
    `balls=${game.balls.length} y=${saved.y.toFixed(0)}`);
}

// 5. After the save window, draining 2 Festival balls ends the Festival
//    at 1 ball (dock closes, lanterns reset, no ball lost from the count).
{
  game.rules.time = game.rules.festivalSaveUntil + 1;
  const b1 = game.balls[0];
  b1.y = 605; b1.vy = 100;
  stepGame(game, { left: false, right: false }, STEP);
  check('Festival drain removes the ball, Festival continues',
    game.balls.length === 2 && game.rules.festival === true,
    `balls=${game.balls.length} festival=${game.rules.festival}`);
  const b2 = game.balls[0];
  b2.y = 605; b2.vy = 100;
  stepGame(game, { left: false, right: false }, STEP);
  check('Festival ends at 1 ball', game.rules.festival === false && game.balls.length === 1,
    `festival=${game.rules.festival} balls=${game.balls.length}`);
  check('Festival end closes the dock and resets lanterns',
    game.rules.dockOpen === false && game.rules.lockedBalls === 0 &&
    game.rules.lanterns.every((l) => !l),
    `dockOpen=${game.rules.dockOpen} locks=${game.rules.lockedBalls}`);
  check('Festival drains cost no ball', game.rules.ballsLeft === 3,
    `ballsLeft=${game.rules.ballsLeft}`);
}

console.log(failures === 0 ? 'dock: ALL PASS' : `dock: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
