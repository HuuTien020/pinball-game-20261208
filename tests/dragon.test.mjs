// dragon.test.mjs — Dragon Pearl mode (Phase C step 1).
// Trigger: completing a RALLY (3 ramps on one ball) summons the Pearl —
// both dragons glow, a pearl appears between the ramp mouths, and the
// player has DRAGON_SECONDS to shoot BOTH ramps for 150,000 x TIDE.
// Expiry costs nothing beyond the opportunity; a Festival never overlaps
// (trigger skipped while Festival runs, mode cancelled if one starts);
// the Rally double-pay and the TIDE chain are untouched by the mode.
// Run: node tests/dragon.test.mjs
import {
  createRules, onRamp, onTargetHit, onFlipperShot, onDrain, onDockLock, updateRules,
  nextObjective, DRAGON_SECONDS, SCORE, MISSION_SAVE_SECONDS,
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

// 1. Trigger: 3 ramps on one ball starts the Rally AND the Dragon mode.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  check('2 ramps: no rally, no dragon', !r.rallyActive && !r.dragon.active);
  onRamp(r, 'Pier Ramp');
  check('3rd ramp starts Rally', r.rallyActive && r.rallyUsed);
  check('Rally summons the Dragon Pearl', r.dragon.active, `active=${r.dragon.active}`);
  check('dragon countdown is DRAGON_SECONDS', Math.abs(r.dragon.until - (r.time + DRAGON_SECONDS)) < 1e-9, `until=${r.dragon.until}`);
  check('no ramp marked yet (trigger ramp does not count)', !r.dragon.pierHit && !r.dragon.lightHit);
  check('dragon start event pushed', hasEvent(r, 'DRAGON PEARL — SHOOT BOTH RAMPS'));
}

// 2. Both ramps inside the window: pearl caught, big reward, mode ends.
// (Time advances 0.2 s between ramps: chain hits are rate-limited to one
// per 0.1 s of rules time, so same-timestamp ramps would collapse the
// chain to 1 and the mult to x1 — the mult here must genuinely be x2.)
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp'); // 3rd ramp: Rally + Dragon start
  const before = r.score;
  const chainBefore = r.chain;
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp'); // 1st pearl ramp (Rally double-pay: 25,000 x2 x mult)
  check('first pearl ramp marked Pier', r.dragon.pierHit && !r.dragon.lightHit && r.dragon.active);
  updateRules(r, 5);
  const scoreBeforeCatch = r.score;
  onRamp(r, 'Lighthouse Ramp'); // 2nd pearl ramp: PEARL CAUGHT
  const pearlPaid = r.score - scoreBeforeCatch;
  // The catch pays the pearl (150,000 x TIDE mult) ON TOP of the ramp's
  // own pay (25,000 x Rally x2 x mult): the pearl alone must be >= the
  // base 150,000 x mult (mult is x2 here: chain 5 after 5 ramps).
  const expectedPearl = SCORE.pearl * r.mult;
  check('pearl caught ends the mode', !r.dragon.active);
  check('pearl reward paid (>= 150,000 x mult, on top of the ramp pay)',
    pearlPaid >= expectedPearl + SCORE.ramp * 2 * r.mult,
    `paid=${pearlPaid.toLocaleString('en-US')} pearl=${expectedPearl.toLocaleString('en-US')} mult=x${r.mult}`);
  check('catch event pushed', hasEvent(r, 'DRAGON PEARL CAUGHT'));
  check('chain survived the catch', r.chain >= chainBefore, `chain ${chainBefore} -> ${r.chain}`);
  check('score only went up', r.score > before);
}

// 3. Timeout with exactly ONE ramp hit: the mode ends and pays the
// single-ramp partial (25,000 x TIDE, depth 2026-12-11) instead of
// nothing. The chain is untouched by the timeout itself.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon start
  onRamp(r, 'Pier Ramp'); // mark Pier only (rampHits=1)
  const scoreAtStart = r.score;
  updateRules(r, 18); // 18 s in — the chain has faded by its OWN 6 s
  // window by now (that is the chain's rule, not a Dragon penalty).
  updateRules(r, 11); // t=29 s, Dragon still active (30 s window)
  onFlipperShot(r); // refresh the chain just before expiry (alive until
  // t=35 s), so the test can tell an expiry reset apart from the
  // normal fade.
  const chainAtStart = r.chain;
  const multAtStart = r.mult;
  updateRules(r, 2); // t=31 s, past the 30 s countdown
  check('timeout ends the mode', !r.dragon.active);
  check('timeout with 1 ramp hit pays the single partial (25,000 x mult)',
    r.score === scoreAtStart + SCORE.pearlSingle * multAtStart,
    `score ${scoreAtStart} -> ${r.score} (single=${SCORE.pearlSingle} mult=x${multAtStart})`);
  check('single partial is recorded as single', r.dragon.lastCatch === 'single', `lastCatch=${r.dragon.lastCatch}`);
  check('single partial event pushed', hasEvent(r, 'DRAGON PEARL — 1 RAMP'));
  check('timeout itself does not reset the chain', r.chain === chainAtStart && r.mult === multAtStart,
    `chain ${chainAtStart} -> ${r.chain}, mult x${multAtStart} -> x${r.mult}`);
  // The mode can be summoned again by the next ball's Rally.
  onDrain(r);
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp');
  check('next ball can summon the Pearl again', r.dragon.active);
}

