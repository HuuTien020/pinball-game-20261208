// shots.js — deterministic frozen states for the 4 screenshots.
// Each shot builds a real Game and places it in a fixed, hand-chosen state
// (score, chain, lanterns, ball position) so the capture is repeatable and
// the frame tells one clear story. No randomness, no animation time.
// Phase C shots show the new features: the dock + ball lock (shot 1), the
// Dragon Pearl mode (shot 2), the Festival multiball (shot 3), and the
// game-over frame with the Harbour rank (shot 4). The order is one game's
// arc in ascending score: 141,500 → 263,500 → 418,500 → 847,500.
// These are STAGED frozen states, not organic play captures (the README
// says so) — but every staged state is legal/reachable under the rules:
// score, rank, chain/mult, lanterns, locks, balls left and Port Mission
// ticks are mutually consistent (Tien, 2026-12-11). In particular a
// mission ticks only on completion: shot 2's Dragon Pearl is still
// running, so DRAGON PEARL is unticked there; shot 3 shows 6 lanterns
// lit, never 7 (the 7th resets the set at once, so all-7-lit is not a
// reachable steady state).

import { createGame, startGame } from '../sim/sim.js?v=20261211a';
import { pointAt } from '../sim/table.js?v=20261211a';
import { DEFAULT_HIGHS } from '../sim/rules.js?v=20261211a';

function baseGame() {
  const game = createGame(null);
  // Past games only — no "YOU" entry mid-game; the current game is not over.
  game.highs = DEFAULT_HIGHS.map((h) => ({ ...h }));
  // The pop-bumper cluster reads lit in every capture: the caps are
  // mid-flash (flashUntil ahead of the frozen game.time), so the light
  // rings and glowing caps show in the screenshots.
  for (const b of game.table.bumpers) b.flashUntil = game.time + 10;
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

// Add a second / third ball to a multiball frame (the sim keeps balls in
// game.balls). Same fields as serveBall() builds, with the ball already
// in play (not in the lane).
function addBall(game, x, y, vx, vy, trail) {
  const b = {
    x, y, vx: vx || 0, vy: vy || 0, r: 10, z: 0,
    onRamp: null, trail: trail || [], restX: x, restY: y, restTime: 0,
    onFlipper: false, inLane: false, inCulvert: null, culvertCool: 0,
  };
  game.balls.push(b);
  return b;
}

function trailFor(x0, y0, x1, y1, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    pts.push({ x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f });
  }
  return pts;
}

// Shot 1 — mid-game, TIDE x3, the DOCK open with 1 ball locked, ball
// resting on the raised left flipper with the light trail behind it.
// 4 lanterns lit (L, A, N, T) — the dock opens at 4.
export function shot1() {
  const game = baseGame();
  startGame(game);
  game.state = 'playing'; // mid-game, not serving: no plunger bar, no skill objective
  game.rules.score = 141500; // Deckhand (Mate at 150,000)
  game.rules.ballsLeft = 2;
  game.rules.chain = 7;
  game.rules.chainTimer = 5;
  game.rules.mult = 3;
  game.rules.rampCombo = 1;
  // 4 lanterns lit: L, A, N, T — the dock opens.
  game.rules.lanterns = [true, true, true, true, false, false, false];
  for (let i = 0; i < 4; i++) game.table.targets[i].lit = true;
  game.rules.dockOpen = true;
  game.rules.lockedBalls = 1;
  // Port Missions 0/6: only the Pier ramp has been shot this game
  // (rampCombo 1), chain x3 (not x5), 4 lanterns (not 7), no Festival,
  // no pearl catch, Deckhand rank — nothing has completed yet.
  game.rules.missions.rampsHit.pier = true;
  // The lock just happened: the dock flash ring + glow show mid-flight.
  game.table._dockFlash = { at: game.time };
  // Raise the left flipper and rest the ball on it (live catch). The ball
  // centre sits one ball radius + flipper half-thickness off the flipper
  // surface, 45 px out from the pivot along the raised flipper.
  const f = game.table.flippers[0];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  setBall(game, 187, 516, 0, 0, trailFor(300, 320, 187, 516, 14));
  game.rules.events = [
    { time: 0, text: 'LANTERN T LIT — +15,000', kind: 'target' },
    { time: 0, text: 'DOCK OPEN — SHOOT THE CENTRE DOCK TO LOCK A BALL', kind: 'dock' },
    { time: 0, text: 'BALL LOCKED IN THE DOCK — 1/3', kind: 'dock' },
    { time: 0, text: 'TIDE x3 — CHAIN 7', kind: 'chain' },
  ];
  return { game, label: 'TIDE x3 — DOCK OPEN — 1 BALL LOCKED' };
}

