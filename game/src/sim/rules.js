// rules.js — Lantern Harbour Pinball rules: the TIDE CHAIN, scoring, lantern
// targets, the DOCK + LANTERN FESTIVAL (ball lock multiball), the CULVERT
// wormhole, the RAMP RALLY, Harbour ranks, kickback ball-save, tilt, and the
// game state machine. Pure logic (no DOM, no canvas) so Node tests can drive
// it directly.
//
// TIDE CHAIN (the visible shaping mechanic): only a target hit, a ramp
// entry, or an intentional flipper shot extends the chain. Bumpers and
// slingshots never do — a player who does nothing must not climb to x5.
// The chain expires after CHAIN_WINDOW seconds with no chain hit, or on
// drain. Multiplier: chain 0-2 -> x1, 3-5 -> x2, 6-9 -> x3, 10+ -> x5.
//
// DOCK + FESTIVAL (phase C, Tien's change to his own prompt): lighting
// DOCK_LANTERNS lanterns opens the DOCK at the top middle of the table.
// A ball entering the open dock is LOCKED there (the next ball is served);
// locking 3 balls starts the LANTERN FESTIVAL — 3-ball multiball, x2
// points, ball save at the start, ends when one ball remains. The dock
// stays open once opened; it closes (and the lanterns reset) when the
// Festival ends. Lighting all 7 lanterns still pays the Lantern Bonus.
//
// CULVERT (phase C): a wormhole-style water culvert with two mouths low on
// the table. A ball entering one mouth (fast, into it) vanishes for half a
// second and pops out of the other mouth with a flash. It feeds the chain
// like a ramp and pays 15,000.
//
// RAMP RALLY (phase C): the parallel ramp objective. 3 ramps on one ball
// starts a 15-second RALLY: every ramp during it pays double. One Rally per
// ball; the counter resets on drain.
//
// HARBOUR RANKS (phase C): score thresholds — Deckhand (0), Mate (150,000),
// Pilot (400,000), Harbour Master (800,000). A rank-up pushes a ticker
// event; the HUD shows the rank and a progress bar to the next rank.

export const CHAIN_WINDOW = 6; // seconds without a chain hit before it fades
export const MULT_STEPS = [
  { min: 0, mult: 1 },
  { min: 3, mult: 2 },
  { min: 6, mult: 3 },
  { min: 10, mult: 5 },
];
export const SCORE = {
  target: 5000,
  ramp: 25000,
  culvert: 15000,
  bumper: 1000, // flat: bumpers never feed the chain and are never multiplied
  sling: 500, // flat
  skillPerfect: 50000,
  skillGood: 25000,
  skillWeak: 5000,
  lanternBonus: 100000,
  rolloverBonus: 50000, // all 3 rollovers lit: base, rides the TIDE mult
  spinner: 1000, // flat, like a bumper: never TIDE-multiplied
  pearl: 150000, // Dragon Pearl: base, rides the TIDE multiplier like the
  // lantern bonus (bigger than a ramp 25,000, same order as the 100,000
  // lantern bonus — the pearl is the table's biggest single shot).
  pearlPartial: 50000, // Dragon Pearl, partial catch (fix round
  // 2026-12-10): any TWO ramp hits inside the window when the two
  // distinct ramps were not both hit. Same order as the rollover bonus
  // — clearly smaller than the full 150,000, but the mode is no longer
  // a dead end when the rare Lighthouse ramp will not come.
  pearlSingle: 25000, // Dragon Pearl, single-ramp partial (depth
  // 2026-12-11): exactly ONE ramp hit when the mode ends by timeout or
  // drain. Same order as one ramp (25,000) — a small reward for the
  // effort, so the mode pays something whenever a ramp was shot. Never
  // paid when a Festival cancels the mode (the Festival is the reward).
};
export const BALLS_PER_GAME = 3;
export const DOCK_LANTERNS = 4; // lanterns lit to open the dock
export const DOCK_LOCKS = 3; // balls locked to start the Festival
export const RALLY_RAMPS = 3; // ramps on one ball to start a Rally
export const RALLY_SECONDS = 15;
// Dragon Pearl: 30 s to shoot BOTH ramps. A ramp ride takes 0.85 s and
// the ball needs ~3-6 s to travel between ramp attempts, so 30 s allows
// 3-4 deliberate attempts at both ramps. Raised from 20 s (fix round
// 2026-12-10): the bot and the Playwright playtest both showed the mode
// is rare and hard to complete in real play (2 triggers / 0 catches in
// 3 human-like games), so the longer window makes both the full pair and
// the existing 2-hit partial catch more achievable. One specific ramp
// (Lighthouse) is the table's rarest shot, so the window must not be
// tighter than this.
export const DRAGON_SECONDS = 30;
export const FESTIVAL_SAVE_SECONDS = 4; // ball save at Festival start

