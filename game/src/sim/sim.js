// sim.js — Lantern Harbour Pinball simulation.
// Fixed timestep (1/240 s) with several substeps per frame and continuous
// collision detection, so a fast ball never tunnels through a wall or a
// flipper. The simulation is fully separate from rendering: it owns no
// canvas, no DOM, no audio — a three.js renderer can replace the canvas one
// later without touching this file. Pure JS, importable from Node tests.

import { buildTable, pointAt, BALL_R } from './table.js?v=20261211a';
import { sweptCircleSegment, reflect, circleCircle, capSpeed } from './physics.js?v=20261211a';
import { closestOnSegment } from './vec.js?v=20261211a';
import {
  createRules, updateRules, onTargetHit, onRamp, onFlipperShot, onBumper,
  onSling, onSkillShot, onDrain, onKickback, onTilt, registerNudge,
  onDockLock, endFestival, onCulvert, onRollover, onSpinner,
  loadHighs, saveHighs, insertHigh, BALLS_PER_GAME,
} from './rules.js?v=20261211a';

export const STEP = 1 / 240; // fixed timestep
const GRAVITY = 1900; // px/s^2, sloped-table gravity
const MAX_SPEED = 1400; // must exceed the launch speed needed to clear the gate
// Restitution is deliberately LOW: a heavy steel ball on a wooden table
// loses clearly more energy on every contact, so it settles instead of
// staying lively and bouncing fast. Gravity dominates the contact
// response — no contact adds energy (bumpers/slingshots are kickers by
// design and keep their fixed impulses, not a restitution).
const WALL_REST = 0.25; // walls, flippers, pivot: low bounce, heavy ball
const ROLL_FRICTION = 0.18; // per second: the ball loses speed while rolling
const FLIP_UP_SPEED = 13; // rad/s -> 52 deg in ~70 ms
const FLIP_DOWN_SPEED = 9; // rad/s
const FLIPPER_HALF = 5; // flipper half-thickness for collision
// The flipper rubber absorbs part of the surface velocity before it
// reaches the heavy ball. Calibrated 2026-12-11 with the overlap
// push-out below; raised 0.65 -> 0.70 the same day after Tien's live
// playtest (bounce felt heavy, targets hard to reach). Rise from
// contact is ~52-73 px near the hinge (t=0.25), ~104-154 px at the
// middle (t=0.5) and ~107-131 px at the tip (t=0.9), incoming vy
// 0-600 px/s. The swing itself stays 13 rad/s (~70 ms), so flipper
// feel/input timing is unchanged; only the transferred impulse is
// scaled.
const FLIPPER_TRANSFER = 0.70;
const BUMPER_FIRE = 500; // fixed pop-bumper impulse (Space Cadet style:
// a hard kick away from the cap, not a bounce)
const SLING_FIRE = 280; // fixed slingshot impulse — deliberately gentler
// than the pop bumpers: a slingshot sits right above a flipper, so a hard
// downward kick sends the ball straight at the drain before the player
// can react. The kick is also more sideways than downward (see below),
// so the ball goes across the table toward the other flipper instead of
// straight down the middle.
const CHAIN_FLIP_MIN_UP = 280; // upward speed that counts as a flipper shot

export function createGame(storage) {
  const table = buildTable();
  const game = {
    table,
    rules: createRules(),
    balls: [],
    state: 'title', // title | serving | playing | ballEnd | gameOver
    stateTimer: 0,
    time: 0,
    plungerPower: 0,
    plungerDir: 1,
    shake: 0,
    shakeEnabled: true, // H toggles the screen shake (bumper + nudge)
    tiltFlash: 0,
    particles: [], // gold light bursts (rank-up, pearl catch) — visual only
    highs: loadHighs(storage || null),
    highRank: -1,
    finalScore: 0,
    storage: storage || null,
    stats: {
      drains: 0, rampHits: 0, targetHits: 0, bumperHits: 0, slingHits: 0,
      flipperShots: 0, autoNudges: 0, tilts: 0, steps: 0, simSeconds: 0,
      maxChain: 0, locks: 0, festivals: 0, culvertHits: 0,
      rankUps: 0, maxRank: 0, rolloverHits: 0, rolloverBonuses: 0, spinnerHits: 0,
      // Dragon Pearl (fix round 2026-12-10): how often the mode is
      // triggered, caught, timed out, or cancelled by a Festival — plus
      // which ramp was hit while it ran. The trigger and the catch both
      // happen inside onRamp, so they are counted at the ramp-entry site
      // below; the timeout / Festival-cancel happen in updateRules, so
      // they are counted in stepGame.
      dragonTriggers: 0, dragonCatches: 0, dragonTimeouts: 0,
      dragonFestivalCancels: 0, dragonDrainEnds: 0,
      dragonPartialCatches: 0, dragonSingleCatches: 0, dragonPierHits: 0, dragonLightHits: 0,
      // Port missions (depth 2026-12-11): how often each reward was
      // granted (once per game at most), how often the ball save
      // actually rescued a ball, and how often the Harbour jackpot paid.
      missionSavesGranted: 0, missionExtraGranted: 0, missionMasterTideGranted: 0,
      missionSavesUsed: 0, masterTideJackpots: 0,
    },
    events: [], // drained copy of rules.events for the renderer/sounds
  };
  return game;
}

export function startGame(game) {
  game.rules = createRules();
  game.balls = [];
  game.particles = [];
  game.highRank = -1;
  game.finalScore = 0;
  game.state = 'serving';
  game.stateTimer = 0;
  // Port mission grant flags are per-game (reset so the next game's
  // rewards are counted again).
  game._missionSaveCounted = false;
  game._missionExtraCounted = false;
  game._missionMasterTideCounted = false;
  game._masterTideJackpotCounted = false;
  serveBall(game);
}

function serveBall(game) {
  const p = game.table.plunger;
  game.balls = [{
    x: p.x, y: p.restY, vx: 0, vy: 0, r: BALL_R,
    onRamp: null, trail: [], restX: p.x, restY: p.restY, restTime: 0,
    onFlipper: false, inLane: true, inCulvert: null, culvertCool: 0,
  }];
  game.plungerPower = 0;
  game.plungerDir = 1;
  game.state = 'serving';
  game.stateTimer = 0;
}

