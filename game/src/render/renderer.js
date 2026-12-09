// renderer.js — Canvas 2D renderer for Lantern Harbour Pinball.
// Draws the 1280x720 frame: top broadcast bar, rule cards + harbour skyline
// (left), dot-matrix objective + lantern dots + high scores (right), the
// vertical table in the centre, and the commentary ticker at the bottom.
// The renderer only reads the simulation state; it never mutates it, so a
// future 3D renderer can read the same state. In frozen (screenshot) mode
// every animation uses a fixed time so captures are deterministic.
import { nextObjective, RANKS, rankProgress } from '../sim/rules.js?v=20261209h';

const W = 1280;
const H = 720;
const TOP_H = 56;
const TICKER_H = 44;
const TABLE_SCALE = 620 / 600;
const TABLE_OX = (W - 460 * TABLE_SCALE) / 2;
const TABLE_OY = TOP_H;

const C = {
  bg: '#070d1f',
  panel: '#0e1a33',
  panel2: '#12233f',
  line: '#1e3a5f',
  gold: '#ffb347',
  amber: '#ff9d2e',
  red: '#ff5a3c',
  teal: '#2ec4b6',
  text: '#e8eef7',
  dim: '#8fa8c8',
  playA: '#16406b',
  // Bottom of the playfield gradient. Close to the mid-table tone, not
  // much darker: the drain/apron below the flippers must read as the same
  // table body, not as a separate darker slab pasted on.
  playB: '#0f2c50',
  rail: '#c8d4e0',
  flipper: '#ffd97a',
  ball: '#f8f8f8',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, s, x, y, font, color, align) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

function fmt(n) {
  return n.toLocaleString('en-US');
}

export function drawFrame(ctx, game, ui) {
  const t = ui.frozen ? 0 : ui.time;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  drawTopBar(ctx, game);
  drawLeftPanel(ctx, game, t, ui.frozen);
  drawRightPanel(ctx, game, t);
  drawTable(ctx, game, t, ui);
  drawTicker(ctx, game, t, ui.frozen);
  if (ui.shotLabel) drawShotLabel(ctx, ui.shotLabel);
  drawOverlays(ctx, game, t, ui);
}

// Polished steel ball: a bright specular near-white offset top-left, mid
// silver-grey, and a dark steel rim — it must read as a heavy steel ball,
// not a pale/white one. The glow halo (drawBalls) and the table shadow
// stay with the caller; this draws the ball itself. The shine dot is
// drawn separately (no shadow) so it stays crisp.
function steelBallBody(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, '#e9edf1');
  g.addColorStop(0.55, '#9aa7b5');
  g.addColorStop(0.85, '#5d6b7a');
  g.addColorStop(1, '#39434f');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#1c2530';
  ctx.lineWidth = Math.max(1.5, r * 0.18);
  ctx.stroke();
}

function steelBallShine(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.4, Math.max(1.5, r * 0.22), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
}

// Xiangyun (auspicious cloud) scroll: a spiral curl with a flowing tail —
// the traditional Chinese cloud motif, used in the skyline. Drawn at scale
// s (1 = ~26 px wide), centred at (x, y), with the tail sweeping to the
// right; rotate it for other orientations.
function cloudScroll(ctx, x, y, s, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, 4.5 * s, Math.PI * 0.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 2 * s, Math.PI * 0.9, Math.PI * 2.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 4.5 * s, y - 1 * s);
  ctx.quadraticCurveTo(x + 10 * s, y - 4.5 * s, x + 13 * s, y + 1 * s);
  ctx.stroke();
}

function drawTopBar(ctx, game) {
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(0, 0, W, TOP_H);
  // Twin-dragons wash: a faint ice-to-fire gradient across the bar —
  // cool teal on the Pier side, warm ember on the Lighthouse side —
  // kept very muted so the title, score and pills stay the focus.
  const wash = ctx.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, 'rgba(46, 196, 182, 0.16)');
  wash.addColorStop(0.5, 'rgba(46, 196, 182, 0.04)');
  wash.addColorStop(0.5, 'rgba(228, 87, 46, 0.04)');
  wash.addColorStop(1, 'rgba(228, 87, 46, 0.16)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, TOP_H);
  ctx.fillStyle = C.line;
  ctx.fillRect(0, TOP_H - 2, W, 2);
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillStyle = C.gold;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('LANTERN HARBOUR', 16, 36);
  const titleW = ctx.measureText('LANTERN HARBOUR').width;
  text(ctx, 'PINBALL', 16 + titleW + 12, 36, '700 15px system-ui, sans-serif', C.dim);
  // Score, centred.
  text(ctx, 'SCORE', 640, 22, '700 12px system-ui, sans-serif', C.dim, 'center');
  text(ctx, fmt(game.rules.score), 640, 48, '800 28px system-ui, sans-serif', C.text, 'center');
  // TIDE multiplier, big.
  const mult = game.rules.mult;
  ctx.fillStyle = mult >= 3 ? C.red : C.amber;
  rr(ctx, 1000, 8, 130, 40, 8);
  ctx.fill();
  text(ctx, `TIDE x${mult}`, 1065, 37, '800 24px system-ui, sans-serif', '#1a1206', 'center');
  // Harbour rank, with a progress bar to the next rank — the visible
  // progression, so a screenshot viewer sees the journey at once.
  const rank = game.rules.rank;
  const prog = rankProgress(game.rules.score);
  ctx.fillStyle = C.panel2;
  rr(ctx, 770, 8, 200, 40, 8);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, `RANK: ${RANKS[rank].name}`, 870, 27, '800 13px system-ui, sans-serif', C.gold, 'center');
  ctx.fillStyle = '#1c2c47';
  rr(ctx, 778, 34, 184, 6, 3);
  ctx.fill();
  if (prog > 0) {
    ctx.fillStyle = C.teal;
    rr(ctx, 778, 34, Math.max(6, 184 * prog), 6, 3);
    ctx.fill();
  }
  text(ctx, rank >= RANKS.length - 1 ? 'TOP RANK' : `NEXT: ${RANKS[rank + 1].name}`, 870, 52, '700 9px system-ui, sans-serif', C.dim, 'center');
  // Balls left as small lantern dots.
  for (let i = 0; i < 3; i++) {
    const x = 1160 + i * 30;
    ctx.beginPath();
    ctx.arc(x, 28, 10, 0, Math.PI * 2);
    ctx.fillStyle = i < game.rules.ballsLeft ? C.gold : '#2a3a55';
    ctx.fill();
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  text(ctx, 'BALLS', 1145, 52, '700 10px system-ui, sans-serif', C.dim, 'center');
}

function card(ctx, x, y, w, h, title, lines) {
  ctx.fillStyle = C.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, title, x + 14, y + 24, '800 13px system-ui, sans-serif', C.gold);
  ctx.font = '400 13px/1.5 system-ui, sans-serif';
  ctx.fillStyle = C.text;
  let yy = y + 44;
  for (const ln of lines) {
    ctx.fillText(ln, x + 14, yy);
    yy += 19;
  }
}

function drawLeftPanel(ctx, game, t, frozen) {
  const x = 12;
  const w = 378;
  card(ctx, x, 68, w, 126, 'TIDE CHAIN — THE SHAPING RULE', [
    'Target hits, ramp entries and',
    'intentional flipper shots build',
    'the chain: x1 → x2 → x3 → x5.',
    'Bumpers and slingshots do NOT.',
    'Chain fades after 6 s with no hit.',
  ]);
  card(ctx, x, 204, w, 88, 'LANTERNS — L A N T E R N', [
    'Light 4 to open the DOCK —',
    'lock 3 balls there for FESTIVAL.',
    'All 7 lit = BONUS +100,000.',
  ]);
  card(ctx, x, 302, w, 107, 'RAMPS + CULVERT', [
    'PIER RAMP — left, teal. 25,000.',
    'LIGHTHOUSE RAMP — right, red. 25,000.',
    'Two in a row re-light KICKBACK.',
    'CULVERT — in one side, out the other. 15,000.',
  ]);
  card(ctx, x, 419, w, 88, 'CONTROLS', [
    'Z / Shift — left flipper · / . / Shift — right',
    'Mouse: left/right click = flippers · touch a half',
    'SPACE — plunger · N / arrows — nudge · P — pause',
  ]);
  drawSkyline(ctx, x, 517, w, 147, t, frozen, game.rules.festival);
}