// Port missions (depth 2026-12-11): six missions tracking existing
// events only. Completing missions grants rewards:
//   2 missions -> ball save for 10 s (missionSaveUntil)
//   4 missions -> extra ball (ballsLeft + 1)
//   6 missions -> Master Tide mode for 30 s (all multiplied shots
//     pay double on top of TIDE, and the first dock lock pays the
//     jackpot). The mission definitions are unchanged from the
//     observation-only list: 7 lanterns, Festival, both ramps, TIDE x5,
//     Dragon Pearl, Harbour Master rank. Every mission ticks on
//     COMPLETION, never on activation (Tien, 2026-12-11): the Dragon
//     Pearl mission in particular ticks only when the pearl is caught
//     (full, partial or single-ramp reward) — not when the mode starts,
//     not on a zero-ramp timeout, not on a Festival cancel.
export const MISSION_SAVE_SECONDS = 10;
export const MASTER_TIDE_SECONDS = 30;
export const MASTER_TIDE_JACKPOT = 250000;
// Display name for the final mode (Tien 12:52, Option A): 'Master
// Tide'. It was provisional while it collided with the highest rank AND
// the 6th mission, both also called 'Harbour Master' — Tien chose
// 'Master Tide' for the MODE and kept 'Harbour Master' for the rank and
// the 6th mission. The mode's display name is this ONE string; change
// it here and the events, HUD and banner all follow.
export const MASTER_TIDE_NAME = 'MASTER TIDE';

export const RANKS = [
  { name: 'DECKHAND', at: 0 },
  { name: 'MATE', at: 150000 },
  { name: 'PILOT', at: 400000 },
  { name: 'HARBOUR MASTER', at: 800000 },
];

export function multForChain(chain) {
  let m = 1;
  for (const s of MULT_STEPS) if (chain >= s.min) m = s.mult;
  return m;
}

// Rank index for a score (0..RANKS.length-1).
export function rankForScore(score) {
  let r = 0;
  for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].at) r = i;
  return r;
}

// Progress (0..1) from the current rank toward the next one; 1 at the top.
export function rankProgress(score) {
  const r = rankForScore(score);
  if (r >= RANKS.length - 1) return 1;
  const lo = RANKS[r].at;
  const hi = RANKS[r + 1].at;
  return Math.max(0, Math.min(1, (score - lo) / (hi - lo)));
}

