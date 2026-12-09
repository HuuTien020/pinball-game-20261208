// shots.js — deterministic frozen states for the 4 screenshots.
// Each shot builds a real Game and places it in a fixed, hand-chosen state
// (score, chain, lanterns, ball position) so the capture is repeatable and
// the frame tells one clear story. No randomness, no animation time.
// Shot 2 is the best action frame available in phase A (several lanterns
// lit, chain x5); the Festival multiball frame is phase C and is NOT faked.

import { createGame, startGame } from '../sim/sim.js';
import { pointAt } from '../sim/table.js';
import { DEFAULT_HIGHS } from '../sim/rules.js';

function baseGame() {
  const game = createGame(null);
  // Past games only — no "YOU" entry mid-game; the current game is not over.
  game.highs = DEFAULT_HIGHS.map((h) => ({ ...h }));
  return game;
}

function setBall(game, x, y, vx, vy, trail) {
  const ball = game.balls[0];
  ball.x = x;
  ball.y = y;
  ball.vx = vx || 0;
  ball.vy = vy || 0;
  ball.trail = trail || [];
  return ball;
}

function trailFor(x0, y0, x1, y1, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    pts.push({ x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f });
  }
  return pts;
}

// Shot 1 — mid-game, TIDE x3, ball resting on the raised left flipper with
// the light trail behind it, 3 lanterns lit.
export function shot1() {
  const game = baseGame();
  startGame(game);
  game.state = 'playing'; // mid-game, not serving: no plunger bar, no skill objective
  game.rules.score = 128500;
  game.rules.ballsLeft = 2;
  game.rules.chain = 7;
  game.rules.chainTimer = 5;
  game.rules.mult = 3;
  // 3 lanterns lit: L, A, N.
  game.rules.lanterns = [true, true, true, false, false, false, false];
  game.table.targets[0].lit = true;
  game.table.targets[1].lit = true;
  game.table.targets[2].lit = true;
  // Raise the left flipper and rest the ball on it (live catch). The ball
  // centre sits one ball radius + flipper half-thickness off the flipper
  // surface, 45 px out from the pivot along the raised flipper.
  const f = game.table.flippers[0];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  setBall(game, 187, 516, 0, 0, trailFor(300, 320, 187, 516, 14));
  game.rules.events = [
    { time: 0, text: 'LANTERN N LIT — +15,000', kind: 'target' },
    { time: 0, text: 'RAMP COMBO! PIER RAMP +75,000', kind: 'ramp' },
    { time: 0, text: 'TIDE x3 — CHAIN 7', kind: 'chain' },
  ];
  return { game, label: 'TIDE x3 — RAMP COMBO — BALL CAUGHT LIVE' };
}

// Shot 2 — the biggest action frame phase A can honestly show: chain x5,
// 5 lanterns lit, ball MID-RIDE on the Lighthouse Ramp (raised, its shadow
// on the path below it) so the ball and the ramp both read clearly. The
// trail is sampled along the ramp path behind the ball, so it curves up
// the ramp instead of cutting straight across the table.
export function shot2() {
  const game = baseGame();
  startGame(game);
  game.state = 'playing'; // mid-game, not serving
  game.rules.score = 342000;
  game.rules.ballsLeft = 1;
  game.rules.chain = 10;
  game.rules.chainTimer = 5.5;
  game.rules.mult = 5;
  game.rules.lanterns = [true, true, true, true, true, false, false];
  for (let i = 0; i < 5; i++) game.table.targets[i].lit = true;
  // Ball mid-ride on the Lighthouse Ramp (t=0.45 of the path): raised
  // (z peaks mid-ride) with a curved trail sampled along the path behind it.
  const ramp = game.table.ramps[1];
  const tRide = 0.45;
  const p = pointAt(ramp.path, tRide * ramp.path.total);
  const ball = setBall(game, p.x, p.y, 0, 0, []);
  ball.z = Math.sin(Math.PI * tRide) * 26;
  const trail = [];
  const N = 20;
  for (let i = 0; i < N; i++) {
    const s = (0.06 + (tRide - 0.06) * (i / (N - 1))) * ramp.path.total;
    trail.push(pointAt(ramp.path, s));
  }
  ball.trail = trail;
  game.rules.events = [
    { time: 0, text: 'LIGHTHOUSE RAMP — +125,000', kind: 'ramp' },
    { time: 0, text: 'TIDE x5 — CHAIN 10 — MAXIMUM', kind: 'chain' },
    { time: 0, text: '5 LANTERNS LIT — 2 MORE FOR THE BONUS', kind: 'target' },
  ];
  return { game, label: 'CHAIN x5 — 5 LANTERNS LIT — LIGHTHOUSE RAMP' };
}

// Shot 3 — skill shot: a REAL new game, score 0, before launch. The ball
// sits in the plunger lane with the power charging in the green zone.
// startGame() already resets score to 0, ball 1, 3 balls, TIDE x1 and
// 0 lanterns lit — nothing is overridden here, so the frame is an honest
// start-of-game state, not a staged mid-game score.
export function shot3() {
  const game = baseGame();
  startGame(game);
  game.rules.ballsLeft = 3;
  game.plungerPower = 0.79;
  game.plungerDir = 1;
  game.plungerHeld = true;
  setBall(game, 424, 550, 0, 0, []);
  game.rules.events = [
    { time: 0, text: 'BALL 1 — HOLD SPACE, RELEASE IN THE GREEN', kind: 'info' },
  ];
  return { game, label: 'SKILL SHOT — RELEASE IN THE GREEN' };
}

// Shot 4 — end of game: final score, high-score table with the new entry
// highlighted, PLAY AGAIN. The table behind is dimmed, overlay alpha 0.55.
export function shot4() {
  const game = baseGame();
  startGame(game);
  game.rules.score = 486250;
  game.finalScore = 486250;
  game.highs = [
    { name: 'YOU', score: 486250 },
    { name: 'LANTERN', score: 342000 },
    { name: 'HARBOUR', score: 180000 },
    { name: 'PIER', score: 120000 },
    { name: 'TIDE', score: 80000 },
  ];
  game.highRank = 0;
  game.rules.ballsLeft = 0;
  game.balls = [];
  game.state = 'gameOver';
  game.stateTimer = 0;
  return { game, label: null };
}

export function buildShot(n) {
  if (n === 1) return shot1();
  if (n === 2) return shot2();
  if (n === 3) return shot3();
  if (n === 4) return shot4();
  return null;
}
