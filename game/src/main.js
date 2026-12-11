// main.js — Lantern Harbour Pinball boot + frame loop.
// Fixed-timestep simulation (1/240 s, 4 substeps per 60 fps frame) with the
// canvas renderer reading the same state. ?shot=1..4 renders a frozen,
// deterministic screenshot state and sets window.__shotReady when drawn.
// The game is served over a static HTTP server; ES modules are expected
// (file:// shows a white screen because Chrome blocks module loading there —
// that is not a defect, RULES.txt defines the run path as a static server).

import { createGame, startGame, launchBall, setFlipper, nudge, stepGame, STEP } from './sim/sim.js?v=20261211a';
import { createRules } from './sim/rules.js?v=20261211a';
import { drawFrame } from './render/renderer.js?v=20261211a';
import { createRenderer3D, is3DAvailable } from './render/render3d.js?v=20261211a';
import { buildShot } from './render/shots.js?v=20261211a';
import { createSynth } from './audio/synth.js?v=20261211a';
import { createMusic } from './audio/music.js?v=20261211a';
import { createInput } from './input/input.js?v=20261211a';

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
// ---- Shot label (DOM pill, 3D mode only) ----
// In 3D mode the WebGL canvas covers the table area and the canvas shot
// label (renderer.js drawShotLabel, gold pill at screen y=66) ends up
// UNDER it — only its gold top rim peeks out. So while 3D is active the
// label is drawn as a DOM pill instead, positioned exactly where the
// canvas label would be (centred on the canvas, top at 66/720 of the
// canvas height), mirroring the demoBanner pattern. main.js sets
// ui.shotLabelDom in drawStep(); the renderer skips its canvas label
// while the DOM one is active. The 2D fallback path keeps the canvas
// label, so build M looks unchanged.
const shotLabelEl = document.createElement('div');
shotLabelEl.id = 'shot-label';
shotLabelEl.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);background:rgba(10,20,40,0.88);color:#ffd97a;border:1.5px solid #ffd97a;padding:8px 16px;border-radius:999px;font:800 17px system-ui,sans-serif;z-index:10;display:none;pointer-events:none;white-space:nowrap;';
document.body.appendChild(shotLabelEl);
let shotLabelShown = '';
function placeShotLabel() {
  const r = canvas.getBoundingClientRect();
  const s = r.height / 720;
  shotLabelEl.style.left = `${r.left + r.width / 2}px`;
  shotLabelEl.style.top = `${r.top + 66 * s}px`;
  shotLabelEl.style.fontSize = `${17 * s}px`;
  shotLabelEl.style.padding = `${8 * s}px ${16 * s}px`;
}
placeShotLabel();
window.addEventListener('resize', placeShotLabel);
function updateShotLabelDom(show) {
  const text = show ? ui.shotLabel : '';
  if (show && shotLabelShown !== text) {
    shotLabelEl.textContent = text;
    shotLabelEl.style.display = 'block';
    shotLabelShown = text;
  } else if (!show && shotLabelShown !== '') {
    shotLabelEl.style.display = 'none';
    shotLabelShown = '';
  }
}
// ---- Port mission list (with rewards) ----
// A checklist of six port missions, shown in the right panel below the
// Song Long logo (top y=574, clear of the label whose baseline is 570,
// and ending ~645, clear of the ticker at y 684 with ~40 px to spare).
// Moved up 28 px from y=602 (2026-12-11): the old list ended ~680,
// only ~4 px above the ticker and crowded against the bottom edge.
// It reads the SIM's authoritative mission state (rules.missions), which
// latches each mission once achieved and grants the rewards:
//   2 missions -> ball save ~10 s (a drain inside the window is rescued)
//   4 missions -> extra ball (ballsLeft +1)
//   6 missions -> Master Tide mode, 30 s (all multiplied shots pay x2 on
//     top of TIDE; the first dock lock during it pays the jackpot).
// The list shows the progress, which rewards are granted, and the live
// countdown while a reward is active. It never writes to the sim and
// never blocks a click (pointer-events:none). DOM, not canvas, so the
// 2D renderer is untouched. The 6th mission keeps the label 'HARBOUR
// MASTER' (the mission name) — the final MODE is 'Master Tide'
// (MASTER_TIDE_NAME in rules.js, Tien 12:52 Option A).
const missionsEl = document.createElement('div');
missionsEl.id = 'missions';
missionsEl.style.cssText = 'position:fixed;z-index:2;pointer-events:none;display:none;font-family:system-ui,sans-serif;';
document.body.appendChild(missionsEl);
const MISSIONS = [
  { id: 'lanterns', label: '7 LANTERNS' },
  { id: 'festival', label: 'FESTIVAL' },
  { id: 'ramps', label: 'BOTH RAMPS' },
  { id: 'tide5', label: 'TIDE ×5' },
  { id: 'dragon', label: 'DRAGON PEARL' },
  { id: 'master', label: 'HARBOUR MASTER' },
];
let missionsRendered = '';
function resetMissions() {
  // The sim owns the mission state (startGame resets it); here we only
  // clear the render cache so the list repaints on the next frame.
  missionsRendered = '';
}
function placeMissions() {
  const r = canvas.getBoundingClientRect();
  const x = r.left + (r.width * 1045) / 1280;
  const y = r.top + (r.height * 574) / 720;
  const w = (r.width * 225) / 1280;
  missionsEl.style.left = `${x}px`;
  missionsEl.style.top = `${y}px`;
  missionsEl.style.width = `${w}px`;
}
placeMissions();
window.addEventListener('resize', placeMissions);
function updateMissions() {
  const r = game.rules;
  const m = r.missions;
  const inPlay = game.state === 'playing' || game.state === 'serving' || game.state === 'ballEnd';
  const n = m.count;
  const saveActive = r.missionSaveUntil > r.time;
  const mtActive = r.masterTide.active;
  const saveSecs = saveActive ? Math.max(0, Math.ceil(r.missionSaveUntil - r.time)) : 0;
  const mtSecs = mtActive ? Math.max(0, Math.ceil(r.masterTide.until - r.time)) : 0;
  // The signature includes the countdown seconds so the active line
  // repaints every second while a reward runs.
  const sig = `${inPlay ? 1 : 0}|${n}|${m.saveGranted ? 1 : 0}${m.extraGranted ? 1 : 0}${m.masterTideGranted ? 1 : 0}|${saveActive ? saveSecs : 0}|${mtActive ? mtSecs : 0}`;
  if (sig === missionsRendered) return;
  missionsRendered = sig;
  missionsEl.style.display = inPlay ? 'block' : 'none';
  if (!inPlay) return;
  const rows = MISSIONS.map((mm) => {
    const done = m[mm.id];
    return `<div style="color:${done ? '#ffd97a' : '#8fa8c8'};font:700 11px system-ui,sans-serif;white-space:nowrap;">${done ? '✓' : '○'} ${mm.label}</div>`;
  });
  // Rewards line: the three thresholds, each ✓ once granted. While a
  // reward is live it becomes a countdown instead.
  let rewardHtml;
  if (mtActive) {
    rewardHtml = `<div style="color:#ff9d5c;font:800 11px system-ui,sans-serif;white-space:nowrap;">MASTER TIDE ${mtSecs}s — ALL SHOTS ×2</div>`;
  } else if (saveActive) {
    rewardHtml = `<div style="color:#ffd97a;font:800 11px system-ui,sans-serif;white-space:nowrap;">BALL SAVE ${saveSecs}s — DRAIN RESCUED</div>`;
  } else {
    const seg = (granted, n2, txt) => `<span style="color:${granted ? '#ffd97a' : '#8fa8c8'}">${granted ? '✓' : n2} ${txt}</span>`;
    rewardHtml = `<div style="font:700 11px system-ui,sans-serif;white-space:nowrap;">${seg(m.saveGranted, '2→', 'SAVE 10s')} · ${seg(m.extraGranted, '4→', 'BALL')} · ${seg(m.masterTideGranted, '6→', 'TIDE 30s')}</div>`;
  }
  missionsEl.innerHTML = `<div style="color:#ffb347;font:800 12px system-ui,sans-serif;letter-spacing:.08em;margin-bottom:1px;">PORT MISSIONS · ${n}/6</div>`
    + rewardHtml
    + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:1px 6px;margin-top:2px;">${rows.join('')}</div>`;
}
const statusEl = document.getElementById('status');
// ---- DOM game-over panel (3D mode only) ----
// The canvas game-over panel is drawn on the 2D canvas, which the 3D
// WebGL canvas (z-index 1) covers in the table area — so in 3D mode the
// panel would be hidden behind the 3D table. This DOM panel (z-index 10,
// above the 3D canvas) shows the same final table when 3D is active
// during game-over, so the 3D table stays visible around it and the
// score stays readable. In 2D mode the canvas panel is used instead
// (renderer.js skips the canvas panel while ui.use3D is true).
// The panel is opaque; the PLAY AGAIN button restarts via onConfirm
// (the same path as Space / Enter / the canvas button). The panel itself
// is pointer-events:none so clicks outside the button still reach the
// 2D canvas (which handles the button rect too).
const gameOverEl = document.createElement('div');
gameOverEl.id = 'gameover-panel';
gameOverEl.style.cssText = 'position:fixed;z-index:10;pointer-events:none;display:none;font-family:system-ui,sans-serif;';
document.body.appendChild(gameOverEl);
let gameOverRendered = '';
function placeGameOver() {
  const r = canvas.getBoundingClientRect();
  const x = r.left + (r.width * 440) / 1280;
  const y = r.top + (r.height * 167) / 720;
  const w = (r.width * 400) / 1280;
  const h = (r.height * 333) / 720;
  gameOverEl.style.left = `${x}px`;
  gameOverEl.style.top = `${y}px`;
  gameOverEl.style.width = `${w}px`;
  gameOverEl.style.height = `${h}px`;
}
placeGameOver();
window.addEventListener('resize', placeGameOver);
function updateGameOverPanel(use3D) {
  const show = game.state === 'gameOver' && use3D;
  const sig = show ? `${game.finalScore}|${game.rules.rank}|${game.highRank}|${game.highs.map((h) => `${h.name}:${h.score}`).join(',')}` : '';
  if (sig === gameOverRendered) return;
  gameOverRendered = sig;
  gameOverEl.style.display = show ? 'block' : 'none';
  if (!show) return;
  const rankName = ['DECKHAND', 'MATE', 'PILOT', 'HARBOUR MASTER'][game.rules.rank] || '';
  const rows = game.highs.slice(0, 5).map((h, i) => {
    const isYou = game.highRank === i;
    return `<div style="display:flex;justify-content:space-between;color:${isYou ? '#ffd97a' : '#dbe7f5'};font:700 16px system-ui,sans-serif;padding:2px 0;"><span>${i + 1}. ${h.name}</span><span>${h.score.toLocaleString('en-US')}</span></div>`;
  }).join('');
  gameOverEl.innerHTML = `<div style="background:#0d1b33;border:1.5px solid #3a5a8a;border-radius:12px;height:100%;box-sizing:border-box;padding:10px 28px;text-align:center;">`
    + `<div style="color:#ffb347;font:800 56px system-ui,sans-serif;line-height:1;">GAME OVER</div>`
    + `<div style="color:#8fa8c8;font:700 14px system-ui,sans-serif;margin-top:6px;">FINAL SCORE</div>`
    + `<div style="color:#f2f6ff;font:800 44px system-ui,sans-serif;line-height:1.1;">${game.finalScore.toLocaleString('en-US')}</div>`
    + `<div style="color:#ffb347;font:800 18px system-ui,sans-serif;margin-top:2px;">HARBOUR RANK: ${rankName}</div>`
    + (game.highRank >= 0 ? `<div style="color:#2ec4b6;font:800 14px system-ui,sans-serif;margin-top:2px;">NEW HIGH SCORE — #${game.highRank + 1} ON THE TABLE!</div>` : '')
    + `<div style="margin-top:6px;">${rows}</div>`
    + `<button id="gameover-again" style="pointer-events:auto;cursor:pointer;background:#ffb347;color:#1a1206;border:none;border-radius:12px;font:800 22px system-ui,sans-serif;padding:12px 40px;margin-top:10px;">PLAY AGAIN</button>`
    + `<div style="color:#8fa8c8;font:400 14px system-ui,sans-serif;margin-top:6px;">SPACE or click PLAY AGAIN</div>`
    + `</div>`;
  const btn = gameOverEl.querySelector('#gameover-again');
  if (btn) btn.addEventListener('click', () => hooks.onConfirm());
}
// Small mute indicator, top-left just below the top bar (y 50-67):
// the ticker occupies y 684-720, so bottom-right sat on the ticker
// (Tien 11:55), and bottom:44px instead sat on the missions list's last
// row (the list runs y 578-~645 at the right). The strip below the top
// bar and above the left panel's first box is empty in every state.
// Only shown once music has started.
const musicStatus = document.createElement('div');
musicStatus.id = 'music-status';
musicStatus.style.cssText = 'position:fixed;left:12px;top:50px;color:#8fa3c8;font:700 12px system-ui,sans-serif;z-index:10;display:none;pointer-events:none;';
document.body.appendChild(musicStatus);
// ---- FPS meter (preview only, toggled with F) ----
// A small overlay showing the live frame rate, the lowest frame rate
// since the meter was turned on, and the render mode, so the preview
// can be measured with a real number instead of feel. Hidden by
// default; F toggles it (MIN resets each time it is turned on).
// '2' forces the 2D renderer on/off for a feel comparison against 3D.
// Render-only: never touches the sim. The mode reads "3D", "2D",
// "2D (fallback)" or "2D (forced)" so a fallback / forced switch is
// visible at a glance (the auto-fallback is one-way per session).
const fpsEl = document.createElement('div');
fpsEl.id = 'fps-meter';
fpsEl.style.cssText = 'position:fixed;left:12px;top:12px;color:#7dff9e;background:rgba(0,0,0,0.65);font:700 14px ui-monospace,Menlo,Consolas,monospace;padding:6px 10px;border-radius:6px;z-index:10;display:none;pointer-events:none;white-space:nowrap;';
document.body.appendChild(fpsEl);
let fpsVisible = false;
let fpsFrames = 0;
let fpsLastAt = performance.now();
let fpsValue = 0;
// Lowest 500 ms-window fps since the meter was turned on — a fresh
// measurement session each time F turns it on, so the number means
// "worst moment of this preview run", not "worst moment of the day".
let fpsMin = Infinity;
// '2' key: force the 2D renderer for a feel comparison against 3D.
// One-way auto-fallback still wins: if it already fired, toggling off
// returns to 2D (fallback), not to 3D. Render-only, never touches sim.
let force2D = false;
function fpsMode() {
  if (force2D) return '2D (forced)';
  return fallback3D ? '2D (fallback)' : (r3d ? '3D' : '2D');
}
function fpsText() {
  const minTxt = Number.isFinite(fpsMin) ? fpsMin : '—';
  return `FPS ${fpsValue} · MIN ${minTxt} · ${fpsMode()}`;
}
function updateFpsMeter(now) {
  fpsFrames++;
  const elapsed = now - fpsLastAt;
  if (elapsed >= 500) {
    fpsValue = Math.round((fpsFrames * 1000) / elapsed);
    fpsFrames = 0;
    fpsLastAt = now;
    if (fpsVisible) {
      fpsMin = Math.min(fpsMin, fpsValue);
      fpsEl.textContent = fpsText();
    }
  }
}
window.__fpsMeter = { get fps() { return fpsValue; }, get min() { return Number.isFinite(fpsMin) ? fpsMin : null; }, get visible() { return fpsVisible; }, get mode() { return fpsMode(); }, get forced() { return force2D; } };
// Fallback: Web Audio unavailable — the game still plays, just silent.
// A small non-blocking note (bottom-left, above the ticker band like
// the music status, clear of the music status at bottom-right); no
// alert dialog. synth.ensure() already guards every audio call, so
// nothing here can crash the game.
if (typeof window.AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined') {
  const note = document.createElement('div');
  note.id = 'no-audio';
  note.textContent = '♪ Sound is unavailable in this browser — the game plays silent.';
  note.style.cssText = 'position:fixed;left:12px;bottom:44px;color:#8fa3c8;font:700 12px system-ui,sans-serif;z-index:10;pointer-events:none;';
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

const ui = { time: 0, frozen: shotNum >= 1, shotLabel, paused: false, build: '20261211a' };

// ---- 3D render layer (full 3D build) ----
// The 3D table (WebGL canvas over the table area) is used only while a
// game is being played (playing / serving / ballEnd). Title and game-over
// screens stay fully 2D, so their overlays are never covered by the 3D
// canvas. If WebGL cannot be initialised, r3d is null and the game runs
// entirely in 2D (the build-M renderer) — the fallback path.
let r3d = null;
if (is3DAvailable()) {
  try {
    r3d = createRenderer3D(canvas);
  } catch {
    r3d = null;
  }
}
window.__tex3d = r3d ? r3d.stats : null;
// ---- 3D auto-fallback (performance) ----
// If the 3D renderer cannot sustain ~30 fps over a 2 s window in the
// first seconds of play, fall back to 2D ONCE, for the session: the flag
// never clears, so the game can never flip back to 3D mid-session. The
// switch is a clean cut, not a flicker: drawFrame paints the full 2D
// frame (table included) every frame from game state, so the 2D renderer
// is always warm — the fallback frame simply draws the table in 2D and
// hides the WebGL canvas. Read by tests via window.__fps3d.
let fallback3D = false;
let fpsWin = []; // rAF timestamps (ms) of frames rendered while 3D is active
let fpsFirst3DAt = 0; // first timestamp 3D was active
let fpsDecided = false; // decision made (fallback taken, or 3D kept)
// Test hook (?nofallback=1): skip the auto-fallback so a test can measure
// the steady-state 3D frame rate. Never used in normal play.
const noFallback = params.get('nofallback') === '1';
window.__fps3d = { active: false, fps: 0, samples: 0, fallback: false, monitoring: false, reason: '' };
// One draw step: 2D frame (skips the table when 3D is active), then the
// 3D table. Returns nothing.
function drawStep(use3D) {
  ui.use3D = use3D;
  // DOM shot label while 3D is active (the WebGL canvas would cover
  // the canvas label); the 2D path keeps the canvas label.
  ui.shotLabelDom = !!ui.shotLabel && use3D;
  updateShotLabelDom(ui.shotLabelDom);
  drawFrame(ctx, game, ui);
  if (use3D) {
    r3d.show();
    r3d.render(game, ui);
  } else if (r3d) {
    r3d.hide();
  }
}

// Debug/test handles: the Playwright checks read flipper state, attract
// state and music state through these.
window.__game = game;
window.__build = ui.build;
window.__attract = { active: false };
window.__music = music;
// Debug/test handle for the mission list (read-only view of the sim state).
window.__missions = { done: () => ({ ...game.rules.missions }), count: () => game.rules.missions.count };

// ---- Floating score popups + combo callouts (Item 3, Tien 11:57) ----
// Render/HUD only, no rule change. When a scoring event arrives (the
// sim's event text carries "+N,NNN"), a gold "+N" floats up from the
// ball's position and fades over ~1 s; when the TIDE multiplier rises,
// a bigger "TIDE ×N!" callout appears. DOM, not canvas, so the popups
// stay visible above the 3D table (the 2D canvas is covered there).
// Capped at 8 live popups; each removes itself after its animation.
const popupsLayer = document.createElement('div');
popupsLayer.id = 'popups';
popupsLayer.style.cssText = 'position:fixed;inset:0;z-index:5;pointer-events:none;overflow:hidden;';
document.body.appendChild(popupsLayer);
let livePopups = 0;
function spawnPopup(text, cx, cy, big) {
  if (livePopups >= 8) return;
  const r = canvas.getBoundingClientRect();
  const s = r.width / 1280;
  const el = document.createElement('div');
  el.style.cssText = `position:absolute;left:${r.left + cx * s}px;top:${r.top + cy * s}px;transform:translate(-50%,-50%);color:${big ? '#ffd97a' : '#ffe9a8'};font:${big ? '800 26px' : '800 17px'} system-ui,sans-serif;text-shadow:0 2px 6px rgba(0,0,0,0.8);white-space:nowrap;transition:transform 1s ease-out,opacity 1s ease-out;opacity:1;`;
  el.textContent = text;
  popupsLayer.appendChild(el);
  livePopups += 1;
  // Animate on the next frame (so the transition runs), then remove.
  requestAnimationFrame(() => {
    el.style.transform = `translate(-50%,-50%) translateY(${-34 * s}px)`;
    el.style.opacity = '0';
  });
  setTimeout(() => { el.remove(); livePopups -= 1; }, 1050);
}
let lastPopupScore = 0;
let lastPopupMult = 1;
function checkScorePopups() {
  // Score popups: when the score rises, float "+delta" from the ball
  // (the ball is at the scoring event for targets, ramps and bumpers).
  // Combo callout: a TIDE multiplier rise gets a bigger "TIDE xN!" shout.
  // Render/HUD only — reads the score, never writes to the sim. Runs
  // once per frame after the sim steps, so the delta is the frame's gain.
  // The sound events carry no score text, so the delta (not the event
  // text) is the source of truth.
  const score = game.rules.score;
  if (score > lastPopupScore && (game.state === 'playing' || game.state === 'ballEnd')) {
    const ball = game.balls[0];
    // spawnPopup takes 1280x720 frame coords; the ball is in sim
    // coords (460x600). Map sim -> frame (table rect x=360, y=46,
    // sx=560/460, sy=636/600) and float above the ball. Passing raw
    // sim coords put the popup ~430 px left of the ball.
    const popupX = ball ? 360 + ball.x * (560 / 460) : 640;
    const popupY = ball ? 46 + ball.y * (636 / 600) - 30 : 360;
    spawnPopup(`+${(score - lastPopupScore).toLocaleString('en-US')}`, popupX, popupY, false);
  }
  if (game.rules.mult > lastPopupMult && game.state === 'playing') {
    spawnPopup(`TIDE ×${game.rules.mult}!`, 640, 200, true);
  }
  lastPopupScore = score;
  lastPopupMult = game.rules.mult;
  // A new game resets the baseline so the opening score is not a popup.
  if (game.state === 'title' || game.state === 'gameOver') {
    lastPopupScore = score;
    lastPopupMult = 1;
  }
}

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
  onFpsToggle() {
    fpsVisible = !fpsVisible;
    fpsEl.style.display = fpsVisible ? 'block' : 'none';
    if (fpsVisible) {
      // Fresh measurement session: the minimum resets each time the
      // meter is turned on, and the window restarts so the first MIN
      // value is measured from now, not from before the toggle.
      fpsMin = Infinity;
      fpsFrames = 0;
      fpsLastAt = performance.now();
      fpsEl.textContent = fpsText();
    }
  },
  onForce2DToggle() {
    force2D = !force2D;
    if (fpsVisible) fpsEl.textContent = fpsText();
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

// Pointer handling on the canvas (plunger drag + buttons).
// Left/right mouse buttons are flippers and the middle mouse button is
// the plunger (hold to charge, release to launch, exactly like Space).
// Flipper sources are tracked per side in main.js so overlapping mouse
// buttons, touch pointers and keys cannot release one another. This is
// deliberately main.js-only: input.js still owns keyboard mapping and
// the sim only sees the reconciled input.left/right state.
//
// Why not rely on pointerdown/pointerup alone? With one mouse button
// held, pressing the other button produces pointermove (with the new
// e.buttons bitmask), not a second pointerdown; releasing the first
// likewise produces no pointerup. The old single-pointerMode handler
// therefore never raised the second flipper and left the first stuck
// raised (Tien's live-play mouse delay, diagnosed 2026-12-11). Mouse
// state below is reconciled from e.buttons on every pointer event.
const flipperSources = { left: new Set(), right: new Set() };
const flipperPressAt = { left: 0, right: 0 };
const flipperLatchUntil = { left: 0, right: 0 };
const flipperLatchTimers = { left: 0, right: 0 };
const pointerModes = new Map(); // touch/pen/plunger mode by pointerId
let prevMouseButtons = 0;
let suppressedMouseButtons = 0; // buttons that began as a wake/table click
let plungerMouseButton = null;
let middlePlungerActive = false;
let pendingTableClick = false;
let attractAtEventStart = false;

function flipperDesired(side) {
  return flipperSources[side].size > 0 || performance.now() < flipperLatchUntil[side];
}
function reconcileFlipper(side) {
  const desired = flipperDesired(side);
  if (input.input[side] === desired) return;
  input.input[side] = desired;
  hooks.onFlipper(side, desired);
}
function addFlipperSource(side, source) {
  if (!flipperDesired(side)) flipperPressAt[side] = performance.now();
  flipperSources[side].add(source);
  reconcileFlipper(side);
}
function removeFlipperSource(side, source) {
  if (!flipperSources[side].delete(source)) {
    reconcileFlipper(side);
    return;
  }
  if (flipperSources[side].size === 0) {
    // A press shorter than the flipper's ~70 ms travel (including a
    // press+release between two frames) still completes one flip.
    const minUntil = flipperPressAt[side] + 80;
    const now = performance.now();
    if (now < minUntil) {
      flipperLatchUntil[side] = minUntil;
      clearTimeout(flipperLatchTimers[side]);
      flipperLatchTimers[side] = setTimeout(() => {
        flipperLatchUntil[side] = 0;
        reconcileFlipper(side);
      }, minUntil - now + 1);
    }
  }
  reconcileFlipper(side);
}
function clearFlipperSources() {
  for (const side of ['left', 'right']) {
    flipperSources[side].clear();
    flipperLatchUntil[side] = 0;
    clearTimeout(flipperLatchTimers[side]);
    reconcileFlipper(side);
  }
}

// Keyboard sources are mirrored here only for source-aware release:
// releasing the mouse must not drop a flipper still held by a key (and
// vice versa). input.js remains the keyboard handler; these listeners
// run after it and reconcile the union of all sources. The capture
// listeners remember whether attract mode was active when the event
// began, because input.js exits attract before the bubble listener.
function keySide(e) {
  const code = e.code || '';
  const key = e.key || '';
  if (code === 'KeyZ' || code === 'ShiftLeft' || key === 'z' || key === 'Z') return 'left';
  if (
    code === 'Slash' || code === 'Period' || code === 'ShiftRight' ||
    code === 'NumpadDivide' || code === 'NumpadDecimal' || key === '/' || key === '.'
  ) return 'right';
  return null;
}
window.addEventListener('keydown', () => { attractAtEventStart = attract; }, true);
window.addEventListener('keyup', () => { attractAtEventStart = attract; }, true);
window.addEventListener('keydown', (e) => {
  if (attractAtEventStart) {
    clearFlipperSources();
    return;
  }
  const side = keySide(e);
  if (side) addFlipperSource(side, `key:${e.code || ''}|${e.key || ''}`);
});
window.addEventListener('keyup', (e) => {
  if (attractAtEventStart) {
    clearFlipperSources();
    return;
  }
  const side = keySide(e);
  if (side) removeFlipperSource(side, `key:${e.code || ''}|${e.key || ''}`);
});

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

// Reconcile mouse buttons from the e.buttons bitmask. This runs on
// pointerdown, pointermove and pointerup, so a second button pressed
// (or the first released) while another is held is seen from the
// changed bit even though no pointerdown/pointerup fires for it.
// Bits: 1 = left flipper, 4 = middle plunger, 2 = right flipper.
function syncMouseButtons(e, p, initialDown) {
  const buttons = e.buttons & 7;
  const changed = buttons ^ prevMouseButtons;
  const bitFor = (button) => (button === 0 ? 1 : button === 1 ? 4 : 2);
  // Releases first, then presses (a normal event changes one bit).
  for (const button of [0, 1, 2]) {
    const bit = bitFor(button);
    if (!(changed & bit) || (buttons & bit)) continue;
    suppressedMouseButtons &= ~bit;
    if (button === 1) {
      // Only a middle press that actually started the plunger may
      // launch on release; one pressed during play and held into the
      // next serve stays inert, exactly like holding Space too early.
      if (middlePlungerActive) {
        middlePlungerActive = false;
        hooks.onPlungerUp();
      }
    } else if (plungerMouseButton === button) {
      plungerMouseButton = null;
      pointerModes.delete(e.pointerId);
      hooks.onPlungerUp();
    } else {
      removeFlipperSource(button === 0 ? 'left' : 'right', `mouse:${button}`);
    }
  }
  for (const button of [0, 1, 2]) {
    const bit = bitFor(button);
    if (!(changed & bit) || !(buttons & bit)) continue;
    if (button === 1) {
      // Middle mouse mirrors Space through the same hooks: title /
      // gameOver starts, serving charges, release launches. It does
      // not steal an active left-button lane drag.
      if (
        plungerMouseButton === null &&
        (game.state === 'title' || game.state === 'gameOver' || game.state === 'serving')
      ) {
        middlePlungerActive = true;
        hooks.onPlungerDown();
      }
      continue;
    }
    const side = button === 0 ? 'left' : 'right';
    if (game.state === 'title' || game.state === 'gameOver') {
      // A table click (START / PLAY AGAIN), not a flipper. It stays
      // suppressed until released, even if the state changes meanwhile.
      suppressedMouseButtons |= bit;
      pendingTableClick = true;
    } else if (
      initialDown && prevMouseButtons === 0 && button === 0 &&
      game.state === 'serving' && inLane(p.x, p.y)
    ) {
      // The lane keeps priority for a fresh left-button press.
      plungerMouseButton = 0;
      pointerModes.set(e.pointerId, 'plunger');
      hooks.onPlungerDragStart(p.y);
    } else {
      // Mouse flippers work in serving/ballEnd as well as playing, so a
      // button held into play is already flipping (keys always did).
      addFlipperSource(side, `mouse:${button}`);
    }
  }
  prevMouseButtons = buttons;
  if (buttons === 0) suppressedMouseButtons = 0;
}

function wakeFromPointer(e) {
  // Returns true when the event woke attract mode and was consumed.
  if (!hooks.onInput()) return false;
  clearFlipperSources();
  pointerModes.clear();
  plungerMouseButton = null;
  middlePlungerActive = false;
  pendingTableClick = false;
  prevMouseButtons = e.pointerType === 'mouse' ? (e.buttons & 7) : 0;
  suppressedMouseButtons = prevMouseButtons;
  return true;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button === 1) e.preventDefault();
  const p = canvasPos(e);
  if (wakeFromPointer(e)) {
    // Capture so the matching release is observed and unsuppressed.
  } else {
    hooks.onFirstGesture();
    if (e.pointerType === 'mouse') {
      syncMouseButtons(e, p, true);
    } else if (game.state === 'serving' && inLane(p.x, p.y)) {
      pointerModes.set(e.pointerId, 'plunger');
      hooks.onPlungerDragStart(p.y);
    } else if (game.state === 'title' || game.state === 'gameOver') {
      pointerModes.set(e.pointerId, 'table');
    } else {
      const side = p.x < 640 ? 'left' : 'right';
      pointerModes.set(e.pointerId, `flipper-${side}`);
      addFlipperSource(side, `pointer:${e.pointerId}`);
    }
  }
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // A synthetic pointer event (headless test) has no active pointer.
  }
});
// Right-click is a flipper, not a menu: suppress the browser context menu
// on the game canvas so the right mouse button works as the right flipper.
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Middle-click is the plunger, not autoscroll. Pointer Events alone do
// not reliably suppress Chrome's autoscroll; the mousedown default does.
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
});
canvas.addEventListener('auxclick', (e) => {
  if (e.button === 1) e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  // A hover move with no button down is still player activity: it resets
  // the attract idle timer, and it wakes the game from attract mode.
  if (wakeFromPointer(e)) return;
  const p = canvasPos(e);
  if (e.pointerType === 'mouse' && (e.buttons & 7) !== prevMouseButtons) {
    // The overlap transition: second button down / first button up
    // while the other is held arrives here, not as down/up.
    hooks.onFirstGesture();
    syncMouseButtons(e, p, false);
  }
  if (pointerModes.get(e.pointerId) === 'plunger') hooks.onPlungerDrag(p.y);
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'mouse' && e.button === 1) e.preventDefault();
  const p = canvasPos(e);
  if (wakeFromPointer(e)) return;
  if (e.pointerType === 'mouse') {
    syncMouseButtons(e, p, false);
    if (prevMouseButtons === 0 && pendingTableClick) {
      pendingTableClick = false;
      hooks.onTableClick(p.x, p.y);
    }
    return;
  }
  const mode = pointerModes.get(e.pointerId);
  pointerModes.delete(e.pointerId);
  if (mode === 'plunger') hooks.onPlungerUp();
  else if (mode === 'flipper-left') removeFlipperSource('left', `pointer:${e.pointerId}`);
  else if (mode === 'flipper-right') removeFlipperSource('right', `pointer:${e.pointerId}`);
  else hooks.onTableClick(p.x, p.y);
});
// A cancelled pointer (or one whose capture is lost while still held)
// must never leave a flipper held up.
function cancelPointer(e) {
  if (wakeFromPointer(e)) return;
  if (e.pointerType === 'mouse') {
    if (middlePlungerActive) {
      middlePlungerActive = false;
      hooks.onPlungerUp();
    }
    for (const button of [0, 2]) {
      if (plungerMouseButton === button) {
        plungerMouseButton = null;
        hooks.onPlungerUp();
      } else {
        removeFlipperSource(button === 0 ? 'left' : 'right', `mouse:${button}`);
      }
    }
    prevMouseButtons = 0;
    suppressedMouseButtons = 0;
    pendingTableClick = false;
    pointerModes.delete(e.pointerId);
    return;
  }
  const mode = pointerModes.get(e.pointerId);
  pointerModes.delete(e.pointerId);
  if (mode === 'plunger') hooks.onPlungerUp();
  else if (mode === 'flipper-left') removeFlipperSource('left', `pointer:${e.pointerId}`);
  else if (mode === 'flipper-right') removeFlipperSource('right', `pointer:${e.pointerId}`);
}
canvas.addEventListener('pointercancel', cancelPointer);
canvas.addEventListener('lostpointercapture', (e) => {
  // This also fires after every normal pointerup; only treat it as a
  // cancel when something is still held.
  if (e.pointerType === 'mouse') {
    if (prevMouseButtons !== 0) cancelPointer(e);
  } else if (pointerModes.has(e.pointerId)) {
    cancelPointer(e);
  }
});
// Losing the window (Alt-Tab, clicking outside) releases every held
// control so nothing stays stuck on return.
window.addEventListener('blur', () => {
  input.onBlur();
  clearFlipperSources();
  pointerModes.clear();
  prevMouseButtons = 0;
  suppressedMouseButtons = 0;
  plungerMouseButton = null;
  middlePlungerActive = false;
  pendingTableClick = false;
});