export function launchBall(game) {
  if (game.state !== 'serving') return false;
  const ball = game.balls[0];
  if (!ball) return false;
  const power = game.plungerPower;
  // Full power must clear the gate (401 px above the rest point, which needs
  // ~1234 px/s against this gravity); weak launches fall back to the plunger.
  ball.vy = -(650 + power * 950);
  ball.vx = 0;
  ball.inLane = true;
  // The serve must not always take the same path: the ball is flagged for
  // a random sideways kick the moment it clears the gate (see stepBall),
  // so it arcs slightly left or right over the arch and lands in different
  // areas instead of always dropping down the right side into the right
  // culvert. The kick is NOT applied here: while the ball is still in the
  // plunger lane the lane walls would damp a sideways velocity to nothing
  // in a few bounces. Power still sets the height, so the skill shot is
  // unaffected. The randomisation is the serveSpread kick in stepBall:
  // when the ball first falls from the arch (vy > 0, y < 200) it gets a
  // strong random sideways kick, so the serve lands in a different part
  // of the table every time. (An earlier small gate kick while rising was
  // removed: it fired while the ball was still in the lane and pushed it
  // left over the gate early, so its apex sat at y~140 and tunnel test D
  // went flaky.)
  ball.serveSpread = true;
  ball.serveAt = game.time;
  const res = onSkillShot(game.rules, power);
  game.stats.maxChain = Math.max(game.stats.maxChain, game.rules.chain);
  game.state = 'playing';
  game.stateTimer = 0;
  return res;
}

export function setFlipper(game, side, pressed) {
  const f = game.table.flippers.find((fl) => fl.side === side);
  if (!f) return;
  f.pressed = pressed;
  f.target = pressed ? f.active : f.rest;
  if (pressed) f.shotFlag = false;
}

export function nudge(game, dx) {
  if (game.state !== 'playing' || game.rules.tilted) return 'ignored';
  const ball = game.balls[0];
  if (ball && !ball.onRamp) {
    ball.vx += dx * 300;
    ball.vy -= 100;
  }
  if (game.shakeEnabled) game.shake = 8;
  const res = registerNudge(game.rules);
  if (res === 'tilt') {
    tiltOut(game);
    return 'tilt';
  }
  if (res === 'warn') {
    game.tiltFlash = 1.2;
    return 'warn';
  }
  return 'ok';
}

function tiltOut(game) {
  onTilt(game.rules);
  game.stats.tilts += 1;
  game.tiltFlash = 3;
  drainBall(game, true);
}

// Which flipper (if any) the ball is resting on or near, raised or not.
// Returns the flipper, or null, so the anti-stuck nudge can push toward
// that flipper's tip.
function flipperNear(game, ball) {
  for (const f of game.table.flippers) {
    const tx = f.pivot.x + Math.cos(f.angle) * f.len;
    const ty = f.pivot.y + Math.sin(f.angle) * f.len;
    const c = closestOnSegment(ball.x, ball.y, f.pivot.x, f.pivot.y, tx, ty);
    if (c.d2 < 40 * 40) return f;
  }
  return null;
}

// Which raised flipper (if any) the ball is resting on or near — a live
// catch the player is holding on purpose.
function raisedFlipperNear(game, ball) {
  for (const f of game.table.flippers) {
    if (Math.abs(f.angle - f.active) > 0.15) continue;
    const tx = f.pivot.x + Math.cos(f.angle) * f.len;
    const ty = f.pivot.y + Math.sin(f.angle) * f.len;
    const c = closestOnSegment(ball.x, ball.y, f.pivot.x, f.pivot.y, tx, ty);
    if (c.d2 < 40 * 40) return f;
  }
  return null;
}

// Which flipper (if any) the ball is resting ON — not merely near. The
// ball sits on the flipper's top surface: the closest point on the
// flipper segment is strictly inside the segment (away from the pivot,
// where the inlane pocket wedges the ball) and within ~20 px of the
// flipper's centre line (a resting ball is ~BALL_R above the surface).
// Used by the anti-stuck nudge: a ball ON a flipper the player is
// holding is a deliberate live catch, never a stuck ball. A ball wedged
// in the pivot pocket beside a held flipper is NOT on it (its closest
// point is the pivot itself, t = 0), so it is still freed by the
// delayed nudge.
function ballOnFlipper(game, ball) {
  for (const f of game.table.flippers) {
    const tx = f.pivot.x + Math.cos(f.angle) * f.len;
    const ty = f.pivot.y + Math.sin(f.angle) * f.len;
    const c = closestOnSegment(ball.x, ball.y, f.pivot.x, f.pivot.y, tx, ty);
    if (c.t > 0.1 && c.t < 0.99 && c.d2 < 20 * 20) return f;
  }
  return null;
}

function drainBall(game, tilted) {
  game.balls = [];
  game.stats.drains += 1;
  // Dragon Pearl: a drain ends the mode (onDrain clears it) — count it
  // so triggers = catches + timeouts + festival-cancels + drain-ends
  // (+ any mode still active when the run ends). A drain that pays the
  // single-ramp partial is BOTH a drain-end and a single catch (the
  // single counter is an overlapping subset, not a separate bucket).
  if (game.rules.dragon.active) game.stats.dragonDrainEnds += 1;
  onDrain(game.rules);
  if (game.rules.dragon.lastCatch === 'single') game.stats.dragonSingleCatches += 1;
  if (game.rules.ballsLeft > 0) {
    game.state = 'ballEnd';
    game.stateTimer = 0;
  } else {
    game.finalScore = game.rules.score;
    const res = insertHigh(game.highs, 'YOU', game.finalScore);
    game.highs = res.highs;
    game.highRank = res.rank;
    saveHighs(game.storage, game.highs);
    game.state = 'gameOver';
    game.stateTimer = 0;
  }
}