// 3b. Timeout with ZERO ramp hits: the mode ends and pays nothing
// (the old behaviour — the single partial needs a ramp).
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon start, no pearl ramp hit
  const scoreAtStart = r.score;
  updateRules(r, 31); // past the 30 s countdown
  check('timeout with 0 hits ends the mode', !r.dragon.active);
  check('timeout with 0 hits costs no score', r.score === scoreAtStart, `score ${scoreAtStart} -> ${r.score}`);
  check('timeout with 0 hits records no catch', r.dragon.lastCatch === null, `lastCatch=${r.dragon.lastCatch}`);
  check('timeout event pushed', hasEvent(r, 'DRAGON PEARL LOST'));
}

// 4. Festival active: the trigger is skipped (no pending state).
{
  const r = createRules();
  r.festival = true;
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // 3rd ramp: Rally starts, Dragon must NOT
  check('Rally still starts during Festival', r.rallyActive);
  check('Dragon skipped while Festival runs', !r.dragon.active);
  check('no dragon event while Festival runs', !hasEvent(r, 'DRAGON PEARL — SHOOT'));
}

// 5. Festival starting mid-mode cancels the mode (no overlap).
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon start
  check('dragon active before Festival', r.dragon.active);
  r.lockedBalls = 2;
  onDockLock(r); // 3rd lock -> Festival
  check('Festival started', r.festival);
  updateRules(r, 0.01);
  check('Festival cancels the Dragon mode', !r.dragon.active);
}

// 6. Rally still pays double during the Dragon mode (coexistence).
{
  const r = createRules();
  onRamp(r, 'Pier Ramp'); // 25,000 x1
  onRamp(r, 'Pier Ramp'); // 25,000 x1 (chain 2 -> mult x1 still)
  const beforeRally = r.score;
  onRamp(r, 'Pier Ramp'); // 3rd: Rally starts, pays normal
  const triggerPay = r.score - beforeRally;
  check('trigger ramp pays normal (Rally double starts with the next one)',
    triggerPay === SCORE.ramp * r.mult, `paid=${triggerPay} mult=x${r.mult}`);
  const beforeDouble = r.score;
  onRamp(r, 'Lighthouse Ramp'); // during Rally + Dragon: double pay
  const doublePay = r.score - beforeDouble;
  check('ramp during Rally pays double', doublePay === SCORE.ramp * 2 * r.mult,
    `paid=${doublePay} expected=${SCORE.ramp * 2 * r.mult} mult=x${r.mult}`);
  check('Rally still active alongside Dragon', r.rallyActive && r.dragon.active);
}

// 7. TIDE chain survives a full Dragon cycle (start -> catch).
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp'); // Rally + Dragon
  const chainAtStart = r.chain; // 3
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp'); // catch
  check('chain intact through a full Dragon cycle', r.chain === chainAtStart + 2,
    `chain ${chainAtStart} -> ${r.chain}`);
  check('mult intact through a full Dragon cycle', r.mult >= 2, `mult=x${r.mult}`);
}

// 8. Drain resets the Dragon mode (no stale state on the next ball).
// A drain with exactly one ramp hit pays the single-ramp partial
// (depth 2026-12-11) before the reset; a drain with zero hits pays
// nothing.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Pier Ramp'); // mark Pier (rampHits=1)
  const scoreBefore = r.score;
  const multBefore = r.mult;
  onDrain(r);
  check('drain clears the Dragon mode', !r.dragon.active && !r.dragon.pierHit && !r.dragon.lightHit);
  check('drain with 1 ramp hit pays the single partial (25,000 x live mult)',
    r.score === scoreBefore + SCORE.pearlSingle * multBefore,
    `score ${scoreBefore} -> ${r.score} (mult=x${multBefore})`);
  check('drain single partial is recorded as single', r.dragon.lastCatch === 'single', `lastCatch=${r.dragon.lastCatch}`);

  const r2 = createRules();
  onRamp(r2, 'Pier Ramp');
  onRamp(r2, 'Lighthouse Ramp');
  onRamp(r2, 'Pier Ramp'); // Rally + Dragon start, no pearl ramp hit
  const score2Before = r2.score;
  onDrain(r2);
  check('drain with 0 hits clears the mode', !r2.dragon.active);
  check('drain with 0 hits pays nothing', r2.score === score2Before, `score ${score2Before} -> ${r2.score}`);
  check('drain with 0 hits records no catch', r2.dragon.lastCatch === null, `lastCatch=${r2.dragon.lastCatch}`);
}

