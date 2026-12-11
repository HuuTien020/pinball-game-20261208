// missions.test.mjs — Port Missions with rewards (depth 2026-12-11).
// Six missions track existing events only: 7 LANTERNS (all 7 lit),
// FESTIVAL (3rd lock starts it), BOTH RAMPS (each ramp shot once),
// TIDE x5 (chain reaches x5), DRAGON PEARL (pearl CAUGHT — full,
// partial or single-ramp reward; NOT when the mode starts, Tien
// 2026-12-11), HARBOUR MASTER (rank 3, score >= 800,000). Rewards:
//   2 missions -> ball save for 10 s
//   4 missions -> extra ball (ballsLeft + 1)
//   6 missions -> Master Tide mode for 30 s (all multiplied shots pay
//     double on top of TIDE; the first dock lock pays the jackpot).
// Each reward fires once per game. No physics change; no rule change to
// the missions themselves. Latching is tested one mission at a time
// (fresh rules each) because the score grows fast enough to trigger the
// rank mission early, and Dragon cannot start while a Festival runs.
// Run: node tests/missions.test.mjs
import {
  createRules, onTargetHit, onRamp, onDockLock, onDrain, updateRules,
  addScore, checkRank, missionDone, SCORE,
  MISSION_SAVE_SECONDS, MASTER_TIDE_SECONDS, MASTER_TIDE_JACKPOT,
} from '../game/src/sim/rules.js';
import { createGame, startGame, stepGame, STEP } from '../game/src/sim/sim.js';

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}
function hasEvent(rules, text) {
  return rules.events.some((e) => e.text.includes(text));
}
// Build the TIDE chain to 10 (mult x5) by hitting a target repeatedly;
// chain hits are rate-limited to one per 0.1 s of rules time.
function buildChain(r, n) {
  for (let i = 0; i < n; i++) {
    updateRules(r, 0.2);
    onTargetHit(r, 0);
  }
}

// 1. Each mission latches from its real event (fresh rules each time).
{
  let r = createRules();
  for (let i = 0; i < 7; i++) onTargetHit(r, i);
  check('lanterns mission latches when all 7 are lit', r.missions.lanterns && r.missions.count === 1,
    `count=${r.missions.count}`);

  r = createRules();
  onDockLock(r); onDockLock(r); onDockLock(r);
  check('festival mission latches when the Festival starts', r.missions.festival && r.missions.count === 1,
    `count=${r.missions.count}`);

  r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  check('ramps mission latches when both ramps are shot', r.missions.ramps && r.missions.count === 1,
    `count=${r.missions.count}`);

  r = createRules();
  buildChain(r, 10);
  check('tide5 mission latches at TIDE x5', r.missions.tide5 && r.missions.count === 1,
    `count=${r.missions.count}`);

  r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Pier Ramp'); // Rally -> Dragon (no Festival running)
  check('dragon mission does NOT latch when the Pearl mode starts',
    r.dragon.active && !r.missions.dragon && r.missions.count === 0,
    `active=${r.dragon.active} count=${r.missions.count}`);
  onRamp(r, 'Pier Ramp'); // 1 ramp inside the window: not caught yet
  check('dragon mission does NOT latch on the first ramp of the mode',
    r.dragon.active && !r.missions.dragon && r.missions.count === 0,
    `rampHits=${r.dragon.rampHits} count=${r.missions.count}`);
  onRamp(r, 'Lighthouse Ramp'); // both ramps: full catch
  check('dragon mission latches when the pearl is caught (full)',
    !r.dragon.active && r.dragon.lastCatch === 'full' && r.missions.dragon,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);

  r = createRules();
  r.score = 800000;
  checkRank(r);
  check('master mission latches at HARBOUR MASTER rank', r.missions.master && r.missions.count === 1,
    `count=${r.missions.count}`);
}

// 2. Two missions grant the ball-save window (10 s), once.
{
  const r = createRules();
  missionDone(r, 'ramps');
  check('1 mission: no reward yet', r.missions.count === 1 && !r.missions.saveGranted);
  missionDone(r, 'tide5');
  check('2 missions: ball save granted', r.missions.saveGranted, `count=${r.missions.count}`);
  check('ball-save window is ~10 s from the grant',
    r.missionSaveUntil - r.time > 9 && r.missionSaveUntil - r.time <= 10,
    `remaining=${(r.missionSaveUntil - r.time).toFixed(1)}s`);
  check('ball-save event pushed', hasEvent(r, 'MISSION REWARD — BALL SAVE'));
}

