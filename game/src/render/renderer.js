// renderer.js — Canvas 2D renderer for Lantern Harbour Pinball.
// Draws the 1280x720 frame: top broadcast bar, rule cards + harbour skyline
// (left), dot-matrix objective + lantern dots + high scores (right), the
// vertical table in the centre, and the commentary ticker at the bottom.
// The renderer only reads the simulation state; it never mutates it, so a
// future 3D renderer can read the same state. In frozen (screenshot) mode
// every animation uses a fixed time so captures are deterministic.
import { nextObjective, RANKS, rankProgress } from '../sim/rules.js?v=20261211a';

const W = 1280;
const H = 720;
const TOP_H = 48;
const TICKER_H = 36;
// Table draw transform (renderer only — the sim stays 460x600). A uniform
// scale cannot reach the Phase D target width: 560 px wide at a uniform
// scale needs 730 px of height, but the frame only has 636 px between the
// top bar and the ticker. So the draw layer is stretched wider than tall:
// sx = 560/460 (table 560 px wide on screen), sy = 636/600 (table 636 px
// tall, y 46..682). The ~15% horizontal stretch is the price of the wider
// table; circles become mild ellipses, except the ball, which is
// counter-scaled back to a true circle (drawBalls / drawDock). TABLE_OY
// tucks 2 px under the top bar's bottom rule so the gold frame's bottom
// edge clears the ticker.
const TABLE_SX = 560 / 460;
const TABLE_SY = 636 / 600;
const TABLE_OX = (W - 460 * TABLE_SX) / 2;
const TABLE_OY = TOP_H - 2;
const BALL_DRAW_SCALE = Math.sqrt(TABLE_SX * TABLE_SY);
const PANEL_W = 215;
const LEFT_X = 12;
const RIGHT_X = W - 12 - PANEL_W;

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
  playA: '#1a4a7d',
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
  // Faint lantern strings in the dark gaps flanking the table (item 1):
  // the ~133 px bands between each panel and the table edge read as dead
  // space. A quiet vertical string of small lanterns + two cloud scrolls
  // per gap fills them without competing with the HUD or the table.
  drawGapDecor(ctx, t, ui.frozen);
  // 3D mode (render3d.js): the WebGL canvas covers the table area, so
  // the 2D table is skipped here — it is rendered to an offscreen canvas
  // and used as the 3D table texture instead. Title / game-over states
  // stay 2D (main.js sets ui.use3D only while playing). The 3D table
  // projects as a trapezoid that does not reach the table rect's
  // corners, so the rect is filled with the dark playfield gradient
  // first — otherwise the corners read as black patches on the page
  // background.
  if (!ui.use3D) drawTable(ctx, game, t, ui);
  else fillTableBed(ctx);
  drawTicker(ctx, game, t, ui.frozen);
  // The shot label is a DOM pill while 3D is active (main.js sets
  // ui.shotLabelDom): the WebGL canvas would cover the canvas label,
  // leaving only its gold top rim visible. The 2D fallback path keeps
  // the canvas label, so build M looks unchanged.
  if (ui.shotLabel && !ui.shotLabelDom) drawShotLabel(ctx, ui.shotLabel);
  drawOverlays(ctx, game, t, ui);
}

// 3D mode table bed: the table screen rect (x360 y46 w560 h636) on the
// 2D canvas sits behind the WebGL canvas. Fill it with the same dark
// playfield gradient the 3D texture uses (#0d2f57 -> #081a33) so the
// corners outside the projected trapezoid read as dark blue matching
// the table instead of black patches.
function fillTableBed(ctx) {
  const g = ctx.createLinearGradient(0, 46, 0, 682);
  g.addColorStop(0, '#0d2f57');
  g.addColorStop(1, '#081a33');
  ctx.fillStyle = g;
  ctx.fillRect(360, 46, 560, 636);
}

// Side-gap decoration (item 1): one vertical lantern string per gap,
// centred in the band between the panel edge and the table frame
// (left gap x 227-360, centre 293; right gap x 920-1053, centre 986),
// plus a faint xiangyun scroll near the top and bottom of each gap.
// Deliberately faint (alpha 0.2-0.55, small dots): the gaps must stop
// reading as empty dead space, not become a second playfield. Static in
// frozen mode (fixed phases), gently pulsing live.
function drawGapDecor(ctx, t, frozen) {
  for (const cx of [293, 986]) {
    // The string itself.
    ctx.strokeStyle = 'rgba(255, 179, 71, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, 70);
    ctx.lineTo(cx, 680);
    ctx.stroke();
    // Lantern dots hanging on the string, alternating gold/teal.
    for (let i = 0; i < 11; i++) {
      const y = 92 + i * 55;
      const gold = i % 2 === 0;
      const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2 + i * 0.9 + cx);
      ctx.save();
      ctx.shadowColor = gold ? '#ffb347' : '#2ec4b6';
      ctx.shadowBlur = 6 + 4 * pulse;
      ctx.globalAlpha = 0.45 + 0.2 * pulse;
      ctx.beginPath();
      ctx.arc(cx, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = gold ? '#ffb347' : '#2ec4b6';
      ctx.fill();
      ctx.restore();
      // Tiny hanger line from the string to the lantern.
      ctx.strokeStyle = 'rgba(255, 179, 71, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, y - 5.5);
      ctx.lineTo(cx, y - 9);
      ctx.stroke();
    }
    // Faint cloud scrolls, top and bottom of the gap. The bottom one
    // sits at y 666: the ticker band starts at y 684, so nothing may
    // hang below ~672.
    cloudScroll(ctx, cx, 56, 1.1, 'rgba(159, 224, 226, 0.20)');
    cloudScroll(ctx, cx, 666, 1.1, 'rgba(255, 207, 125, 0.20)');
  }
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
  // Festival warmth (item 3): the whole top bar glows warm gold while
  // the Festival runs, so the mode reads in the HUD as well as on the
  // table — the bar is part of the frame a thumbnail viewer sees first.
  if (game.rules.festival) {
    ctx.fillStyle = 'rgba(255, 170, 60, 0.14)';
    ctx.fillRect(0, 0, W, TOP_H);
  }
  ctx.fillStyle = C.line;
  ctx.fillRect(0, TOP_H - 2, W, 2);
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillStyle = C.gold;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('LANTERN HARBOUR', 16, 31);
  const titleW = ctx.measureText('LANTERN HARBOUR').width;
  text(ctx, 'PINBALL', 16 + titleW + 10, 31, '700 14px system-ui, sans-serif', C.dim);
  // Score, centred — large (28 px) so it reads at thumbnail size.
  text(ctx, 'SCORE', 640, 17, '700 11px system-ui, sans-serif', C.dim, 'center');
  text(ctx, fmt(game.rules.score), 640, 44, '800 28px system-ui, sans-serif', C.text, 'center');
  // TIDE multiplier, big.
  const mult = game.rules.mult;
  ctx.fillStyle = mult >= 3 ? C.red : C.amber;
  rr(ctx, 1000, 6, 130, 32, 8);
  ctx.fill();
  text(ctx, `TIDE x${mult}`, 1065, 30, '800 22px system-ui, sans-serif', '#1a1206', 'center');
  // Harbour rank, with a progress bar to the next rank — the visible
  // progression, so a screenshot viewer sees the journey at once.
  const rank = game.rules.rank;
  const prog = rankProgress(game.rules.score);
  ctx.fillStyle = C.panel2;
  rr(ctx, 770, 6, 200, 32, 8);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, `RANK: ${RANKS[rank].name}`, 870, 21, '800 13px system-ui, sans-serif', C.gold, 'center');
  ctx.fillStyle = '#1c2c47';
  rr(ctx, 778, 26, 184, 5, 2);
  ctx.fill();
  if (prog > 0) {
    ctx.fillStyle = C.teal;
    rr(ctx, 778, 26, Math.max(6, 184 * prog), 5, 2);
    ctx.fill();
  }
  text(ctx, rank >= RANKS.length - 1 ? 'TOP RANK' : `NEXT: ${RANKS[rank + 1].name}`, 870, 45, '700 10px system-ui, sans-serif', C.dim, 'center');
  // Dragon Pearl countdown: a gold pill between the title and the score
  // (x 365-530 — clear of the title, which ends ~295, and the centred
  // score, which starts ~585). Only while the mode runs; the seconds
  // count down live, so the player always sees the window closing.
  if (game.rules.dragon.active) {
    const secs = Math.max(0, Math.ceil(game.rules.dragon.until - game.rules.time));
    ctx.fillStyle = C.gold;
    rr(ctx, 365, 6, 165, 32, 8);
    ctx.fill();
    text(ctx, `DRAGON PEARL ${secs}s`, 447, 28, '800 14px system-ui, sans-serif', '#1a1206', 'center');
  }
  // Master Tide countdown: an orange pill at the top right (x 980-1150,
  // clear of the rank bar ending ~962 and the balls starting ~1160).
  // Only while the mode runs; the seconds count down live. The mode's
  // display name is MASTER_TIDE_NAME in rules.js (Tien 12:52, Option A).
  if (game.rules.masterTide.active) {
    const secs = Math.max(0, Math.ceil(game.rules.masterTide.until - game.rules.time));
    ctx.fillStyle = '#ff6b1a';
    rr(ctx, 980, 6, 170, 32, 8);
    ctx.fill();
    text(ctx, `MASTER TIDE ${secs}s`, 1065, 28, '800 14px system-ui, sans-serif', '#1a1206', 'center');
  }
  // Balls left as small lantern dots.
  for (let i = 0; i < 3; i++) {
    const x = 1160 + i * 28;
    ctx.beginPath();
    ctx.arc(x, 22, 9, 0, Math.PI * 2);
    ctx.fillStyle = i < game.rules.ballsLeft ? C.gold : '#2a3a55';
    ctx.fill();
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  text(ctx, 'BALLS', 1188, 44, '700 10px system-ui, sans-serif', C.dim, 'center');
}