function drawSkyline(ctx, x, y, w, h, t, frozen, festival) {
  ctx.fillStyle = C.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  // Night sky, split like the twin dragons: cool ice on the left (Pier),
  // warm ember on the right (Lighthouse). The gradient is the sky
  // itself, so the whole panel reads as one harbour under two dragons.
  // During the Festival the whole sky warms up golden, like lantern
  // light over the harbour.
  const sky = ctx.createLinearGradient(x, 0, x + w, 0);
  if (festival) {
    sky.addColorStop(0, '#1c2a44');
    sky.addColorStop(0.5, '#3a2410');
    sky.addColorStop(1, '#5a2c08');
  } else {
    sky.addColorStop(0, '#0a1a33');
    sky.addColorStop(0.5, '#0d1730');
    sky.addColorStop(1, '#2a1608');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 90);
  // Stars, more of them, and a few soft clouds.
  ctx.fillStyle = '#cfe0ff';
  const stars = [[30, 20], [90, 12], [150, 26], [210, 14], [260, 30], [320, 16], [350, 34], [180, 40], [60, 44], [120, 8], [240, 44], [300, 42]];
  for (const [sx, sy] of stars) {
    ctx.fillRect(x + sx, y + sy, 2, 2);
  }
  // Xiangyun (auspicious cloud) scrolls in the sky — the Eastern motif,
  // cool ice-teal on the Pier side, warm gold on the Lighthouse side —
  // replacing the plain soft cloud ellipses. Big enough to read as cloud
  // scrolls, faint enough to stay behind the lighthouse and buildings.
  cloudScroll(ctx, x + 70, y + 34, 2, 'rgba(159, 224, 226, 0.55)');
  cloudScroll(ctx, x + 200, y + 22, 2, 'rgba(159, 224, 226, 0.45)');
  cloudScroll(ctx, x + 285, y + 48, 2, 'rgba(255, 207, 125, 0.55)');
  // Moon. During the Festival it burns warmer, with a golden halo.
  if (festival) {
    const mg = ctx.createRadialGradient(x + 320, y + 30, 4, x + 320, y + 30, 44);
    mg.addColorStop(0, 'rgba(255, 210, 110, 0.5)');
    mg.addColorStop(1, 'rgba(255, 210, 110, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(x + 320, y + 30, 44, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4e9c8';
  ctx.beginPath();
  ctx.arc(x + 320, y + 30, 16, 0, Math.PI * 2);
  ctx.fill();
  // Lighthouse with a slow beam (fixed when frozen).
  const lx = x + 52;
  const baseY = y + h - 62;
  ctx.fillStyle = '#dfe8f2';
  ctx.beginPath();
  ctx.moveTo(lx - 12, baseY);
  ctx.lineTo(lx - 7, baseY - 62);
  ctx.lineTo(lx + 7, baseY - 62);
  ctx.lineTo(lx + 12, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C.red;
  ctx.fillRect(lx - 8, baseY - 46, 16, 8);
  ctx.fillRect(lx - 9, baseY - 22, 18, 8);
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(lx, baseY - 68, 7, 0, Math.PI * 2);
  ctx.fill();
  const beamA = frozen ? -0.5 : -0.5 + Math.sin(t * 0.7) * 0.35;
  ctx.save();
  ctx.translate(lx, baseY - 68);
  ctx.rotate(beamA);
  const grad = ctx.createLinearGradient(0, 0, 150, 0);
  grad.addColorStop(0, 'rgba(255, 210, 110, 0.55)');
  grad.addColorStop(1, 'rgba(255, 210, 110, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(150, -12);
  ctx.lineTo(150, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Buildings, varied heights, with lit windows in two tones: cool
  // ice-blue windows on the Pier side, warm amber on the Lighthouse side.
  ctx.fillStyle = '#16294d';
  const builds = [[90, 40, 46], [150, 58, 34], [200, 46, 52], [262, 66, 30], [310, 50, 44], [120, 30, 26], [232, 34, 40]];
  for (const [bx, bw, bh] of builds) {
    ctx.fillRect(x + bx, baseY - bh, bw, bh);
  }
  for (let i = 0; i < 18; i++) {
    const wx = x + 96 + ((i * 37) % 250);
    const wy = baseY - 8 - ((i * 23) % 52);
    // Left half of the skyline = ice windows, right half = fire windows.
    ctx.fillStyle = wx < x + w / 2 ? '#9fe0e2' : C.gold;
    ctx.fillRect(wx, wy, 4, 5);
  }
  // Water with lantern reflections and wave crests: overlapping arcs
  // that read as both waves and dragon scales — pale blue on the ice
  // side, warm orange on the fire side.
  ctx.fillStyle = '#0d2a4a';
  ctx.fillRect(x + 2, baseY + 2, w - 4, h - (baseY - y) - 4);
  ctx.fillStyle = 'rgba(255, 179, 71, 0.7)';
  for (let i = 0; i < 5; i++) {
    const rx = x + 40 + i * 68;
    const rw = 26 + ((i * 13) % 18);
    ctx.fillRect(rx, baseY + 12 + (i % 2) * 8, rw, 3);
  }
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 2; row++) {
    const wy = baseY + 26 + row * 12;
    for (let i = 0; i < 9; i++) {
      const wx = x + 22 + i * 40;
      const iceSide = wx < x + w / 2;
      ctx.strokeStyle = iceSide ? 'rgba(159, 224, 226, 0.5)' : 'rgba(255, 157, 46, 0.5)';
      ctx.beginPath();
      ctx.arc(wx, wy, 12, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  }
  // Distant boats: a small hull, a mast and a lantern each — one on the
  // ice side (cool lantern), one on the fire side (warm lantern).
  for (const [bx, lantern] of [[110, '#9fe0e2'], [290, '#ffb347']]) {
    const by = baseY + 34;
    ctx.fillStyle = '#0a1428';
    ctx.beginPath();
    ctx.moveTo(x + bx - 22, by);
    ctx.lineTo(x + bx + 22, by);
    ctx.lineTo(x + bx + 14, by + 8);
    ctx.lineTo(x + bx - 14, by + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3a5a80';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + bx, by);
    ctx.lineTo(x + bx, by - 18);
    ctx.stroke();
    ctx.fillStyle = lantern;
    ctx.beginPath();
    ctx.arc(x + bx, by - 21, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, 'LANTERN HARBOUR — NIGHT PIER', x + 14, y + h - 8, '700 11px system-ui, sans-serif', C.dim);
}

function drawRightPanel(ctx, game) {
  const x = 890;
  const w = 378;
  // Dot-matrix objective display.
  ctx.fillStyle = '#04120a';
  rr(ctx, x, 68, w, 74, 8);
  ctx.fill();
  ctx.strokeStyle = '#1d5c33';
  ctx.stroke();
  const obj = objectiveText(game);
  ctx.save();
  ctx.shadowColor = '#ffb347';
  ctx.shadowBlur = 8;
  text(ctx, obj[0], x + 16, 98, '700 17px "Courier New", monospace', '#ffb347');
  text(ctx, obj[1], x + 16, 124, '700 15px "Courier New", monospace', '#ffcf7d');
  ctx.restore();
  // Lantern dots L-A-N-T-E-R-N.
  text(ctx, 'LANTERNS', x + 2, 168, '800 13px system-ui, sans-serif', C.gold);
  const letters = 'LANTERN';
  for (let i = 0; i < 7; i++) {
    const cx = x + 24 + i * 52;
    const lit = game.rules.lanterns[i];
    ctx.beginPath();
    ctx.arc(cx, 192, 17, 0, Math.PI * 2);
    if (lit) {
      ctx.save();
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 14;
      ctx.fillStyle = C.gold;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#1c2c47';
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    text(ctx, letters[i], cx, 197, '800 13px system-ui, sans-serif', lit ? '#1a1206' : C.dim, 'center');
  }
  // OBJECTIVES — the three parallel tracks (TIDE chain, ball lock / dock,
  // ramp rally), each with its own indicator, so the player must choose
  // where to shoot. This is the "spinning plates" block.
  const r = game.rules;
  text(ctx, 'OBJECTIVES', x + 2, 228, '800 13px system-ui, sans-serif', C.gold);
  // TIDE chain meter.
  const chain = r.chain;
  const chainFrac = Math.min(1, chain / 10);
  ctx.fillStyle = '#1c2c47';
  rr(ctx, x, 236, w, 16, 8);
  ctx.fill();
  ctx.fillStyle = chain >= 10 ? C.red : chain >= 6 ? C.amber : C.teal;
  if (chainFrac > 0) {
    rr(ctx, x, 236, Math.max(18, w * chainFrac), 16, 8);
    ctx.fill();
  }
  const chainText = chain >= 10
    ? `TIDE x5 — CHAIN ${chain} HITS`
    : `TIDE x${r.mult} — ${chain} HITS — NEXT x${nextMult(chain)} AT ${nextMultAt(chain)}`;
  text(ctx, chainText, x + 4, 268, '700 12px system-ui, sans-serif', C.text);
  // DOCK row: 3 lock slots + status.
  text(ctx, 'DOCK', x + 2, 290, '800 13px system-ui, sans-serif', C.gold);
  for (let i = 0; i < 3; i++) {
    const cx = x + 24 + i * 40;
    ctx.beginPath();
    ctx.arc(cx, 306, 10, 0, Math.PI * 2);
    if (i < r.lockedBalls) {
      ctx.fillStyle = C.teal;
      ctx.fill();
    } else {
      ctx.fillStyle = '#1c2c47';
      ctx.fill();
      ctx.strokeStyle = r.dockOpen ? C.teal : C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const toDock = 4 - r.lanterns.filter(Boolean).length;
  const dockStatus = r.festival
    ? 'FESTIVAL RUNNING'
    : !r.dockOpen
      ? `${toDock} MORE TARGET${toDock === 1 ? '' : 'S'} TO OPEN`
      : `${r.lockedBalls}/3 LOCKED — SHOOT THE DOCK`;
  text(ctx, dockStatus, x + 130, 310, '700 12px system-ui, sans-serif', r.dockOpen || r.festival ? C.teal : C.dim);
  // RALLY row: 3 ramp pips + status.
  text(ctx, 'RALLY', x + 2, 334, '800 13px system-ui, sans-serif', C.gold);
  for (let i = 0; i < 3; i++) {
    const cx = x + 24 + i * 40;
    ctx.beginPath();
    ctx.arc(cx, 350, 10, 0, Math.PI * 2);
    if (r.rallyActive) {
      ctx.fillStyle = C.red;
      ctx.fill();
    } else if (i < r.rampCombo) {
      ctx.fillStyle = C.amber;
      ctx.fill();
    } else {
      ctx.fillStyle = '#1c2c47';
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const rallyStatus = r.rallyActive
    ? `RALLY! ${Math.max(1, Math.ceil(r.rallyUntil - r.time))}s — RAMPS x2`
    : r.rampCombo > 0
      ? `${r.rampCombo}/3 RAMPS — ${3 - r.rampCombo} MORE FOR RALLY`
      : '3 RAMPS ON ONE BALL = RALLY';
  text(ctx, rallyStatus, x + 130, 354, '700 12px system-ui, sans-serif', r.rallyActive ? C.red : C.dim);
  // Kickback status — hidden once the game is over: the centre overlay
  // owns the final table then, and the kickback is irrelevant.
  if (game.state !== 'gameOver') {
    const kb = r.kickbackArmed;
    ctx.fillStyle = kb ? C.teal : '#2a3a55';
    rr(ctx, x, 374, w, 30, 8);
    ctx.fill();
    text(ctx, kb ? 'KICKBACK READY — OUTLANE SAVE ARMED' : 'KICKBACK SPENT — 2 RAMPS TO RE-LIGHT', x + 14, 394, '700 12px system-ui, sans-serif', kb ? '#06231f' : C.dim);
  }
  // Plunger power bar (only while serving).
  if (game.state === 'serving') {
    text(ctx, 'PLUNGER POWER', x + 2, 422, '800 13px system-ui, sans-serif', C.gold);
    ctx.fillStyle = '#1c2c47';
    rr(ctx, x, 430, w, 22, 8);
    ctx.fill();
    // Perfect zone 70-88%.
    ctx.fillStyle = 'rgba(46, 196, 182, 0.55)';
    ctx.fillRect(x + w * 0.7, 430, w * 0.18, 22);
    ctx.fillStyle = C.amber;
    const pw = Math.max(6, w * game.plungerPower);
    rr(ctx, x, 430, pw, 22, 8);
    ctx.fill();
    text(ctx, 'HOLD SPACE — RELEASE IN THE GREEN FOR A SKILL SHOT', x + 4, 468, '700 11px system-ui, sans-serif', C.text);
  }
  // High scores — hidden on the game-over screen (the centre overlay
  // shows the same table there). While serving, the block sits lower so
  // the "HOLD SPACE" line and the HIGH SCORES heading read as separate
  // blocks instead of crowding each other.
  if (game.state !== 'gameOver') {
    const hy = game.state === 'serving' ? 490 : 422;
    text(ctx, 'HIGH SCORES', x + 2, hy, '800 13px system-ui, sans-serif', C.gold);
    game.highs.slice(0, 5).forEach((h, i) => {
      const yy = hy + 22 + i * 22;
      text(ctx, `${i + 1}.`, x + 4, yy, '700 13px system-ui, sans-serif', C.dim);
      text(ctx, h.name, x + 30, yy, '700 13px system-ui, sans-serif', C.text);
      text(ctx, fmt(h.score), x + w - 4, yy, '700 13px system-ui, sans-serif', C.text, 'right');
    });
  }
  // Twin-dragons emblem, in the space below the high scores (when the
  // panel is not full): the two dragons as a yin-yang — ice teal on the
  // left, fire red-orange on the right, each head at the other's tail.
  // Decoration only; it never moves or resizes any panel content.
  if (game.state !== 'gameOver' && game.state !== 'serving') {
    const ex = x + w / 2;
    const ey = 600;
    ctx.fillStyle = C.panel2;
    ctx.beginPath();
    ctx.arc(ex, ey, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.teal;
    ctx.beginPath();
    ctx.arc(ex, ey, 17, Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = C.red;
    ctx.beginPath();
    ctx.arc(ex, ey, 17, Math.PI * 1.5, Math.PI / 2);
    ctx.stroke();
    // Heads: teal head at the top of the red arc, red head at the bottom
    // of the teal arc.
    ctx.fillStyle = C.teal;
    ctx.beginPath();
    ctx.arc(ex, ey - 17, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.arc(ex, ey + 17, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'SONG LONG · TWIN DRAGONS', ex, 646, '700 11px system-ui, sans-serif', C.gold, 'center');
  }
}

function nextMult(chain) {
  if (chain < 3) return 2;
  if (chain < 6) return 3;
  if (chain < 10) return 5;
  return 5;
}
function nextMultAt(chain) {
  if (chain < 3) return 3;
  if (chain < 6) return 6;
  if (chain < 10) return 10;
  return 10;
}

function objectiveText(game) {
  const r = game.rules;
  if (game.state === 'title') return ['LANTERN HARBOUR', 'PRESS SPACE TO START'];
  if (game.state === 'gameOver') return ['GAME OVER', 'SEE THE FINAL TABLE'];
  if (game.state === 'serving') return ['SKILL SHOT', 'RELEASE IN THE GREEN'];
  // The dot-matrix always states the next step, whatever the player is
  // doing — the rules are never only in a help screen.
  return nextObjective(r);
}

// Festival light rays: golden beams radiating from the dock while the
// Festival runs. Twelve wedges, alternating strong/faint, rotating
// slowly in live play (fixed when frozen, so captures are deterministic).
// Clipped to the table rectangle so the beams never paint over the top
// bar, the side panels or the ticker. Rendering only.
function drawFestivalRays(ctx, game, t, frozen) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 460, 600);
  ctx.clip();
  const cx = 230;
  const cy = 340;
  const rot = frozen ? 0 : t * 0.15;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2;
    const a1 = a0 + (i % 2 === 0 ? 0.10 : 0.05);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 420, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 200, 90, 0.13)' : 'rgba(255, 200, 90, 0.06)';
    ctx.fill();
  }
  ctx.restore();
  // Bright core glow at the dock itself.
  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 70);
  core.addColorStop(0, 'rgba(255, 220, 130, 0.35)');
  core.addColorStop(1, 'rgba(255, 220, 130, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTable(ctx, game, t, ui) {
  const table = game.table;
  const shakeX = game.shake > 0 && !ui.frozen ? (Math.random() - 0.5) * game.shake : 0;
  const shakeY = game.shake > 0 && !ui.frozen ? (Math.random() - 0.5) * game.shake : 0;
  ctx.save();
  ctx.translate(TABLE_OX + shakeX, TABLE_OY + shakeY);
  ctx.scale(TABLE_SCALE, TABLE_SCALE);
  // Playfield. The fill follows the real table boundary — the outer walls,
  // the arch, the bottom edge, and the left wall's inward curve — so the
  // playfield is the full table, not a triangle. (The first version closed
  // the shape with a long diagonal from the top of the plunger divider
  // (408,170) to the bottom of the left wall curve (90,570): that diagonal
  // became the playfield's lower edge, so the whole lower table (flippers,
  // drain, apron) sat on the dark page background and the playfield above
  // it read as a bright triangle — and the fill spilled past the white rail
  // at the bottom-left corner, where the sim's left wall curves in but the
  // fill ran straight down to (20,600). The plunger lane is part of the
  // fill now; drawPlunger darkens it with its own overlay.)
  const g = ctx.createLinearGradient(0, 0, 0, 600);
  g.addColorStop(0, C.playA);
  g.addColorStop(1, C.playB);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(20, 600);
  ctx.lineTo(20, 140);
  // Arch outline (same ellipse as the sim).
  for (let i = 0; i <= 14; i++) {
    const th = Math.PI + (i / 14) * Math.PI;
    ctx.lineTo(230 + 210 * Math.cos(th), 140 + 115 * Math.sin(th));
  }
  ctx.lineTo(440, 600);
  // Bottom edge, then up along the left wall's inward curve (the sim's
  // left wall: (20,480) -> (45,530) -> (70,558) -> (90,570)). The corner
  // triangle below-left of that curve is outside the table and stays
  // page background, so no fill spills past the rail.
  ctx.lineTo(90, 600);
  ctx.lineTo(90, 570);
  ctx.lineTo(70, 558);
  ctx.lineTo(45, 530);
  ctx.lineTo(20, 480);
  ctx.closePath();
  ctx.fill();
  // Subtle water dots on the playfield. They run the full height of the
  // table (down to the bottom edge), so the drain below the flippers
  // carries the same surface treatment as the rest of the playfield and
  // does not read as a blank attached rectangle.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 40; i++) {
    const px = 40 + ((i * 97) % 380);
    const py = 60 + ((i * 61) % 540);
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // (No apron logo on the playfield: it collided with the DRAIN label.)

  // Festival warmth: a warm golden glow washes over the playfield while
  // the Festival runs (rendering only — the sim is untouched). The radial
  // gradient fades to transparent at the edges, so nothing spills past
  // the playfield boundary.
  if (game.rules.festival) {
    const warm = ctx.createRadialGradient(230, 340, 40, 230, 340, 380);
    warm.addColorStop(0, 'rgba(255, 170, 70, 0.22)');
    warm.addColorStop(0.6, 'rgba(255, 140, 50, 0.10)');
    warm.addColorStop(1, 'rgba(255, 140, 50, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 460, 600);
  }

  drawRamps(ctx, table, t, ui.frozen, game.rules.festival);
  drawDock(ctx, table, game, t, ui.frozen);
  drawCulverts(ctx, table, game, t, ui.frozen);
  drawWalls(ctx, table);
  drawBumpers(ctx, table, game);
  drawTargets(ctx, table, t);
  // Festival light rays radiate from the dock over the table (rendering
  // only); the balls are drawn after them, so they stay crisp on top.
  if (game.rules.festival) drawFestivalRays(ctx, game, t, ui.frozen);
  drawSlings(ctx, table);
  drawPlunger(ctx, game);
  drawFlippers(ctx, table);
  drawBalls(ctx, game);
  // Drain label.
  text(ctx, 'DRAIN', 230, 592, '800 10px system-ui, sans-serif', 'rgba(255,90,60,0.55)', 'center');
  ctx.restore();
}

function drawRamps(ctx, table, t, frozen, festival) {
  for (const ramp of table.ramps) {
    const pts = ramp.path.pts;
    // The ramp IS a dragon: Pier is the ICE dragon (teal, pale ice-blue
    // belly, frost crystals, cool glow), Lighthouse the FIRE dragon
    // (red-orange, ember belly, flame flicks, warm glow). Rendering only
    // — the guided path, the ball shadow and the scoring are untouched.
    const ice = ramp.name === 'Pier Ramp';
    const pal = ice
      ? { body: '#2ec4b6', belly: '#9fe0e2', accent: '#d6f7ff', glow: '#7fe7e0', eye: '#aee9ff' }
      : { body: '#e4572e', belly: '#ffb347', accent: '#ffcf7d', glow: '#ff8c42', eye: '#ffd97a' };
    // Festival glow: the whole dragon body burns brighter while the
    // Festival runs — a wide soft halo stroke under the body, so both
    // dragons light up the table. Rendering only.
    if (festival) {
      ctx.save();
      ctx.strokeStyle = pal.glow;
      ctx.globalAlpha = 0.55;
      ctx.shadowColor = pal.glow;
      ctx.shadowBlur = 30;
      ctx.lineWidth = 46;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.restore();
    }
    // Dragon body: a wide band along the guided path.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = pal.body;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 30;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Belly stripe: a paler band offset to the inner side of the body,
    // so the ball's lane (the centreline) stays on the darker body
    // colour and the white ball keeps its contrast.
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[Math.min(i + 1, pts.length - 1)];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      // Inner normal: the perpendicular pointing toward the playfield
      // centre (230, 330).
      let nx = -dy / len;
      let ny = dx / len;
      if (nx * (p.x - 230) + ny * (p.y - 330) > 0) { nx = -nx; ny = -ny; }
      const x = p.x + nx * 7;
      const y = p.y + ny * 7;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = pal.belly;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Scales: overlapping scale arcs along the body, in a darker shade of
    // the body colour — distinct scale rows, not a flat band. Two staggered
    // rows flanking the centreline (offset ±6 px, sampled every ~13 px
    // along the path), each arc bulging toward the tail so the rows
    // interleave like fish scales. Chunky (r 8, 2 px) so the pattern
    // survives shrinking to contact-sheet size.
    ctx.strokeStyle = ice ? '#0e7a6e' : '#a83208';
    ctx.lineWidth = 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const dx = (b.x - a.x) / segLen;
      const dy = (b.y - a.y) / segLen;
      const ang = Math.atan2(dy, dx);
      const steps = Math.max(1, Math.floor(segLen / 13));
      for (let k = 0; k <= steps; k++) {
        const s = (k / steps) * segLen;
        const row = ((i + k) % 2 === 0) ? 6 : -6;
        const cx = a.x + dx * s + -dy * row;
        const cy = a.y + dy * s + dx * row;
        ctx.beginPath();
        ctx.arc(cx, cy, 8, ang - 1.15, ang + 1.15);
        ctx.stroke();
      }
    }
    // One clawed foot on the mid-body (rendering only): a leg reaching
    // down from the body's inner edge with three visible claws.
    drawDragonClaw(ctx, ramp, pal);
    // Spine spikes along the outer edge (away from the playfield centre).
    // The neck spike (pts[1]) is skipped: the mane flows there instead.
    ctx.fillStyle = pal.accent;
    for (let i = 1; i < pts.length - 1; i += 2) {
      if (i === 1) continue;
      const p = pts[i];
      const q = pts[Math.min(i + 1, pts.length - 1)];
      let nx = -(q.y - p.y);
      let ny = q.x - p.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      if (nx * (p.x - 230) + ny * (p.y - 330) < 0) { nx = -nx; ny = -ny; }
      const bx = p.x + nx * 16;
      const by = p.y + ny * 16;
      const tx = p.x + nx * 28;
      const ty = p.y + ny * 28;
      ctx.beginPath();
      ctx.moveTo(bx - ny * 5, by + nx * 5);
      ctx.lineTo(bx + ny * 5, by - nx * 5);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
    }
    // Rails.
    ctx.strokeStyle = '#e8eef7';
    ctx.lineWidth = 2.5;
    for (const off of [-13, 13]) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        // Offset perpendicular: approximate with a fixed normal from the path.
        const p = pts[i];
        const q = pts[Math.min(i + 1, pts.length - 1)];
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * off;
        const ny = (dx / len) * off;
        if (i === 0) ctx.moveTo(p.x + nx, p.y + ny);
        else ctx.lineTo(p.x + nx, p.y + ny);
      }
      ctx.stroke();
    }
    // Dragon head at the mouth, tail at the exit.
    drawDragonHead(ctx, ramp, pal);
    drawDragonTail(ctx, ramp, pal);
    // Mouth ring (pulses when frozen? no — steady when frozen). During
    // the Festival it flares brighter and wider, like a lit lantern.
    const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
    ctx.beginPath();
    ctx.arc(ramp.mouth.x, ramp.mouth.y, ramp.mouth.r + (festival ? 4 : 0), 0, Math.PI * 2);
    ctx.strokeStyle = ramp.color;
    ctx.globalAlpha = festival ? 0.95 : 0.45 + 0.3 * pulse;
    ctx.lineWidth = festival ? 5 : 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Peak tag: name the hump itself, so each ramp reads as its own ramp
    // at a glance (the first version's shared apex read as one heart).
    const peak = ramp.path.pts.reduce((a, p) => (p.y < a.y ? p : a), ramp.path.pts[0]);
    const tag = ramp.name.toUpperCase();
    ctx.font = '800 11px system-ui, sans-serif';
    const tagW = ctx.measureText(tag).width + 16;
    ctx.fillStyle = 'rgba(7,13,31,0.85)';
    rr(ctx, peak.x - tagW / 2, peak.y - 30, tagW, 18, 9);
    ctx.fill();
    ctx.strokeStyle = ramp.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, tag, peak.x, peak.y - 17, '800 11px system-ui, sans-serif', ramp.color, 'center');
    // Mouth label: short name, bold, on a dark pill so it reads at a
    // glance. Centred a touch toward the table centre so it never touches
    // the orbit-return guide wall beside the mouth.
    const short = ramp.name === 'Pier Ramp' ? 'PIER' : 'LIGHTHOUSE';
    const shift = ramp.name === 'Pier Ramp' ? 6 : -6;
    ctx.font = '800 11px system-ui, sans-serif';
    const mw = ctx.measureText(short).width + 16;
    const my = ramp.mouth.y + ramp.mouth.r + 14;
    ctx.fillStyle = 'rgba(7,13,31,0.85)';
    rr(ctx, ramp.mouth.x + shift - mw / 2, my - 13, mw, 18, 9);
    ctx.fill();
    ctx.strokeStyle = ramp.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, short, ramp.mouth.x + shift, my, '800 11px system-ui, sans-serif', ramp.color, 'center');
  }
}

// Dragon claw: one leg with a foot and three visible claws on the
// mid-body segment (path point 3, near the top corner). The leg reaches
// down from the body's inner edge (toward the playfield centre) and ends
// in a foot with three splayed white claws. Rendering only.
function drawDragonClaw(ctx, ramp, pal) {
  const p = ramp.path.pts[3];
  // Inner normal: toward the playfield centre (230, 330).
  let nx = 230 - p.x;
  let ny = 330 - p.y;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  const bx = p.x + nx * 10;
  const by = p.y + ny * 10;
  const fx = p.x + nx * 30;
  const fy = p.y + ny * 30;
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 8;
  ctx.strokeStyle = pal.body;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(fx, fy);
  ctx.stroke();
  ctx.fillStyle = pal.body;
  ctx.beginPath();
  ctx.arc(fx, fy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Three claws splaying from the foot: straight on, and ±35° each side.
  ctx.fillStyle = '#f8f8f8';
  const baseAng = Math.atan2(ny, nx);
  for (const off of [-0.6, 0, 0.6]) {
    const a = baseAng + off;
    const tx = fx + Math.cos(a) * 11;
    const ty = fy + Math.sin(a) * 11;
    const px = Math.cos(a + Math.PI / 2);
    const py = Math.sin(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(fx + px * 2.5, fy + py * 2.5);
    ctx.lineTo(fx - px * 2.5, fy - py * 2.5);
    ctx.lineTo(tx, ty);
    ctx.closePath();
    ctx.fill();
  }
}

// Dragon head at a ramp mouth — a full EASTERN (Chinese) dragon head, not
// a flare of the body. The ball rolls INTO the open mouth: a big skull
// with a long upper-jaw snout pointing up the ramp, a shorter lower jaw
// angled down-out toward the incoming ball, and the dark mouth between
// them. Branching antlers sweep back from the skull along the neck, two
// long whiskers flow from the snout, a mane of flame tufts runs along the
// outer edge of the neck, and a glowing pearl floats just ahead of the
// snout — the classic dragon chasing the pearl. Bold, simple shapes, big
// enough to read as a Chinese dragon at 1280x720 and at contact-sheet
// size. The head is drawn before the mouth ring and the labels, so both
// stay readable on top. The lower jaw is kept short and angled outward so
// it clears the mouth label below it.
function drawDragonHead(ctx, ramp, pal) {
  const m = ramp.mouth;
  const d = m.dir; // unit: the direction the ball enters (up into the ramp)
  // Outer normal: the perpendicular pointing away from the table centre.
  let nx = -d.y;
  let ny = d.x;
  if ((m.x < 230 && nx > 0) || (m.x > 230 && nx < 0)) { nx = -nx; ny = -ny; }
  // P(a, b): a px along the entry direction, b px along the outer normal.
  const P = (a, b) => ({ x: m.x + d.x * a + nx * b, y: m.y + d.y * a + ny * b });
  const headAng = Math.atan2(d.y, d.x);

  // ---- lower jaw first (behind the mouth): a wedge from the mouth
  // pointing back down toward the incoming ball, angled outward so its
  // tip clears the mouth label below.
  let tip = P(-18, 16);
  let b1 = P(2, -14);
  let b2 = P(2, 14);
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 12;
  ctx.fillStyle = pal.body;
  ctx.beginPath();
  ctx.moveTo(b1.x, b1.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.closePath();
  ctx.fill();
  // ---- dark mouth interior: the open gap between the jaws.
  const mc = P(12, 3);
  ctx.fillStyle = '#140b06';
  ctx.beginPath();
  ctx.ellipse(mc.x, mc.y, 14, 7, headAng, 0, Math.PI * 2);
  ctx.fill();
  // ---- skull: a big round head at the mouth.
  const sc = P(16, 0);
  ctx.beginPath();
  ctx.arc(sc.x, sc.y, 20, 0, Math.PI * 2);
  ctx.fill();
  // ---- upper jaw / snout: a long tapering wedge from the skull up the
  // ramp, ending in a blunt nose.
  const s1 = P(8, -15);
  const s2 = P(8, 15);
  const st = P(54, 0);
  ctx.beginPath();
  ctx.moveTo(s1.x, s1.y);
  ctx.lineTo(P(48, -8).x, P(48, -8).y);
  ctx.lineTo(st.x, st.y);
  ctx.lineTo(P(48, 8).x, P(48, 8).y);
  ctx.lineTo(s2.x, s2.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Nostril on the snout's outer side.
  const no = P(46, 7);
  ctx.fillStyle = '#0a1428';
  ctx.beginPath();
  ctx.arc(no.x, no.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // ---- teeth: white triangles on the snout's underside pointing down
  // into the mouth, and on the lower jaw's top edge pointing up.
  ctx.fillStyle = '#f8f8f8';
  for (const a of [20, 30, 40]) {
    const tp = P(a, 9);
    ctx.beginPath();
    ctx.moveTo(tp.x - 3.5, tp.y - 1);
    ctx.lineTo(tp.x + 3.5, tp.y - 1);
    ctx.lineTo(tp.x, tp.y + 7);
    ctx.closePath();
    ctx.fill();
  }
  for (const a of [-8, -2]) {
    const tp = P(a, 8);
    ctx.beginPath();
    ctx.moveTo(tp.x - 3, tp.y + 1);
    ctx.lineTo(tp.x + 3, tp.y + 1);
    ctx.lineTo(tp.x, tp.y - 6);
    ctx.closePath();
    ctx.fill();
  }
  // ---- eye: big and bright on the skull's outer side, with a dark pupil,
  // a white glint, and a bold brow ridge above it.
  const ec = P(14, 11);
  ctx.fillStyle = pal.eye;
  ctx.beginPath();
  ctx.arc(ec.x, ec.y, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a1428';
  ctx.beginPath();
  ctx.arc(ec.x + 1.5, ec.y + 1, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(ec.x - 2, ec.y - 2.5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(ec.x, ec.y, 10, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  // ---- antlers (gạc): two branching antler horns sweeping back from the
  // top of the skull along the neck, one fanning to each side. Thick
  // accent strokes with round caps; each beam carries two tines. Enlarged
  // (pre-submission round): thicker beams, longer reach, longer tines, so
  // the antlers read as antlers — not just spikes — at a glance and at
  // contact-sheet size.
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const base = P(2, side * 12);
    const mid = P(18, side * 24);
    const end = P(34, side * 32);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
    ctx.stroke();
    // Tines branch off the beam toward the back of the head.
    const t1 = P(12, side * 20);
    const t1e = P(0, side * 38);
    ctx.beginPath();
    ctx.moveTo(t1.x, t1.y);
    ctx.lineTo(t1e.x, t1e.y);
    ctx.stroke();
    const t2 = P(24, side * 27);
    const t2e = P(18, side * 42);
    ctx.beginPath();
    ctx.moveTo(t2.x, t2.y);
    ctx.lineTo(t2e.x, t2e.y);
    ctx.stroke();
  }
  // ---- long whiskers (râu dài): two flowing curves from the snout,
  // sweeping out to the sides and back, each ending in a small curl.
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    const w0 = P(48, side * 6);
    const w1 = P(30, side * 34);
    const w2 = P(8, side * 44);
    ctx.beginPath();
    ctx.moveTo(w0.x, w0.y);
    ctx.quadraticCurveTo(w1.x, w1.y, w2.x, w2.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w2.x, w2.y, 3, 0, Math.PI * 1.6);
    ctx.stroke();
  }
  // ---- mane (bờm): flame tufts along the outer edge of the neck, from
  // just behind the skull up the first body segment. Each tuft is a filled
  // flame leaning away from the head (toward the tail), in the accent
  // colour with a glow. Sampled along the path so the mane follows the
  // neck's curve.
  ctx.fillStyle = pal.accent;
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 8;
  const maneAt = [55, 80, 105, 130];
  let walked = 0;
  let seg = 0;
  const pts = ramp.path.pts;
  for (const target of maneAt) {
    while (seg < pts.length - 1) {
      const a = pts[seg];
      const b = pts[seg + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      if (walked + segLen >= target) {
        const f = (target - walked) / segLen;
        const px = a.x + (b.x - a.x) * f;
        const py = a.y + (b.y - a.y) * f;
        const tx = (b.x - a.x) / segLen;
        const ty = (b.y - a.y) / segLen;
        // Outer normal at this point.
        let mx = -ty;
        let my = tx;
        if (mx * (px - 230) + my * (py - 330) > 0) { mx = -mx; my = -my; }
        const bx0 = px + mx * 13;
        const by0 = py + my * 13;
        const tipx = px + mx * 30 + tx * 8;
        const tipy = py + my * 30 + ty * 8;
        const bx1 = px + mx * 13 + tx * 12;
        const by1 = py + my * 13 + ty * 12;
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.quadraticCurveTo(px + mx * 26 + tx * 2, py + my * 26 + ty * 2, tipx, tipy);
        ctx.quadraticCurveTo(px + mx * 22 + tx * 10, py + my * 22 + ty * 10, bx1, by1);
        ctx.closePath();
        ctx.fill();
        break;
      }
      walked += segLen;
      seg++;
    }
  }
  ctx.restore();
  // ---- pearl (ngọc): the glowing pearl the dragon chases, just ahead of
  // the snout and slightly to the outer side, clear of the ball's lane.
  const pc = P(62, 10);
  ctx.save();
  ctx.shadowColor = '#ffd97a';
  ctx.shadowBlur = 16;
  const pg = ctx.createRadialGradient(pc.x - 3, pc.y - 3, 1, pc.x, pc.y, 9);
  pg.addColorStop(0, '#ffffff');
  pg.addColorStop(0.55, '#ffe9a8');
  pg.addColorStop(1, '#ffb347');
  ctx.beginPath();
  ctx.arc(pc.x, pc.y, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pc.x - 12, pc.y);
  ctx.lineTo(pc.x - 6, pc.y);
  ctx.moveTo(pc.x + 6, pc.y);
  ctx.lineTo(pc.x + 12, pc.y);
  ctx.moveTo(pc.x, pc.y - 12);
  ctx.lineTo(pc.x, pc.y - 6);
  ctx.moveTo(pc.x, pc.y + 6);
  ctx.lineTo(pc.x, pc.y + 12);
  ctx.stroke();
}

// Dragon tail at a ramp exit. The ball falls out at the tail: a tapering
// tail (two shrinking circles) extends from the path end along the exit
// direction, ending in a small accent fin. Kept short so the two tails
// — which point toward each other across the table centre — stay
// distinct.
function drawDragonTail(ctx, ramp, pal) {
  const e = ramp.exit;
  const d = e.dir; // unit: the direction the ball leaves (down toward the table)
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 10;
  ctx.fillStyle = pal.body;
  const radii = [11, 8];
  for (let i = 0; i < 2; i++) {
    const cx = e.x + d.x * (9 + i * 10);
    const cy = e.y + d.y * (9 + i * 10);
    ctx.beginPath();
    ctx.arc(cx, cy, radii[i], 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Tail fin: a small diamond at the tip.
  const fx = e.x + d.x * 30;
  const fy = e.y + d.y * 30;
  const nx = -d.y;
  const ny = d.x;
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.moveTo(fx + d.x * 10, fy + d.y * 10);
  ctx.lineTo(fx + nx * 8, fy + ny * 8);
  ctx.lineTo(fx - d.x * 6, fy - d.y * 6);
  ctx.lineTo(fx - nx * 8, fy - ny * 8);
  ctx.closePath();
  ctx.fill();
}

// The DOCK (phase C): a circular basin in the open centre of the table.
// It opens when 4 lanterns are lit; a ball that enters it is locked
// there (drawn as a small ball inside the basin) and a fresh ball is
// served. Locking 3 balls starts the Lantern Festival. A closed dock is
// flush with the playfield (a dim ring), an open one glows teal.
function drawDock(ctx, table, game, t, frozen) {
  const d = table.dock;
  const r = game.rules;
  const open = r.dockOpen && !r.festival;
  ctx.beginPath();
  ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
  ctx.fillStyle = '#0a1a2e';
  ctx.fill();
  ctx.save();
  if (open) {
    ctx.shadowColor = C.teal;
    ctx.shadowBlur = frozen ? 10 : 10 + 6 * Math.sin(t * 4);
  }
  ctx.beginPath();
  ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
  ctx.strokeStyle = open ? C.teal : (r.festival ? C.gold : '#3a5a7a');
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // Locked balls, fanned inside the basin. During the Festival the three
  // locked balls are released onto the table, so the basin is empty then
  // (lockedBalls stays 3 until endFestival resets it).
  const inDock = r.festival ? 0 : r.lockedBalls;
  for (let i = 0; i < inDock; i++) {
    const a = -Math.PI / 2 + (i - 1) * 0.9;
    const bx = d.x + Math.cos(a) * 8;
    const by = d.y + Math.sin(a) * 8;
    // Locked balls are the same polished steel as the ball in play.
    steelBallBody(ctx, bx, by, 6);
    steelBallShine(ctx, bx, by, 6);
  }
  // Label above the basin.
  const label = r.festival ? 'FESTIVAL' : open ? 'DOCK OPEN' : 'DOCK';
  ctx.font = '800 10px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 12;
  ctx.fillStyle = 'rgba(7,13,31,0.85)';
  rr(ctx, d.x - w / 2, d.y - d.r - 22, w, 15, 7);
  ctx.fill();
  ctx.strokeStyle = open ? C.teal : C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, label, d.x, d.y - d.r - 11, '800 10px system-ui, sans-serif', open ? C.teal : C.dim, 'center');
}

// The CULVERT (phase C): a wormhole-style water culvert with two mouths
// low on the table. A ball entering one mouth vanishes and pops out of the
// other — the surprise entry. The faint dashed pipe between the mouths
// hints that they are connected. The exit flash is an expanding ring at
// the mouth the ball just popped out of.
function drawCulverts(ctx, table, game, t, frozen) {
  const [a, b] = table.culverts;
  ctx.save();
  ctx.strokeStyle = 'rgba(46,196,182,0.2)';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
  for (const m of table.culverts) {
    const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 3);
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = '#06121f';
    ctx.fill();
    ctx.save();
    ctx.shadowColor = C.teal;
    ctx.shadowBlur = 8 + 6 * pulse;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.strokeStyle = C.teal;
    ctx.globalAlpha = 0.55 + 0.35 * pulse;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    // Grate bars.
    ctx.strokeStyle = '#2a4a66';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(m.x - 10, m.y + i * 6);
      ctx.lineTo(m.x + 10, m.y + i * 6);
      ctx.stroke();
    }
    text(ctx, 'CULVERT', m.x, m.y + m.r + 14, '800 10px system-ui, sans-serif', C.teal, 'center');
  }
  const fl = table._culvertFlash;
  if (fl && (frozen || game.time - fl.at < 0.6)) {
    const f = frozen ? 0.6 : Math.min(1, (game.time - fl.at) / 0.6);
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, 14 + f * 26, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(46,196,182,${0.9 * (1 - f)})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

function drawWalls(ctx, table) {
  ctx.strokeStyle = C.rail;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const w of table.walls) {
    if (w.tag) continue; // slingshots drawn separately
    ctx.moveTo(w.ax, w.ay);
    ctx.lineTo(w.bx, w.by);
  }
  ctx.stroke();
  // One-way gate: small chevrons.
  ctx.strokeStyle = C.teal;
  ctx.lineWidth = 3;
  for (const g of table.oneWay) {
    ctx.beginPath();
    ctx.moveTo(g.ax, g.ay);
    ctx.lineTo(g.bx, g.by);
    ctx.stroke();
  }
}

function drawBumpers(ctx, table, game) {
  // Space Cadet pop bumpers: a big round cap on a dark base skirt, ringed
  // by a light ring that flares on every hit. The three caps form the
  // classic triangle cluster in the mid-field. Hot = the bumper fired
  // within the last 0.18 s of sim time (the sim sets b.flashUntil on a
  // hit; the shot staging sets it to light the cluster in a frozen
  // capture). The old _bumperFlash mechanism was never set anywhere, so
  // the bumpers never flashed — this replaces it.
  for (const b of table.bumpers) {
    const hot = b.flashUntil !== undefined && game.time < b.flashUntil;
    // Festival flare: during the Festival every bumper lantern burns
    // bright — a bigger glow plus a pulsing outer ring around each cap,
    // so the whole triangle cluster flashes as one. The pulse reads off
    // game.time, which is frozen in screenshot mode, so captures are
    // deterministic.
    const fest = game.rules.festival;
    const festPulse = 0.6 + 0.4 * Math.sin(game.time * 5);
    // Base skirt: the bumper sits on a dark raised base.
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#241a08';
    ctx.fill();
    ctx.strokeStyle = '#3a2c12';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Light ring: the Space Cadet ring that lights up on every hit.
    ctx.save();
    if (hot || fest) {
      ctx.shadowColor = '#ffd97a';
      ctx.shadowBlur = fest ? 34 : 26;
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 1, 0, Math.PI * 2);
    ctx.strokeStyle = hot || fest ? '#ffe9a8' : 'rgba(255, 179, 71, 0.4)';
    ctx.lineWidth = fest ? 6 : 5;
    ctx.stroke();
    ctx.restore();
    // Cap: a bright round cap, glowing when hot.
    ctx.save();
    if (hot || fest) {
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = fest ? 30 : 22;
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(b.x - 6, b.y - 8, 2, b.x, b.y, b.r);
    if (hot || fest) {
      g.addColorStop(0, '#fffbe8');
      g.addColorStop(0.55, '#ffd97a');
      g.addColorStop(1, '#ff9d2e');
    } else {
      g.addColorStop(0, '#ffe9a8');
      g.addColorStop(0.55, C.gold);
      g.addColorStop(1, '#b96a00');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    // Festival outer ring: a pulsing halo around each cap, so the
    // cluster reads as flashing lanterns at a glance.
    if (fest) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 12, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 217, 122, ${0.35 + 0.25 * festPulse})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // Rim + highlight, so the cap reads as a dome even when cold.
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.strokeStyle = '#7a4a00';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x - 7, b.y - 9, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }
}

function drawTargets(ctx, table, t) {
  for (const tg of table.targets) {
    ctx.save();
    if (tg.lit) {
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2);
    ctx.fillStyle = tg.lit ? C.gold : '#3a2c12';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2);
    ctx.strokeStyle = tg.lit ? '#7a4a00' : '#8a6d2f';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, tg.letter, tg.x, tg.y + 5, '800 12px system-ui, sans-serif', tg.lit ? '#1a1206' : '#c9a86a', 'center');
  }
}

function drawSlings(ctx, table) {
  // The slingshot faces were shrunk in table.js (left (100,463)-(144,507),
  // right (360,463)-(316,507)); the renderer draws the same smaller
  // triangles so the slingshots LOOK smaller, matching the collision.
  const defs = [
    { pts: [[100, 463], [144, 507], [100, 540]], side: 'left' },
    { pts: [[360, 463], [316, 507], [360, 540]], side: 'right' },
  ];
  for (const d of defs) {
    ctx.beginPath();
    ctx.moveTo(d.pts[0][0], d.pts[0][1]);
    ctx.lineTo(d.pts[1][0], d.pts[1][1]);
    ctx.lineTo(d.pts[2][0], d.pts[2][1]);
    ctx.closePath();
    ctx.fillStyle = '#274b73';
    ctx.fill();
    ctx.strokeStyle = C.rail;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // The kicker face (inner edge) is highlighted.
    ctx.beginPath();
    ctx.moveTo(d.pts[0][0], d.pts[0][1]);
    ctx.lineTo(d.pts[1][0], d.pts[1][1]);
    ctx.strokeStyle = C.amber;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

function drawPlunger(ctx, game) {
  const p = game.table.plunger;
  // Lane. Darkened more than the first version (0.5, was 0.25): the lane
  // now sits on the playfield fill instead of the dark page background,
  // so it needs the stronger overlay to keep its dark-lane look.
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(p.laneLeft + 2, 170, p.laneRight - p.laneLeft - 4, 430);
  // Spring.
  const ball = game.balls[0];
  const topY = ball && game.state === 'serving' ? ball.y + ball.r + 2 : 560;
  ctx.strokeStyle = '#9fb4cc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let y = 560; y >= topY; y -= 8) {
    ctx.moveTo(p.laneLeft + 4, y);
    ctx.lineTo(p.laneRight - 4, y - 4);
  }
  ctx.stroke();
  // (No text label in the lane: the 32 px lane is too narrow for one and
  // the arch clipped it. The skill shot is announced by the dot-matrix,
  // the power bar and the ticker instead.)
  if (game.state === 'serving') {
    // Power bar beside the lane.
    const x = 446;
    const y0 = 480;
    const h = 90;
    ctx.fillStyle = '#1c2c47';
    rr(ctx, x, y0, 10, h, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(46,196,182,0.55)';
    ctx.fillRect(x, y0 + h * (1 - 0.88), 10, h * 0.18);
    ctx.fillStyle = C.amber;
    const ph = Math.max(4, h * game.plungerPower);
    rr(ctx, x, y0 + h - ph, 10, ph, 5);
    ctx.fill();
  }
}

function drawFlippers(ctx, table) {
  for (const f of table.flippers) {
    const tx = f.pivot.x + Math.cos(f.angle) * f.len;
    const ty = f.pivot.y + Math.sin(f.angle) * f.len;
    ctx.beginPath();
    ctx.arc(f.pivot.x, f.pivot.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#e8eef7';
    ctx.fill();
    ctx.strokeStyle = '#5a6b80';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = C.flipper;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = '#8a5a00';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawBalls(ctx, game) {
  for (const ball of game.balls) {
    // A ball inside the culvert is hidden in the pipe: draw a teal swirl
    // at the mouth it entered instead, so the viewer sees where it went.
    if (ball.inCulvert) {
      const m = game.table.culverts.find((c) => c.side === ball.inCulvert);
      if (m) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, 9, 0, Math.PI * 2);
        ctx.strokeStyle = C.teal;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(m.x, m.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = C.teal;
        ctx.fill();
      }
      continue;
    }
    // Trail (only while the chain is alive — the TIDE light trail).
    // Brighter and larger than the first version so the ball's path reads
    // at contact-sheet size.
    if (game.rules.chain >= 2 && ball.trail.length > 1) {
      for (let i = 0; i < ball.trail.length; i++) {
        const p = ball.trail[i];
        const a = (i / ball.trail.length) * 0.7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ball.r * (0.5 + 0.7 * (i / ball.trail.length)), 0, Math.PI * 2);
        ctx.fillStyle = game.rules.mult >= 3
          ? `rgba(255, 90, 60, ${a})`
          : `rgba(255, 179, 71, ${a})`;
        ctx.fill();
      }
    }
    // Shadow on the table (stays put while the ball rides a ramp, raised).
    const z = ball.z || 0;
    ctx.beginPath();
    ctx.ellipse(ball.x + 5, ball.y + 7, ball.r * 0.9, ball.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();
    // Ball, with a soft glow halo so it reads at contact-sheet size
    // (stronger while the chain is high). The halo is render-only: the
    // ball's collision radius never changes. The ball itself is polished
    // steel: a silver-grey radial gradient with a dark steel rim and a
    // crisp specular dot — a heavy steel ball, not a pale/white one.
    const bx = ball.x;
    const by = ball.y - z;
    // Festival halo: a soft gold glow disc + a bright ring around each
    // live ball, so all three multiball balls read at a glance.
    if (game.rules.festival) {
      const halo = ctx.createRadialGradient(bx, by, ball.r * 0.5, bx, by, ball.r + 20);
      halo.addColorStop(0, 'rgba(255, 200, 100, 0.45)');
      halo.addColorStop(0.6, 'rgba(255, 170, 60, 0.18)');
      halo.addColorStop(1, 'rgba(255, 170, 60, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bx, by, ball.r + 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, ball.r + 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 217, 122, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.save();
    ctx.shadowColor = game.rules.mult >= 3 ? 'rgba(255, 90, 60, 0.9)' : 'rgba(255, 200, 110, 0.9)';
    ctx.shadowBlur = game.rules.festival ? 28 : (game.rules.mult >= 5 ? 20 : 12);
    steelBallBody(ctx, bx, by, ball.r);
    ctx.restore();
    steelBallShine(ctx, bx, by, ball.r);
  }
}

function drawTicker(ctx, game, t, frozen) {
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(0, H - TICKER_H, W, TICKER_H);
  ctx.fillStyle = C.line;
  ctx.fillRect(0, H - TICKER_H, W, 2);
  // What the ticker says: recent rule events while the game is talking,
  // and current-objective guidance when the player has been idle for 8 s
  // (no rule event in that time) — the ticker becomes the teacher when
  // the player is not acting, so the rules are never only in a help card.
  const now = game.rules.time;
  const last = game.rules.events.length
    ? game.rules.events[game.rules.events.length - 1].time
    : -99;
  const idle = game.state === 'playing' && now - last > 8;
  let items;
  if (idle) {
    const obj = nextObjective(game.rules);
    items = [`NEXT: ${obj[0]}`, obj[1]];
  } else {
    const recent = game.rules.events.slice(-4).map((e) => e.text).filter(Boolean);
    items = recent.length ? recent : [
      'TIP: RAMP COMBOS RE-LIGHT THE KICKBACK',
      'TIP: BUMPERS DO NOT BUILD THE CHAIN',
      'TIP: HOLD A FLIPPER TO CATCH THE BALL LIVE',
    ];
  }
  const msg = items.join('   •   ') + '   •   ';
  ctx.font = '700 15px system-ui, sans-serif';
  const w = ctx.measureText(msg).width;
  const off = frozen ? 0 : (t * 70) % (w || 1);
  ctx.fillStyle = C.gold;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (let x = -off; x < W; x += w) {
    ctx.fillText(msg, x, H - 14);
  }
  ctx.fillStyle = C.red;
  ctx.fillRect(0, H - TICKER_H, 4, TICKER_H);
}

function drawShotLabel(ctx, label) {
  ctx.font = '800 17px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 32;
  const x = (W - w) / 2;
  const y = 66;
  ctx.fillStyle = 'rgba(10,20,40,0.88)';
  rr(ctx, x, y, w, 34, 17);
  ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, W / 2, y + 23, '800 17px system-ui, sans-serif', C.gold, 'center');
}

function drawOverlays(ctx, game, t, ui) {
  if (game.state === 'title') {
    ctx.fillStyle = 'rgba(4,8,18,0.72)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'LANTERN HARBOUR', 640, 250, '800 64px system-ui, sans-serif', C.gold, 'center');
    text(ctx, 'P I N B A L L', 640, 292, '700 24px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'Light all 7 lanterns. Build the TIDE chain. Chase the score.', 640, 330, '400 18px system-ui, sans-serif', C.dim, 'center');
    // Start button.
    ctx.fillStyle = C.gold;
    rr(ctx, 520, 360, 240, 54, 12);
    ctx.fill();
    text(ctx, 'START GAME', 640, 396, '800 22px system-ui, sans-serif', '#1a1206', 'center');
    text(ctx, 'Z / Shift — left flipper      / . / Shift — right flipper', 640, 444, '400 16px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'Left / right click or touch a table half — flippers      SPACE — plunger', 640, 468, '400 16px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'N / arrows — nudge      P — pause      or click START', 640, 492, '400 14px system-ui, sans-serif', C.dim, 'center');
    // Build stamp: the version a player is actually running. If the mouse
    // flippers still do not work, this stamp tells us whether the tab is
    // running the current build or a stale cached one. The letter comes
    // from ui.build in main.js (bumped with the cache-bust version); the
    // suffix names this build's theme.
    text(ctx, `BUILD ${String(ui.build || '').toUpperCase()} — FESTIVAL GLOW`, 640, 690, '700 13px system-ui, sans-serif', C.dim, 'center');
  } else if (game.state === 'gameOver') {
    ctx.fillStyle = 'rgba(4,8,18,0.55)';
    ctx.fillRect(0, 0, W, H);
    // One opaque panel behind the whole final-score block (title, score,
    // NEW HIGH SCORE line, high-score table). The first version drew the
    // score text straight onto the 0.55 dim, so the table's lantern row
    // (L-A-N-T-E-R-N circles, y~278) showed through behind the digits.
    // The solid panel hides the table completely behind the score.
    // The panel top sits 35px lower than the first version (y 167, not
    // 132) so it no longer clips the PIER/LIGHTHOUSE RAMP peak tags
    // (screen y~121-142); the inside is tightened to the same bottom
    // (y 500) so PLAY AGAIN below it does not move. Phase C adds a
    // HARBOUR RANK line under the score; the NEW HIGH SCORE line moves
    // to 360 and the table rows start at 386.
    ctx.fillStyle = C.panel;
    rr(ctx, 440, 167, 400, 333, 12);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, 'GAME OVER', 640, 222, '800 56px system-ui, sans-serif', C.gold, 'center');
    text(ctx, 'FINAL SCORE', 640, 262, '700 14px system-ui, sans-serif', C.dim, 'center');
    text(ctx, fmt(game.finalScore), 640, 306, '800 44px system-ui, sans-serif', C.text, 'center');
    text(ctx, `HARBOUR RANK: ${RANKS[game.rules.rank].name}`, 640, 336, '800 18px system-ui, sans-serif', C.gold, 'center');
    if (game.highRank >= 0) {
      // Smaller than the first version (18px -> 14px): the line is a
      // footnote under the score now, not a second headline.
      text(ctx, `NEW HIGH SCORE — #${game.highRank + 1} ON THE TABLE!`, 640, 360, '800 14px system-ui, sans-serif', C.teal, 'center');
    }
    // High-score table (rows sit on the same opaque panel).
    game.highs.slice(0, 5).forEach((h, i) => {
      const yy = 386 + i * 24;
      const isYou = game.highRank === i;
      text(ctx, `${i + 1}.`, 494, yy, '700 16px system-ui, sans-serif', isYou ? C.gold : C.dim);
      text(ctx, h.name, 524, yy, '700 16px system-ui, sans-serif', isYou ? C.gold : C.text);
      text(ctx, fmt(h.score), 786, yy, '700 16px system-ui, sans-serif', isYou ? C.gold : C.text, 'right');
    });
    ctx.fillStyle = C.gold;
    rr(ctx, 520, 524, 240, 54, 12);
    ctx.fill();
    text(ctx, 'PLAY AGAIN', 640, 560, '800 22px system-ui, sans-serif', '#1a1206', 'center');
    text(ctx, 'SPACE or click PLAY AGAIN', 640, 600, '400 14px system-ui, sans-serif', C.dim, 'center');
  } else if (game.state === 'ballEnd') {
    text(ctx, game.rules.ballsLeft > 0 ? `BALL ${3 - game.rules.ballsLeft + 1} READY` : '', 640, 360, '800 28px system-ui, sans-serif', C.gold, 'center');
  }
  if (ui.paused) {
    ctx.fillStyle = 'rgba(4,8,18,0.6)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', 640, 350, '800 48px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'Press P to resume', 640, 390, '400 18px system-ui, sans-serif', C.dim, 'center');
  }
  if (game.rules.tilted) {
    // Full TILT: red overlay + big TILT!, and the flippers go dead.
    ctx.save();
    ctx.fillStyle = 'rgba(180,20,10,0.35)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'TILT!', 640, 350, '800 72px system-ui, sans-serif', '#ff6a55', 'center');
    ctx.restore();
  } else if (game.tiltFlash > 0) {
    // A warning only: a single line, no red overlay. (The first version's
    // `if (tilted || tiltFlash > 0)` caught every tiltFlash, so this
    // warning branch was unreachable and a mere warning showed the full
    // red TILT overlay.)
    text(ctx, 'TILT WARNING — EASY ON THE NUDGE', 640, 120, '800 20px system-ui, sans-serif', '#ff6a55', 'center');
  }
}
