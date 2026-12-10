// rollover-spinner.test.mjs — Phase C step 4: three rollovers + one spinner
// + light bumper shake (H toggle).
// Run: node tests/rollover-spinner.test.mjs
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';
import {
  createRules, onRollover, onRamp, onDrain, updateRules, SCORE,
} from '../game/src/sim/rules.js';
import assert from 'node:assert';

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function playingGame() {
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  return game;
}
function placeBall(game, x, y, vx, vy) {
  const b = game.balls[0];
  b.x = x; b.y = y; b.vx = vx; b.vy = vy;
  b.trail = []; b.restX = x; b.restY = y; b.restTime = 0;
  b.onRamp = null; b.inCulvert = null; b.culvertCool = 0;
  return b;
}
// Step until cond() is true after a step; returns steps taken or -1.
function stepUntil(game, cond, maxSteps = 480) {
  for (let i = 0; i < maxSteps; i++) {
    stepGame(game, { left: false, right: false }, STEP);
    if (cond()) return i + 1;
  }
  return -1;
}
const RO = [
  { x: 186, y: 188 },
  { x: 275, y: 186 },
  { x: 350, y: 186 },
];

// 1. A rollover lights when the ball passes through it.
{
  const game = playingGame();
  placeBall(game, 186, 150, 0, 250);
  const n = stepUntil(game, () => game.rules.rollovers[0], 240);
  check('rollover 1 lights on pass', n > 0, `steps=${n}`);
  check('rollover 2/3 still unlit after one pass',
    !game.rules.rollovers[1] && !game.rules.rollovers[2]);
}

// 2. All three lit pays the bonus (50,000 x TIDE mult) and resets the set.
{
  const game = playingGame();
  for (let i = 0; i < 2; i++) {
    placeBall(game, RO[i].x, 150, 0, 250);
    const n = stepUntil(game, () => game.rules.rollovers[i], 240);
    check(`rollover ${i + 1} lights on pass`, n > 0, `steps=${n}`);
  }
  check('no bonus yet with 2 lit', game.stats.rolloverBonuses === 0);
  placeBall(game, RO[2].x, 150, 0, 250);
  const scoreBefore = game.rules.score;
  const multBefore = game.rules.mult;
  const n = stepUntil(game, () => game.stats.rolloverBonuses === 1, 240);
  check('third rollover pays the bonus', n > 0, `steps=${n}`);
  check('bonus is 50,000 x current mult',
    game.rules.score - scoreBefore === SCORE.rolloverBonus * multBefore,
    `paid=${(game.rules.score - scoreBefore).toLocaleString('en-US')} mult=x${multBefore}`);
  check('rollovers reset after the bonus', game.rules.rollovers.every((v) => !v));
  check('rollover hit count is 3', game.stats.rolloverHits === 3, `hits=${game.stats.rolloverHits}`);
  // And it can be earned again: light all three a second time.
  for (let i = 0; i < 3; i++) {
    placeBall(game, RO[i].x, 150, 0, 250);
    stepUntil(game, () => game.rules.rollovers[i] || game.stats.rolloverBonuses === 2, 240);
  }
  check('bonus can be earned again after reset', game.stats.rolloverBonuses === 2,
    `bonuses=${game.stats.rolloverBonuses}`);
}