export function createRules() {
  return {
    score: 0,
    chain: 0,
    chainTimer: 0,
    lastChainHit: -10, // time of the last chain increment (rate-limited below)
    mult: 1,
    lanterns: [false, false, false, false, false, false, false],
    // Rollovers (phase C step 4): lit state, one per sensor. The table
    // geometry lives in table.js; this is the single source of truth the
    // renderer reads (the table targets' .lit is never set by the sim,
    // so the rollovers do NOT keep a second copy there).
    rollovers: [false, false, false],
    ballsLeft: BALLS_PER_GAME,
    ballsPlayed: 0,
    kickbackArmed: true,
    kickbackUsed: false,
    rampCombo: 0, // ramps hit on the current ball (2 re-arms the kickback)
    // Dock + Festival.
    dockOpen: false,
    lockedBalls: 0,
    festival: false,
    festivalSaveUntil: 0,
    // Port missions (depth 2026-12-11): per-game latches. rampsHit
    // tracks both ramps across the whole game (not one ball). count is
    // the number of missions done; the save/extra/harbour flags record
    // which rewards were already granted so each fires once per game.
    missions: {
      lanterns: false, festival: false, ramps: false, tide5: false, dragon: false, master: false,
      rampsHit: { pier: false, light: false },
      count: 0, saveGranted: false, extraGranted: false, masterTideGranted: false,
    },
    missionSaveUntil: 0, // ball-save window from the 2-mission reward
    masterTide: { active: false, until: 0, jackpotPaid: false },
    // Ramp Rally.
    rallyActive: false,
    rallyUntil: 0,
    rallyUsed: false,
    // Dragon Pearl (Phase C step 1): summoned by completing a RALLY.
    // Both dragons glow, a pearl appears between the ramp mouths, and
    // the player has DRAGON_SECONDS to shoot BOTH ramps. The mode never
    // runs during a Festival (the trigger is skipped, and a Festival
    // starting mid-mode ends it), and it never touches the TIDE chain.
    // rampHits counts every ramp entry while the mode runs (fix round
    // 2026-12-10): two entries of ANY ramp catch a smaller pearl, so
    // the mode is completable even when the rare Lighthouse ramp will
    // not come; both distinct ramps still pay the full pearl. One entry
    // pays a single-ramp partial when the mode ends by timeout or drain
    // (depth 2026-12-11). lastCatch is 'full' | 'partial' | 'single' |
    // null (set by the catch, read by the sim for its stats).
    dragon: { active: false, until: 0, pierHit: false, lightHit: false, rampHits: 0, lastCatch: null },
    // Ranks.
    rank: 0,
    nudges: [], // timestamps of recent nudges (for tilt)
    tilted: false,
    tiltUntil: 0,
    events: [], // { time, text, kind } — the renderer ticker + sounds read these
    time: 0,
  };
}

export function pushEvent(rules, text, kind) {
  rules.events.push({ time: rules.time, text, kind: kind || 'info' });
  if (rules.events.length > 40) rules.events.splice(0, rules.events.length - 40);
}

// One chain hit: extend the chain, refresh the window, recompute the mult.
// Rate-limited to one increment per 0.1 s: a ball rattling between two
// targets must not spin the chain (and the score) to absurdity.
export function chainHit(rules, what) {
  if (rules.time - rules.lastChainHit < 0.1) return rules.mult;
  rules.lastChainHit = rules.time;
  rules.chain += 1;
  rules.chainTimer = CHAIN_WINDOW;
  const before = rules.mult;
  rules.mult = multForChain(rules.chain);
  if (rules.mult > before) {
    pushEvent(rules, `TIDE x${rules.mult} — CHAIN ${rules.chain}`, 'chain');
  }
  if (rules.mult >= 5) missionDone(rules, 'tide5');
  return rules.mult;
}

// Score a base amount. `multiplied` points ride the TIDE multiplier; the
// Festival doubles everything while it runs (x2 points on top of TIDE),
// and Master Tide doubles everything again while it runs.
export function addScore(rules, base, multiplied) {
  let pts = multiplied ? base * rules.mult : base;
  if (rules.festival) pts *= 2;
  if (rules.masterTide.active) pts *= 2;
  rules.score += pts;
  checkRank(rules);
  return pts;
}

// Rank-up: a new rank pushes a ticker event (the HUD bar shows the rest).
export function checkRank(rules) {
  const r = rankForScore(rules.score);
  if (r > rules.rank) {
    rules.rank = r;
    pushEvent(rules, `RANK UP — ${RANKS[r].name}!`, 'rank');
    if (r >= 3) missionDone(rules, 'master');
  }
}

// Port mission completed: latch it, count it, and grant the reward for
// the threshold just reached (2 -> ball save, 4 -> extra ball,
// 6 -> Master Tide). Each reward fires once per game. Called from
// the rule functions that observe the mission's event; a mission that
// is already latched returns at once, so re-checks are free.
export function missionDone(rules, id) {
  const m = rules.missions;
  if (m[id]) return;
  m[id] = true;
  m.count += 1;
  pushEvent(rules, `MISSION DONE — ${id.toUpperCase()} (${m.count}/6)`, 'mission');
  if (m.count >= 2 && !m.saveGranted) {
    m.saveGranted = true;
    rules.missionSaveUntil = rules.time + MISSION_SAVE_SECONDS;
    pushEvent(rules, `MISSION REWARD — BALL SAVE ${MISSION_SAVE_SECONDS}s!`, 'save');
  }
  if (m.count >= 4 && !m.extraGranted) {
    m.extraGranted = true;
    rules.ballsLeft += 1;
    pushEvent(rules, 'MISSION REWARD — EXTRA BALL!', 'save');
  }
  if (m.count >= 6 && !m.masterTideGranted) {
    m.masterTideGranted = true;
    rules.masterTide.active = true;
    rules.masterTide.until = rules.time + MASTER_TIDE_SECONDS;
    rules.masterTide.jackpotPaid = false;
    pushEvent(rules, `${MASTER_TIDE_NAME} — ${MASTER_TIDE_SECONDS}s, ALL SHOTS x2!`, 'harbour');
  }
}