// 3. Four missions grant an extra ball (ballsLeft + 1), once.
{
  const r = createRules();
  const ballsBefore = r.ballsLeft;
  missionDone(r, 'ramps');
  missionDone(r, 'tide5');
  missionDone(r, 'lanterns');
  check('3 missions: no extra ball yet', r.missions.count === 3 && !r.missions.extraGranted);
  missionDone(r, 'festival');
  check('4 missions: extra ball granted', r.missions.extraGranted && r.ballsLeft === ballsBefore + 1,
    `ballsLeft ${ballsBefore} -> ${r.ballsLeft}`);
  check('extra ball event pushed', hasEvent(r, 'EXTRA BALL'));
}

// 4. Six missions start Master Tide (30 s, x2 on multiplied shots),
// and it expires after 30 s.
{
  const r = createRules();
  missionDone(r, 'lanterns');
  missionDone(r, 'festival');
  missionDone(r, 'ramps');
  missionDone(r, 'tide5');
  missionDone(r, 'dragon');
  check('5 missions: no Master Tide yet', r.missions.count === 5 && !r.missions.masterTideGranted);
  missionDone(r, 'master');
  check('6 missions: Master Tide granted', r.missions.masterTideGranted && r.masterTide.active,
    `count=${r.missions.count}`);
  check('Master Tide window is 30 s', Math.abs(r.masterTide.until - (r.time + MASTER_TIDE_SECONDS)) < 1e-9,
    `until=${r.masterTide.until} time=${r.time}`);
  check('Master Tide event pushed', hasEvent(r, 'MASTER TIDE'));
  const ptsDuring = addScore(r, SCORE.ramp, true);
  check('shot pays x2 during Master Tide (on top of TIDE)', ptsDuring === SCORE.ramp * r.mult * 2,
    `paid=${ptsDuring} base=${SCORE.ramp} mult=x${r.mult}`);
  updateRules(r, MASTER_TIDE_SECONDS + 1);
  check('Master Tide expired after 30 s', !r.masterTide.active);
  const ptsAfter = addScore(r, SCORE.ramp, true);
  check('no x2 after expiry', ptsAfter === SCORE.ramp * r.mult, `paid=${ptsAfter}`);
  check('missions stay done after expiry', r.missions.count === 6);
}

// 5. Master Tide jackpot: the first dock lock pays 250,000 x TIDE
// (x2 while Master Tide runs); the second lock pays nothing extra.
{
  const r = createRules();
  missionDone(r, 'lanterns');
  missionDone(r, 'festival');
  missionDone(r, 'ramps');
  missionDone(r, 'tide5');
  missionDone(r, 'dragon');
  missionDone(r, 'master'); // 6th -> Master Tide starts
  check('Master Tide active before the lock', r.masterTide.active);
  const scoreBefore = r.score;
  const multBefore = r.mult;
  onDockLock(r); // 1st lock: jackpot
  const jackpotPaid = r.score - scoreBefore;
  check('first dock lock pays the jackpot (250,000 x TIDE x Harbour x2)',
    jackpotPaid === MASTER_TIDE_JACKPOT * multBefore * 2,
    `paid=${jackpotPaid} jackpot=${MASTER_TIDE_JACKPOT} mult=x${multBefore}`);
  check('jackpot event pushed', hasEvent(r, 'MASTER TIDE JACKPOT'));
  check('jackpot flag set', r.masterTide.jackpotPaid);
  const scoreBefore2 = r.score;
  onDockLock(r); // 2nd lock: no jackpot again
  check('second dock lock pays no jackpot', r.score === scoreBefore2, `score ${scoreBefore2} -> ${r.score}`);
}

// 6. Sim-level: the mission ball save rescues a drain inside the window,
// and does not rescue one outside it. (Real events: both ramps + TIDE x5.)
{
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const r = game.rules;
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  buildChain(r, 10);
  check('ball-save window is open', r.time < r.missionSaveUntil, `time=${r.time} until=${r.missionSaveUntil}`);
  const ballsLeftBefore = r.ballsLeft;
  const savesBefore = game.stats.missionSavesUsed;
  // Force a drain: drop the ball below the drain line.
  const ball = game.balls[0];
  ball.y = game.table.drainY + 10;
  ball.vy = 500;
  stepGame(game, { left: false, right: false }, STEP);
  check('drain inside the window is saved (ball still in play)', game.balls.length === 1,
    `balls=${game.balls.length}`);
  check('save counted', game.stats.missionSavesUsed === savesBefore + 1,
    `saves ${savesBefore} -> ${game.stats.missionSavesUsed}`);
  check('saved drain costs no ball', r.ballsLeft === ballsLeftBefore, `ballsLeft=${r.ballsLeft}`);
  // Let the window expire, then drain again: this time it costs a ball.
  updateRules(r, MISSION_SAVE_SECONDS + 1);
  const ball2 = game.balls[0];
  ball2.y = game.table.drainY + 10;
  ball2.vy = 500;
  stepGame(game, { left: false, right: false }, STEP);
  check('drain outside the window costs a ball', r.ballsLeft === ballsLeftBefore - 1,
    `ballsLeft=${r.ballsLeft}`);
}

