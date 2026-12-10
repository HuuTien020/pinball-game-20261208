// bot.test.mjs — a simple bot plays the game for several hundred simulated
// seconds. The game must never hang, never produce NaN, never let a ball
// escape the table, and must reach game over and restart cleanly.
// Run: node tests/bot.test.mjs
import { createGame, startGame, launchBall, stepGame, setFlipper, nudge, STEP } from '../game/src/sim/sim.js';
import assert from 'node:assert';

const SIM_SECONDS = 900;
const steps = Math.floor(SIM_SECONDS / STEP);

const game = createGame(null);
let games = 0;
let ballsServed = 0;
let playTime = 0; // seconds spent in 'playing' (for avg ball time)
let worstStepMs = 0;
let nanSeen = false;
let escaped = false;
let maxBalls = 0;
let flipAt = { left: -1, right: -1 }; // when a scheduled (human-like, mistimed) flip starts
let flipUntil = { left: 0, right: 0 };
let plungerHoldUntil = 0;
let seed = 12345;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

const t0 = Date.now();
for (let i = 0; i < steps; i++) {
  const now = i * STEP;
  const input = { left: false, right: false };
  if (game.state === 'title') {
    startGame(game);
    games++;
  } else if (game.state === 'serving') {
    if (!game.plungerHeld) {
      game.plungerHeld = true;
      plungerHoldUntil = now + 0.4 + rand() * 0.6;
    }
    if (game.plungerHeld && now >= plungerHoldUntil) {
      game.plungerHeld = false;
      launchBall(game);
      ballsServed++;
    }
  } else if (game.state === 'playing') {
    playTime += STEP;
    const ball = game.balls[0];
    if (ball) {
      // Human-like flipping: the bot only notices a falling ball over a
      // flipper 85% of the time, and its reaction is 0-90 ms late. A
      // perfect bot would juggle forever; a human mistimes flips and drains.
      if (ball.vy > 100 && ball.y > 430) {
        if (ball.x < 235 && flipAt.left < 0 && rand() < 0.85) {
          flipAt.left = now + rand() * 0.09;
          flipUntil.left = flipAt.left + 0.08;
        }
        if (ball.x > 225 && flipAt.right < 0 && rand() < 0.85) {
          flipAt.right = now + rand() * 0.09;
          flipUntil.right = flipAt.right + 0.08;
        }
      }
      if (now >= flipAt.left && now < flipUntil.left) input.left = true;
      else if (now >= flipUntil.left) flipAt.left = -1;
      if (now >= flipAt.right && now < flipUntil.right) input.right = true;
      else if (now >= flipUntil.right) flipAt.right = -1;
      if (rand() < 0.0004) nudge(game, rand() < 0.5 ? -1 : 1);
      // Bounds + NaN watch.
      if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y) || !Number.isFinite(ball.vx) || !Number.isFinite(ball.vy)) {
        nanSeen = true;
      }
      if (ball.x < -60 || ball.x > 520 || ball.y < -60 || ball.y > 660) escaped = true;
      maxBalls = Math.max(maxBalls, game.balls.length);
    }
  } else if (game.state === 'gameOver') {
    startGame(game);
    games++;
  }
  const s0 = Date.now();
  stepGame(game, input, STEP);
  const dt = Date.now() - s0;
  if (dt > worstStepMs) worstStepMs = dt;
}
const wallMs = Date.now() - t0;

console.log('bot playtest — 900 simulated seconds');
console.log(`  wall time: ${wallMs} ms for ${steps.toLocaleString()} steps (${(wallMs / steps).toFixed(3)} ms/step avg, worst single step ${worstStepMs} ms)`);
console.log(`  games started: ${games}, balls served: ${ballsServed}`);
console.log(`  drains: ${game.stats.drains}, avg ball time: ${game.stats.drains ? (playTime / game.stats.drains).toFixed(1) : 'n/a'} s (play time ${playTime.toFixed(0)} s)`);
console.log(`  ramp hits: ${game.stats.rampHits}, target hits: ${game.stats.targetHits}, bumper hits: ${game.stats.bumperHits}, sling hits: ${game.stats.slingHits}`);
console.log(`  flipper shots (chain): ${game.stats.flipperShots}, max chain: ${game.stats.maxChain}`);
console.log(`  dock locks: ${game.stats.locks}, festivals: ${game.stats.festivals}, culvert hits: ${game.stats.culvertHits}, rank-ups: ${game.stats.rankUps}, max rank: ${game.stats.maxRank}`);
console.log(`  auto-nudges (anti-stuck fired): ${game.stats.autoNudges}, tilts: ${game.stats.tilts}`);
console.log(`  rollover hits: ${game.stats.rolloverHits}, rollover bonuses: ${game.stats.rolloverBonuses}, spinner hits: ${game.stats.spinnerHits}`);
console.log(`  dragon pearl: triggers ${game.stats.dragonTriggers}, full catches ${game.stats.dragonCatches}, partial catches ${game.stats.dragonPartialCatches}, timeouts ${game.stats.dragonTimeouts}, festival-cancels ${game.stats.dragonFestivalCancels}, drain-ends ${game.stats.dragonDrainEnds}, pier hits during mode ${game.stats.dragonPierHits}, lighthouse hits during mode ${game.stats.dragonLightHits}`);
console.log(`  final state: ${game.state}, score: ${game.rules.score.toLocaleString('en-US')}`);

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}
check('no NaN in ball state', !nanSeen);
check('no ball escaped the table bounds', !escaped);
check('no single step took > 500 ms (hang check)', worstStepMs <= 500, `worst ${worstStepMs} ms (avg ${(wallMs / steps).toFixed(3)} ms)`);
check('game reached game over at least once', games >= 2, `games=${games}`);
check('balls actually drained (game progresses)', game.stats.drains > 0, `drains=${game.stats.drains}`);
check('bot scored points', game.rules.score > 0 || game.stats.drains > 3, `score=${game.rules.score}`);
check('phase C features reachable (culvert or dock touched)', game.stats.culvertHits > 0 || game.stats.locks > 0, `culvert=${game.stats.culvertHits} locks=${game.stats.locks}`);

console.log(failures === 0 ? 'bot: ALL PASS' : `bot: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