export function litLanternCount(rules) {
  return rules.lanterns.filter(Boolean).length;
}

export function onTargetHit(rules, index) {
  const wasLit = rules.lanterns[index];
  rules.lanterns[index] = true;
  chainHit(rules, 'target');
  const pts = addScore(rules, SCORE.target, true);
  pushEvent(rules, `LANTERN ${'LANTERN'[index]} LIT — +${pts.toLocaleString('en-US')}`, 'target');
  if (!wasLit && !rules.dockOpen && litLanternCount(rules) >= DOCK_LANTERNS) {
    // Enough lanterns: the dock opens. It stays open for the rest of the
    // game (until the Festival ends), even if the lanterns later reset.
    rules.dockOpen = true;
    pushEvent(rules, 'DOCK OPEN — SHOOT THE CENTRE DOCK TO LOCK A BALL', 'dock');
  }
  if (!wasLit && litLanternCount(rules) === 7) {
    // All 7 lit: Lantern Bonus. The lanterns reset; the dock (if open)
    // stays open — it is already unlocked, the bonus is separate.
    // Lighting all 7 also completes the 7 LANTERNS mission (latched
    // before the reset, so the mission survives it).
    missionDone(rules, 'lanterns');
    const bonus = addScore(rules, SCORE.lanternBonus, true);
    pushEvent(rules, `ALL LANTERNS LIT — BONUS +${bonus.toLocaleString('en-US')}`, 'bonus');
    rules.lanterns = [false, false, false, false, false, false, false];
    return { bonus, allLit: true };
  }
  return { bonus: 0, allLit: false };
}

// A ball entered the open dock and is locked. Returns 'festival' when the
// third lock starts the Festival, else 'locked'. During Master Tide,
// the first lock also pays the jackpot.
export function onDockLock(rules) {
  rules.lockedBalls += 1;
  pushEvent(rules, `BALL LOCKED IN THE DOCK — ${rules.lockedBalls}/${DOCK_LOCKS}`, 'dock');
  if (rules.masterTide.active && !rules.masterTide.jackpotPaid) {
    rules.masterTide.jackpotPaid = true;
    const jackpot = addScore(rules, MASTER_TIDE_JACKPOT, true);
    pushEvent(rules, `${MASTER_TIDE_NAME} JACKPOT — +${jackpot.toLocaleString('en-US')}`, 'harbour');
  }
  if (rules.lockedBalls >= DOCK_LOCKS) {
    rules.festival = true;
    rules.festivalSaveUntil = rules.time + FESTIVAL_SAVE_SECONDS;
    pushEvent(rules, 'LANTERN FESTIVAL — 3 BALLS, x2 POINTS!', 'festival');
    missionDone(rules, 'festival');
    return 'festival';
  }
  return 'locked';
}

// The Festival ends when one ball remains: back to one ball, the dock
// closes, the lanterns reset, and the next Festival must be earned again.
export function endFestival(rules) {
  rules.festival = false;
  rules.festivalSaveUntil = 0;
  rules.lockedBalls = 0;
  rules.dockOpen = false;
  rules.lanterns = [false, false, false, false, false, false, false];
  pushEvent(rules, 'FESTIVAL OVER — BACK TO ONE BALL', 'festival');
}