// A ball entered the open dock and is locked in it. The locked ball leaves
// play; the third lock starts the Festival (the 3 locked balls are released
// onto the table), otherwise a fresh ball is served (no ball is lost).
function lockBall(game, ball) {
  game.balls = game.balls.filter((b) => b !== ball);
  game.stats.locks += 1;
  // Dock flash (visual only, like the culvert flash): the renderer draws
  // an expanding ring + glow at the basin for 0.6 s after a lock.
  game.table._dockFlash = { at: game.time };
  const res = onDockLock(game.rules);
  if (res === 'festival') {
    game.stats.festivals += 1;
    releaseFestivalBalls(game);
    return;
  }
  serveBall(game);
}

// Release the 3 locked balls from the dock for the Festival: they drop out
// of the dock basin in three directions and the player plays all 3.
// No ball-ball collision exists in this sim, so the three balls never
// interfere with each other — as the brief requires.
function releaseFestivalBalls(game) {
  const d = game.table.dock;
  const dirs = [
    { x: 0, y: 1 },
    { x: -0.55, y: 0.83 },
    { x: 0.55, y: 0.83 },
  ];
  game.balls = dirs.map((dir, i) => ({
    x: d.x + dir.x * 14, y: d.y + 6, vx: dir.x * 420, vy: 380,
    r: BALL_R, onRamp: null, trail: [],
    restX: d.x, restY: d.y, restTime: 0,
    onFlipper: false, inLane: false, inCulvert: null, culvertCool: 0,
  }));
  game.state = 'playing';
  game.stateTimer = 0;
}

// One ball drained while the Festival runs. The Festival ball does NOT
// cost a ball from the count: within the opening ball-save window it is
// dropped back in from the dock; otherwise it is simply removed. When one
// ball remains the Festival ends (the dock closes, lanterns reset) and the
// remaining ball carries on as the normal current ball. If the last ball
// drains, it is a normal drain.
function drainFestivalBall(game, ball) {
  if (game.rules.time < game.rules.festivalSaveUntil) {
    // Ball save: the ball drops back in from the dock and play continues.
    const d = game.table.dock;
    ball.x = d.x;
    ball.y = d.y + 8;
    ball.vx = 0;
    ball.vy = 320;
    ball.trail = [];
    ball.restX = ball.x;
    ball.restY = ball.y;
    ball.restTime = 0;
    game.rules.events.push({ time: game.rules.time, text: 'BALL SAVED — FESTIVAL BALL SAVE', kind: 'save' });
    return;
  }
  game.balls = game.balls.filter((b) => b !== ball);
  if (game.balls.length === 1) {
    endFestival(game.rules);
    return;
  }
  if (game.balls.length === 0) {
    endFestival(game.rules);
    drainBall(game, false);
  }
}

// ---- per-substep physics ----

function flipperSegment(f, angle) {
  const tx = f.pivot.x + Math.cos(angle) * f.len;
  const ty = f.pivot.y + Math.sin(angle) * f.len;
  return { ax: f.pivot.x, ay: f.pivot.y, bx: tx, by: ty };
}

function stepFlippers(game, dt) {
  for (const f of game.table.flippers) {
    const prev = f.angle;
    const speed = f.target === f.active ? FLIP_UP_SPEED : FLIP_DOWN_SPEED;
    const diff = f.target - f.angle;
    const maxStep = speed * dt;
    if (Math.abs(diff) <= maxStep) f.angle = f.target;
    else f.angle += Math.sign(diff) * maxStep;
    f.omega = (f.angle - prev) / dt;
    // When the flipper has settled back at rest, a new flip may count a shot.
    if (!f.pressed && f.angle === f.rest) f.shotFlag = false;
  }
}