// 3. Rollovers never feed the TIDE chain (rules level + sim level).
{
  const r = createRules();
  onRollover(r, 0);
  onRollover(r, 1);
  check('two rollovers: chain still 0, mult still x1, score still 0',
    r.chain === 0 && r.mult === 1 && r.score === 0, `chain=${r.chain} mult=x${r.mult} score=${r.score}`);
  // Bonus math at x3: build a chain of 6 (mult x3), then complete the set.
  for (let i = 0; i < 6; i++) {
    onRamp(r, 'Pier Ramp');
    updateRules(r, 0.2);
  }
  check('chain built to 6 (mult x3)', r.chain === 6 && r.mult === 3, `chain=${r.chain} mult=x${r.mult}`);
  const before = r.score;
  const res = onRollover(r, 2);
  check('bonus at x3 is 150,000', res.bonus === 150000 && r.score - before === 150000,
    `bonus=${res.bonus}`);
  check('chain untouched by the bonus', r.chain === 6 && r.mult === 3, `chain=${r.chain} mult=x${r.mult}`);
  // Already-lit rollover: lighting it again pays nothing.
  const r2 = createRules();
  onRollover(r2, 0);
  const again = onRollover(r2, 0);
  check('already-lit rollover pays nothing', again.bonus === 0 && !again.allLit && r2.score === 0);
  // Sim level: a pass through rollover 3 (which falls clear of the targets
  // below it — x=350 threads between the (326,215) and (374,215) targets)
  // pays nothing and feeds nothing.
  const game = playingGame();
  placeBall(game, 350, 150, 0, 250);
  const n = stepUntil(game, () => game.rules.rollovers[2], 240);
  check('sim pass lights rollover 3', n > 0, `steps=${n}`);
  check('sim pass pays no points', game.rules.score === 0, `score=${game.rules.score}`);
  check('sim pass feeds no chain', game.rules.chain === 0 && game.rules.mult === 1,
    `chain=${game.rules.chain} mult=x${game.rules.mult}`);
}

// 4. Drain resets the rollovers (a new ball starts with them unlit).
{
  const r = createRules();
  onRollover(r, 0);
  onRollover(r, 1);
  onDrain(r);
  check('drain clears the rollovers', r.rollovers.every((v) => !v));
}

// 5. Spinner: spins + pays 1,000 flat on a pass.
{
  const game = playingGame();
  // Enter the inlane from above the spinner (86,415), clear of the orbit
  // guide's end (95,420) by a hair and of the divider — the way real
  // balls drop off the guide into the lane. (Placing the ball at x=100
  // clips the sling corner (100,463) and the sling machine-gun-kicks
  // it; that is pre-existing sling behaviour, not the spinner.)
  placeBall(game, 86, 415, 30, 300);
  const n = stepUntil(game, () => game.stats.spinnerHits === 1, 240);
  check('spinner fires on a pass', n > 0, `steps=${n}`);
  check('spinner pays 1,000 flat', game.rules.score === SCORE.spinner, `score=${game.rules.score}`);
  check('spinner is spinning', game.table.spinner.spin > 0, `spin=${game.table.spinner.spin.toFixed(1)} rad/s`);
  const angle0 = game.table.spinner.angle;
  const spin0 = game.table.spinner.spin;
  for (let i = 0; i < 120; i++) stepGame(game, { left: false, right: false }, STEP);
  check('spinner angle advances', game.table.spinner.angle > angle0,
    `angle ${angle0.toFixed(2)} -> ${game.table.spinner.angle.toFixed(2)}`);
  check('spinner spin decays', game.table.spinner.spin < spin0 * 0.6 && game.table.spinner.spin > 0,
    `spin=${game.table.spinner.spin.toFixed(2)} rad/s after 0.5 s (was ${spin0.toFixed(1)})`);
  for (let i = 0; i < 240 * 5; i++) stepGame(game, { left: false, right: false }, STEP);
  check('spinner stops after ~5 s', game.table.spinner.spin === 0, `spin=${game.table.spinner.spin}`);
}

// 6. Spinner does not deflect the ball: no sideways velocity change, and
//    the downward gain matches gravity alone over the transit.
{
  const game = playingGame();
  const sp = game.table.spinner;
  // Same entry as test 5 (above the spinner, clear of the guide end),
  // with a sideways velocity so a deflection would show up in vx.
  // The measurement stops at y=450: below that the ball reaches the
  // sling corner (100,463), which would contaminate the exit velocity.
  placeBall(game, 86, 415, 30, 300);
  let entry = null;
  let exit = null;
  for (let i = 0; i < 480 && !exit; i++) {
    stepGame(game, { left: false, right: false }, STEP);
    const b = game.balls[0];
    if (!b) break;
    const d = Math.hypot(b.x - sp.x, b.y - sp.y);
    if (!entry && d < b.r + sp.r) {
      entry = { vx: b.vx, vy: b.vy, t: game.time };
    } else if (entry && b.y >= 450) {
      exit = { vx: b.vx, vy: b.vy, t: game.time };
    }
  }
  check('spinner transit observed (entry + exit)', !!entry && !!exit);
  if (entry && exit) {
    const dt = exit.t - entry.t;
    const dvx = exit.vx - entry.vx;
    const dvy = exit.vy - entry.vy;
    const expectedVy = 1900 * dt; // gravity only
    check('no sideways deflection (|dvx| < 20 px/s)', Math.abs(dvx) < 20, `dvx=${dvx.toFixed(1)}`);
    check('downward gain matches gravity alone (+/-60 px/s)',
      Math.abs(dvy - expectedVy) < 60, `dvy=${dvy.toFixed(1)} gravity=${expectedVy.toFixed(1)} dt=${dt.toFixed(3)}s`);
    const a0 = Math.atan2(entry.vy, entry.vx) * 180 / Math.PI;
    const a1 = Math.atan2(exit.vy, exit.vx) * 180 / Math.PI;
    console.log(`    entry dir ${a0.toFixed(1)} deg, exit dir ${a1.toFixed(1)} deg (gravity steepens it; vx is what must not change)`);
  }
}