export function onRamp(rules, name) {
  chainHit(rules, 'ramp');
  // A Rally doubles ramps while it runs (the ramp that starts it pays
  // normal — the double starts with the next one).
  const rallyPay = rules.rallyActive ? 2 : 1;
  const pts = addScore(rules, SCORE.ramp * rallyPay, true);
  pushEvent(rules, `${name.toUpperCase()} — +${pts.toLocaleString('en-US')}`, 'ramp');
  rules.rampCombo += 1;
  // Port mission BOTH RAMPS (per-game, not per-ball): latch each ramp
  // the first time it is shot; both latched completes the mission.
  if (name === 'Pier Ramp') rules.missions.rampsHit.pier = true;
  else if (name === 'Lighthouse Ramp') rules.missions.rampsHit.light = true;
  if (rules.missions.rampsHit.pier && rules.missions.rampsHit.light) missionDone(rules, 'ramps');
  if (!rules.kickbackArmed && rules.rampCombo >= 2) {
    rules.kickbackArmed = true;
    pushEvent(rules, 'KICKBACK RE-LIT — 2 RAMPS IN A ROW', 'save');
  }
  // Dragon Pearl: a ramp entry while the mode is already running marks
  // that ramp. Both marked before the countdown ends = the full pearl.
  // (The ramp that STARTS the mode is not marked: the mode starts after
  // it, so the player still has to shoot both ramps — the dot-matrix
  // says "SHOOT PIER, THEN LIGHTHOUSE" from a clean slate.)
  // Partial catch (fix round 2026-12-10): any TWO ramp entries inside
  // the window catch a smaller pearl. The bot measured 0 full catches
  // in 900 s (3 triggers, all ended by drain, 0-1 ramp hits during the
  // mode) — the 20 s window is too short for two specific ramps when a
  // ramp comes only ~once per 35 s, and the ball usually drains first.
  // The full pair still pays the big pearl; the partial is the safety
  // net, not the goal.
  if (rules.dragon.active) {
    rules.dragon.rampHits += 1;
    if (name === 'Pier Ramp') rules.dragon.pierHit = true;
    else if (name === 'Lighthouse Ramp') rules.dragon.lightHit = true;
    if (rules.dragon.pierHit && rules.dragon.lightHit) catchDragonPearl(rules);
    else if (rules.dragon.rampHits >= 2) catchDragonPearlPartial(rules);
  }
  if (!rules.rallyActive && !rules.rallyUsed && rules.rampCombo >= RALLY_RAMPS) {
    rules.rallyActive = true;
    rules.rallyUsed = true;
    rules.rallyUntil = rules.time + RALLY_SECONDS;
    pushEvent(rules, `RAMP RALLY — ${RALLY_SECONDS}s, RAMPS x2!`, 'rally');
    // Completing a Rally summons the Dragon Pearl: the two dragons glow
    // and the player has DRAGON_SECONDS to shoot both ramps. The 15 s
    // Rally double-pay and the Pearl countdown coexist; the ramp that
    // starts the Rally pays normal, as Rally does today.
    tryStartDragon(rules);
  }
  return pts;
}

// Start the Dragon Pearl mode. Returns false (mode skipped, no pending
// state) when a Festival is running — the two modes never overlap.
export function tryStartDragon(rules) {
  if (rules.dragon.active || rules.festival) return false;
  rules.dragon.active = true;
  rules.dragon.until = rules.time + DRAGON_SECONDS;
  rules.dragon.pierHit = false;
  rules.dragon.lightHit = false;
  rules.dragon.rampHits = 0;
  rules.dragon.lastCatch = null;
  pushEvent(rules, `DRAGON PEARL — SHOOT BOTH RAMPS IN ${DRAGON_SECONDS}s!`, 'dragon');
  // No mission tick here: starting the mode is not completing it. The
  // DRAGON PEARL mission ticks in the catch functions below, when a
  // pearl reward (full / partial / single) is actually earned.
  return true;
}

// Both ramps shot inside the window: the pearl is caught. The reward
// rides the TIDE multiplier (addScore), like the lantern bonus.
function catchDragonPearl(rules) {
  rules.dragon.active = false;
  rules.dragon.lastCatch = 'full';
  const pts = addScore(rules, SCORE.pearl, true);
  missionDone(rules, 'dragon'); // caught: the mission completes now
  pushEvent(rules, `DRAGON PEARL CAUGHT — +${pts.toLocaleString('en-US')}`, 'dragon');
  return pts;
}

