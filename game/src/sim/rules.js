// rules.js — Lantern Harbour Pinball rules: the TIDE CHAIN, scoring, lantern
// targets, kickback ball-save, tilt, and the game state machine.
// Pure logic (no DOM, no canvas) so Node tests can drive it directly.
//
// TIDE CHAIN (the visible shaping mechanic): only a target hit, a ramp
// entry, or an intentional flipper shot extends the chain. Bumpers and
// slingshots never do — a player who does nothing must not climb to x5.
// The chain expires after CHAIN_WINDOW seconds with no chain hit, or on
// drain. Multiplier: chain 0-2 -> x1, 3-5 -> x2, 6-9 -> x3, 10+ -> x5.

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
  bumper: 1000, // flat: bumpers never feed the chain and are never multiplied
  sling: 500, // flat
  skillPerfect: 50000,
  skillGood: 25000,
  skillWeak: 5000,
  lanternBonus: 100000,
};
export const BALLS_PER_GAME = 3;

export function multForChain(chain) {
  let m = 1;
  for (const s of MULT_STEPS) if (chain >= s.min) m = s.mult;
  return m;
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

export function addScore(rules, base, multiplied) {
  const pts = multiplied ? base * rules.mult : base;
  rules.score += pts;
  return pts;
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
  if (!wasLit && litLanternCount(rules) === 7) {
    // All 7 lit: Lantern Bonus in phase A (Festival multiball is phase C;
    // the hook lives here so phase C only swaps this branch).
    const bonus = addScore(rules, SCORE.lanternBonus, true);
    pushEvent(rules, `ALL LANTERNS LIT — BONUS +${bonus.toLocaleString('en-US')}`, 'bonus');
    rules.lanterns = [false, false, false, false, false, false, false];
    return { bonus, allLit: true };
  }
  return { bonus: 0, allLit: false };
}

export function onRamp(rules, name) {
  chainHit(rules, 'ramp');
  const pts = addScore(rules, SCORE.ramp, true);
  pushEvent(rules, `${name.toUpperCase()} — +${pts.toLocaleString('en-US')}`, 'ramp');
  rules.rampCombo += 1;
  if (!rules.kickbackArmed && rules.rampCombo >= 2) {
    rules.kickbackArmed = true;
    pushEvent(rules, 'KICKBACK RE-LIT — 2 RAMPS IN A ROW', 'save');
  }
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
  rules.score += pts;
  pushEvent(rules, `${label} — +${pts.toLocaleString('en-US')}`, 'skill');
  return { pts, label };
}

export function onDrain(rules) {
  rules.chain = 0;
  rules.chainTimer = 0;
  rules.mult = 1;
  rules.rampCombo = 0;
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
  if (rules.tilted && rules.time >= rules.tiltUntil) rules.tilted = false;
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
