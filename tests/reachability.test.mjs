// reachability.test.mjs — shot-path reachability + per-path entry rates.
// One shared 900 s bot run (same flip policy as bot.test.mjs: 85% notice,
// 0-90 ms reaction delay, LCG seed 12345) with a separate counter per
// destination, so every destination is measured on the same play, not on
// cherry-picked setups. A destination is "reachable" if the bot reaches it
// at least once in the run; the table also reports hits per 60 s of play
// and the most common approach (how the ball got there).
// Run: node tests/reachability.test.mjs
import { createGame, startGame, launchBall, stepGame, nudge, STEP } from '../game/src/sim/sim.js';

// The sim uses Math.random for the serve spread + auto-nudge. Seed it so
// this test is reproducible run to run (mulberry32).
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(Number(process.env.REACH_SEED || 777));

const SIM_SECONDS = 900;
const steps = Math.floor(SIM_SECONDS / STEP);

const game = createGame(null);
const TARGETS = game.table.targets.map((t) => ({ x: t.x, y: t.y, letter: t.letter }));
const DESTINATIONS = [
  { key: 'pier', label: 'Pier ramp', at: '(118,330) mouth' },
  { key: 'light', label: 'Lighthouse ramp', at: '(342,330) mouth' },
  ...TARGETS.map((t, i) => ({ key: `target${i}`, label: `Target ${t.letter} (#${i})`, at: `(${t.x},${t.y})` })),
  { key: 'dock', label: 'Dock (lock)', at: '(230,340)' },
  { key: 'culvL', label: 'Left culvert mouth', at: '(110,395)' },
  { key: 'culvR', label: 'Right culvert mouth', at: '(300,430)' },
];
const hits = {};
const approach = {}; // key -> { approachLabel -> count }
for (const d of DESTINATIONS) { hits[d.key] = 0; approach[d.key] = {}; }
function record(key, how) {
  hits[key] += 1;
  approach[key][how] = (approach[key][how] || 0) + 1;
}
function topApproach(key) {
  const entries = Object.entries(approach[key]).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return '—';
  return entries.slice(0, 2).map(([label, n]) => `${label} (${n})`).join('; ');
}

let seed = 12345;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

let games = 0;
let ballsServed = 0;
let playTime = 0;
let flipAt = { left: -1, right: -1 };
let flipUntil = { left: 0, right: 0 };
let plungerHoldUntil = 0;

// --- approach context, updated every step ---
let lastServeAt = -100;       // game.time of the last launch
let lastFlipShotAt = -100;    // game.time of the last counted flipper shot
let lastFlipShotSide = '?';
let lastFlipShotSinceServe = false;
let lastBumperAt = -100;
let lastRampExitAt = -100;
let lastRampExitName = '';
let lastCulvertExitAt = -100;
let lastCulvertExitSide = '';
// Ring buffer of ball[0] samples, one per 6 steps (40 Hz), last ~3 s.
const SAMPLE_EVERY = 6;
const SAMPLE_KEEP = 120;
const samples = []; // { t, x, y }
function sampleAt(secondsAgo) {
  // Newest sample is samples[samples.length-1]; 40 Hz => 40 samples per second.
  const idx = samples.length - 1 - Math.round(secondsAgo * 40);
  return idx >= 0 ? samples[idx] : null;
}
function classifyApproach(now) {
  if (now - lastServeAt < 2.5 && !lastFlipShotSinceServe) return 'serve';
  if (now - lastFlipShotAt <= 1.0) return `flipper shot (${lastFlipShotSide})`;
  if (now - lastRampExitAt <= 1.0) return `ramp exit (${lastRampExitName})`;
  if (now - lastCulvertExitAt <= 1.0) return `culvert exit (${lastCulvertExitSide})`;
  if (now - lastBumperAt <= 1.0) return 'pop-bumper rebound';
  const s = sampleAt(0.5);
  if (s && s.y < 260) return 'dropped from top / orbit';
  if (s && s.y > 430) return 'rolling up from flipper area';
  return 'mid-table roll';
}