function collideBallWalls(game, ball, p0x, p0y, p1x, p1y, dt) {
  // Returns { x, y, vx, vy, hit } — the ball's corrected position/velocity.
  let best = null;
  const r = ball.r;
  const consider = (hit, kind, ref) => {
    if (!hit) return;
    if (!best || hit.t < best.hit.t) best = { hit, kind, ref };
  };
  for (const w of game.table.walls) {
    consider(sweptCircleSegment(p0x, p0y, p1x, p1y, r, w.ax, w.ay, w.bx, w.by), 'wall', w);
  }
  for (const g of game.table.oneWay) {
    consider(
      sweptCircleSegment(p0x, p0y, p1x, p1y, r, g.ax, g.ay, g.bx, g.by, g.blockSide),
      'gate', g,
    );
  }
  // Flippers: sample the segment at the substep's start and end angles.
  for (const f of game.table.flippers) {
    const prevAngle = f.angle - f.omega * dt;
    for (const a of [prevAngle, f.angle]) {
      const s = flipperSegment(f, a);
      consider(
        sweptCircleSegment(p0x, p0y, p1x, p1y, r + FLIPPER_HALF, s.ax, s.ay, s.bx, s.by),
        'flipper', { flipper: f, angle: a },
      );
    }
    // Pivot circle: the ball cannot slip behind the flipper.
    const pc = circleCircle(p1x, p1y, r, f.pivot.x, f.pivot.y, 10);
    if (pc) {
      const hit = { t: 1, nx: pc.nx, ny: pc.ny };
      if (!best || hit.t < best.hit.t) best = { hit, kind: 'pivot', ref: f };
    }
  }
  if (!best) return { x: p1x, y: p1y, vx: ball.vx, vy: ball.vy, hit: false };
  const { hit, kind, ref } = best;
  // Contact position: the ball centre at first contact, pushed a hair out.
  let cx = p0x + (p1x - p0x) * hit.t + hit.nx * 0.2;
  let cy = p0y + (p1y - p0y) * hit.t + hit.ny * 0.2;
  if (kind === 'flipper' && hit.t === 0) {
    // Already overlapping the flipper at the start of the step (the
    // swinging flipper swept into the ball): push the ball OUT to the
    // collision surface. The old p0 + n*0.2 left the centre inside the
    // 15 px collision capsule, so every step of the ~70 ms swing reset
    // the position to the same spot — velocity looked launched while
    // the ball stayed pinned, then slid into the drain (Tien's live
    // playtest, diagnosed 2026-12-11; hinge/middle rise was 3-33 px).
    const seg = flipperSegment(ref.flipper, ref.angle);
    const closest = closestOnSegment(p0x, p0y, seg.ax, seg.ay, seg.bx, seg.by);
    cx = closest.x + hit.nx * (r + FLIPPER_HALF + 0.2);
    cy = closest.y + hit.ny * (r + FLIPPER_HALF + 0.2);
  }
  let vx = ball.vx;
  let vy = ball.vy;
  if (kind === 'flipper') {
    const f = ref.flipper;
    // Surface velocity of the flipper at the contact point.
    const c = { x: cx, y: cy };
    const dx = c.x - f.pivot.x;
    const dy = c.y - f.pivot.y;
    const d = Math.hypot(dx, dy);
    const svx = -Math.sin(ref.angle) * f.omega * d * FLIPPER_TRANSFER;
    const svy = Math.cos(ref.angle) * f.omega * d * FLIPPER_TRANSFER;
    const rvx = vx - svx;
    const rvy = vy - svy;
    const r = reflect(rvx, rvy, hit.nx, hit.ny, WALL_REST);
    vx = r.vx + svx;
    vy = r.vy + svy;
    ball.onFlipper = true;
    // Grip: a ball resting on a RAISED (held) flipper stays put — the
    // flipper's rubber grips it, so it cannot roll down the slope toward
    // the pivot and into the pocket. Only when the flipper is settled at
    // active (not swinging) and the ball is slow; a swinging flipper (a
    // shot) is never damped, and a lowered flipper never grips (a ball
    // on it must roll off toward the tip and drain). The grip removes
    // ALL of the tangential velocity (not 90%): with 90% the residual
    // creep from gravity still slid the ball ~30 px down the flipper in
    // 5 s, which broke a held live catch — a catch must stay put.
    if (f.angle === f.active && Math.abs(f.omega) < 0.001) {
      const tx = -hit.ny;
      const ty = hit.nx;
      const vt = vx * tx + vy * ty;
      if (Math.abs(vt) < 150) {
        vx -= tx * vt;
        vy -= ty * vt;
      }
    }
    // An intentional flipper shot extends the TIDE chain: the flipper is
    // swinging up and the ball leaves it fast and upward.
    if (!f.shotFlag && f.omega !== 0 && Math.abs(f.omega) > 6 && vy < -CHAIN_FLIP_MIN_UP) {
      f.shotFlag = true;
      onFlipperShot(game.rules);
      game.stats.flipperShots += 1;
    }
  } else if (kind === 'wall' && ref.tag && ref.tag.startsWith('sling')) {
    const sling = ref.tag === 'sling-left'
      ? { x: 0.85, y: 0.53, side: 'left' }
      : { x: -0.85, y: 0.53, side: 'right' };
    // Sling face: low restitution (0.3) — the fixed kick below is the
    // slingshot's energy, not the bounce. The kick points mostly ACROSS
    // the table (0.85 sideways, 0.53 down) so the ball heads toward the
    // other flipper, where the player can save it, instead of straight
    // down the middle at the drain.
    const r = reflect(vx, vy, hit.nx, hit.ny, 0.3);
    vx = r.vx + sling.x * SLING_FIRE;
    vy = r.vy + sling.y * SLING_FIRE;
    const now = game.time;
    if (!game.table._slingCool || (now - (game.table._slingCool[sling.side] || 0)) > 0.2) {
      game.table._slingCool = game.table._slingCool || {};
      game.table._slingCool[sling.side] = now;
      onSling(game.rules);
      game.stats.slingHits += 1;
      game.events.push({ time: now, text: '', kind: 'sling', side: sling.side });
    }
  } else {
    const r = reflect(vx, vy, hit.nx, hit.ny, WALL_REST);
    vx = r.vx;
    vy = r.vy;
  }
  const capped = capSpeed(vx, vy, MAX_SPEED);
  return { x: cx, y: cy, vx: capped.vx, vy: capped.vy, hit: true, kind };
}