// 7. Rewards fire once per game: completing the same missions again
// does not re-grant them.
{
  const r = createRules();
  missionDone(r, 'lanterns');
  missionDone(r, 'festival'); // 2 -> save
  const until1 = r.missionSaveUntil;
  missionDone(r, 'lanterns'); // already done: no-op
  missionDone(r, 'festival'); // already done: no-op
  check('re-completing a mission does not re-grant the save', r.missionSaveUntil === until1 && r.missions.count === 2,
    `count=${r.missions.count}`);
  missionDone(r, 'ramps');
  missionDone(r, 'tide5'); // 4 -> extra ball
  const ballsAfterExtra = r.ballsLeft;
  missionDone(r, 'ramps');
  missionDone(r, 'tide5');
  check('re-completing does not re-grant the extra ball', r.ballsLeft === ballsAfterExtra && r.missions.count === 4,
    `ballsLeft=${r.ballsLeft} count=${r.missions.count}`);
}

// 8. Dragon Pearl mission timing (Tien, 2026-12-11): ticks only when a
// pearl reward is earned — full catch, partial (2 ramp hits), or
// single-ramp reward (timeout/drain with exactly 1 hit). It must NOT
// tick on trigger/activation, on a zero-ramp timeout, or on a
// Festival cancel (no reward is paid there).
{
  const trigger = () => {
    const r = createRules();
    onRamp(r, 'Pier Ramp');
    onRamp(r, 'Pier Ramp');
    onRamp(r, 'Pier Ramp'); // Rally -> Dragon Pearl starts
    return r;
  };

  // Partial catch: two hits of the SAME ramp inside the window.
  let r = trigger();
  check('trigger alone does not tick the dragon mission', !r.missions.dragon && r.missions.count === 0);
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Pier Ramp'); // 2nd hit, same ramp: partial catch
  check('partial catch (2 same-ramp hits) ticks the dragon mission',
    r.dragon.lastCatch === 'partial' && r.missions.dragon && r.missions.count === 1,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);

  // Single-ramp reward on timeout: exactly 1 hit when the clock ends.
  r = trigger();
  onRamp(r, 'Pier Ramp');
  updateRules(r, 31); // past the 30 s window
  check('single-ramp reward on timeout ticks the dragon mission',
    r.dragon.lastCatch === 'single' && r.missions.dragon && r.missions.count === 1,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);

  // Single-ramp reward on drain: exactly 1 hit, then the ball drains.
  r = trigger();
  onRamp(r, 'Pier Ramp');
  onDrain(r);
  check('single-ramp reward on drain ticks the dragon mission',
    r.dragon.lastCatch === 'single' && r.missions.dragon && r.missions.count === 1,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);

  // Zero-ramp timeout: no reward, no tick.
  r = trigger();
  updateRules(r, 31);
  check('zero-ramp timeout does NOT tick the dragon mission',
    !r.dragon.active && r.dragon.lastCatch === null && !r.missions.dragon && r.missions.count === 0,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);

  // Zero-ramp drain: no reward, no tick.
  r = trigger();
  onDrain(r);
  check('zero-ramp drain does NOT tick the dragon mission',
    !r.missions.dragon && r.missions.count === 0, `count=${r.missions.count}`);

  // Festival cancel: the mode ends with no pearl reward, even with a
  // ramp already hit — no tick.
  r = trigger();
  onRamp(r, 'Pier Ramp');
  r.festival = true; // Festival starts mid-mode
  updateRules(r, 0.1);
  check('Festival cancel does NOT tick the dragon mission',
    !r.dragon.active && r.dragon.lastCatch === null && !r.missions.dragon && r.missions.count === 0,
    `lastCatch=${r.dragon.lastCatch} count=${r.missions.count}`);
}

console.log(failures === 0 ? 'missions: ALL PASS' : `missions: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