let prevLocks = 0;
let prevFlipperShots = 0;
let nanSeen = false;
let escaped = false;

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
      lastServeAt = game.time;
      lastFlipShotSinceServe = false;
    }
  } else if (game.state === 'playing') {
    playTime += STEP;
    const ball = game.balls[0];
    if (ball) {
      if (i % SAMPLE_EVERY === 0) {
        samples.push({ t: game.time, x: ball.x, y: ball.y });
        if (samples.length > SAMPLE_KEEP) samples.shift();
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
      if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y) || !Number.isFinite(ball.vx) || !Number.isFinite(ball.vy)) nanSeen = true;
      if (ball.x < -60 || ball.x > 520 || ball.y < -60 || ball.y > 660) escaped = true;
    }
  } else if (game.state === 'gameOver') {
    startGame(game);
    games++;
  }
  // Pre-step snapshot: which balls are on a ramp / in the culvert, so an
  // exit (transition to free ball) can be timed for the approach label.
  const preRamp = new Map();
  const preCulvert = new Set();
  for (const b of game.balls) {
    if (b.onRamp) preRamp.set(b, b.onRamp.ramp.name);
    if (b.inCulvert) preCulvert.add(b);
  }
  const shotBallX = game.balls[0] ? game.balls[0].x : 0;
  stepGame(game, input, STEP);
  const tNow = game.time;
  // Ramp / culvert exits happened during this step.
  for (const b of game.balls) {
    if (preRamp.has(b) && !b.onRamp) { lastRampExitAt = tNow; lastRampExitName = preRamp.get(b); }
    if (preCulvert.has(b) && !b.inCulvert) {
      lastCulvertExitAt = tNow;
      lastCulvertExitSide = b.x < 230 ? 'left' : 'right';
    }
  }
  // Flipper-shot side: the held flipper that step, else the ball's side.
  if (game.stats.flipperShots > prevFlipperShots) {
    prevFlipperShots = game.stats.flipperShots;
    lastFlipShotAt = tNow;
    lastFlipShotSinceServe = true;
    lastFlipShotSide = input.left && !input.right ? 'left'
      : input.right && !input.left ? 'right'
      : input.left && input.right ? 'both'
      : shotBallX < 230 ? 'left?' : 'right?';
  }
  // Dock locks (no game event is pushed for them — watch the counter).
  if (game.stats.locks > prevLocks) {
    const n = game.stats.locks - prevLocks;
    prevLocks = game.stats.locks;
    for (let k = 0; k < n; k++) record('dock', classifyApproach(tNow));
  }
  // Drain the sim's event queue and count per-destination hits.
  if (game.events.length) {
    for (const ev of game.events.splice(0)) {
      if (ev.kind === 'ramp') {
        record(ev.name === 'Pier Ramp' ? 'pier' : 'light', classifyApproach(tNow));
      } else if (ev.kind === 'target') {
        let best = 0;
        let bestD = Infinity;
        for (let j = 0; j < TARGETS.length; j++) {
          const d = Math.hypot(ev.x - TARGETS[j].x, ev.y - TARGETS[j].y);
          if (d < bestD) { bestD = d; best = j; }
        }
        record(`target${best}`, classifyApproach(tNow));
      } else if (ev.kind === 'culvert') {
        record(ev.x < 200 ? 'culvL' : 'culvR', classifyApproach(tNow));
      } else if (ev.kind === 'bumper') {
        lastBumperAt = tNow;
      }
    }
  }
}
const wallMs = Date.now() - t0;

console.log(`reachability — shared ${SIM_SECONDS} s bot run (bot seed 12345 / serve seed ${process.env.REACH_SEED || 777}), ${wallMs} ms wall`);
console.log(`  games=${games} balls served=${ballsServed} drains=${game.stats.drains} play time=${playTime.toFixed(0)} s (${(playTime / 60).toFixed(1)} play-min)`);
console.log(`  totals: ramp=${game.stats.rampHits} target=${game.stats.targetHits} bumper=${game.stats.bumperHits} sling=${game.stats.slingHits} locks=${game.stats.locks} festivals=${game.stats.festivals} culvert=${game.stats.culvertHits}`);
console.log('');
console.log('  destination            | reachable | hits | per 60 s play | per ball | how reached (top approaches)');
console.log('  -----------------------|-----------|------|---------------|----------|--------------------------------');
for (const d of DESTINATIONS) {
  const n = hits[d.key];
  const per60 = playTime > 0 ? (n / (playTime / 60)) : 0;
  const perBall = ballsServed > 0 ? (n / ballsServed) : 0;
  const label = d.label.padEnd(22, ' ');
  console.log(`  ${label} | ${n > 0 ? 'YES      ' : 'NO       '} | ${String(n).padStart(4)} | ${per60.toFixed(2).padStart(13)} | ${perBall.toFixed(2).padStart(8)} | ${topApproach(d.key)}`);
}
console.log('');

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}
check('no NaN in ball state', !nanSeen);
check('no ball escaped the table bounds', !escaped);
for (const d of DESTINATIONS) {
  check(`${d.label} reachable`, hits[d.key] > 0,
    `hits=${hits[d.key]} (${(hits[d.key] / (playTime / 60)).toFixed(2)}/60 s) at ${d.at}`);
}
console.log(failures === 0 ? 'reachability: ALL PASS' : `reachability: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