function stepBall(game, ball, dt) {
  ball.onFlipper = false;
  if (ball.onRamp) {
    const ride = ball.onRamp;
    ride.t += dt / ride.ramp.rideTime;
    if (ride.t >= 1) {
      const ex = ride.ramp.exit;
      ball.x = ex.x;
      ball.y = ex.y;
      ball.vx = ex.dir.x * 520;
      ball.vy = ex.dir.y * 520;
      ball.onRamp = null;
    } else {
      const p = pointAt(ride.ramp.path, ride.t * ride.ramp.path.total);
      ball.x = p.x;
      ball.y = p.y;
      ball.z = Math.sin(Math.PI * ride.t) * 26; // raised: shadow offset in render
      ball.vx = 0;
      ball.vy = 0;
    }
    return;
  }
  ball.z = 0;
  if (ball.culvertCool > 0) ball.culvertCool -= dt;
  // Serve randomisation: the moment a freshly launched ball clears the
  // gate (first time above y=160) it gets a random sideways kick, so the
  // serve arcs slightly left or right over the arch and the ball lands in
  // Serve spread kick: when a freshly launched ball FIRST starts falling
  // from the arch (vy turns positive while it is still high, y < 200),
  // it gets a strong random sideways kick, so the serve leaves the arch
  // in a different direction every time — left, centre or right — instead
  // of always funnelling down the right side. It must fire HERE, at the
  // top, not lower: by the time the ball has fallen to y=320 it has spent
  // ~2 s bouncing around the arch and the orbit guide, and a kick there
  // is erased by the right-side funnel (the guide + right wall + the
  // right slingshot collect every ball to the same spot, x~297). Fires
  // once, and only within 2.5 s of the launch. Cleared without firing if
  // the ball is swallowed by a culvert or rides a ramp first (see below).
  if (ball.serveSpread) {
    if (game.time - (ball.serveAt || 0) > 2.5) {
      ball.serveSpread = false;
    } else if (ball.vy > 0 && ball.y < 200) {
      // Strong (±700): the ball is moving fast and the arch is curved,
      // so a gentle kick would be swallowed by the next arch bounce.
      // The rightward half is wasted on the wall (the ball leaves the
      // arch at x~420, right against it), but the leftward half sends
      // the ball across the top at a different speed each serve, so the
      // serve lands in a different part of the table instead of always
      // funnelling down the right side into the right culvert.
      ball.vx += (Math.random() - 0.5) * 1400;
      ball.serveSpread = false;
    }
  }
  // Culvert transit: the ball is inside the pipe — hidden, no physics.
  // After 0.5 s it pops out of the other mouth with a flash.
  if (ball.inCulvert) {
    ball.inCulvert.t -= dt;
    if (ball.inCulvert.t <= 0) {
      const ex = ball.inCulvert.exit;
      ball.x = ex.x;
      ball.y = ex.y;
      ball.vx = ex.dir.x * 380;
      ball.vy = 320;
      ball.inCulvert = null;
      ball.culvertCool = 0.8; // do not be swallowed again at once
      ball.trail = [];
      ball.restX = ball.x;
      ball.restY = ball.y;
      ball.restTime = 0;
      game.table._culvertFlash = { x: ex.x, y: ex.y, at: game.time };
    }
    return;
  }
  // Live catch hold: a slow ball resting on a flipper the player is
  // HOLDING stays put. The flipper collision's grip only fires on
  // contact frames, and a ball resting exactly on the surface can creep
  // between contacts (gravity re-accelerates it every substep), sliding
  // ~30 px down the flipper in 5 s. This hold skips gravity and zeroes
  // the velocity while the ball is on a held, settled flipper, so a
  // catch never slides off on its own. It only applies when the flipper
  // is settled at active (not swinging — a shot is never held) and the
  // ball is slow; on release the flipper lowers, the hold stops, and
  // the ball rolls off normally.
  const heldFlip = ballOnFlipper(game, ball);
  const isHeldCatch = heldFlip && heldFlip.pressed
    && heldFlip.angle === heldFlip.active
    && Math.abs(heldFlip.omega) < 0.001
    && Math.hypot(ball.vx, ball.vy) < 150;
  if (isHeldCatch) {
    ball.vx = 0;
    ball.vy = 0;
  }
  // Gravity + light rolling friction, then a capped free flight.
  if (!isHeldCatch) ball.vy += GRAVITY * dt;
  const fr = Math.exp(-ROLL_FRICTION * dt);
  ball.vx *= fr;
  ball.vy *= fr;
  const capped = capSpeed(ball.vx, ball.vy, MAX_SPEED);
  ball.vx = capped.vx;
  ball.vy = capped.vy;
  const p0x = ball.x;
  const p0y = ball.y;
  const p1x = p0x + ball.vx * dt;
  const p1y = p0y + ball.vy * dt;
  const res = collideBallWalls(game, ball, p0x, p0y, p1x, p1y, dt);
  ball.x = res.x;
  ball.y = res.y;
  ball.vx = res.vx;
  ball.vy = res.vy;
  ball.inLane = ball.x > game.table.plunger.laneLeft && ball.y > 160;

  // Pop bumpers: a fixed impulse away from the cap, never accumulating
  // without limit. The kick fires on every contact; the score, sound and
  // flash are gated by the 0.15 s cooldown so a ball resting on a cap
  // cannot machine-gun points. Bumpers pay flat points and NEVER feed
  // the TIDE chain (see rules.onBumper).
  for (const b of game.table.bumpers) {
    const hit = circleCircle(ball.x, ball.y, ball.r, b.x, b.y, b.r);
    if (!hit) continue;
    ball.x += hit.nx * (hit.depth + 0.1);
    ball.y += hit.ny * (hit.depth + 0.1);
    const vn = ball.vx * hit.nx + ball.vy * hit.ny;
    if (vn < 0) {
      // Speed BEFORE the kick: the kick alone is 500, so the post-kick
      // speed would pass any threshold on every hit.
      const speedBefore = Math.hypot(ball.vx, ball.vy);
      const now = game.time;
      ball.vx -= hit.nx * vn;
      ball.vy -= hit.ny * vn;
      ball.vx += hit.nx * BUMPER_FIRE;
      ball.vy += hit.ny * BUMPER_FIRE;
      if (now - (b.cool || 0) > 0.15) {
        b.cool = now;
        // The cap flashes for 0.18 s of sim time; the renderer reads
        // this (game.time) to light the ring and cap.
        b.flashUntil = now + 0.18;
        onBumper(game.rules);
        game.stats.bumperHits += 1;
        // Light screen shake on a HARD bumper hit: the ball must be fast
        // (700+ px/s — half the speed cap). Small (4 vs the nudge's 8)
        // so the HUD stays readable; H turns it off (game.shakeEnabled).
        if (game.shakeEnabled && speedBefore > 700) {
          game.shake = Math.max(game.shake, 4);
        }
        game.events.push({ time: now, text: '', kind: 'bumper', x: b.x, y: b.y });
      }
    }
  }
  // Lantern targets: circle colliders; a hit lights the lantern and feeds
  // the chain. Restitution 0.35 so the ball drops off the target with a
  // dull thud instead of springing away.
  for (let i = 0; i < game.table.targets.length; i++) {
    const t = game.table.targets[i];
    const hit = circleCircle(ball.x, ball.y, ball.r, t.x, t.y, t.r);
    if (!hit) continue;
    ball.x += hit.nx * (hit.depth + 0.1);
    ball.y += hit.ny * (hit.depth + 0.1);
    const vn = ball.vx * hit.nx + ball.vy * hit.ny;
    if (vn < 0) {
      const r = reflect(ball.vx, ball.vy, hit.nx, hit.ny, 0.35);
      ball.vx = r.vx;
      ball.vy = r.vy;
      const now = game.time;
      if (now - (t.cool || 0) > 0.25) {
        t.cool = now;
        onTargetHit(game.rules, i);
        game.stats.targetHits += 1;
        game.events.push({ time: now, text: '', kind: 'target', x: t.x, y: t.y });
      }
    }
    // Resting-ball fix (2026-12-10): a ball balanced exactly on a target
    // rests there — the contact normal is vertical, so gravity is fully
    // supported and the ball re-triggers the target every 0.25 s (~13 hits
    // / ~200,000 in the ~3.5 s before the auto-nudge clears it). A slow
    // ball sitting on the crown of a target is pushed sideways off it.
    // The push only fires for a near-vertical contact from above
    // (hit.ny < -0.9) at low speed (< 120 px/s), so a normal hit — the
    // ball arrives at hundreds of px/s — keeps its exact bounce, and
    // scoring, target positions/sizes and the auto-nudge are untouched.
    // The direction is deterministic: TOWARD the table centre (the
    // centre target T pushes right). Pushing away from the centre was
    // tried first and is WRONG for L: it rolls the ball into the pocket
    // between L's left flank and the deflector rail's free end (62,203),
    // where it wedges at (70.7,197.7) and farms L there instead. The
    // push SETS vx instead of adding to it, so it cannot accumulate over
    // the substeps the ball stays in contact: once |vx| >= 60 the ball
    // is already sliding off, and a ball already moving sideways that
    // fast rolls off on its own.
    if (hit.ny < -0.9 && Math.hypot(ball.vx, ball.vy) < 120 && Math.abs(ball.vx) < 60) {
      ball.vx = (t.x > 230 ? -1 : 1) * 80;
    }
  }
  // Ramp mouths: capture only when the ball is moving into the mouth with
  // speed; otherwise the rim is a solid circle the ball bounces off.
  // Dragon Pearl guide (fix round 2026-12-10): while the mode runs and
  // the Lighthouse ramp is still needed, its mouth captures more
  // generously (r +8, entry speed 120 -> 80). The permanent widening
  // was tried and reverted (it starved target L); this one is scoped to
  // the ~20 s the mode runs, so the base table is untouched, and it only
  // helps the ramp the mode is waiting on. The Pier mouth is unchanged.
  for (const ramp of game.table.ramps) {
    const m = ramp.mouth;
    const dx = ball.x - m.x;
    const dy = ball.y - m.y;
    const d = Math.hypot(dx, dy);
    const dragonGuide = game.rules.dragon.active
      && !game.rules.dragon.lightHit
      && ramp.name === 'Lighthouse Ramp';
    const captureR = m.r + (dragonGuide ? 8 : 0);
    if (d > captureR + ball.r) continue;
    const into = ball.vx * m.dir.x + ball.vy * m.dir.y;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (into > (dragonGuide ? 80 : 120) && speed > 150) {
      ball.onRamp = { ramp, t: 0 };
      ball.serveSpread = false; // the ramp ride already randomises the exit
      // Dragon Pearl counters: the trigger (Rally completes -> mode
      // starts) and the catch (both ramps marked) both happen inside
      // onRamp, so watch the mode's active flag across the call. A ramp
      // entered while the mode already runs counts toward the per-ramp
      // dragon hits (the trigger ramp itself does not — the mode starts
      // after it).
      const dragonWasActive = game.rules.dragon.active;
      onRamp(game.rules, ramp.name);
      game.stats.rampHits += 1;
      if (dragonWasActive) {
        if (ramp.name === 'Pier Ramp') game.stats.dragonPierHits += 1;
        else if (ramp.name === 'Lighthouse Ramp') game.stats.dragonLightHits += 1;
      }
      if (!dragonWasActive && game.rules.dragon.active) game.stats.dragonTriggers += 1;
      else if (dragonWasActive && !game.rules.dragon.active) {
        // The mode ended inside onRamp: a catch. rules.dragon.lastCatch
        // says whether it was the full pair ('full') or the partial
        // two-any-ramps pearl ('partial').
        if (game.rules.dragon.lastCatch === 'partial') game.stats.dragonPartialCatches += 1;
        else game.stats.dragonCatches += 1;
      }
      game.events.push({ time: game.time, text: '', kind: 'ramp', name: ramp.name });
      ball.x = m.x;
      ball.y = m.y;
      ball.vx = 0;
      ball.vy = 0;
      break;
    }
    // Rim bounce.
    const hit = circleCircle(ball.x, ball.y, ball.r, m.x, m.y, m.r);
    if (hit) {
      ball.x += hit.nx * (hit.depth + 0.1);
      ball.y += hit.ny * (hit.depth + 0.1);
      const vn = ball.vx * hit.nx + ball.vy * hit.ny;
      if (vn < 0) {
        const r = reflect(ball.vx, ball.vy, hit.nx, hit.ny, 0.25);
        ball.vx = r.vx;
        ball.vy = r.vy;
      }
    }
  }
  // The DOCK (phase C): a basin in the open centre of the table. While
  // open (and not during the Festival) a ball whose centre enters the
  // basin (d < r) is locked. While closed it is flush with the playfield
  // — the ball rolls over it, no collision — so it never blocks the
  // centre. (A solid rim was tried first: the rim pushed the ball out to
  // d = 30 while capture needed d < 18, and the ball moves at most 5.8 px
  // per substep, so the dock was unreachable — 0 locks in 900 s of bot
  // play. The flush basin fixes that.)
  const dock = game.table.dock;
  {
    const dx = ball.x - dock.x;
    const dy = ball.y - dock.y;
    const d = Math.hypot(dx, dy);
    if (game.rules.dockOpen && !game.rules.festival && d < dock.r) {
      lockBall(game, ball);
      return;
    }
  }
  // The CULVERT: two mouths low on the table. A ball falling into a mouth
  // (moving down, fast) is swallowed and pops out of the other mouth
  // after half a second; otherwise the rim is a solid circle. A short
  // cooldown after an exit stops the ball being swallowed again at once.
  if (!ball.culvertCool || ball.culvertCool <= 0) {
    for (let i = 0; i < game.table.culverts.length; i++) {
      const m = game.table.culverts[i];
      const dx = ball.x - m.x;
      const dy = ball.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d > m.r + ball.r) continue;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (ball.vy > 120 && speed > 150) {
        const other = game.table.culverts[1 - i];
        ball.inCulvert = {
          t: 0.5,
          exit: { x: other.x, y: other.y, dir: { x: other.side === 'left' ? -0.5 : 0.5, y: 1 } },
        };
        ball.serveSpread = false; // the pipe already randomises the exit
        onCulvert(game.rules);
        game.stats.culvertHits += 1;
        game.events.push({ time: game.time, text: '', kind: 'culvert', x: m.x, y: m.y });
        ball.vx = 0;
        ball.vy = 0;
        break;
      }
      const hit = circleCircle(ball.x, ball.y, ball.r, m.x, m.y, m.r);
      if (hit) {
        ball.x += hit.nx * (hit.depth + 0.1);
        ball.y += hit.ny * (hit.depth + 0.1);
        const vn = ball.vx * hit.nx + ball.vy * hit.ny;
        if (vn < 0) {
          const r = reflect(ball.vx, ball.vy, hit.nx, hit.ny, 0.25);
          ball.vx = r.vx;
          ball.vy = r.vy;
        }
      }
    }
  }
  // ROLLOVERS (phase C step 4): sensors the ball passes through — no
  // collision, no chain feed. A lit rollover stays lit until the set
  // completes (bonus + reset) or the ball drains. The 0.25 s cooldown
  // (same as targets) stops one slow pass re-lighting the same rollover
  // right after a reset while the ball is still inside it.
  for (let i = 0; i < game.table.rollovers.length; i++) {
    const ro = game.table.rollovers[i];
    const dx = ball.x - ro.x;
    const dy = ball.y - ro.y;
    const rr = ball.r + ro.r;
    if (dx * dx + dy * dy > rr * rr) continue;
    const now = game.time;
    if (now - (ro.cool || 0) <= 0.25) continue;
    ro.cool = now;
    if (game.rules.rollovers[i]) continue;
    const res = onRollover(game.rules, i);
    game.stats.rolloverHits += 1;
    if (res.allLit) game.stats.rolloverBonuses += 1;
  }
  // SPINNER (phase C step 4): a sensor in the left inlane. Passing spins
  // the bar (angular velocity from the ball's speed, capped so it never
  // whirs absurdly) and pays 1,000 flat. It never touches the ball's
  // velocity — the exit direction is the entry direction plus
  // gravity/friction only.
  {
    const sp = game.table.spinner;
    const dx = ball.x - sp.x;
    const dy = ball.y - sp.y;
    const rr = ball.r + sp.r;
    if (dx * dx + dy * dy < rr * rr) {
      const now = game.time;
      if (now - (sp.cool || 0) > 0.3) {
        sp.cool = now;
        const speed = Math.hypot(ball.vx, ball.vy);
        sp.spin = Math.min(24, 4 + speed * 0.02);
        onSpinner(game.rules);
        game.stats.spinnerHits += 1;
      }
    }
  }
  // Kickback outlanes: a ball rolling down a lit outlane is fired back up.
  if (game.rules.kickbackArmed && !game.rules.tilted) {
    for (const kb of game.table.kickbacks) {
      if (ball.x >= kb.x0 && ball.x <= kb.x1 && ball.y >= kb.y0 && ball.y <= kb.y1 && ball.vy > 50) {
        ball.vx = kb.kick.x * 560;
        ball.vy = kb.kick.y * 560;
        onKickback(game.rules, kb.side);
        game.events.push({ time: game.time, text: '', kind: 'kickback', side: kb.side });
        break;
      }
    }
  }
  // Trail for the renderer (only while moving, only in play). A point is
  // recorded at most every 4th substep (every 1/60 s), so 12 points span
  // ~200 ms of motion: the TIDE light trail reads as a smooth, slower
  // trail, not a fast flicker.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 50 && game.state === 'playing') {
    if (game.stats.steps % 4 === 0) {
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 12) ball.trail.shift();
    }
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
  // Position-based stillness (robust against micro-bounce jitter: a ball
  // resting on a floor jitters at 10-30 px/s, so a speed threshold alone
  // never fires). A ball that stays within 8 px of one spot is stuck.
  const rdx = ball.x - ball.restX;
  const rdy = ball.y - ball.restY;
  if (rdx * rdx + rdy * rdy < 64) ball.restTime += dt;
  else {
    ball.restX = ball.x;
    ball.restY = ball.y;
    ball.restTime = 0;
  }
  // A ball that fell back into the shooter lane and rests there during play
  // is re-served, like a real machine returning the ball to the plunger.
  if (game.state === 'playing' && ball.inLane && ball.restTime > 1.5) {
    ball.restTime = 0;
    game.rules.events.push({ time: game.rules.time, text: 'BALL BACK IN THE LANE — PLUNGE AGAIN', kind: 'info' });
    game.state = 'serving';
    game.plungerPower = 0;
    game.plungerDir = 1;
    ball.x = game.table.plunger.x;
    ball.y = game.table.plunger.restY;
    ball.vx = 0;
    ball.vy = 0;
    ball.trail = [];
    ball.restX = ball.x;
    ball.restY = ball.y;
  } else if (game.state === 'playing' && ball.restTime > 3.5) {
    // Anti-stuck: a ball wedged somewhere gets an automatic nudge free.
    // Near ANY flipper (raised or lowered) the nudge is DIRECTED toward
    // the flipper tip / table centre, out of the pivot pocket where a
    // ball wedges between the inlane guide and the flipper — a random
    // nudge can push the ball back into the pocket it came from, which
    // made the live-catch test flaky. Near a raised flipper the nudge
    // waits longer (6 s — a genuine live catch is brief); near a lowered
    // flipper it fires at 3.5 s.
    // Live catch: a ball resting ON a flipper the player is HOLDING is a
    // deliberate catch, not a stuck ball — never nudge it while the key
    // is held, however long the hold lasts. The rest clock is reset while
    // held, so on release the ball gets the normal 3.5 s to roll off
    // before the anti-stuck nudge can fire. Only "on" the flipper counts:
    // a ball wedged in the pivot pocket beside a held flipper is not on
    // it, so it is still freed by the delayed 6 s nudge.
    const onHeld = ballOnFlipper(game, ball);
    if (onHeld && onHeld.pressed) {
      ball.restTime = 0;
    } else {
      const nearRaised = raisedFlipperNear(game, ball);
      const nearAny = nearRaised || flipperNear(game, ball);
      const threshold = nearRaised ? 6 : 3.5;
      if (ball.restTime > threshold) {
        ball.restTime = 0;
        if (nearAny) {
          ball.vx += (nearAny.side === 'left' ? 260 : -260);
          ball.vy -= 320;
        } else {
          ball.vx += (Math.random() - 0.5) * 240;
          ball.vy -= 280;
        }
        game.stats.autoNudges += 1;
        game.events.push({ time: game.time, text: 'AUTO-NUDGE — BALL FREED', kind: 'auto' });
      }
    }
  }
  // Drain. During the Festival a drained ball is a Festival ball (ball
  // save, or simply removed) — it does not cost a ball from the count.
  // The 2-mission reward is a 10 s ball-save window: a drain inside it
  // drops the ball back in from the dock (like the Festival save) and
  // the window keeps running until it expires.
  if (ball.y > game.table.drainY) {
    if (game.rules.festival) drainFestivalBall(game, ball);
    else if (game.rules.time < game.rules.missionSaveUntil) {
      const d = game.table.dock;
      ball.x = d.x;
      ball.y = d.y + 8;
      ball.vx = 0;
      ball.vy = 320;
      ball.trail = [];
      ball.restX = ball.x;
      ball.restY = ball.y;
      ball.restTime = 0;
      game.stats.missionSavesUsed += 1;
      game.rules.events.push({ time: game.rules.time, text: 'BALL SAVED — MISSION BALL SAVE', kind: 'save' });
    }
    else drainBall(game, false);
  }
}