// 9. Dot-matrix priority: Dragon first, with the ramp still needed +
//    seconds left; line 2 names the other track.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Dragon start at time 0, 30 s left
  let obj = nextObjective(r);
  check('dot-matrix line 1 names both ramps + seconds',
    obj[0] === 'SHOOT PIER, THEN LIGHTHOUSE — 30s', `"${obj[0]}"`);
  check('dot-matrix line 2 names the dock track', obj[1].includes('TO OPEN THE DOCK'), `"${obj[1]}"`);
  onRamp(r, 'Lighthouse Ramp'); // mark Lighthouse
  obj = nextObjective(r);
  check('dot-matrix line 1 names the remaining ramp after one hit',
    obj[0] === 'SHOOT PIER — 30s', `"${obj[0]}"`);
  updateRules(r, 7);
  obj = nextObjective(r);
  check('dot-matrix countdown ticks down', obj[0] === 'SHOOT PIER — 23s', `"${obj[0]}"`);
}

// 10. Sim-level: a real game steps with the mode active and the pearl
//     state survives frames; expiry via stepGame ends the mode cleanly.
//     The ball rests on the raised left flipper (live catch, key held),
//     so it stays in play and the state stays 'playing' — the countdown
//     ticks deterministically. (Launching the ball instead is flaky: the
//     random serve spread sometimes drains it within seconds. And a ball
//     left sitting in the shooter lane is re-served by the sim, which
//     freezes the clock — that is the intended behaviour, not a failure.)
{
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const r = game.rules;
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon
  // Rest the ball on the raised left flipper (live-catch position).
  const f = game.table.flippers[0];
  f.angle = f.active; f.target = f.active; f.pressed = true;
  const ball = game.balls[0];
  ball.x = 187; ball.y = 516; ball.vx = 0; ball.vy = 0; ball.trail = [];
  ball.restX = ball.x; ball.restY = ball.y; ball.restTime = 0;
  for (let i = 0; i < 240 * 5; i++) stepGame(game, { left: true, right: false }, STEP);
  check('mode still active after 5 s of sim steps', r.dragon.active);
  check('sim time advanced the countdown', r.time >= 5);
  for (let i = 0; i < 240 * 26; i++) stepGame(game, { left: true, right: false }, STEP);
  check('mode expired via sim steps', !r.dragon.active);
  check('sim still healthy after expiry', game.balls.length >= 0 && Number.isFinite(r.score));
}

// 11. The 7-lantern bonus does NOT summon the Pearl (RALLY is the only
//     trigger — measured: both fire ~2x/900 s, RALLY fits the ramp theme).
{
  const r = createRules();
  for (let i = 0; i < 7; i++) onTargetHit(r, i);
  check('7 lanterns pay the bonus but summon no Dragon', !r.dragon.active);
  check('lantern bonus still paid', r.score > 0, `score=${r.score}`);
}

// 12. Partial catch (fix round 2026-12-10): any TWO ramp entries inside
//     the window catch a smaller pearl when the two distinct ramps were
//     not both hit. The full pair still pays the big pearl (section 2);
//     the partial is the safety net, not the goal.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp'); // 3rd ramp: Rally + Dragon start
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp'); // 1st pearl ramp: marks Pier, rampHits=1
  check('one pearl ramp: mode still active, no partial yet',
    r.dragon.active && r.dragon.rampHits === 1 && r.dragon.lastCatch === null,
    `rampHits=${r.dragon.rampHits}`);
  const scoreBeforePartial = r.score;
  updateRules(r, 0.2);
  onRamp(r, 'Pier Ramp'); // 2nd pearl ramp, same ramp: PARTIAL catch
  const partialPaid = r.score - scoreBeforePartial;
  const expectedPartial = SCORE.pearlPartial * r.mult;
  check('partial catch ends the mode', !r.dragon.active);
  check('partial catch is recorded as partial', r.dragon.lastCatch === 'partial', `lastCatch=${r.dragon.lastCatch}`);
  check('partial reward paid (>= 50,000 x mult, on top of the ramp pay)',
    partialPaid >= expectedPartial + SCORE.ramp * 2 * r.mult,
    `paid=${partialPaid.toLocaleString('en-US')} partial=${expectedPartial.toLocaleString('en-US')} mult=x${r.mult}`);
  check('partial event pushed', hasEvent(r, 'DRAGON PEARL — 2 RAMPS'));
  check('partial is smaller than the full pearl', SCORE.pearlPartial < SCORE.pearl, `${SCORE.pearlPartial} < ${SCORE.pearl}`);
}

