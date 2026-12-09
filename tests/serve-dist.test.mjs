// serve-dist.test.mjs — where does a served ball go first?
// 200 launches, power 0.7-1.0 (same range as the fix-round-2 serve test),
// NO input after launch. Two metrics:
//   (A) FIRST FEATURE touched after the serve (target / ramp / bumper /
//       culvert / sling / dock / drain).
//   (B) FIRST SINK: the first culvert the ball enters, or the drain —
//       i.e. where the served ball's journey first ends up. (Fix round 2
//       measured this as "right culvert as first destination": 20/20
//       BEFORE serve randomisation, 5/40 = 12.5% AFTER.)
// Also: landing x at the first y=500 crossing after the ball has been
// above y=300 (the arch fall) — the lane position itself does not count.
// Math.random is seeded (mulberry32, 777) so the serve-spread kick +
// auto-nudge are reproducible.
// Run: node tests/serve-dist.test.mjs
import { createGame, startGame, launchBall, stepGame, STEP } from '../game/src/sim/sim.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(777);

let seed = 999;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

const LAUNCHES = 200;
const MAX_SECONDS = 12; // per launch, no input
const TARGETS = ['L', 'A', 'N', 'T', 'E', 'R', 'N'];
const firstFeature = {};
const firstSink = {};
function bump(m, k) { m[k] = (m[k] || 0) + 1; }
const landX = []; // ball x at first y>=500 crossing after the arch fall

for (let n = 0; n < LAUNCHES; n++) {
  const game = createGame(null);
  startGame(game);
  game.plungerPower = 0.7 + rand() * 0.3;
  launchBall(game);
  const targets = game.table.targets.map((t) => ({ x: t.x, y: t.y }));
  let feature = null;
  let sink = null;
  let prevDrains = 0;
  let prevLocks = 0;
  let wasAbove300 = false;
  let crossed500 = false;
  const maxSteps = Math.floor(MAX_SECONDS / STEP);
  for (let i = 0; i < maxSteps && !sink; i++) {
    const ball = game.balls[0];
    if (ball) {
      if (ball.y < 300) wasAbove300 = true;
      if (!crossed500 && wasAbove300 && !ball.inLane && ball.y >= 500 && ball.vy > 0) {
        landX.push(Math.round(ball.x));
        crossed500 = true;
      }
    }
    stepGame(game, { left: false, right: false }, STEP);
    if (game.stats.drains > prevDrains) { sink = 'drain'; if (!feature) feature = 'drain (no feature first)'; break; }
    if (game.stats.locks > prevLocks) { if (!feature) feature = 'dock (lock)'; break; }
    if (game.events.length) {
      for (const ev of game.events.splice(0)) {
        if (!feature) {
          if (ev.kind === 'ramp') feature = ev.name === 'Pier Ramp' ? 'Pier ramp' : 'Lighthouse ramp';
          else if (ev.kind === 'target') {
            let best = 0; let bestD = Infinity;
            for (let j = 0; j < targets.length; j++) {
              const d = Math.hypot(ev.x - targets[j].x, ev.y - targets[j].y);
              if (d < bestD) { bestD = d; best = j; }
            }
            feature = `target ${TARGETS[best]} (#${best})`;
          } else if (ev.kind === 'culvert') {
            feature = ev.x < 200 ? 'left culvert' : 'right culvert';
            sink = feature;
          } else if (ev.kind === 'bumper') feature = 'pop bumper';
          else if (ev.kind === 'sling') feature = 'slingshot';
          else if (ev.kind === 'kickback') feature = 'kickback';
        } else if (ev.kind === 'culvert') {
          sink = ev.x < 200 ? 'left culvert' : 'right culvert';
        }
      }
    }
  }
  if (!sink) {
    const ball = game.balls[0];
    if (!ball) sink = 'drain';
    else sink = ball.y > 480 ? 'still in play, lower table (12 s)' : 'still in play, upper table (12 s)';
  }
  if (!feature) feature = 'none in 12 s';
  bump(firstFeature, feature);
  bump(firstSink, sink);
}

function report(title, m) {
  console.log(title);
  const sorted = Object.entries(m).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of sorted) {
    console.log(`  ${k.padEnd(36)} ${String(v).padStart(3)}  (${((v / LAUNCHES) * 100).toFixed(1)}%)`);
  }
}
console.log(`serve distribution — ${LAUNCHES} launches, power 0.7-1.0, no input (serve seed 777)`);
report('(A) first feature touched:', firstFeature);
report('(B) first sink (culvert entered / drain):', firstSink);
if (landX.length) {
  const xs = [...landX].sort((a, b) => a - b);
  const med = xs[Math.floor(xs.length / 2)];
  const p25 = xs[Math.floor(xs.length * 0.25)];
  console.log(`  landing x at y=500 after arch fall (n=${xs.length}): min ${xs[0]}, p25 ${p25}, median ${med}, max ${xs[xs.length - 1]}`);
}
