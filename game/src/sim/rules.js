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
};
export const BALLS_PER_GAME = 3;
export const DOCK_LANTERNS = 4; // lanterns lit to open the dock
export const DOCK_LOCKS = 3; // balls locked to start the Festival
export const RALLY_RAMPS = 3; // ramps on one ball to start a Rally
export const RALLY_SECONDS = 15;
export const FESTIVAL_SAVE_SECONDS = 4; // ball save at Festival start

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
    // Ramp Rally.
    rallyActive: false,
    rallyUntil: 0,
    rallyUsed: false,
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
  return rules.mult;
}

// Score a base amount. `multiplied` points ride the TIDE multiplier; the
// Festival doubles everything while it runs (x2 points on top of TIDE).
export function addScore(rules, base, multiplied) {
  let pts = multiplied ? base * rules.mult : base;
  if (rules.festival) pts *= 2;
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
    const bonus = addScore(rules, SCORE.lanternBonus, true);
    pushEvent(rules, `ALL LANTERNS LIT — BONUS +${bonus.toLocaleString('en-US')}`, 'bonus');
    rules.lanterns = [false, false, false, false, false, false, false];
    return { bonus, allLit: true };
  }
  return { bonus: 0, allLit: false };
}

// A ball entered the open dock and is locked. Returns 'festival' when the
// third lock starts the Festival, else 'locked'.
export function onDockLock(rules) {
  rules.lockedBalls += 1;
  pushEvent(rules, `BALL LOCKED IN THE DOCK — ${rules.lockedBalls}/${DOCK_LOCKS}`, 'dock');
  if (rules.lockedBalls >= DOCK_LOCKS) {
    rules.festival = true;
    rules.festivalSaveUntil = rules.time + FESTIVAL_SAVE_SECONDS;
    pushEvent(rules, 'LANTERN FESTIVAL — 3 BALLS, x2 POINTS!', 'festival');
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
  if (!rules.kickbackArmed && rules.rampCombo >= 2) {
    rules.kickbackArmed = true;
    pushEvent(rules, 'KICKBACK RE-LIT — 2 RAMPS IN A ROW', 'save');
  }
  if (!rules.rallyActive && !rules.rallyUsed && rules.rampCombo >= RALLY_RAMPS) {
    rules.rallyActive = true;
    rules.rallyUsed = true;
    rules.rallyUntil = rules.time + RALLY_SECONDS;
    pushEvent(rules, `RAMP RALLY — ${RALLY_SECONDS}s, RAMPS x2!`, 'rally');
  }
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
  rules.chain = 0;
  rules.chainTimer = 0;
  rules.mult = 1;
  rules.rampCombo = 0;
  rules.rallyActive = false;
  rules.rallyUsed = false;
  rules.lanterns = [false, false, false, false, false, false, false];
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

export function updateRules(rules, dt) {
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
  if (rules.tilted && rules.time >= rules.tiltUntil) rules.tilted = false;
}

// ---- the next objective, in plain words (dot-matrix + idle ticker) ----
// Priority: Festival > dock lock > dock opening > chain. The second line
// always names the parallel track (lanterns / chain / rally) so the player
// sees two objectives at once.
export function nextObjective(rules) {
  const lit = litLanternCount(rules);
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