// One fixed substep. input: { left, right } held flipper states.
export function stepGame(game, input, dt = STEP) {
  game.time += dt;
  game.stats.steps += 1;
  game.stats.simSeconds += dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 30);
  // Spinner: the bar keeps rotating from its last pass, decaying to a
  // stop. Runs for every state (not just 'playing') so a spin does not
  // freeze mid-turn while the next ball is served.
  const sp = game.table.spinner;
  if (sp && sp.spin !== 0) {
    sp.angle += sp.spin * dt;
    sp.spin *= Math.exp(-1.5 * dt);
    if (Math.abs(sp.spin) < 0.05) sp.spin = 0;
  }
  if (game.tiltFlash > 0) game.tiltFlash = Math.max(0, game.tiltFlash - dt);
  // Dragon Pearl counters: a timeout or a Festival-cancel both end the
  // mode inside updateRules. A Festival running means the Festival took
  // over; otherwise the countdown ran out. The Dragon countdown only
  // runs while a ball is live (depth 2026-12-11): serving / ballEnd /
  // gameOver freeze it, so a dock lock during Dragon no longer eats the
  // player's window. A timeout that pays the single-ramp partial is
  // BOTH a timeout and a single catch (overlapping subset).
  const dragonWasActive = game.rules.dragon.active;
  updateRules(game.rules, dt, game.state === 'playing');
  if (dragonWasActive && !game.rules.dragon.active) {
    if (game.rules.festival) game.stats.dragonFestivalCancels += 1;
    else game.stats.dragonTimeouts += 1;
    if (game.rules.dragon.lastCatch === 'single') game.stats.dragonSingleCatches += 1;
  }
  // Port mission reward grants (depth 2026-12-11): the grant flags live
  // in rules.missions (reset per game); the counters live in game.stats
  // (persist across games in a run). Count each grant once, the first
  // step it is observed; the per-game flags are reset in startGame.
  const m = game.rules.missions;
  if (m.saveGranted && !game._missionSaveCounted) { game.stats.missionSavesGranted += 1; game._missionSaveCounted = true; }
  if (m.extraGranted && !game._missionExtraCounted) { game.stats.missionExtraGranted += 1; game._missionExtraCounted = true; }
  if (m.masterTideGranted && !game._missionMasterTideCounted) { game.stats.missionMasterTideGranted += 1; game._missionMasterTideCounted = true; }
  if (game.rules.masterTide.jackpotPaid && !game._masterTideJackpotCounted) { game.stats.masterTideJackpots += 1; game._masterTideJackpotCounted = true; }
  game.stats.maxChain = Math.max(game.stats.maxChain, game.rules.chain);
  if (game.rules.rank > game.stats.maxRank) {
    game.stats.rankUps += game.rules.rank - game.stats.maxRank;
    game.stats.maxRank = game.rules.rank;
  }

  if (game.state === 'serving') {
    // Plunger charge ping-pongs 0 -> 1 -> 0 while held (input handled by
    // the caller through game.plungerHeld); the ball is held still.
    if (game.plungerHeld) {
      game.plungerPower += game.plungerDir * dt * 1.1;
      if (game.plungerPower >= 1) {
        game.plungerPower = 1;
        game.plungerDir = -1;
      } else if (game.plungerPower <= 0) {
        game.plungerPower = 0;
        game.plungerDir = 1;
      }
    }
    return;
  }
  if (game.state === 'ballEnd') {
    game.stateTimer += dt;
    if (game.stateTimer > 1.2) serveBall(game);
    return;
  }
  if (game.state !== 'playing') return;

  // Sync flipper targets from held input (the keydown handler also sets them
  // immediately, so the flip starts on the event, not on the next frame).
  if (input) {
    setFlipperTarget(game, 'left', !!input.left);
    setFlipperTarget(game, 'right', !!input.right);
  }
  stepFlippers(game, dt);
  for (const ball of [...game.balls]) {
    stepBall(game, ball, dt);
    if (game.balls.length === 0) break; // drained mid-step
  }
}

function setFlipperTarget(game, side, pressed) {
  const f = game.table.flippers.find((fl) => fl.side === side);
  if (!f) return;
  f.pressed = pressed;
  f.target = pressed ? f.active : f.rest;
}

export { BALLS_PER_GAME };