// Shot 3 — LANTERN FESTIVAL multiball: 3 balls on the table, x2 points,
// chain x5, 6 lanterns lit (never 7: lighting the 7th pays the bonus and
// resets the set immediately, so all-7-lit cannot be a live frame; the
// 7 LANTERNS mission tick below is from an earlier completed set).
// Ball 0 rides the Lighthouse Ramp (raised,
// its shadow on the path below it); ball 1 is caught live on the left
// flipper; ball 2 falls mid-table. The dock is empty — the three locked
// balls were released to start the Festival.
// (Was shot 2 before the reorder: the 4 screenshots now tell one game's
// arc in ascending score — 141,500 → 263,500 → 418,500 → 847,500 — so the
// Festival frame is shot 3 and the Dragon Pearl frame is shot 2.)
export function shot3() {
  const game = baseGame();
  startGame(game);
  game.state = 'playing'; // mid-game, not serving
  game.rules.score = 418500;
  // ballsLeft 2: the 4-mission extra ball has been granted (below), and
  // Festival drains do not cost a ball, so the count cannot be 1 here.
  game.rules.ballsLeft = 2;
  game.rules.chain = 10;
  game.rules.chainTimer = 5.5;
  game.rules.mult = 5;
  game.rules.rank = 2; // Pilot (400,000)
  game.rules.lanterns = [true, true, true, true, true, true, false];
  for (let i = 0; i < 6; i++) game.table.targets[i].lit = true;
  game.rules.dockOpen = true;
  game.rules.lockedBalls = 3; // stays 3 while the Festival runs
  game.rules.festival = true;
  // Port Missions 4/6, each completed: 7 LANTERNS (an earlier set),
  // FESTIVAL (3rd lock), BOTH RAMPS (each shot this game), TIDE x5
  // (chain 10). DRAGON PEARL is unticked — no pearl has been caught —
  // and HARBOUR MASTER needs 800,000. 4 missions => ball save and the
  // extra ball already granted; Master Tide (6) not yet.
  Object.assign(game.rules.missions, {
    lanterns: true, festival: true, ramps: true, tide5: true,
    count: 4, saveGranted: true, extraGranted: true,
  });
  game.rules.missions.rampsHit = { pier: true, light: true };
  game.rules.time = 48;
  game.rules.festivalSaveUntil = 50; // opening ball save, 2 s left
  // Ball 0 mid-ride on the Lighthouse Ramp (t=0.45 of the path): raised
  // (z peaks mid-ride) with a curved trail sampled along the path behind it.
  const ramp = game.table.ramps[1];
  const tRide = 0.45;
  const p = pointAt(ramp.path, tRide * ramp.path.total);
  const ball0 = setBall(game, p.x, p.y, 0, 0, []);
  ball0.z = Math.sin(Math.PI * tRide) * 26;
  const trail = [];
  const N = 20;
  for (let i = 0; i < N; i++) {
    const s = (0.06 + (tRide - 0.06) * (i / (N - 1))) * ramp.path.total;
    trail.push(pointAt(ramp.path, s));
  }
  ball0.trail = trail;
  // Ball 1 caught live on the raised left flipper.
  const f = game.table.flippers[0];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  addBall(game, 187, 516, 0, 0, trailFor(280, 380, 187, 516, 10));
  // Ball 2 falling mid-table, heading for the right flipper.
  addBall(game, 300, 430, 120, 260, trailFor(320, 300, 300, 430, 10));
  game.rules.events = [
    { time: 48, text: 'BALL LOCKED IN THE DOCK — 3/3', kind: 'dock' },
    { time: 48, text: 'LANTERN FESTIVAL — 3 BALLS, x2 POINTS!', kind: 'festival' },
    { time: 48, text: 'TIDE x5 — CHAIN 10', kind: 'chain' },
  ];
  return { game, label: 'LANTERN FESTIVAL — 3 BALLS, x2 POINTS' };
}

