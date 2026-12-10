// main.js — Lantern Harbour Pinball boot + frame loop.
// Fixed-timestep simulation (1/240 s, 4 substeps per 60 fps frame) with the
// canvas renderer reading the same state. ?shot=1..4 renders a frozen,
// deterministic screenshot state and sets window.__shotReady when drawn.
// The game is served over a static HTTP server; ES modules are expected
// (file:// shows a white screen because Chrome blocks module loading there —
// that is not a defect, RULES.txt defines the run path as a static server).

import { createGame, startGame, launchBall, setFlipper, nudge, stepGame, STEP } from './sim/sim.js?v=20261209m';
import { createRules } from './sim/rules.js?v=20261209m';
import { drawFrame } from './render/renderer.js?v=20261209m';
import { buildShot } from './render/shots.js?v=20261209m';
import { createSynth } from './audio/synth.js?v=20261209m';
import { createMusic } from './audio/music.js?v=20261209m';
import { createInput } from './input/input.js?v=20261209m';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
// Fallback: if the canvas 2D context cannot be obtained the game cannot
// run at all — show a visible DOM notice instead of a blank page.
if (!ctx) {
  const notice = document.createElement('div');
  notice.id = 'no-canvas';
  notice.setAttribute('role', 'alert');
  notice.textContent = 'Lantern Harbour Pinball cannot run in this browser: the canvas 2D context is unavailable. Please try a recent version of Chrome, Edge, Firefox or Safari.';
  notice.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#070d1f;color:#e8eef7;font:400 18px/1.5 system-ui,sans-serif;text-align:center;z-index:20;';
  document.body.appendChild(notice);
  throw new Error('Canvas 2D context unavailable');
}
const params = new URLSearchParams(location.search);
const shotNum = parseInt(params.get('shot') || '0', 10);
const synth = createSynth();
const music = createMusic();

let game;
let shotLabel = null;
let paused = false;
let pointerMode = null;

// ---- attract mode (demo self-play) + music state ----
// Attract mode starts after ATTRACT_IDLE_MS with no input while the game
// sits on the title screen or on a real game's game-over screen. It plays
// a DEMO game the player never asked for: it runs on the same game object
// but with storage detached (so a demo game-over can never write to the
// real high-score table) and the pre-demo highs/stats snapshotted, so
// exiting restores the title screen exactly as it was — no balls consumed,
// no scores kept, nothing persisted.
const ATTRACT_IDLE_MS = 10000;
let attract = false;
let lastInputAt = performance.now();
let attractExitAt = 0; // a table click this soon after waking is the wake-up click, not a START press
let attractSnap = null;
let lastDemoPush = 0; // sim time of the last DEMO ticker event
let musicMode = 'harbour';

// DEMO banner (DOM, not canvas: renderer.js is owned by another agent).
// pointer-events:none so it can never swallow a click meant for the game.
const demoBanner = document.createElement('div');
demoBanner.id = 'demo-banner';
demoBanner.textContent = 'DEMO — ATTRACT MODE · PRESS ANY KEY TO PLAY';
demoBanner.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);background:rgba(10,20,40,0.92);color:#ffd76a;border:1.5px solid #ffd76a;padding:8px 18px;border-radius:999px;font:800 16px system-ui,sans-serif;letter-spacing:.08em;z-index:10;display:none;pointer-events:none;white-space:nowrap;';
document.body.appendChild(demoBanner);
const statusEl = document.getElementById('status');
// Small mute indicator, bottom-right; only shown once music has started.
const musicStatus = document.createElement('div');
musicStatus.id = 'music-status';
musicStatus.style.cssText = 'position:fixed;right:12px;bottom:12px;color:#8fa3c8;font:700 12px system-ui,sans-serif;z-index:10;display:none;pointer-events:none;';
document.body.appendChild(musicStatus);
// Fallback: Web Audio unavailable — the game still plays, just silent.
// A small non-blocking note (bottom-left, clear of the music status at
// bottom-right); no alert dialog. synth.ensure() already guards every
// audio call, so nothing here can crash the game.
if (typeof window.AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined') {
  const note = document.createElement('div');
  note.id = 'no-audio';
  note.textContent = '♪ Sound is unavailable in this browser — the game plays silent.';
  note.style.cssText = 'position:fixed;left:12px;bottom:12px;color:#8fa3c8;font:700 12px system-ui,sans-serif;z-index:10;pointer-events:none;';
  document.body.appendChild(note);
}
function showMusicStatus() {
  if (!music.started) return;
  musicStatus.style.display = 'block';
  musicStatus.textContent = music.muted ? '♪ MUSIC MUTED — M TO UNMUTE' : '♪ MUSIC ON — M TO MUTE';
}