// ---- frame loop: fixed timestep, 4 substeps per 60 fps frame ----
// The sim is decoupled from the render rate: it advances by wall-clock
// time (acc += dtMs), never by frame count. The per-frame catch-up is
// capped at 500 ms (120 substeps at 1/240 s) so a long stall cannot
// spiral — but at any fps down to 2 the sim still runs at real time, and
// the 3D auto-fallback (above) moves slow machines to 2D within ~2 s
// anyway. (Verified by shots/simtime-test.mjs, incl. sustained ~3 fps
// in 3D with ?nofallback=1: game.time tracks wall time 1:1.)
let last = performance.now();
let acc = 0;
let frames = 0;
let prevState = game.state; // mission list resets on a new game

function frame(now) {
  const dtMs = Math.min(500, now - last);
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
    while (acc >= STEP && n < 120) {
      stepGame(game, input.input, STEP);
      acc -= STEP;
      n++;
    }
    if (n >= 120) acc = 0; // never spiral after a long stall
    pumpEvents();
    checkScorePopups();
    pumpRuleSounds();
    updateMusicMode();
  }
  // Mission list: a new game (title/gameOver -> serving/playing) resets
  // the latches; the checklist itself updates every frame from the
  // observed rules state. Frozen ?shot= states never run frame(), so the
  // screenshots are unaffected.
  if ((prevState === 'title' || prevState === 'gameOver') && (game.state === 'serving' || game.state === 'playing')) {
    resetMissions();
  }
  prevState = game.state;
  updateMissions();
  // 3D active? (title stays 2D; game-over keeps the 3D table visible
  // behind the DOM game-over panel — task A, Tien 12:09. Fallback is
  // one-way; the '2' key forces 2D for comparison.)
  let use3D = !!r3d && !fallback3D && !force2D && (game.state === 'playing' || game.state === 'serving' || game.state === 'ballEnd' || game.state === 'gameOver');
  // FPS monitor: rolling 2 s window while 3D is active, decided within
  // the first 6 s of 3D play. A window averaging < 30 fps falls back.
  if (r3d && !fallback3D && !fpsDecided && !ui.frozen && !noFallback) {
    if (use3D) {
      if (!fpsFirst3DAt) fpsFirst3DAt = now;
      fpsWin.push(now);
      while (fpsWin.length && now - fpsWin[0] > 2000) fpsWin.shift();
      const span = fpsWin.length > 1 ? (fpsWin[fpsWin.length - 1] - fpsWin[0]) / 1000 : 0;
      if (span >= 1.9) {
        const fps = (fpsWin.length - 1) / span;
        window.__fps3d = { active: true, fps: +fps.toFixed(1), samples: fpsWin.length, fallback: false, monitoring: true, reason: '' };
        if (fps < 30) {
          fallback3D = true;
          use3D = false;
          window.__fps3d.fallback = true;
          window.__fps3d.reason = `sustained ${fps.toFixed(1)} fps < 30 over ${span.toFixed(1)} s`;
          fpsDecided = true;
        }
      }
      if (now - fpsFirst3DAt > 6000) {
        fpsDecided = true;
        window.__fps3d.monitoring = false;
      }
    }
  }
  drawStep(use3D);
  updateGameOverPanel(use3D);
  updateFpsMeter(now);
  frames++;
  if (ui.frozen && frames === 2) {
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

if (ui.frozen) {
  // Frozen shot: draw once (twice for safety) and signal readiness.
  // 3D shows for the in-play shot states AND game-over, exactly like
  // live play (task A: shot 4 in 3D).
  const use3D = !!r3d && !force2D && (game.state === 'playing' || game.state === 'serving' || game.state === 'ballEnd' || game.state === 'gameOver');
  drawStep(use3D);
  drawStep(use3D);
  updateMissions();
  updateGameOverPanel(use3D);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