// Partial catch (fix round 2026-12-10): any TWO ramp entries inside the
// window, when the two distinct ramps were not both hit. A smaller
// pearl (50,000 x TIDE) instead of nothing — the mode ends, the player
// keeps a reward for two ramps, and the full pair stays the big prize.
function catchDragonPearlPartial(rules) {
  rules.dragon.active = false;
  rules.dragon.lastCatch = 'partial';
  const pts = addScore(rules, SCORE.pearlPartial, true);
  missionDone(rules, 'dragon'); // partial catch still completes it
  pushEvent(rules, `DRAGON PEARL — 2 RAMPS — +${pts.toLocaleString('en-US')}`, 'dragon');
  return pts;
}

// Single-ramp partial (depth 2026-12-11): exactly ONE ramp entry when
// the mode ends by timeout or drain. A small pearl (25,000 x TIDE) so
// the mode pays something whenever a ramp was shot. Called only from
// the timeout and drain end paths — never from the Festival-cancel path
// (the Festival is the reward there) and never while the mode is still
// running (a second ramp could still upgrade it to a partial or full).
function catchDragonPearlSingle(rules) {
  rules.dragon.active = false;
  rules.dragon.lastCatch = 'single';
  const pts = addScore(rules, SCORE.pearlSingle, true);
  missionDone(rules, 'dragon'); // single-ramp reward earned: completes it
  pushEvent(rules, `DRAGON PEARL — 1 RAMP — +${pts.toLocaleString('en-US')}`, 'dragon');
  return pts;
}

// The culvert feeds the chain like a ramp (a deliberate shot, not a bumper).
export function onCulvert(rules) {
  chainHit(rules, 'culvert');
  const pts = addScore(rules, SCORE.culvert, true);
  pushEvent(rules, `CULVERT — +${pts.toLocaleString('en-US')}`, 'culvert');
  return pts;
}

export function onFlipperShot(rules) {
  chainHit(rules, 'flipper');
}

// ROLLOVERS (phase C step 4): sensors, not targets — lighting one never
// feeds the TIDE chain (the chain stays targets/ramps/flipper-shots
// only, like bumpers). All three lit pays the rollover bonus (rides the
// TIDE multiplier, like the lantern bonus) and resets the set so it can
// be earned again. Lighting one or two pays nothing.
export function onRollover(rules, index) {
  if (rules.rollovers[index]) return { bonus: 0, allLit: false };
  rules.rollovers[index] = true;
  if (!rules.rollovers.every(Boolean)) return { bonus: 0, allLit: false };
  const bonus = addScore(rules, SCORE.rolloverBonus, true);
  pushEvent(rules, `ROLLOVER BONUS — ALL 3 LIT — +${bonus.toLocaleString('en-US')}`, 'bonus');
  rules.rollovers = [false, false, false];
  return { bonus, allLit: true };
}

// SPINNER (phase C step 4): flat 1,000, never multiplied by TIDE (like a
// bumper), never feeds the chain.
export function onSpinner(rules) {
  return addScore(rules, SCORE.spinner, false);
}

export function onBumper(rules) {
  return addScore(rules, SCORE.bumper, false);
}

export function onSling(rules) {
  return addScore(rules, SCORE.sling, false);
}

export function onSkillShot(rules, power) {
  // power 0..1 (ping-pong charge). Perfect window 0.70-0.88.
  let pts;
  let label;
  if (power >= 0.7 && power <= 0.88) {
    pts = SCORE.skillPerfect;
    label = 'SKILL SHOT PERFECT';
  } else if (power >= 0.4) {
    pts = SCORE.skillGood;
    label = 'SKILL SHOT GOOD';
  } else {
    pts = SCORE.skillWeak;
    label = 'SKILL SHOT';
  }
  if (rules.festival) pts *= 2;
  rules.score += pts;
  checkRank(rules);
  pushEvent(rules, `${label} — +${pts.toLocaleString('en-US')}`, 'skill');
  return { pts, label };
}