if (shotNum >= 1 && shotNum <= 4) {
  const built = buildShot(shotNum);
  game = built.game;
  shotLabel = built.label;
} else {
  game = createGame(window.localStorage || null);
}

const ui = { time: 0, frozen: shotNum >= 1, shotLabel, paused: false, build: '20261209m' };

// Debug/test handles: the Playwright checks read flipper state, attract
// state and music state through these.
window.__game = game;
window.__build = ui.build;
window.__attract = { active: false };
window.__music = music;

// Drain the simulation's event queue into sounds.
function pumpEvents() {
  for (const ev of game.events.splice(0)) {
    if (ev.kind === 'bumper') synth.bumper();
    else if (ev.kind === 'target') synth.target();
    else if (ev.kind === 'ramp') synth.ramp();
    else if (ev.kind === 'sling') synth.sling();
    else if (ev.kind === 'kickback') synth.kickback();
    else if (ev.kind === 'culvert') synth.culvert();
    else if (ev.kind === 'auto') synth.drain();
  }
}

let lastSoundCount = 0;
// Level-up particle burst: ~26 small gold dots flying out from (x, y)
// and fading over ~1 s. Visual only — the renderer computes each dot's
// position from its age, so nothing here touches physics or scoring.
// Capped at 60 live particles; expired ones are pruned on spawn.
function spawnBurst(x, y) {
  game.particles = (game.particles || []).filter((p) => game.time - p.born < p.life);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 50 + Math.random() * 130;
    game.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 30,
      born: game.time,
      life: 0.7 + Math.random() * 0.5,
    });
  }
  if (game.particles.length > 60) game.particles.splice(0, game.particles.length - 60);
}
function pumpRuleSounds() {
  const evs = game.rules.events;
  for (let i = lastSoundCount; i < evs.length; i++) {
    const k = evs[i].kind;
    if (k === 'bonus') synth.bonus();
    else if (k === 'skill') synth.skill();
    else if (k === 'tilt') synth.tilt();
    else if (k === 'drain') synth.drain();
    else if (k === 'save') synth.kickback();
    else if (k === 'dock') synth.lock();
    else if (k === 'festival') synth.festival();
    else if (k === 'rally') synth.rally();
    else if (k === 'dragon') synth.dragon();
    else if (k === 'rank') synth.rank();
    // Gold burst on the two big moments: rank-up (from the dock) and
    // the pearl actually caught (at the pearl). A Dragon start is not a
    // burst — the pearl's own glow already marks it.
    if (k === 'rank') spawnBurst(230, 340);
    else if (k === 'dragon' && evs[i].text.includes('CAUGHT')) spawnBurst(230, 288);
  }
  lastSoundCount = evs.length;
}