function card(ctx, x, y, w, h, title, lines, fontPx, lh) {
  // Body text is 15 px (item 1): the guide cards must read at thumbnail
  // size, not just at full size. Line height 22 px to match.
  const fp = fontPx || 15;
  const lineH = lh || 22;
  ctx.fillStyle = C.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, title, x + 12, y + 22, '800 13px system-ui, sans-serif', C.gold);
  ctx.font = `400 ${fp}px system-ui, sans-serif`;
  ctx.fillStyle = C.text;
  let yy = y + 42;
  for (const ln of lines) {
    ctx.fillText(ln, x + 12, yy);
    yy += lineH;
  }
}

// Card height for n lines: title block (42) + lines + 12 bottom padding.
function cardH(n, lh) {
  return 54 + (n - 1) * (lh || 19);
}

function drawLeftPanel(ctx, game, t, frozen) {
  // Narrow compact panel (215 px): short guide lines only, stacked with
  // a running y cursor. Body text is 15 px (item 1), so the cards are
  // taller than before: 142 + 98 + 120 + 134 + gaps = 524, the stack
  // ends at y 592 and the skyline below it is 92 px tall (its lighthouse
  // and water are sized for that height — see drawSkyline).
  const x = LEFT_X;
  const w = PANEL_W;
  let y = 68;
  card(ctx, x, y, w, cardH(5, 22), 'TIDE CHAIN', [
    'Targets, ramps, flipper',
    'shots build the chain',
    'x1 → x2 → x3 → x5.',
    'Bumpers/slingshots: NO.',
    'Fades after 6 s, no hit.',
  ]);
  y += cardH(5, 22) + 10;
  card(ctx, x, y, w, cardH(3, 22), 'LANTERNS', [
    'Light 4 to open DOCK.',
    'Lock 3 balls: FESTIVAL.',
    'All 7 lit: +100,000.',
  ]);
  y += cardH(3, 22) + 10;
  card(ctx, x, y, w, cardH(4, 22), 'RAMPS + CULVERT', [
    'PIER (teal) — 25,000.',
    'LIGHTHOUSE (red) 25,000.',
    '2 in a row: KICKBACK.',
    'CULVERT: in, out. 15,000.',
  ]);
  y += cardH(4, 22) + 10;
  card(ctx, x, y, w, cardH(5, 20), 'CONTROLS', [
    'Z / Shift: left flipper',
    '/ . Shift: right flipper',
    'Click = flippers',
    'SPACE: plunger · N: nudge',
    'P pause · M mute',
  ], 15, 20);
  y += cardH(5, 20) + 10;
  drawSkyline(ctx, x, y, w, 684 - y, t, frozen, game.rules.festival);
}