// 13. Partial catch is symmetric: two Lighthouse entries also catch it,
//     and the full pair still takes precedence over the partial.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp');
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp'); // 3rd ramp: Rally + Dragon start
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp'); // 1st pearl ramp: marks Lighthouse
  updateRules(r, 0.2);
  onRamp(r, 'Lighthouse Ramp'); // 2nd pearl ramp, same ramp: PARTIAL
  check('two Lighthouse entries catch the partial', !r.dragon.active && r.dragon.lastCatch === 'partial');

  const r2 = createRules();
  onRamp(r2, 'Pier Ramp');
  updateRules(r2, 0.2);
  onRamp(r2, 'Lighthouse Ramp');
  updateRules(r2, 0.2);
  onRamp(r2, 'Pier Ramp'); // Rally + Dragon start
  updateRules(r2, 0.2);
  onRamp(r2, 'Pier Ramp'); // 1st pearl ramp: Pier
  updateRules(r2, 0.2);
  onRamp(r2, 'Lighthouse Ramp'); // 2nd pearl ramp: the OTHER ramp -> FULL
  check('both distinct ramps still pay the full pearl', !r2.dragon.active && r2.dragon.lastCatch === 'full', `lastCatch=${r2.dragon.lastCatch}`);
}

// 14. Clock pause (depth 2026-12-11): the Dragon countdown only runs
// while a ball is live. updateRules with ballLive=false freezes the
// remaining time; with ballLive=true (the default) it ticks as before.
// A dock lock during Dragon (ball on the plunger) no longer eats the
// player's window.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Dragon start at time 0, 30 s left
  updateRules(r, 10, false); // 10 s pass with no ball live
  let obj = nextObjective(r);
  check('clock frozen while no ball is live', obj[0] === 'SHOOT PIER, THEN LIGHTHOUSE — 30s', `"${obj[0]}"`);
  updateRules(r, 5, true); // 5 s of live play
  obj = nextObjective(r);
  check('clock ticks while the ball is live', obj[0] === 'SHOOT PIER, THEN LIGHTHOUSE — 25s', `"${obj[0]}"`);
  updateRules(r, 25, false); // 25 more seconds with no ball live
  check('mode still active after frozen time', r.dragon.active);
  updateRules(r, 25, true); // 25 s live: the window finally runs out
  check('mode expires once live time runs out', !r.dragon.active);
  check('frozen-time expiry with 0 hits pays nothing', r.dragon.lastCatch === null);
}

// 15. Festival cancel with one ramp hit pays NO single partial (the
// Festival is the reward) and clears the stale catch.
{
  const r = createRules();
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon start
  onRamp(r, 'Pier Ramp'); // mark Pier (rampHits=1)
  const scoreBefore = r.score;
  r.lockedBalls = 2;
  onDockLock(r); // 3rd lock -> Festival
  updateRules(r, 0.01);
  check('Festival cancels the Dragon mode', !r.dragon.active);
  check('Festival cancel pays no single partial', r.score === scoreBefore, `score ${scoreBefore} -> ${r.score}`);
  check('Festival cancel records no catch', r.dragon.lastCatch === null, `lastCatch=${r.dragon.lastCatch}`);
}

// 16. Sim-level: the single partial is counted in game stats. A drain
// during Dragon with one ramp hit increments dragonSingleCatches.
// (The Dragon trigger itself completes the 2nd mission, opening the
// 10 s mission ball-save window — so the drain is forced AFTER the
// window expires, or the save would rescue the ball instead.)
{
  const game = createGame(null);
  startGame(game);
  game.state = 'playing';
  const r = game.rules;
  onRamp(r, 'Pier Ramp');
  onRamp(r, 'Lighthouse Ramp');
  onRamp(r, 'Pier Ramp'); // Rally + Dragon
  onRamp(r, 'Pier Ramp'); // 1 pearl ramp (rampHits=1)
  updateRules(r, MISSION_SAVE_SECONDS + 1); // expire the mission save window (Dragon clock is 30 s, still active)
  const singlesBefore = game.stats.dragonSingleCatches;
  const drainsBefore = game.stats.dragonDrainEnds;
  // Force a drain through the sim (ball below the drain line).
  game.balls[0].y = 700;
  game.balls[0].vy = 500;
  stepGame(game, { left: false, right: false }, STEP);
  check('drain during Dragon counted as a drain-end', game.stats.dragonDrainEnds === drainsBefore + 1,
    `drainEnds ${drainsBefore} -> ${game.stats.dragonDrainEnds}`);
  check('drain with 1 hit counted as a single catch', game.stats.dragonSingleCatches === singlesBefore + 1,
    `singles ${singlesBefore} -> ${game.stats.dragonSingleCatches}`);
}

console.log(failures === 0 ? 'dragon: ALL PASS' : `dragon: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