const hooks = {
  // Any player input (key, mouse, touch) resets the attract idle timer.
  // While attract mode runs, the input instead ends the demo immediately
  // and is swallowed: it never also flips, plunges or starts a game.
  // Returns true when it consumed the input by waking the game.
  onInput() {
    lastInputAt = performance.now();
    if (attract) {
      exitAttract();
      return true;
    }
    return false;
  },
  onFirstGesture() {
    synth.ensure();
    music.start();
    showMusicStatus();
  },
  onMute() {
    music.toggleMute();
    showMusicStatus();
  },
  onFlipper(side, pressed) {
    setFlipper(game, side, pressed);
    if (pressed) synth.flipper();
  },
  onPlungerDown() {
    if (game.state === 'title' || game.state === 'gameOver') {
      startGame(game);
      synth.start();
      lastSoundCount = game.rules.events.length;
      return;
    }
    if (game.state === 'serving') game.plungerHeld = true;
  },
  onPlungerUp() {
    if (game.state === 'serving' && game.plungerHeld) {
      game.plungerHeld = false;
      launchBall(game);
      synth.skill();
    }
  },
  onPlungerDragStart() {
    if (game.state === 'serving') game.plungerHeld = true;
  },
  onPlungerDrag(y) {
    // Dragging down in the lane charges the plunger by drag distance.
    if (game.state === 'serving') {
      const laneTop = 430;
      const laneBottom = 640;
      game.plungerPower = Math.max(0, Math.min(1, (y - laneTop) / (laneBottom - laneTop)));
    }
  },
  onNudge(dir) {
    if (game.state !== 'playing') return;
    const res = nudge(game, dir === 0 ? (Math.random() < 0.5 ? -1 : 1) : dir);
    if (res === 'tilt') synth.tilt();
  },
  onPause() {
    if (game.state === 'playing' || paused) {
      paused = !paused;
      ui.paused = paused;
    }
  },
  onShakeToggle() {
    // H — screen shake on/off (bumper shake + nudge shake). Turning it
    // off clears any shake in progress at once.
    game.shakeEnabled = !game.shakeEnabled;
    if (!game.shakeEnabled) game.shake = 0;
  },
  onConfirm() {
    if (game.state === 'title' || game.state === 'gameOver') {
      startGame(game);
      synth.start();
      lastSoundCount = game.rules.events.length;
    }
  },
  onTableClick(x, y) {
    // A click that just woke the game from attract mode is the wake-up
    // click, not a START / PLAY AGAIN press.
    if (performance.now() - attractExitAt < 500) return;
    // Buttons first.
    if (game.state === 'title' && x >= 520 && x <= 760 && y >= 360 && y <= 414) {
      hooks.onConfirm();
      return;
    }
    if (game.state === 'gameOver' && x >= 520 && x <= 760 && y >= 524 && y <= 578) {
      hooks.onConfirm();
      return;
    }
    // During play a pointer press on the table is a flipper (held), never
    // a nudge — nudge is N / ArrowLeft / ArrowRight. Nothing to do here.
  },
};

const input = createInput(game, hooks);

// ---- attract mode: demo self-play ----
// The auto-player reuses the bot test's flip policy (tests/bot.test.mjs):
// a falling ball over a flipper is noticed 85% of the time, 0-90 ms late,
// and the flip is held ~80 ms — lively, human-like, never perfect, so the
// demo drains sometimes and the table keeps showing drains, serves and
// re-serves. It plays the lowest ball (Festival multiball has 3).
const attractBot = {
  seed: 987654321,
  flipAt: { left: -1, right: -1 },
  flipUntil: { left: 0, right: 0 },
  plungerTarget: 0.78,
  rand() {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  },
  reset() {
    this.flipAt = { left: -1, right: -1 };
    this.flipUntil = { left: 0, right: 0 };
    this.plungerTarget = 0.72 + this.rand() * 0.16; // 0.72-0.88: skill-shot zone
  },
  // Drive the sim's input object + plunger for one frame. Runs in main.js
  // only — the sim itself is untouched.
  tick(game, inputObj) {
    const now = game.time; // sim seconds
    if (game.state === 'serving') {
      inputObj.left = false;
      inputObj.right = false;
      if (!game.plungerHeld) {
        game.plungerHeld = true;
      } else if (game.plungerPower >= this.plungerTarget) {
        game.plungerHeld = false;
        launchBall(game);
      }
      return;
    }
    if (game.state !== 'playing') {
      inputObj.left = false;
      inputObj.right = false;
      return;
    }
    let ball = null;
    for (const b of game.balls) if (!ball || b.y > ball.y) ball = b;
    inputObj.left = false;
    inputObj.right = false;
    if (ball && ball.vy > 80 && ball.y > 470) {
      if (ball.x < 235 && this.flipAt.left < 0 && this.rand() < 0.85) {
        this.flipAt.left = now + this.rand() * 0.09;
        this.flipUntil.left = this.flipAt.left + 0.08;
      }
      if (ball.x > 225 && this.flipAt.right < 0 && this.rand() < 0.85) {
        this.flipAt.right = now + this.rand() * 0.09;
        this.flipUntil.right = this.flipAt.right + 0.08;
      }
    }
    if (now >= this.flipAt.left && now < this.flipUntil.left) inputObj.left = true;
    else if (now >= this.flipUntil.left) this.flipAt.left = -1;
    if (now >= this.flipAt.right && now < this.flipUntil.right) inputObj.right = true;
    else if (now >= this.flipUntil.right) this.flipAt.right = -1;
  },
};

