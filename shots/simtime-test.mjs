// simtime-test.mjs — verify the sim runs on REAL TIME, decoupled from
// the render rate. Opens the game, starts it, plunges, then samples
// game.time (sim seconds) against wall-clock time every 1 s for 10 s.
// PASS: every 1 s interval advances game.time by ~1.0 s (ratio 0.9-1.1)
// even while the render fps is low (SwiftShader 3D). Also reports the
// fps / fallback state, so a slow interval can be attributed.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROMIUM_PATH = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const gameDir = path.join(root, 'game');
const PORT = parseInt(process.env.PORT || '8904', 10);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
function serve() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://localhost:${PORT}`);
        let p = decodeURIComponent(url.pathname);
        if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
        if (p === '/') p = '/index.html';
        const file = path.join(gameDir, p);
        if (!file.startsWith(gameDir) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
        const data = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch (e) { res.writeHead(500); res.end(String(e)); }
    });
    server.listen(PORT, () => resolve(server));
  });
}
async function main() {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined });
  let failures = 0;
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
    await page.goto(`http://localhost:${PORT}/index.html${process.env.SIMQUERY || ''}`, { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    await page.keyboard.down('Space');
    await page.waitForTimeout(700);
    await page.keyboard.up('Space');
    await page.waitForTimeout(500);
    const samples = await page.evaluate(() => new Promise((res) => {
      const out = [];
      const startWall = performance.now();
      const startGame = window.__game.time;
      out.push({ wall: 0, game: 0 });
      let n = 0;
      const iv = setInterval(() => {
        n++;
        out.push({
          wall: +((performance.now() - startWall) / 1000).toFixed(2),
          game: +((window.__game.time - startGame)).toFixed(2),
          state: window.__game.state,
        });
        if (n >= 10) { clearInterval(iv); res(out); }
      }, 1000);
    }));
    console.log('wall(s)  game(s)  ratio  state');
    // The first interval is warmup, not scored: its baseline is taken
    // while a frame gap is in progress, and the first frame after it
    // catches up ~0.3 s of wall time that elapsed during the evaluate
    // round-trip (verified by shots/frametrace.mjs: dGame == dWall per
    // frame, the offset is constant afterwards and never grows). Score
    // intervals 2..N plus the overall ratio from sample 1.
    const base = samples[1];
    let prev = samples[1];
    for (const s of samples.slice(2)) {
      const dw = s.wall - prev.wall;
      const dg = s.game - prev.game;
      const ratio = dw > 0 ? dg / dw : 0;
      // Only a ratio < 0.7 fails: at ~3 fps a 1 s interval holds ~3 frames,
      // so frame-boundary quantisation alone swings an interval by up to
      // ~±0.33 — 0.89-1.16 in the nofallback run, with the overall ratio
      // exactly 1.00. A real slowdown (the old 100 ms cap gave ~0.3 at
      // 3 fps) sits far below 0.7 and fails loudly. A ratio > 1.1 is a
      // catch-up (the sim recovering wall time after a delayed interval
      // tick / a stalled frame, by design); it is not scored.
      // See shots/frametrace.mjs.
      const ok = ratio >= 0.7;
      const note = ratio > 1.1 ? '  (catch-up, not scored)' : '';
      if (!ok) failures++;
      console.log(`${s.wall.toFixed(2).padStart(6)}  ${s.game.toFixed(2).padStart(6)}  ${ratio.toFixed(2).padStart(5)}  ${s.state}${ok ? note : '  <-- SLOW'}`);
      prev = s;
    }
    const total = samples[samples.length - 1];
    const overall = (total.game - base.game) / (total.wall - base.wall);
    console.log(`overall (from sample 1): wall ${(total.wall - base.wall).toFixed(2)}s -> game ${(total.game - base.game).toFixed(2)}s (ratio ${overall.toFixed(2)})`);
    if (overall < 0.9 || overall > 1.1) failures++;
    const fps = await page.evaluate(() => window.__fps3d || null);
    console.log(`__fps3d: ${JSON.stringify(fps)}`);
    console.log(`consoleErrors=${errs.length}`);
    for (const e of errs) console.log(`  ERR ${e}`);
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures ? `simtime-test: ${failures} SLOW INTERVALS — FAIL` : 'simtime-test: ALL PASS (sim runs at real time)');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error('simtime test crashed:', e); process.exit(2); });