// 7. Bumper shake: a fast bumper hit shakes when enabled, not when off;
//    shake decays to zero.
{
  // Enabled (default): ball dropped fast onto the left bumper.
  const game = playingGame();
  check('shake enabled by default', game.shakeEnabled === true);
  placeBall(game, 140, 240, 0, 800);
  const n = stepUntil(game, () => game.stats.bumperHits === 1, 240);
  check('bumper fired', n > 0, `steps=${n}`);
  check('fast bumper hit adds shake', game.shake >= 3.5, `shake=${game.shake}`);
  // Disabled: same drop, no shake.
  const game2 = playingGame();
  game2.shakeEnabled = false;
  placeBall(game2, 140, 240, 0, 800);
  stepUntil(game2, () => game2.stats.bumperHits === 1, 240);
  check('shake off: fast bumper hit adds no shake', game2.shake === 0, `shake=${game2.shake}`);
  // A slow bumper hit adds no shake even when enabled.
  const game3 = playingGame();
  placeBall(game3, 140, 258, 0, 60);
  stepUntil(game3, () => game3.stats.bumperHits === 1, 240);
  check('slow bumper hit adds no shake', game3.shake === 0, `shake=${game3.shake}`);
  // Decay: a shake of 4 is gone within a second.
  const game4 = createGame(null);
  game4.shake = 4;
  for (let i = 0; i < 240; i++) stepGame(game4, { left: false, right: false }, STEP);
  check('shake decays to zero', game4.shake === 0, `shake=${game4.shake}`);
}

// 8. No new stuck spots: a ball resting on a rollover or on the spinner
//    still moves on (drains, or is auto-nudged) — the sensors cannot wedge it.
{
  const game = playingGame();
  const b = placeBall(game, 186, 188, 0, 0);
  const x0 = b.x;
  const y0 = b.y;
  for (let i = 0; i < 240 * 6; i++) stepGame(game, { left: false, right: false }, STEP);
  const moved = game.balls.length === 0 || Math.hypot(game.balls[0].x - x0, game.balls[0].y - y0) > 30;
  check('ball resting on a rollover moves on', moved,
    `balls=${game.balls.length} autoNudges=${game.stats.autoNudges} state=${game.state}`);
  const game2 = playingGame();
  const b2 = placeBall(game2, 100, 445, 0, 0);
  const x2 = b2.x;
  const y2 = b2.y;
  for (let i = 0; i < 240 * 8; i++) stepGame(game2, { left: false, right: false }, STEP);
  const moved2 = game2.balls.length === 0 || Math.hypot(game2.balls[0].x - x2, game2.balls[0].y - y2) > 30;
  check('ball resting on the spinner moves on', moved2,
    `balls=${game2.balls.length} autoNudges=${game2.stats.autoNudges} state=${game2.state}`);
  check('no NaN in either ball', game.balls.every((bb) => Number.isFinite(bb.x) && Number.isFinite(bb.y))
    && game2.balls.every((bb) => Number.isFinite(bb.x) && Number.isFinite(bb.y)));
}

console.log(failures === 0 ? 'rollover-spinner: ALL PASS' : `rollover-spinner: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