// The DEMO label, also in the ticker: the ticker shows the last few rule
// events while the game is talking, so re-pushing the demo event keeps it
// visible there (kind 'info' makes no sound). Capped like pushEvent.
function pushDemoEvent() {
  game.rules.events.push({ time: game.rules.time, text: 'DEMO — ATTRACT MODE · PRESS ANY KEY TO PLAY', kind: 'info' });
  if (game.rules.events.length > 40) game.rules.events.splice(0, game.rules.events.length - 40);
  lastDemoPush = game.rules.time;
}

function showDemoBanner(on) {
  demoBanner.style.display = on ? 'block' : 'none';
  if (statusEl) statusEl.textContent = on ? 'Demo mode: the table is playing itself. Press any key to play.' : '';
}

function startAttract() {
  if (attract || (game.state !== 'title' && game.state !== 'gameOver')) return;
  // Snapshot everything a demo game could touch, and detach storage so a
  // demo game-over can never persist a score. Starting from game-over, the
  // snapshot keeps the real game's high-score table — including its YOU
  // entry — intact, and the demo scores, chains and ranks still show live
  // on the HUD; they are just discarded on exit.
  attractSnap = {
    highs: game.highs.map((h) => ({ ...h })),
    storage: game.storage,
    stats: { ...game.stats },
  };
  game.storage = null;
  attract = true;
  game.attract = true;
  attractBot.reset();
  startGame(game);
  showDemoBanner(true);
  pushDemoEvent();
  window.__attract.active = true;
}

// A demo game ended: start a fresh demo game (the table never sits on a
// GAME OVER screen in attract mode). The demo's in-memory high-score
// entries are dropped so the demo never visibly pollutes the real table.
function restartAttract() {
  game.highs = attractSnap.highs.map((h) => ({ ...h }));
  game.highRank = -1;
  attractBot.reset();
  startGame(game);
  pushDemoEvent();
}

// Any player input ends the demo and restores the title screen exactly as
// it was: fresh rules, no balls, no held flippers/plunger, the real highs
// and storage back. The waking press is a user gesture, so it is also the
// moment audio is allowed to start.
function exitAttract() {
  if (!attract) return;
  attract = false;
  game.attract = false;
  setFlipper(game, 'left', false);
  setFlipper(game, 'right', false);
  input.input.left = false;
  input.input.right = false;
  game.plungerHeld = false;
  game.plungerPower = 0;
  game.plungerDir = 1;
  game.rules = createRules();
  game.balls = [];
  game.state = 'title';
  game.stateTimer = 0;
  game.highs = attractSnap.highs;
  game.storage = attractSnap.storage;
  game.stats = attractSnap.stats;
  game.highRank = -1;
  game.finalScore = 0;
  game.shake = 0;
  game.tiltFlash = 0;
  game.events = [];
  attractExitAt = performance.now();
  showDemoBanner(false);
  window.__attract.active = false;
  musicMode = 'harbour';
  music.setMode('harbour');
  synth.ensure();
  music.start();
  showMusicStatus();
}

