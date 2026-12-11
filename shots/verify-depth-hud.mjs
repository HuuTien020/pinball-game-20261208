// verify-depth-hud.mjs — verify the Master Tide pill and the DOM
// game-over panel (Task A) in the live game, via Playwright.
// 1. Start a game, force Master Tide active, screenshot the top bar.
// 2. Force game over (3D still active), check the DOM panel shows and
//    PLAY AGAIN restarts the game.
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
const PORT = 8909;
const MIME = { '.html': 'text/html', '.js': 'text/javascript' };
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
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch({ executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined });
let failures = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failures++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  // ?nofallback=1: headless SwiftShader is ~3 fps, which would trigger
  // the auto-fallback to 2D and hide the 3D-only DOM panel. The flag
  // keeps 3D active so the panel can be verified here; on Tien's real
  // GPU machine (60 fps) no fallback triggers.
  await page.goto(`http://localhost:${PORT}/index.html?nofallback=1`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.keyboard.press('Space'); // start -> serving
  await page.waitForTimeout(500);
  // Force Master Tide active (sim state, the way the real game sets it).
  await page.evaluate(() => {
    const g = window.__game;
    g.state = 'playing';
    g.rules.masterTide.active = true;
    g.rules.masterTide.until = g.rules.time + 30;
    g.rules.missions.count = 6;
    g.rules.missions.masterTideGranted = true;
  });
  await page.waitForTimeout(400);
  // The top-bar pill is canvas; screenshot the top bar and the missions box.
  await page.screenshot({ path: '/tmp/mastertide-topbar.png', clip: { x: 950, y: 0, width: 330, height: 50 } });
  const mt = await page.evaluate(() => {
    const el = document.getElementById('missions');
    return { display: el.style.display, text: el.textContent };
  });
  check('Master Tide missions line shows countdown', mt.text.includes('MASTER TIDE'));
  check('missions visible in play', mt.display === 'block');
  // Force game over (3D still active — the state was playing).
  await page.evaluate(() => {
    const g = window.__game;
    g.state = 'gameOver';
    g.finalScore = 812000;
    g.rules.rank = 3;
    g.highRank = 0;
    g.highs = [
      { name: 'YOU', score: 812000 }, { name: 'LANTERN', score: 250000 },
      { name: 'HARBOUR', score: 180000 }, { name: 'PIER', score: 120000 },
      { name: 'TIDE', score: 80000 },
    ];
  });
  await page.waitForTimeout(500);
  const go = await page.evaluate(() => {
    const el = document.getElementById('gameover-panel');
    const cs = getComputedStyle(el);
    return { display: el.style.display, visible: cs.display !== 'none', text: el.textContent.slice(0, 120) };
  });
  check('DOM game-over panel visible in 3D', go.visible && go.display === 'block');
  check('panel shows GAME OVER + score', go.text.includes('GAME OVER') && go.text.includes('812,000'));
  await page.screenshot({ path: '/tmp/gameover-3d.png' });
  // PLAY AGAIN button restarts the game.
  await page.click('#gameover-again');
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({ state: window.__game.state }));
  check('PLAY AGAIN restarts (state serving/playing)', after.state === 'serving' || after.state === 'playing');
  const goHidden = await page.evaluate(() => document.getElementById('gameover-panel').style.display);
  check('panel hides after restart', goHidden === 'none');
  console.log(`consoleErrors=${errs.length}`);
  for (const e of errs) console.log(`  ERR ${e}`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(failures ? `verify-depth-hud: ${failures} FAILURES` : 'verify-depth-hud: ALL PASS');
process.exit(failures ? 1 : 0);