function drawSkyline(ctx, x, y, w, h, t, frozen, festival) {
  // Narrow-panel skyline (215 px wide): the same harbour scene as the
  // wide version, laid out with positions as fractions of w so nothing
  // overflows the panel. Sky ~52 px, water below, lighthouse left,
  // moon right, one boat.
  ctx.fillStyle = C.panel;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  // Night sky, split like the twin dragons: cool ice on the left (Pier),
  // warm ember on the right (Lighthouse). During the Festival the whole
  // sky warms up golden, like lantern light over the harbour.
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
  const skyH = 52;
  ctx.fillStyle = sky;
  ctx.fillRect(x + 2, y + 2, w - 4, skyH);
  // Stars.
  ctx.fillStyle = '#cfe0ff';
  const stars = [[0.12, 12], [0.32, 8], [0.5, 16], [0.68, 10], [0.9, 18], [0.22, 30], [0.58, 32], [0.78, 38]];
  for (const [fx, sy] of stars) {
    ctx.fillRect(x + fx * w, y + sy, 2, 2);
  }
  // Xiangyun (auspicious cloud) scrolls in the sky — cool ice-teal on the
  // Pier side, warm gold on the Lighthouse side.
  cloudScroll(ctx, x + 0.3 * w, y + 24, 1.4, 'rgba(159, 224, 226, 0.55)');
  cloudScroll(ctx, x + 0.62 * w, y + 16, 1.4, 'rgba(255, 207, 125, 0.55)');
  // Moon. During the Festival it burns warmer, with a golden halo.
  const mx = x + 0.85 * w;
  const my = y + 22;
  if (festival) {
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 34);
    mg.addColorStop(0, 'rgba(255, 210, 110, 0.5)');
    mg.addColorStop(1, 'rgba(255, 210, 110, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4e9c8';
  ctx.beginPath();
  ctx.arc(mx, my, 11, 0, Math.PI * 2);
  ctx.fill();
  // Lighthouse with a slow beam (fixed when frozen). The tower is 40 px
  // tall and the water band 40 px: the skyline is 92 px tall now (the
  // 15 px card text pushed the cards taller), so a 44 px tower would
  // poke out of the panel top.
  const lx = x + 0.2 * w;
  const baseY = y + h - 40;
  ctx.fillStyle = '#dfe8f2';
  ctx.beginPath();
  ctx.moveTo(lx - 9, baseY);
  ctx.lineTo(lx - 5, baseY - 40);
  ctx.lineTo(lx + 5, baseY - 40);
  ctx.lineTo(lx + 9, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C.red;
  ctx.fillRect(lx - 6, baseY - 29, 12, 6);
  ctx.fillRect(lx - 7, baseY - 14, 14, 6);
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(lx, baseY - 44, 5, 0, Math.PI * 2);
  ctx.fill();
  const beamA = frozen ? -0.5 : -0.5 + Math.sin(t * 0.7) * 0.35;
  ctx.save();
  ctx.translate(lx, baseY - 44);
  ctx.rotate(beamA);
  const grad = ctx.createLinearGradient(0, 0, 110, 0);
  grad.addColorStop(0, 'rgba(255, 210, 110, 0.55)');
  grad.addColorStop(1, 'rgba(255, 210, 110, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(110, -9);
  ctx.lineTo(110, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Buildings, varied heights, with lit windows in two tones: cool
  // ice-blue windows on the Pier side, warm amber on the Lighthouse side.
  ctx.fillStyle = '#16294d';
  const builds = [[0.38, 0.13, 30], [0.54, 0.11, 22], [0.68, 0.14, 36], [0.85, 0.11, 26]];
  for (const [fx, fw, fh] of builds) {
    ctx.fillRect(x + fx * w, baseY - fh, fw * w, fh);
  }
  for (let i = 0; i < 10; i++) {
    const wx = x + (0.4 + ((i * 37) % 52) / 100) * w;
    const wy = baseY - 6 - ((i * 23) % 30);
    // Left half of the skyline = ice windows, right half = fire windows.
    ctx.fillStyle = wx < x + w / 2 ? '#9fe0e2' : C.gold;
    ctx.fillRect(wx, wy, 3, 4);
  }
  // Water with lantern reflections and wave crests: overlapping arcs
  // that read as both waves and dragon scales — pale blue on the ice
  // side, warm orange on the fire side.
  ctx.fillStyle = '#0d2a4a';
  ctx.fillRect(x + 2, baseY + 2, w - 4, h - (baseY - y) - 4);
  ctx.fillStyle = 'rgba(255, 179, 71, 0.7)';
  for (let i = 0; i < 3; i++) {
    const rx = x + 0.28 * w + i * 0.3 * w;
    ctx.fillRect(rx, baseY + 8 + (i % 2) * 6, 20, 3);
  }
  ctx.lineWidth = 1.5;
  const wy = baseY + 22;
  for (let i = 0; i < 5; i++) {
    const wx = x + 16 + i * 40;
    const iceSide = wx < x + w / 2;
    ctx.strokeStyle = iceSide ? 'rgba(159, 224, 226, 0.5)' : 'rgba(255, 157, 46, 0.5)';
    ctx.beginPath();
    ctx.arc(wx, wy, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  // Distant boat: a small hull, a mast and a lantern.
  const bx = x + 0.68 * w;
  const by = baseY + 30;
  ctx.fillStyle = '#0a1428';
  ctx.beginPath();
  ctx.moveTo(bx - 16, by);
  ctx.lineTo(bx + 16, by);
  ctx.lineTo(bx + 10, by + 6);
  ctx.lineTo(bx - 10, by + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3a5a80';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx, by - 13);
  ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(bx, by - 15, 2.5, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'LANTERN HARBOUR', x + 12, y + h - 8, '700 10px system-ui, sans-serif', C.dim);
}

// Wrap one dot-matrix line to the panel width (Courier, fixed char width).
function wrapDotLine(ctx, s, maxW, fontPx) {
  ctx.font = `700 ${fontPx}px "Courier New", monospace`;
  const words = s.split(' ');
  const lines = [];
  let cur = '';
  for (const wd of words) {
    const trial = cur ? cur + ' ' + wd : wd;
    if (ctx.measureText(trial).width <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = wd;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawRightPanel(ctx, game) {
  // Narrow compact panel (215 px). The high-score table is GONE from here
  // (Phase D step 1): it shows only on the end-of-game screen, where the
  // centre overlay owns it. What stays: dot-matrix objective, lantern
  // dots, the three objective rows, kickback chip, plunger bar (serving),
  // twin-dragons emblem.
  const x = RIGHT_X;
  const w = PANEL_W;
  // Dot-matrix objective display. The 215 px panel fits ~25 chars per line
  // at 13 px Courier, so a long objective wraps to two lines (up to 4
  // lines in the box) instead of shrinking to an unreadable size.
  ctx.fillStyle = '#04120a';
  rr(ctx, x, 68, w, 108, 8);
  ctx.fill();
  ctx.strokeStyle = '#1d5c33';
  ctx.stroke();
  const obj = objectiveText(game);
  const inner = w - 20;
  const flat = [];
  obj.forEach((ln, gi) => {
    for (const s of wrapDotLine(ctx, ln, inner, 13)) flat.push({ s, gi });
  });
  const shown = flat.slice(0, 4);
  const lh = 17;
  let yy = 68 + (108 - shown.length * lh) / 2 + 13;
  ctx.save();
  ctx.shadowColor = '#ffb347';
  ctx.shadowBlur = 8;
  for (let i = 0; i < shown.length; i++) {
    text(ctx, shown[i].s, x + 10, yy + i * lh, '700 13px "Courier New", monospace', shown[i].gi === 0 ? '#ffb347' : '#ffcf7d');
  }
  ctx.restore();
  // Lantern dots L-A-N-T-E-R-N.
  text(ctx, 'LANTERNS', x + 2, 198, '800 14px system-ui, sans-serif', C.gold);
  const letters = 'LANTERN';
  for (let i = 0; i < 7; i++) {
    const cx = x + 16 + i * 28;
    const lit = game.rules.lanterns[i];
    ctx.beginPath();
    ctx.arc(cx, 214, 12, 0, Math.PI * 2);
    if (lit) {
      ctx.save();
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 12;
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
    text(ctx, letters[i], cx, 218, '800 12px system-ui, sans-serif', lit ? '#1a1206' : C.dim, 'center');
  }
  // OBJECTIVES — the three parallel tracks (TIDE chain, ball lock / dock,
  // ramp rally), each with its own indicator, so the player must choose
  // where to shoot. This is the "spinning plates" block. Each row is two
  // lines in the narrow panel: label + pips, then the status text below.
  // Status text is 13 px (item 1): the dense HUD rows stay legible at
  // thumbnail size without clipping the 215 px panel.
  const r = game.rules;
  text(ctx, 'OBJECTIVES', x + 2, 244, '800 14px system-ui, sans-serif', C.gold);
  // TIDE chain meter.
  const chain = r.chain;
  const chainFrac = Math.min(1, chain / 10);
  ctx.fillStyle = '#1c2c47';
  rr(ctx, x, 252, w, 14, 7);
  ctx.fill();
  ctx.fillStyle = chain >= 10 ? C.red : chain >= 6 ? C.amber : C.teal;
  if (chainFrac > 0) {
    rr(ctx, x, 252, Math.max(16, w * chainFrac), 14, 7);
    ctx.fill();
  }
  const chainText = chain >= 10
    ? `TIDE x5 — CHAIN ${chain} HITS`
    : `TIDE x${r.mult} — ${chain} HITS — NEXT x${nextMult(chain)}`;
  text(ctx, chainText, x + 4, 280, '700 13px system-ui, sans-serif', C.text);
  // One objective row: label + pips on the first line, status text below.
  function objRow(label, labelY, pipsY, statusY, pips, status, statusColor) {
    text(ctx, label, x + 2, labelY, '800 14px system-ui, sans-serif', C.gold);
    pips.forEach((p, i) => {
      const cx = x + 16 + i * 36;
      ctx.beginPath();
      ctx.arc(cx, pipsY, 9, 0, Math.PI * 2);
      if (p.filled) {
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        ctx.fillStyle = '#1c2c47';
        ctx.fill();
        ctx.strokeStyle = p.ring || C.line;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });
    text(ctx, status, x + 4, statusY, '700 13px system-ui, sans-serif', statusColor);
  }
  // DOCK row: 3 lock slots + status.
  const toDock = 4 - r.lanterns.filter(Boolean).length;
  const dockStatus = r.festival
    ? 'FESTIVAL RUNNING'
    : !r.dockOpen
      ? `${toDock} MORE TO OPEN`
      : `${r.lockedBalls}/3 LOCKED — SHOOT DOCK`;
  objRow('DOCK', 300, 314, 332,
    [0, 1, 2].map((i) => ({
      filled: i < r.lockedBalls,
      color: C.teal,
      ring: r.dockOpen ? C.teal : C.line,
    })),
    dockStatus, r.dockOpen || r.festival ? C.teal : C.dim);
  // RALLY row: 3 ramp pips + status.
  const rallyStatus = r.rallyActive
    ? `RALLY! ${Math.max(1, Math.ceil(r.rallyUntil - r.time))}s — RAMPS x2`
    : r.rampCombo > 0
      ? `${r.rampCombo}/3 RAMPS — ${3 - r.rampCombo} MORE`
      : '3 RAMPS = RALLY';
  objRow('RALLY', 352, 366, 384,
    [0, 1, 2].map((i) => ({
      filled: r.rallyActive || i < r.rampCombo,
      color: r.rallyActive ? C.red : C.amber,
    })),
    rallyStatus, r.rallyActive ? C.red : C.dim);
  // DRAGON PEARL row: two pips (Pier teal / Lighthouse red) + status.
  // The mode is summoned by completing a Rally; while it runs the row
  // shows the countdown and the ramp still needed.
  const dragonStatus = !r.dragon.active
    ? 'RALLY SUMMONS THE PEARL'
    : `PEARL ${Math.max(0, Math.ceil(r.dragon.until - r.time))}s — SHOOT ${!r.dragon.pierHit && !r.dragon.lightHit ? 'BOTH RAMPS' : r.dragon.pierHit ? 'LIGHTHOUSE' : 'PIER'}`;
  objRow('DRAGON', 404, 418, 436,
    [
      { filled: r.dragon.pierHit, color: C.teal, ring: r.dragon.active ? C.teal : C.line },
      { filled: r.dragon.lightHit, color: C.red, ring: r.dragon.active ? C.red : C.line },
    ],
    dragonStatus, r.dragon.active ? C.gold : C.dim);
  // Kickback status — hidden once the game is over: the centre overlay
  // owns the final table then, and the kickback is irrelevant.
  if (game.state !== 'gameOver') {
    const kb = r.kickbackArmed;
    ctx.fillStyle = kb ? C.teal : '#2a3a55';
    rr(ctx, x, 448, w, 28, 8);
    ctx.fill();
    text(ctx, kb ? 'KICKBACK READY — ARMED' : 'KICKBACK SPENT — 2 RAMPS', x + 10, 467, '700 13px system-ui, sans-serif', kb ? '#06231f' : C.dim);
  }
  // Plunger power bar (only while serving).
  if (game.state === 'serving') {
    text(ctx, 'PLUNGER POWER', x + 2, 492, '800 14px system-ui, sans-serif', C.gold);
    ctx.fillStyle = '#1c2c47';
    rr(ctx, x, 498, w, 18, 8);
    ctx.fill();
    // Perfect zone 70-88%.
    ctx.fillStyle = 'rgba(46, 196, 182, 0.55)';
    ctx.fillRect(x + w * 0.7, 498, w * 0.18, 18);
    ctx.fillStyle = C.amber;
    const pw = Math.max(6, w * game.plungerPower);
    rr(ctx, x, 498, pw, 18, 8);
    ctx.fill();
    text(ctx, 'HOLD SPACE — RELEASE IN GREEN', x + 4, 528, '700 13px system-ui, sans-serif', C.text);
  }
  // Twin-dragons emblem, in the space below the kickback chip (when the
  // panel is not full): the two dragons as a yin-yang — ice teal on the
  // left, fire red-orange on the right, each head at the other's tail.
  // Decoration only; it never moves or resizes any panel content.
  // Centre y=528 (was 556) so the Port Missions list below it could move
  // up 28 px, clear of the ticker (2026-12-11). The emblem is hidden
  // while serving, when the plunger bar occupies y 498-528 instead.
  if (game.state !== 'gameOver' && game.state !== 'serving') {
    const ex = x + w / 2;
    const ey = 528;
    ctx.fillStyle = C.panel2;
    ctx.beginPath();
    ctx.arc(ex, ey, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.teal;
    ctx.beginPath();
    ctx.arc(ex, ey, 16, Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = C.red;
    ctx.beginPath();
    ctx.arc(ex, ey, 16, Math.PI * 1.5, Math.PI / 2);
    ctx.stroke();
    // Heads: teal head at the top of the red arc, red head at the bottom
    // of the teal arc.
    ctx.fillStyle = C.teal;
    ctx.beginPath();
    ctx.arc(ex, ey - 16, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.arc(ex, ey + 16, 5.5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'SONG LONG · TWIN DRAGONS', ex, 570, '700 10px system-ui, sans-serif', C.gold, 'center');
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
// Festival runs. Eight wedges, alternating strong/faint, rotating
// slowly in live play (fixed when frozen, so captures are deterministic).
// Clipped to the table rectangle so the beams never paint over the top
// bar, the side panels or the ticker. Rendering only.
// Toned down (round 3 polish, 2026-12-10): 12 -> 8 rays, radius
// 420 -> 300 (confined toward the dock), alpha 0.13/0.06 -> 0.08/0.03 —
// the old rays washed the lower table pale where the ball travels. The
// Festival still reads as the warm golden frame (core glow + warm wash
// + glowing dragons/bumpers/balls are kept).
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
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = a0 + (i % 2 === 0 ? 0.10 : 0.05);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 300, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 200, 90, 0.08)' : 'rgba(255, 200, 90, 0.03)';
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

// Festival string lights (item 3): small coloured bulbs spaced along the
// table's gold frame — gold, teal and red-orange in turn, every second
// one burning bright — so the Festival frame reads as lit up at a glance,
// including at 400 px. The bulbs follow the real table boundary (the same
// polyline as tableBoundaryPath), spaced ~24 px apart, so they hug the
// frame and never cover the ball, the flippers, the ramps or the targets.
// Frozen captures use a fixed bright/dim alternation (deterministic);
// live play blinks them on a slow sine. Rendering only.
function drawFestivalLights(ctx, t, frozen) {
  const pts = [{ x: 20, y: 600 }, { x: 20, y: 140 }];
  for (let i = 0; i <= 14; i++) {
    const th = Math.PI + (i / 14) * Math.PI;
    pts.push({ x: 230 + 210 * Math.cos(th), y: 140 + 115 * Math.sin(th) });
  }
  pts.push({ x: 440, y: 600 }, { x: 90, y: 600 }, { x: 90, y: 570 },
    { x: 70, y: 558 }, { x: 45, y: 530 }, { x: 20, y: 480 }, { x: 20, y: 600 });
  const cols = ['#ffd97a', '#2ec4b6', '#ff5a3c'];
  let seg = 0;
  let walked = 0;
  let next = 12;
  let i = 0;
  while (seg < pts.length - 1) {
    const a = pts[seg];
    const b = pts[seg + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    while (walked + segLen >= next) {
      const f = (next - walked) / segLen;
      const x = a.x + (b.x - a.x) * f;
      const y = a.y + (b.y - a.y) * f;
      const bright = frozen ? i % 2 === 0 : Math.sin(t * 5 + i * 1.3) > 0;
      ctx.save();
      if (bright) {
        ctx.shadowColor = cols[i % 3];
        ctx.shadowBlur = 10;
      }
      ctx.globalAlpha = bright ? 1 : 0.55;
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = cols[i % 3];
      ctx.fill();
      ctx.restore();
      i++;
      next += 24;
    }
    walked += segLen;
    seg++;
  }
}

// Festival light particles (item 3): ~26 small gold sparkles drifting up
// over the playfield while the Festival runs, so the mode has movement
// and light even where the ball isn't. Positions are a fixed hash of the
// index (deterministic in frozen captures); live play drifts them slowly
// upward with wraparound. Rendering only.
function drawFestivalParticles(ctx, t, frozen) {
  for (let i = 0; i < 26; i++) {
    const x = 30 + ((i * 97) % 400);
    let y = 40 + ((i * 61) % 520);
    if (!frozen) y = 40 + ((y - 40 - t * 10 - i * 17) % 520 + 520) % 520;
    const r = 1.8 + (i % 3) * 0.7;
    const a = 0.4 + 0.2 * ((i * 7) % 4);
    ctx.save();
    ctx.shadowColor = '#ffd97a';
    ctx.shadowBlur = 6;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.fill();
    ctx.restore();
  }
}

// The real table boundary, in table coordinates: outer walls, arch,
// bottom edge, and the left wall's inward curve. The playfield fill and
// the gold frame both use this one path, so the frame hugs the table
// exactly — including the arched top, where a rectangular frame would
// float above the arch. (The corner triangle below-left of the left-wall
// curve is outside the table and stays page background.)
function tableBoundaryPath(ctx) {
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
  // left wall: (20,480) -> (45,530) -> (70,558) -> (90,570)).
  ctx.lineTo(90, 600);
  ctx.lineTo(90, 570);
  ctx.lineTo(70, 558);
  ctx.lineTo(45, 530);
  ctx.lineTo(20, 480);
  ctx.closePath();
}

// Bold gold frame + thick dark border around the table (Phase D step 1).
// Drawn last in drawTable so it stays crisp over the wall rails: the
// outer walls read as a gold rim with a dark halo, the inner rails keep
// their light colour. CLEAN outline + frame only — NOT the floral /
// xiangyun border Tien had removed (drawBorder stays deleted).
function drawTableFrame(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  tableBoundaryPath(ctx);
  ctx.strokeStyle = '#05080f';
  ctx.lineWidth = 9;
  ctx.stroke();
  tableBoundaryPath(ctx);
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.restore();
}

export function drawTable(ctx, game, t, ui) {
  const table = game.table;
  // 3D texture mode (render3d.js): the table is drawn once into an
  // offscreen canvas and re-rendered only when the table state changes.
  // The random shake is disabled there — the 3D bumper/ball/flipper
  // objects are positioned from sim coordinates, so a shaken texture
  // would misalign the 2D art from the 3D objects.
  const shakeX = game.shake > 0 && !ui.frozen && !ui.texture3D ? (Math.random() - 0.5) * game.shake : 0;
  const shakeY = game.shake > 0 && !ui.frozen && !ui.texture3D ? (Math.random() - 0.5) * game.shake : 0;
  ctx.save();
  ctx.translate(TABLE_OX + shakeX, TABLE_OY + shakeY);
  ctx.scale(TABLE_SX, TABLE_SY);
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
  // In 3D texture mode the background gradient is much darker: under the
  // 3D lights the build-M blues read pale and wash out the lanterns and
  // dragon glow. The darker bed lets the lit elements pop at least as
  // strongly as in the 2D build. The 2D game is untouched — this branch
  // only runs when ui.texture3D is set.
  const g = ctx.createLinearGradient(0, 0, 0, 600);
  g.addColorStop(0, ui.texture3D ? '#0d2f57' : C.playA);
  g.addColorStop(1, ui.texture3D ? '#081a33' : C.playB);
  ctx.fillStyle = g;
  tableBoundaryPath(ctx);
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
  // the playfield boundary. Strengthened (item 3, 2026-12-10): 0.14/0.06
  // -> 0.18/0.08 — the Festival must read as a different table at a
  // glance, including at 400 px, and the old wash was too quiet next to
  // the regular game's blue. Still fades before the lower table's ball
  // lane, so the ball keeps its contrast.
  if (game.rules.festival) {
    const warm = ctx.createRadialGradient(230, 340, 40, 230, 340, 320);
    warm.addColorStop(0, 'rgba(255, 170, 70, 0.18)');
    warm.addColorStop(0.6, 'rgba(255, 140, 50, 0.08)');
    warm.addColorStop(1, 'rgba(255, 140, 50, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 460, 600);
  }

  drawRamps(ctx, table, t, ui.frozen, game.rules.festival, game.rules.dragon);
  drawDock(ctx, table, game, t, ui.frozen);
  drawDragonPearl(ctx, game, t, ui.frozen);
  drawWalls(ctx, table);
  // Culverts AFTER the walls: the left orbit guide ends at (95,420) and
  // its round end-cap used to paint over the "C" of the left CULVERT
  // label (the label sits at (110,425), right where the cap ends).
  drawCulverts(ctx, table, game, t, ui.frozen);
  drawBumpers(ctx, table, game);
  drawTargets(ctx, table, t);
  drawRollovers(ctx, table, game);
  // Festival light rays radiate from the dock over the table (rendering
  // only); the balls are drawn after them, so they stay crisp on top.
  if (game.rules.festival) drawFestivalRays(ctx, game, t, ui.frozen);
  drawSlings(ctx, table);
  // The spinner paints AFTER the slingshots: its bar sits at the top of
  // the left inlane, and the sling triangle is opaque — drawing the bar
  // before the slings buried it under the sling fill.
  drawSpinner(ctx, table, game);
  drawPlunger(ctx, game);
  if (ui.texture3D) {
    // 3D texture mode: flippers and balls are real 3D objects that follow
    // the sim every frame — the 2D ones would ghost at stale positions
    // between texture re-renders. Particles are skipped too (they are
    // time-animated; the 3D bumper flash carries the celebration).
  } else {
    drawFlippers(ctx, table);
    drawBalls(ctx, game);
    drawParticles(ctx, game);
  }
  // Festival light particles drift over the table (item 3) — drawn after
  // the balls so the gold sparkles read on top of the playfield, before
  // the frame so the frame stays crisp.
  if (game.rules.festival) drawFestivalParticles(ctx, t, ui.frozen);
  // Gold frame + dark border around the table, drawn last so it stays
  // crisp over the wall rails.
  drawTableFrame(ctx);
  // Festival string lights run along the gold frame (item 3) — drawn
  // after the frame so the bulbs sit ON it, not under it.
  if (game.rules.festival) drawFestivalLights(ctx, t, ui.frozen);
  // Drain label.
  text(ctx, 'DRAIN', 230, 592, '800 10px system-ui, sans-serif', 'rgba(255,90,60,0.55)', 'center');
  ctx.restore();
}

function drawRamps(ctx, table, t, frozen, festival, dragon) {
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
    // dragons light up the table. The same halo burns while the Dragon
    // Pearl runs (both dragons glow in either mode). Rendering only.
    const dragonGlow = dragon && dragon.active;
    if (festival || dragonGlow) {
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
    // Dragon body: a wide band along the guided path, with a thick dark
    // outline under it (36 under 30) so the ramp reads as a bordered
    // band, not a flat stripe — Phase D step 1.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 36;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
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
    // Dragon head at the mouth, tapering tail at the exit.
    drawDragonHead(ctx, ramp, pal);
    drawDragonTail(ctx, ramp, pal, festival, dragonGlow);
    // Mouth ring (pulses when frozen? no — steady when frozen). During
    // the Festival it flares brighter and wider, like a lit lantern.
    // During the Dragon Pearl the ramp still needed flares the same way,
    // so the player sees at a glance which mouth to shoot; a ramp
    // already hit in the mode goes back to its normal pulse. The ring
    // radius follows ramp.mouth.r, so the Lighthouse r 28 mouth draws
    // 4 px larger than the Pier r 24 one, and the label below sits 4 px
    // lower (my = mouth.y + mouth.r + 14) — both scale automatically.
    const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
    const needThis = dragonGlow && !(ramp.name === 'Pier Ramp' ? dragon.pierHit : dragon.lightHit);
    const flare = festival || needThis;
    ctx.beginPath();
    ctx.arc(ramp.mouth.x, ramp.mouth.y, ramp.mouth.r + (flare ? 4 : 0), 0, Math.PI * 2);
    ctx.strokeStyle = ramp.color;
    ctx.globalAlpha = flare ? 0.95 : 0.45 + 0.3 * pulse;
    ctx.lineWidth = flare ? 5 : 3;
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

// Dragon tail at a ramp exit. REMOVED THE COIL (item 5, 2026-12-10):
// the 1.25-turn spiral coil (Phase D step 2, then enlarged to R 14 with
// a pale belly-coloured rope, a dark halo disc and a bigger fin) never
// read as a coil — at full size it was a pale knotted blob with a
// diamond in the middle (the spiral groove was only faintly visible on
// the teal tail), and at 400 px it was a ~10 px round knob at the ramp
// end. A feature that reads as a blob at both sizes is worse than no
// feature, so the coil is gone and the tail is back to the simple
// tapering tail it was before Phase D step 2: two shrinking circles
// along the exit direction, ending in a small accent fin. Kept short so
// the two tails — which point toward each other across the table centre
// — stay distinct. Rendering only — the exit point, exit direction and
// guided path are untouched.
function drawDragonTail(ctx, ramp, pal, festival, dragonGlow) {
  const e = ramp.exit;
  const d = e.dir; // unit: the direction the ball leaves (down toward the table)
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = festival || dragonGlow ? 16 : 8;
  // Two shrinking circles along the exit direction: the tail tapers away
  // from the body's end.
  for (const [dist, r] of [[8, 8], [16, 5]]) {
    ctx.beginPath();
    ctx.arc(e.x + d.x * dist, e.y + d.y * dist, r, 0, Math.PI * 2);
    ctx.fillStyle = pal.body;
    ctx.fill();
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  // Small accent fin at the tail tip, pointing along the exit direction.
  const fx = e.x + d.x * 24;
  const fy = e.y + d.y * 24;
  const nx = -d.y;
  const ny = d.x;
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.moveTo(fx + d.x * 8, fy + d.y * 8);
  ctx.lineTo(fx + nx * 5, fy + ny * 5);
  ctx.lineTo(fx - d.x * 5, fy - d.y * 5);
  ctx.lineTo(fx - nx * 5, fy - ny * 5);
  ctx.closePath();
  ctx.fill();
}

// The DRAGON PEARL mode banner: a single-line gold pill in the open
// lower-middle band of the table (x 156-304, y 380-410), drawn while the
// mode runs — a real in-game visual, not a screenshot-only label. SHRUNK
// (item 2, 2026-12-10): the old banner was two lines, 64 px tall
// (y 376-440), and its right end sat ON the right culvert mouth
// (300,430) r 16 — the mouth's top edge is y 414 — and it filled the
// centre fall lane. The new pill is 30 px tall and its bottom (y 410)
// clears the right culvert mouth by 4 px; the left culvert (110,395)
// is clear in x (its right edge is x 126, the pill starts at x 156);
// the CULVERT labels (y ~425/460) sit below it; the dock basin ends at
// y 360 and the PIER/LIGHTHOUSE mouth labels end at y 373, so the pill
// clears everything above it too. The ball is drawn AFTER this banner,
// so a ball falling through the centre lane renders on top of the pill,
// never behind it. The top-of-table alternative was rejected: the frozen
// shot label (screen y 66-100) covers the arch-top interior, so a banner
// up there would be hidden behind the label in the screenshots. The
// "DRAGON PEARL 14s" top-bar pill and the dot-matrix stay as they are.
function drawDragonBanner(ctx, t, frozen) {
  const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
  ctx.save();
  ctx.shadowColor = '#ffb347';
  ctx.shadowBlur = 12 + 6 * pulse;
  const bg = ctx.createLinearGradient(156, 380, 156, 410);
  bg.addColorStop(0, '#ffd97a');
  bg.addColorStop(1, '#ff9d2e');
  ctx.fillStyle = bg;
  rr(ctx, 156, 380, 148, 30, 10);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#7a4a00';
  ctx.lineWidth = 2;
  rr(ctx, 156, 380, 148, 30, 10);
  ctx.stroke();
  text(ctx, 'DRAGON PEARL', 230, 402, '800 18px system-ui, sans-serif', '#1a1206', 'center');
}

// The Dragon Pearl: the glowing pearl between the two ramp mouths while
// the mode runs, at (230, 288) — in the open band between the middle
// bumper (230,255, bottom edge 277) and the dock label pill (top edge
// 298), so it touches neither; the dock basin's top edge is 320. Bigger
// and brighter (fix round 2026-12-10): r 17 (was 13, then 8.5), a
// stronger pulsing gold glow, and a pulsing elliptical ARC over the top
// connecting the two ramp mouths (118,330) and (342,330) through the
// pearl — the arc is the top half of the ellipse centred at (230,330),
// rx 112, ry 42, so it starts and ends exactly at the mouths and never
// dips into the dock. At r 17 the pearl's white ring just kisses the
// middle bumper's bottom edge and the dock pill's top edge; the ring is
// what keeps the three apart at a glance. A single-line DRAGON PEARL
// pill (drawDragonBanner, same gate) sits in the open lower-middle
// band below the dock, so the mode reads at thumbnail size — 30 px tall,
// clear of both culvert mouths (item 2).
// Rendering only.
function drawDragonPearl(ctx, game, t, frozen) {
  const d = game.rules.dragon;
  if (!d.active) return;
  drawDragonBanner(ctx, t, frozen);
  const px = 230;
  const py = 288;
  const pulse = frozen ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
  // Pulsing arc connecting the two ramp mouths through the pearl.
  // Thick and bright (fix round 2026-12-10): it must read as the link
  // between the mouths and the pearl, not a faint hairline.
  ctx.save();
  ctx.strokeStyle = `rgba(255, 217, 122, ${0.7 + 0.3 * pulse})`;
  ctx.lineWidth = 6;
  ctx.shadowColor = '#ffd97a';
  ctx.shadowBlur = 16 + 10 * pulse;
  ctx.beginPath();
  ctx.ellipse(230, 330, 112, 42, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // Glow.
  ctx.save();
  const glow = ctx.createRadialGradient(px, py, 2, px, py, 46 + 14 * pulse);
  glow.addColorStop(0, `rgba(255, 225, 150, ${0.85 + 0.15 * pulse})`);
  glow.addColorStop(1, 'rgba(255, 217, 122, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, 46 + 14 * pulse, 0, Math.PI * 2);
  ctx.fill();
  // Pearl body: bright orb, r 17. A crisp white ring sets it apart
  // from the gold bumpers (fix round 2026-12-10): the pearl sits just
  // below the middle bumper, so without the ring the two gold orbs
  // merge into one blob at 300 px.
  ctx.shadowColor = '#ffd97a';
  ctx.shadowBlur = 24 + 12 * pulse;
  const pg = ctx.createRadialGradient(px - 5, py - 5, 1, px, py, 17);
  pg.addColorStop(0, '#ffffff');
  pg.addColorStop(0.55, '#ffe9a8');
  pg.addColorStop(1, '#ffb347');
  ctx.beginPath();
  ctx.arc(px, py, 17, 0, Math.PI * 2);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(px, py, 17, 0, Math.PI * 2);
  ctx.stroke();
  // Sparkle cross, larger to match the bigger pearl.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 25, py);
  ctx.lineTo(px - 11, py);
  ctx.moveTo(px + 11, py);
  ctx.lineTo(px + 25, py);
  ctx.moveTo(px, py - 25);
  ctx.lineTo(px, py - 11);
  ctx.moveTo(px, py + 11);
  ctx.lineTo(px, py + 25);
  ctx.stroke();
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
  ctx.lineWidth = 4;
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
    // Locked balls are the same polished steel as the ball in play —
    // drawn as true circles, counter-scaled like the ball in play (the
    // table transform stretches x more than y).
    const R = 6 * BALL_DRAW_SCALE;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1 / TABLE_SX, 1 / TABLE_SY);
    steelBallBody(ctx, 0, 0, R);
    ctx.restore();
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1 / TABLE_SX, 1 / TABLE_SY);
    steelBallShine(ctx, 0, 0, R);
    ctx.restore();
  }
  // Lock flash: an expanding ring + fading core glow for 0.6 s after a
  // ball locks (sim.js lockBall stamps table._dockFlash, same pattern as
  // the culvert flash). Teal while the dock is open, gold during the
  // Festival. Frozen captures draw it mid-flight (f = 0.6).
  const fl = table._dockFlash;
  if (fl && (frozen || game.time - fl.at < 0.6)) {
    const f = frozen ? 0.6 : Math.min(1, (game.time - fl.at) / 0.6);
    const flashCol = r.festival ? '255, 217, 122' : '46, 196, 182';
    const core = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, d.r + 14);
    core.addColorStop(0, `rgba(${flashCol},${0.4 * (1 - f)})`);
    core.addColorStop(1, `rgba(${flashCol},0)`);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r + 4 + f * 22, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${flashCol},${0.9 * (1 - f)})`;
    ctx.lineWidth = 4;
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
    ctx.lineWidth = 4;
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
  // Thick dark border under every rail (Phase D step 1): a dark
  // under-stroke (8) with the light rail (4) on top, so each wall reads
  // as a light rail with a dark outline.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0a1428';
  ctx.lineWidth = 8;
  ctx.beginPath();
  for (const w of table.walls) {
    if (w.tag) continue; // slingshots drawn separately
    ctx.moveTo(w.ax, w.ay);
    ctx.lineTo(w.bx, w.by);
  }
  ctx.stroke();
  ctx.strokeStyle = C.rail;
  ctx.lineWidth = 4;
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
  // A cold cap is not dead: a slow shimmer (each cap on its own phase)
  // breathes on the specular highlight, so the cluster reads alive
  // between hits without competing with the hit flash.
  for (let bi = 0; bi < table.bumpers.length; bi++) {
    const b = table.bumpers[bi];
    const shimmer = 0.5 + 0.5 * Math.sin(game.time * 2 + bi * 2.1);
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
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x - 7, b.y - 9, 5, 0, Math.PI * 2);
    ctx.fillStyle = hot || fest
      ? 'rgba(255,255,255,0.85)'
      : `rgba(255,255,255,${0.45 + 0.4 * shimmer})`;
    ctx.fill();
  }
}

function drawTargets(ctx, table, t) {
  for (let ti = 0; ti < table.targets.length; ti++) {
    const tg = table.targets[ti];
    // Item 4: the end targets touch the dragon bodies. The Pier path
    // passes ~12 px from L's centre and the Lighthouse path ~12 px from
    // the final N's centre, while the body band is 30 px wide — the disc
    // and the body genuinely overlap in space, so no small thinning can
    // separate them (the sim positions stay exactly where they are).
    // What moves is the DISPLAY: the two end discs are drawn 5 px away
    // from the body (L right, final N left), with a thicker dark
    // separation ring (r+6 instead of r+2.5) so the disc reads as distinct
    // from the dragon body behind it, and the letter stays centred in the
    // drawn disc, clear of the body edge. The 5 px offset is well inside
    // the ball's visual overlap (ball r 12 + disc r 13), so a hit on the
    // sim target still reads as a hit on the drawn disc.
    const endShift = ti === 0 ? 5 : ti === table.targets.length - 1 ? -5 : 0;
    const dx = tg.x + endShift;
    const ring = endShift !== 0 ? 6 : 2.5;
    // Thick dark outline under the target (Phase D step 1).
    ctx.beginPath();
    ctx.arc(dx, tg.y, tg.r + ring, 0, Math.PI * 2);
    ctx.fillStyle = '#0a1428';
    ctx.fill();
    ctx.save();
    if (tg.lit) {
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(dx, tg.y, tg.r, 0, Math.PI * 2);
    ctx.fillStyle = tg.lit ? C.gold : '#3a2c12';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(dx, tg.y, tg.r, 0, Math.PI * 2);
    ctx.strokeStyle = tg.lit ? '#7a4a00' : '#8a6d2f';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, tg.letter, dx, tg.y + 5, '800 12px system-ui, sans-serif', tg.lit ? '#1a1206' : '#c9a86a', 'center');
  }
}

function drawRollovers(ctx, table, game) {
  // Three lane sensors above the target row: a small ring + dot each.
  // Unlit: dim slate; lit: gold with a glow. The lit state is read from
  // game.rules.rollovers — the single source of truth — so a lit
  // rollover shows in live play, not just in staged shots.
  for (let i = 0; i < table.rollovers.length; i++) {
    const ro = table.rollovers[i];
    const lit = game.rules.rollovers[i];
    ctx.save();
    if (lit) {
      ctx.shadowColor = C.gold;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.arc(ro.x, ro.y, ro.r, 0, Math.PI * 2);
    ctx.fillStyle = lit ? C.gold : '#1c2c47';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(ro.x, ro.y, ro.r, 0, Math.PI * 2);
    ctx.strokeStyle = lit ? '#7a4a00' : C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ro.x, ro.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#1a1206' : '#3a5a7a';
    ctx.fill();
  }
}

// The SPINNER (phase C step 4): a rotating bar in the left inlane.
// The bar spins from the last pass (table.spinner.angle/spin, updated by
// the sim); idle it rests horizontal. Gold/amber so it reads against the
// dark inlane, with a bright hub dot at the pivot. Bigger and labelled
// (fix round 2026-12-10): the bar is 30 px long (was 26) so it reads at
// 300 px, and a SPINNER label sits to its right — clear of the bar at
// every angle (the bar's tip reaches x 115; the label starts at x 128)
// and clear of the CULVERT label above (y 425) and the slingshot below
// (top corner y 463).
function drawSpinner(ctx, table, game) {
  const sp = table.spinner;
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(sp.angle);
  if (Math.abs(sp.spin) > 0.5) {
    ctx.shadowColor = C.amber;
    ctx.shadowBlur = 12;
  }
  ctx.fillStyle = '#ffb347';
  rr(ctx, -15, -4, 30, 8, 4);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd97a';
  ctx.fill();
  ctx.strokeStyle = '#7a4a00';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // The label is hidden on the game-over screen (Tien, 2026-12-11):
  // in table coords it sits at (128, 449), which lands just left of
  // the PLAY AGAIN button — the panel/button covered 'INNER' and left
  // a gold 'SP' fragment peeking out. The bar and hub stay (they read
  // as table furniture behind the panel); only the text goes. The 3D
  // texture signature includes game.state, so entering game-over
  // re-renders the texture without the label.
  if (game.state !== 'gameOver') {
    text(ctx, 'SPINNER', sp.x + 28, sp.y + 4, '800 10px system-ui, sans-serif', C.amber, 'left');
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
    // Thick dark outline under the sling (Phase D step 1): the dark
    // stroke's outer half stays visible around the filled triangle.
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 7;
    ctx.stroke();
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
    // Thick dark outline under the flipper (Phase D step 1): the dark
    // under-stroke (15) with the gold flipper (11) on top.
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = '#0a1428';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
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

// Level-up particles: small gold light dots bursting from one point
// (rank-up at the dock, pearl catch at the pearl) and fading over ~1 s.
// Purely time-based rendering — each particle's position is computed from
// its age, so nothing mutates per frame and frozen captures are
// deterministic. Spawned from main.js pumpRuleSounds; never touches the
// HUD, the physics or the scoring.
function drawParticles(ctx, game) {
  const ps = game.particles;
  if (!ps || !ps.length) return;
  for (const p of ps) {
    const age = game.time - p.born;
    if (age < 0 || age > p.life) continue;
    const f = age / p.life;
    const x = p.x + p.vx * age;
    const y = p.y + p.vy * age + 26 * age * age; // slight gravity droop
    ctx.beginPath();
    ctx.arc(x, y, 3.2 * (1 - f * 0.5), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 217, 122, ${(1 - f) * 0.95})`;
    ctx.fill();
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
    // Rendered radius (round 3 polish, 2026-12-10): the ball is drawn
    // 2 px larger than its physics radius (r 10 -> 12 on screen) with a
    // stronger glow, so it reads at 300 px contact-sheet size — the ball
    // was the smallest element in every frame. The collision radius never
    // changes: flipper gap, culvert mouths, ramp entries and target gaps
    // are untouched (a physics r of 12 would wedge between the targets,
    // whose gap is 22 px). A 2 px visual overshoot at contact is
    // imperceptible; the glow + trail do most of the work.
    const rr = ball.r + 2;
    if (game.rules.chain >= 2 && ball.trail.length > 1) {
      for (let i = 0; i < ball.trail.length; i++) {
        const p = ball.trail[i];
        const a = (i / ball.trail.length) * 0.7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr * (0.5 + 0.7 * (i / ball.trail.length)), 0, Math.PI * 2);
        ctx.fillStyle = game.rules.mult >= 3
          ? `rgba(255, 90, 60, ${a})`
          : `rgba(255, 179, 71, ${a})`;
        ctx.fill();
      }
    }
    // Shadow on the table (stays put while the ball rides a ramp, raised).
    const z = ball.z || 0;
    ctx.beginPath();
    ctx.ellipse(ball.x + 5, ball.y + 7, rr * 0.9, rr * 0.55, 0, 0, Math.PI * 2);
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
      const halo = ctx.createRadialGradient(bx, by, rr * 0.5, bx, by, rr + 20);
      halo.addColorStop(0, 'rgba(255, 200, 100, 0.45)');
      halo.addColorStop(0.6, 'rgba(255, 170, 60, 0.18)');
      halo.addColorStop(1, 'rgba(255, 170, 60, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bx, by, rr + 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, rr + 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 217, 122, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    // The ball itself is drawn as a TRUE CIRCLE: the table transform
    // stretches x by TABLE_SX and y by TABLE_SY, so a plain arc would
    // render as an ellipse. Counter-scale around the ball centre, then
    // draw the steel ball at a screen radius of rr * BALL_DRAW_SCALE
    // (the geometric mean of the two scales). The trail, shadow and
    // Festival halo stay in table coordinates — they are motion blur
    // and glow, and a mild stretch there is invisible.
    const R = rr * BALL_DRAW_SCALE;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1 / TABLE_SX, 1 / TABLE_SY);
    ctx.shadowColor = game.rules.mult >= 3 ? 'rgba(255, 90, 60, 0.9)' : 'rgba(255, 200, 110, 0.9)';
    ctx.shadowBlur = game.rules.festival ? 28 : (game.rules.mult >= 5 ? 24 : 16);
    steelBallBody(ctx, 0, 0, R);
    ctx.restore();
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1 / TABLE_SX, 1 / TABLE_SY);
    steelBallShine(ctx, 0, 0, R);
    ctx.restore();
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
      'TIP: LIGHT ALL 3 ROLLOVERS FOR +50,000',
      'TIP: HOLD A FLIPPER TO CATCH THE BALL LIVE',
    ];
  }
  const msg = items.join('   •   ') + '   •   ';
  ctx.font = '700 14px system-ui, sans-serif';
  const w = ctx.measureText(msg).width;
  const off = frozen ? 0 : (t * 70) % (w || 1);
  ctx.fillStyle = C.gold;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // The ticker tiles from x=8, not x=0: the 4 px red bar at the left edge
  // used to cover the first characters of the first item in frozen shots.
  for (let x = 8 - off; x < W; x += w) {
    ctx.fillText(msg, x, H - 12);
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

// Title-screen guide cards (phase C step 3): three very short cards in
// the free band below the controls — shoot the ramps, lock balls at the
// dock, keep the TIDE chain alive. Each card is 300x124 at y 520-644;
// nothing here overlaps the START button (y 360-414), the controls
// (end ~496) or the BUILD stamp (y 690).
function drawGuideCards(ctx) {
  const cards = [
    { x: 160, title: '1 · SHOOT THE RAMPS', lines: ['Pier (teal) and Lighthouse (red).', 'Two in a row re-light kickback.'] },
    { x: 490, title: '2 · LOCK BALLS AT THE DOCK', lines: ['Light 4 lanterns to open it.', 'Lock 3 balls for the Festival.'] },
    { x: 820, title: '3 · KEEP THE CHAIN ALIVE', lines: ['Targets, ramps and flipper shots', 'build TIDE x1 → x5. Bumpers don\u2019t.'] },
  ];
  for (const c of cards) {
    ctx.fillStyle = C.panel;
    rr(ctx, c.x, 520, 300, 124, 10);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    text(ctx, c.title, c.x + 16, 550, '800 15px system-ui, sans-serif', C.gold);
    text(ctx, c.lines[0], c.x + 16, 582, '400 13px system-ui, sans-serif', C.text);
    text(ctx, c.lines[1], c.x + 16, 604, '400 13px system-ui, sans-serif', C.text);
  }
}

function drawOverlays(ctx, game, t, ui) {
  if (game.state === 'title') {
    ctx.fillStyle = 'rgba(4,8,18,0.72)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'LANTERN HARBOUR', 640, 205, '800 64px system-ui, sans-serif', C.gold, 'center');
    text(ctx, 'P I N B A L L', 640, 247, '700 24px system-ui, sans-serif', C.text, 'center');
    // Tagline, prominent under the title.
    text(ctx, 'Chain the Tide', 640, 292, 'italic 800 30px system-ui, sans-serif', C.gold, 'center');
    text(ctx, 'Light all 7 lanterns. Build the TIDE chain. Chase the score.', 640, 328, '400 18px system-ui, sans-serif', C.dim, 'center');
    // Start button (rect x 520-760, y 360-414 — the click target in
    // main.js; nothing new may sit inside it).
    ctx.fillStyle = C.gold;
    rr(ctx, 520, 360, 240, 54, 12);
    ctx.fill();
    text(ctx, 'START GAME', 640, 396, '800 22px system-ui, sans-serif', '#1a1206', 'center');
    text(ctx, 'Z / Shift — left flipper      / . / Shift — right flipper', 640, 444, '400 16px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'Left / right click or touch a table half — flippers      SPACE — plunger', 640, 468, '400 16px system-ui, sans-serif', C.text, 'center');
    text(ctx, 'N / arrows — nudge      P — pause      or click START', 640, 492, '400 14px system-ui, sans-serif', C.dim, 'center');
    // Three guide cards in the free band below the controls (y 520-644):
    // clear of the START button (ends 414), the controls (end ~496) and
    // the BUILD stamp (y 690).
    drawGuideCards(ctx);
    // Mute hint: the music-status indicator only appears after music
    // starts, so the title must show the M hint before that.
    text(ctx, 'M — MUTE MUSIC', 640, 668, '700 13px system-ui, sans-serif', C.dim, 'center');
    // Build stamp: the version a player is actually running. If the mouse
    // flippers still do not work, this stamp tells us whether the tab is
    // running the current build or a stale cached one. The letter comes
    // from ui.build in main.js (bumped with the cache-bust version); the
    // suffix names this build's theme.
    text(ctx, `BUILD ${String(ui.build || '').toUpperCase()} — PHASE D`, 640, 690, '700 13px system-ui, sans-serif', C.dim, 'center');
  } else if (game.state === 'gameOver' && !ui.use3D) {
    // Canvas game-over panel — skipped while 3D is active: the 3D
    // canvas (z-index 1) covers the 2D canvas in the table area, so
    // this panel would be hidden. The DOM game-over panel (main.js,
    // z-index 10) shows the same final table instead (task A).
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