// Music follows the game mode: Festival multiball gets the bright theme,
// an active Dragon Pearl gets the mysterious dragon theme, a maxed-out
// TIDE chain gets the driving theme, everything else the calm harbour
// theme. Priority: festival > dragon > tide5 > harbour (Dragon Pearl
// never overlaps Festival by rule, but festival still wins if both were
// ever set). Called every frame; setMode is cheap and only the change
// matters (the theme itself switches at the next bar boundary).
function updateMusicMode() {
  const want = game.rules.festival ? 'festival'
    : (game.rules.dragon && game.rules.dragon.active ? 'dragon'
    : (game.rules.mult >= 5 ? 'tide5' : 'harbour'));
  if (want !== musicMode) {
    musicMode = want;
    music.setMode(want);
  }
}

// Pointer handling on the canvas (plunger drag + buttons + nudge).
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * 1280,
    y: ((e.clientY - r.top) / r.height) * 720,
  };
}
function inLane(x, y) {
  // Plunger lane on screen: table x 408..440 -> screen x ~857..896, y 170..560 -> ~226..640.
  // (Renderer constants: TABLE_OX 360, TABLE_SX 560/460, TABLE_OY 46, TABLE_SY 636/600.)
  const sx = 360 + 408 * (560 / 460);
  const ex = 360 + 440 * (560 / 460);
  const sy = 46 + 170 * (636 / 600);
  const ey = 46 + 560 * (636 / 600);
  return x >= sx && x <= ex && y >= sy && y <= ey;
}
canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPos(e);
  pointerMode = input.onPointerDown(p.x, p.y, game.state === 'serving' && inLane(p.x, p.y), e.button, e.pointerType);
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // A synthetic pointer event (headless test) has no active pointer.
  }
});
// Right-click is a flipper, not a menu: suppress the browser context menu
// on the game canvas so the right mouse button works as the right flipper.
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointermove', (e) => {
  // A hover move with no button down is still player activity: it resets
  // the attract idle timer, and it wakes the game from attract mode.
  if (hooks.onInput()) return;
  if (!pointerMode) return;
  const p = canvasPos(e);
  input.onPointerMove(p.y, pointerMode);
});
canvas.addEventListener('pointerup', (e) => {
  const p = canvasPos(e);
  input.onPointerUp(p.x, p.y, pointerMode);
  pointerMode = null;
});
// A cancelled pointer (or one whose capture is lost) must never leave a
// flipper held up — release it the same way as a pointerup.
canvas.addEventListener('pointercancel', (e) => {
  input.onPointerCancel(pointerMode);
  pointerMode = null;
});
canvas.addEventListener('lostpointercapture', (e) => {
  input.onPointerCancel(pointerMode);
  pointerMode = null;
});
// Losing the window (Alt-Tab, clicking outside) releases every held
// control so nothing stays stuck on return.
window.addEventListener('blur', () => input.onBlur());

// ---- frame loop: fixed timestep, 4 substeps per 60 fps frame ----
let last = performance.now();
let acc = 0;
let frames = 0;

function frame(now) {
  const dtMs = Math.min(100, now - last);
  last = now;
  ui.time += dtMs / 1000;
  if (!ui.frozen && !paused) {
    // Attract mode: 10 s of no input on the title or game-over screen
    // starts the demo. (Frozen ?shot= states never attract — screenshots
    // stay deterministic.)
    if (!attract && (game.state === 'title' || game.state === 'gameOver') && now - lastInputAt >= ATTRACT_IDLE_MS) {
      startAttract();
    }
    if (attract) {
      if (game.state === 'gameOver') restartAttract();
      attractBot.tick(game, input.input);
      // Keep the DEMO label in the ticker while the demo runs.
      if (game.time - lastDemoPush > 6) pushDemoEvent();
    }
    acc += dtMs / 1000;
    let n = 0;
    while (acc >= STEP && n < 40) {
      stepGame(game, input.input, STEP);
      acc -= STEP;
      n++;
    }
    if (n >= 40) acc = 0; // never spiral after a long stall
    pumpEvents();
    pumpRuleSounds();
    updateMusicMode();
  }
  drawFrame(ctx, game, ui);
  frames++;
  if (ui.frozen && frames === 2) {
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

if (ui.frozen) {
  // Frozen shot: draw once (twice for safety) and signal readiness.
  drawFrame(ctx, game, ui);
  drawFrame(ctx, game, ui);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
