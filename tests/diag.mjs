// diag.mjs — where does the ball spend its time? Run the bot for 300
// simulated seconds and log a y-band histogram + a position sample every
// 10 simulated seconds. Diagnostic only, not part of the entry.
import { createGame, startGame, launchBall, stepGame, setFlipper, nudge, STEP } from '../game/src/sim/sim.js';

const SIM_SECONDS = 300;
const steps = Math.floor(SIM_SECONDS / STEP);
const game = createGame(null);
let seed = 999;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
let flipAt = { left: -1, right: -1 };
let flipUntil = { left: 0, right: 0 };
let plungerHoldUntil = 0;
const bands = { top: 0, upper: 0, mid: 0, low: 0 };
const samples = [];
for (let i = 0; i < steps; i++) {
  const now = i * STEP;
  const input = { left: false, right: false };
  if (game.state === 'title') startGame(game);
  else if (game.state === 'serving') {
    if (!game.plungerHeld) {
      game.plungerHeld = true;
      plungerHoldUntil = now + 0.4 + rand() * 0.6;
    }
    if (game.plungerHeld && now >= plungerHoldUntil) {
      game.plungerHeld = false;
      launchBall(game);
    }
  } else if (game.state === 'playing') {
    const ball = game.balls[0];
    if (ball) {
      if (ball.y < 150) bands.top++;
      else if (ball.y < 300) bands.upper++;
      else if (ball.y < 450) bands.mid++;
      else bands.low++;
      if (i % Math.floor(10 / STEP) === 0) {
        samples.push(`t=${now.toFixed(0)}s ball=(${ball.x.toFixed(0)},${ball.y.toFixed(0)}) v=(${ball.vx.toFixed(0)},${ball.vy.toFixed(0)}) state=${game.state} chain=${game.rules.chain}`);
      }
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
    }
  } else if (game.state === 'gameOver') {
    startGame(game);
  }
  stepGame(game, input, STEP);
}
const total = bands.top + bands.upper + bands.mid + bands.low;
console.log('y-band histogram (share of playing time):');
for (const [k, v] of Object.entries(bands)) {
  console.log(`  ${k} (y ${k === 'top' ? '<150' : k === 'upper' ? '150-300' : k === 'mid' ? '300-450' : '>450'}): ${(100 * v / total).toFixed(1)}%`);
}
console.log('samples:');
for (const s of samples) console.log('  ' + s);
console.log(`drains=${game.stats.drains} score=${game.rules.score} state=${game.state}`);