// Shot 2 — DRAGON PEARL mode: a Rally just summoned the pearl, the Pier
// ramp is already shot (its pip filled), 14 s left on the countdown, and
// the Lighthouse ramp is still needed. Both dragons glow, the pearl hangs
// between the ramp mouths, the top-bar pill reads "DRAGON PEARL 14s" and
// the dot-matrix names the ramp still needed + seconds left. The ball is
// caught live on the RAISED RIGHT flipper (shot 1 used the left one),
// clear of the pearl and of the CULVERT label. Score 263,500 sits between
// shot 1 (141,500) and shot 3 (418,500).
// Staging is a legal mid-mode snapshot: the Rally (15 s) expired while
// the Pearl window (30 s) still runs, so rampCombo stays 3 with
// rallyActive false; the dock is open (4 lanterns) with 0 locks; the
// chain (6 hits, x3) is untouched by the mode, as the rules require.
export function shot2() {
  const game = baseGame();
  startGame(game);
  game.state = 'playing'; // mid-game, not serving
  game.rules.time = 20;
  game.rules.score = 263500;
  game.rules.ballsLeft = 2;
  game.rules.chain = 6;
  game.rules.chainTimer = 5;
  game.rules.mult = 3;
  game.rules.rank = 1; // Mate (150,000)
  game.rules.lanterns = [true, true, true, true, false, false, false];
  for (let i = 0; i < 4; i++) game.table.targets[i].lit = true;
  game.rules.dockOpen = true;
  game.rules.lockedBalls = 0;
  game.rules.rampCombo = 3;
  game.rules.rallyActive = false;
  game.rules.rallyUsed = true; // the Rally ran and expired on this ball
  // Mid-mode: 16 s of the 30 s window gone, Pier shot, Lighthouse still
  // needed, 14 s left. rampHits/lastCatch included so the staged state
  // is a complete, continuable rules state.
  game.rules.dragon = {
    active: true, until: 34, pierHit: true, lightHit: false,
    rampHits: 1, lastCatch: null,
  };
  // Port Missions 1/6: BOTH RAMPS was completed earlier this game.
  // DRAGON PEARL is deliberately UNTICKED — the mode is still running
  // and a mission ticks only when the pearl is caught (Tien,
  // 2026-12-11); 4 lanterns, no Festival, chain x3, Mate rank.
  Object.assign(game.rules.missions, { ramps: true, count: 1 });
  game.rules.missions.rampsHit = { pier: true, light: true };
  // Ball caught live on the raised RIGHT flipper — the mirror of shot 1's
  // left-flipper catch (pivot (307,548), 45 px out along the raised
  // flipper). Its trail comes from mid-table, clear of the pearl (230,288)
  // and of the right culvert mouth/label (300,430).
  const f = game.table.flippers[1];
  f.angle = f.active;
  f.target = f.active;
  f.pressed = true;
  setBall(game, 273, 516, 0, 0, trailFor(170, 380, 273, 516, 10));
  game.rules.events = [
    { time: 20, text: 'RAMP RALLY — 15s, RAMPS x2!', kind: 'rally' },
    { time: 20, text: 'DRAGON PEARL — SHOOT BOTH RAMPS IN 30s!', kind: 'dragon' },
    { time: 20, text: 'PIER RAMP — +75,000', kind: 'ramp' },
    { time: 20, text: 'TIDE x3 — CHAIN 6', kind: 'chain' },
  ];
  return { game, label: 'DRAGON PEARL — SHOOT LIGHTHOUSE — 14s' };
}

// Shot 4 — end of game: final score, HARBOUR RANK (HARBOUR MASTER at
// 847,500), high-score table with the new entry highlighted, PLAY AGAIN.
// The table behind is dimmed, overlay alpha 0.55. The panel top (y=167)
// stays clear of the PIER/LIGHTHOUSE RAMP peak tags (screen y~118-142).
export function shot4() {
  const game = baseGame();
  startGame(game);
  game.rules.score = 847500;
  game.rules.rank = 3; // Harbour Master (800,000)
  game.finalScore = 847500;
  game.highs = [
    { name: 'YOU', score: 847500 },
    { name: 'LANTERN', score: 250000 },
    { name: 'HARBOUR', score: 180000 },
    { name: 'PIER', score: 120000 },
    { name: 'TIDE', score: 80000 },
  ];
  game.highRank = 0;
  // Port Missions 6/6 by game end (the list itself is hidden on the
  // game-over screen): every mission completed during the game,
  // including a caught Dragon Pearl and Harbour Master rank at
  // 800,000. All three rewards were granted; Master Tide itself has
  // expired (active false), as it is a 30 s mode.
  Object.assign(game.rules.missions, {
    lanterns: true, festival: true, ramps: true, tide5: true,
    dragon: true, master: true,
    count: 6, saveGranted: true, extraGranted: true, masterTideGranted: true,
  });
  game.rules.missions.rampsHit = { pier: true, light: true };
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