export function onDrain(rules) {
  // Dragon Pearl: a drain with exactly one ramp hit during the mode pays
  // the single-ramp partial (25,000 x live TIDE) — the player earned a
  // ramp inside the window, so the mode is not a dead end even when the
  // ball is lost. Paid BEFORE the chain/mult reset so it rides the live
  // multiplier, like the timeout path. lastCatch is preserved below so
  // the sim can count it.
  const dragonSingle = rules.dragon.active && rules.dragon.rampHits === 1;
  if (dragonSingle) catchDragonPearlSingle(rules);
  rules.chain = 0;
  rules.chainTimer = 0;
  rules.mult = 1;
  rules.rampCombo = 0;
  rules.rallyActive = false;
  rules.rallyUsed = false;
  rules.dragon.active = false;
  rules.dragon.pierHit = false;
  rules.dragon.lightHit = false;
  rules.dragon.rampHits = 0;
  rules.dragon.lastCatch = dragonSingle ? 'single' : null;
  rules.lanterns = [false, false, false, false, false, false, false];
  rules.rollovers = [false, false, false]; // a new ball starts with them unlit
  rules.kickbackArmed = true;
  rules.kickbackUsed = false;
  rules.ballsLeft -= 1;
  pushEvent(rules, rules.ballsLeft > 0 ? 'BALL DRAINED' : 'LAST BALL DRAINED', 'drain');
}

export function onKickback(rules, side) {
  rules.kickbackArmed = false;
  rules.kickbackUsed = true;
  pushEvent(rules, `KICKBACK SAVE — ${side.toUpperCase()} OUTLANE`, 'save');
}

export function onTilt(rules) {
  rules.tilted = true;
  rules.tiltUntil = rules.time + 3;
  pushEvent(rules, 'TILT! — BALL LOST, NO BONUS', 'tilt');
}

// Nudge bookkeeping: returns 'ok' | 'warn' | 'tilt'.
export function registerNudge(rules) {
  const now = rules.time;
  rules.nudges = rules.nudges.filter((t) => now - t < 2);
  rules.nudges.push(now);
  if (rules.nudges.length >= 3) {
    rules.nudges = [];
    return 'tilt';
  }
  if (rules.nudges.length === 2) return 'warn';
  return 'ok';
}

// ballLive (depth 2026-12-11): the Dragon countdown only runs while a
// ball is live. The sim passes game.state === 'playing'; rules-only
// callers default to true (the old behaviour). While the ball is on
// the plunger or between balls, the deadline is pushed forward by dt,
// so the remaining time (until - time) is frozen instead of ticking
// away — a dock lock during Dragon no longer eats the player's window.
export function updateRules(rules, dt, ballLive = true) {
  rules.time += dt;
  if (rules.chainTimer > 0) {
    rules.chainTimer -= dt;
    if (rules.chainTimer <= 0) {
      rules.chainTimer = 0;
      if (rules.chain > 0) {
        pushEvent(rules, 'TIDE FADED — CHAIN RESET', 'chain');
      }
      rules.chain = 0;
      rules.mult = 1;
    }
  }
  if (rules.rallyActive && rules.time >= rules.rallyUntil) {
    rules.rallyActive = false;
    pushEvent(rules, 'RALLY OVER — 3 RAMPS FOR THE NEXT ONE', 'rally');
  }
  // Dragon Pearl: the countdown ends with no penalty beyond the lost
  // opportunity (the chain, the score and the Rally are untouched). A
  // Festival starting mid-mode ends it at once — the two modes never
  // overlap, so a dock lock during Dragon play costs the pearl, not the
  // Festival. A timeout with exactly one ramp hit pays the single-ramp
  // partial (25,000 x TIDE) instead of nothing; zero hits still pays
  // nothing. A Festival cancel never pays the single partial.
  if (rules.dragon.active) {
    if (!ballLive) rules.dragon.until += dt;
    if (rules.festival) {
      rules.dragon.active = false;
      rules.dragon.lastCatch = null; // no single partial on a Festival cancel
      pushEvent(rules, 'DRAGON PEARL LOST — FESTIVAL TAKES OVER', 'info');
    } else if (rules.time >= rules.dragon.until) {
      if (rules.dragon.rampHits === 1) catchDragonPearlSingle(rules);
      else {
        rules.dragon.active = false;
        rules.dragon.lastCatch = null; // clear any stale catch from an earlier mode
        pushEvent(rules, 'DRAGON PEARL LOST — THE PEARL SLIPS AWAY', 'info');
      }
    }
  }
  if (rules.tilted && rules.time >= rules.tiltUntil) rules.tilted = false;
  // Master Tide (depth 2026-12-11): a timed mode, 30 s from the
  // 6th mission. Expiry ends the x2 and the jackpot window; the
  // missions stay done (they are per-game latches, not per-mode).
  if (rules.masterTide.active && rules.time >= rules.masterTide.until) {
    rules.masterTide.active = false;
    pushEvent(rules, `${MASTER_TIDE_NAME} OVER — THE HARBOUR IS YOURS`, 'harbour');
  }
}

