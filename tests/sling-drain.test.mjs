// sling-drain.test.mjs — slingshot danger, measured by the bot.
// Same bot policy + LCG seed (12345) as bot.test.mjs / reachability:
// 85% notice, 0-90 ms reaction delay, 900 simulated seconds.
// Metric: for every sling hit, did the ball drain within 2 s after it?
// Same for flipper shots (chain) as a control. The fix-round-2 numbers
// were: sling hit -> drain within 1 s 7.2% -> 4.5%; flipper hit -> drain
// within 2 s 22.7% -> 18.4%. This script measures the 2 s window for
// slings, which Tien asked for.
// Run: node tests/sling-drain.test.mjs
import { createGame, startGame, launchBall, stepGame, setFlipper, nudge, STEP } from '../game/src/sim/sim.js';

// The sim uses Math.random for the serve spread + auto-nudge. Seed it so
// the before/after comparison is reproducible run to run (mulberry32).
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(777);

const SIM_SECONDS = 900;
const steps = Math.floor(SIM_SECONDS / STEP);

const game = createGame(null);
let games = 0;
let ballsServed = 0;
let flipAt = { left: -1, right: -1 };
let flipUntil = { left: 0, right: 0 };
let plungerHoldUntil = 0;
let seed = 12345;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// --- measurement state ---
let slingHits = 0;
let slingDrain1s = 0;
let slingDrain2s = 0;
let lastSlingAt = -100;
let flipShots = 0;
let flipDrain2s = 0;
let lastFlipAt = -100;
let prevDrains = 0;
let prevFlipShots = 0;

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
    const ball = game.balls[0];
    if (ball) {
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
    games++;
  }
  stepGame(game, input, STEP);
  const tNow = game.time;
  // Flipper shots (chain counter) happened during this step.
  if (game.stats.flipperShots > prevFlipShots) {
    flipShots += game.stats.flipperShots - prevFlipShots;
    prevFlipShots = game.stats.flipperShots;
    lastFlipAt = tNow;
  }
  // Drain the sim's event queue.
  if (game.events.length) {
    for (const ev of game.events.splice(0)) {
      if (ev.kind === 'sling') {
        slingHits += 1;
        lastSlingAt = ev.time;
      }
    }
  }
  // Drains happened during this step.
  if (game.stats.drains > prevDrains) {
    const n = game.stats.drains - prevDrains;
    prevDrains = game.stats.drains;
    for (let k = 0; k < n; k++) {
      if (tNow - lastSlingAt <= 1.0) slingDrain1s += 1;
      if (tNow - lastSlingAt <= 2.0) slingDrain2s += 1;
      if (tNow - lastFlipAt <= 2.0) flipDrain2s += 1;
    }
  }
}

const pct = (n, d) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : 'n/a');
console.log('sling-drain — 900 s bot run (bot seed 12345, same policy as bot.test.mjs)');
console.log(`  games=${games} balls served=${ballsServed} drains=${game.stats.drains} sling hits=${game.stats.slingHits} flipper shots=${game.stats.flipperShots}`);
console.log(`  sling hit -> drain within 1 s: ${slingDrain1s}/${slingHits} (${pct(slingDrain1s, slingHits)})`);
console.log(`  sling hit -> drain within 2 s: ${slingDrain2s}/${slingHits} (${pct(slingDrain2s, slingHits)})`);
console.log(`  flipper shot -> drain within 2 s: ${flipDrain2s}/${flipShots} (${pct(flipDrain2s, flipShots)})`);
