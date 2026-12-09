// renderer.js — Canvas 2D renderer for Lantern Harbour Pinball.
// Draws the 1280x720 frame: top broadcast bar, rule cards + harbour skyline
// (left), dot-matrix objective + lantern dots + high scores (right), the
// vertical table in the centre, and the commentary ticker at the bottom.
// The renderer only reads the simulation state; it never mutates it, so a
// future 3D renderer can read the same state. In frozen (screenshot) mode
// every animation uses a fixed time so captures are deterministic.
import { nextObjective, RANKS, rankProgress } from '../sim/rules.js';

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

function drawTopBar(ctx, game) {
  ctx.fillStyle = '#0a1428';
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
  drawSkyline(ctx, x, 517, w, 147, t, frozen);
}

function drawSkyline(ctx, x, y, w, h, t, frozen) {
  ctx.fillStyle = C.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  // Night sky with a few stars.
  ctx.fillStyle = '#0a1730';
  ctx.fillRect(x + 2, y + 2, w - 4, h - 90);
  ctx.fillStyle = '#cfe0ff';
  const stars = [[30, 20], [90, 12], [150, 26], [210, 14], [260, 30], [320, 16], [350, 34], [180, 40]];
  for (const [sx, sy] of stars) {
    ctx.fillRect(x + sx, y + sy, 2, 2);
  }
  // Moon.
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
  // Buildings with lit windows.
  ctx.fillStyle = '#16294d';
  const builds = [[90, 40, 46], [150, 58, 34], [200, 46, 52], [262, 66, 30], [310, 50, 44]];
  for (const [bx, bw, bh] of builds) {
    ctx.fillRect(x + bx, baseY - bh, bw, bh);
  }
  ctx.fillStyle = C.gold;
  for (let i = 0; i < 14; i++) {
    const wx = x + 96 + ((i * 37) % 250);
    const wy = baseY - 8 - ((i * 23) % 52);
    ctx.fillRect(wx, wy, 4, 5);
  }
  // Water with lantern reflections.
  ctx.fillStyle = '#0d2a4a';
  ctx.fillRect(x + 2, baseY + 2, w - 4, h - (baseY - y) - 4);
  ctx.fillStyle = 'rgba(255, 179, 71, 0.7)';
  for (let i = 0; i < 5; i++) {
    const rx = x + 40 + i * 68;
    const rw = 26 + ((i * 13) % 18);
    ctx.fillRect(rx, baseY + 12 + (i % 2) * 8, rw, 3);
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

  drawRamps(ctx, table, t, ui.frozen);
  drawDock(ctx, table, game, t, ui.frozen);
  drawCulverts(ctx, table, game, t, ui.frozen);
  drawWalls(ctx, table);
  drawBumpers(ctx, table, t, ui.frozen);
  drawTargets(ctx, table, t);
  drawSlings(ctx, table);
  drawPlunger(ctx, game);
  drawFlippers(ctx, table);
  drawBalls(ctx, game);
  // Drain label.
  text(ctx, 'DRAIN', 230, 592, '800 10px system-ui, sans-serif', 'rgba(255,90,60,0.55)', 'center');
  ctx.restore();
}

function drawRamps(ctx, table, t, frozen) {
  for (const ramp of table.ramps) {
    const pts = ramp.path.pts;
    // Translucent deck.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = ramp.color;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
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
    // Mouth ring (pulses when frozen? no — steady when frozen).
    const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
    ctx.beginPath();
    ctx.arc(ramp.mouth.x, ramp.mouth.y, ramp.mouth.r, 0, Math.PI * 2);
    ctx.strokeStyle = ramp.color;
    ctx.globalAlpha = 0.45 + 0.3 * pulse;
    ctx.lineWidth = 3;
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
    ctx.beginPath();
    ctx.arc(bx, by, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#f8f8f8';
    ctx.fill();
    ctx.strokeStyle = '#1a2436';
    ctx.lineWidth = 1.5;
    ctx.stroke();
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

function drawBumpers(ctx, table, t, frozen) {
  for (const b of table.bumpers) {
    const hot = table._bumperFlash && table._bumperFlash[b.x] && (frozen ? true : (performance.now() - table._bumperFlash[b.x]) < 180);
    ctx.save();
    if (hot) {
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 22;
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(b.x - 6, b.y - 8, 2, b.x, b.y, b.r);
    g.addColorStop(0, '#ffe9a8');
    g.addColorStop(0.55, C.gold);
    g.addColorStop(1, '#b96a00');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.strokeStyle = '#7a4a00';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Lantern ribs.
    ctx.strokeStyle = 'rgba(122,74,0,0.6)';
    ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 6, -0.9 + i * 0.5, 0.9 + i * 0.5);
      ctx.stroke();
    }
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
  const defs = [
    { pts: [[96, 458], [150, 512], [96, 540]], side: 'left' },
    { pts: [[364, 458], [310, 512], [364, 540]], side: 'right' },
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
    // ball's collision radius never changes.
    const bx = ball.x;
    const by = ball.y - z;
    ctx.beginPath();
    ctx.arc(bx, by, ball.r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(bx - 3, by - 4, 1, bx, by, ball.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#dfe8f2');
    g.addColorStop(1, '#9fb4cc');
    ctx.fillStyle = g;
    ctx.save();
    ctx.shadowColor = game.rules.mult >= 3 ? 'rgba(255, 90, 60, 0.9)' : 'rgba(255, 200, 110, 0.9)';
    ctx.shadowBlur = game.rules.mult >= 5 ? 20 : 12;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#1a2436';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Shine dot.
    ctx.beginPath();
    ctx.arc(bx - 3, by - 4, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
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