// ---- the next objective, in plain words (dot-matrix + idle ticker) ----
// Priority: Dragon Pearl > Festival > dock lock > dock opening > chain.
// The second line always names the parallel track (lanterns / chain /
// rally) so the player sees two objectives at once.
export function nextObjective(rules) {
  const lit = litLanternCount(rules);
  if (rules.dragon.active) {
    // Dragon first: line 1 names the ramp(s) still needed plus the
    // seconds left; line 2 keeps the other track (dock / lanterns) in
    // view. Longest line 1 ("SHOOT PIER, THEN LIGHTHOUSE — 20s", 33
    // chars) fits the 346 px dot-matrix at 17 px Courier (~337 px).
    const secs = Math.max(0, Math.ceil(rules.dragon.until - rules.time));
    const line1 = !rules.dragon.pierHit && !rules.dragon.lightHit
      ? `SHOOT PIER, THEN LIGHTHOUSE — ${secs}s`
      : `SHOOT ${rules.dragon.pierHit ? 'LIGHTHOUSE' : 'PIER'} — ${secs}s`;
    const line2 = rules.dockOpen
      ? `${DOCK_LOCKS - rules.lockedBalls} MORE LOCK${DOCK_LOCKS - rules.lockedBalls === 1 ? '' : 'S'} FOR FESTIVAL`
      : `${DOCK_LANTERNS - lit} MORE TARGET${DOCK_LANTERNS - lit === 1 ? '' : 'S'} TO OPEN THE DOCK`;
    return [line1, line2];
  }
  if (rules.festival) {
    const line2 = rules.mult >= 5
      ? 'TIDE x5 — KEEP THE CHAIN ALIVE'
      : `CHAIN x${rules.mult} — KEEP IT ALIVE`;
    return ['FESTIVAL — 3 BALLS, x2 POINTS', line2];
  }
  if (rules.dockOpen) {
    const left = DOCK_LOCKS - rules.lockedBalls;
    return [`LOCK ${left} MORE BALL${left === 1 ? '' : 'S'} FOR FESTIVAL`, 'SHOOT THE DOCK — CENTRE TABLE'];
  }
  const toDock = DOCK_LANTERNS - lit;
  const line1 = `${toDock} MORE TARGET${toDock === 1 ? '' : 'S'} TO OPEN THE DOCK`;
  const line2 = rules.mult >= 2
    ? `CHAIN x${rules.mult} — ${rules.chain} HITS · ${lit}/7 LIT`
    : `CHAIN x1 — 3 HITS TO x2 · ${lit}/7 LIT`;
  return [line1, line2];
}

// ---- high scores (localStorage, guarded; defaults so the end screen always
// shows a table on first play) ----
export const HIGH_KEY = 'lantern-harbour-highscores-v1';
export const DEFAULT_HIGHS = [
  { name: 'LANTERN', score: 250000 },
  { name: 'HARBOUR', score: 180000 },
  { name: 'PIER', score: 120000 },
  { name: 'TIDE', score: 80000 },
  { name: 'GULL', score: 50000 },
];

export function loadHighs(storage) {
  try {
    const raw = storage ? storage.getItem(HIGH_KEY) : null;
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr.slice(0, 5);
    }
  } catch {
    // storage unavailable or corrupt — fall through to defaults.
  }
  return DEFAULT_HIGHS.map((h) => ({ ...h }));
}

export function saveHighs(storage, highs) {
  try {
    if (storage) storage.setItem(HIGH_KEY, JSON.stringify(highs.slice(0, 5)));
  } catch {
    // ignore: high scores are a nicety, never a crash.
  }
}

// Insert a score; returns { highs, rank } where rank is -1 when it did not
// make the table.
export function insertHigh(highs, name, score) {
  const next = [...highs, { name, score }]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const rank = next.findIndex((h) => h.name === name && h.score === score);
  return { highs: next, rank };
}
