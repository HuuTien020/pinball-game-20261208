// main.js — Lantern Harbour Pinball boot + frame loop.
// Fixed-timestep simulation (1/240 s, 4 substeps per 60 fps frame) with the
// canvas renderer reading the same state. ?shot=1..4 renders a frozen,
// deterministic screenshot state and sets window.__shotReady when drawn.
// The game is served over a static HTTP server; ES modules are expected
// (file:// shows a white screen because Chrome blocks module loading there —
// that is not a defect, RULES.txt defines the run path as a static server).

import { createGame, startGame, launchBall, setFlipper, nudge, stepGame, STEP } from './sim/sim.js?v=20261209e';
import { drawFrame } from './render/renderer.js?v=20261209e';
import { buildShot } from './render/shots.js?v=20261209e';
import { createSynth } from './audio/synth.js?v=20261209e';
import { createInput } from './input/input.js?v=20261209e';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotNum = parseInt(params.get('shot') || '0', 10);
const synth = createSynth();

let game;
let shotLabel = null;
let paused = false;
let pointerMode = null;

if (shotNum >= 1 && shotNum <= 4) {
  const built = buildShot(shotNum);
  game = built.game;
  shotLabel = built.label;
} else {
  game = createGame(window.localStorage || null);
}

const ui = { time: 0, frozen: shotNum >= 1, shotLabel, paused: false, build: '20261209e' };

// Debug/test handle: the Playwright flipper check reads flipper state
// through this (the input module's key bindings are verified headlessly).
window.__game = game;
window.__build = ui.build;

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
    else if (k === 'rank') synth.rank();
  }
  lastSoundCount = evs.length;
}

const hooks = {
  onFirstGesture() { synth.ensure(); },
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
  onConfirm() {
    if (game.state === 'title' || game.state === 'gameOver') {
      startGame(game);
      synth.start();
      lastSoundCount = game.rules.events.length;
    }
  },
  onTableClick(x, y) {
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

// Pointer handling on the canvas (plunger drag + buttons + nudge).
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * 1280,
    y: ((e.clientY - r.top) / r.height) * 720,
  };
}
function inLane(x, y) {
  // Plunger lane on screen: table x 408..440 -> screen x ~823..857, y 170..560 -> ~232..634.
  const sx = 402 + 408 * (620 / 600);
  const ex = 402 + 440 * (620 / 600);
  const sy = 56 + 170 * (620 / 600);
  const ey = 56 + 560 * (620 / 600);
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
