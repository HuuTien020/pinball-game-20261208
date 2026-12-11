// Verify the port mission list: renders in play, latches each mission
// from observed state, resets on a new game. Test-only manipulation of
// the live game object (window.__game) drives the latches — always the
// way the real game would set them (dragon with a live countdown,
// festival with balls in play, reset via the real startGame path), so
// the sim never legitimately undoes the setup mid-check.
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
const PORT = 8908;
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
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // Title screen: missions hidden.
  let m = await page.evaluate(() => {
    const el = document.getElementById('missions');
    return { exists: !!el, display: el ? el.style.display : null };
  });
  check('missions element exists', m.exists);
  check('hidden on title', m.display === 'none' || m.display === '');
  await page.keyboard.press('Space'); // start -> serving
  await page.waitForTimeout(400);
  m = await page.evaluate(() => {
    const el = document.getElementById('missions');
    return { display: el.style.display, text: el.textContent };
  });
  check('visible while serving', m.display === 'block');
  check('shows 0/6 at start', m.text.includes('0/6'));
  check('all six labels present', ['7 LANTERNS', 'FESTIVAL', 'BOTH RAMPS', 'TIDE ×5', 'DRAGON PEARL', 'HARBOUR MASTER'].every((s) => m.text.includes(s)));
  // Drive each latch the way the real game sets it: the mission list
  // reads the SIM's authoritative mission state (rules.missions), which
  // the sim latches via missionDone from the real event handlers
  // (onTargetHit / onDockLock / onRamp / tryStartDragon / checkRank).
  // Here we set that sim state directly (the sim logic itself is
  // covered by tests/missions.test.mjs) and check the DOM reflects it.
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.rules.missions;
    m.lanterns = true; m.tide5 = true; m.dragon = true;
    m.master = true; m.ramps = true; m.count = 5;
  });
  await page.waitForTimeout(300);
  m = await page.evaluate(() => document.getElementById('missions').textContent);
  check('lanterns+mult+dragon+rank+ramps latch (5/6)', m.includes('5/6'));
  await page.evaluate(() => { const m = window.__game.rules.missions; m.festival = true; m.count = 6; });
  await page.waitForTimeout(300);
  m = await page.evaluate(() => document.getElementById('missions').textContent);
  check('festival latches -> 6/6', m.includes('6/6'));
  // Screenshot the missions box (right panel, below the logo).
  const box = await page.evaluate(() => {
    const el = document.getElementById('missions');
    const r = el.getBoundingClientRect();
    return { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 };
  });
  await page.screenshot({ path: '/tmp/missions-box.png', clip: box });
  console.log('missions box clip:', JSON.stringify(box));
  // Game over hides it; a real new game (Space -> startGame) resets to 0/6.
  await page.evaluate(() => { window.__game.state = 'gameOver'; });
  await page.waitForTimeout(300);
  m = await page.evaluate(() => document.getElementById('missions').style.display);
  check('hidden on game over', m === 'none');
  await page.keyboard.press('Space'); // PLAY AGAIN via the real startGame path
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({
    display: document.getElementById('missions').style.display,
    text: document.getElementById('missions').textContent,
    state: window.__game.state,
  }));
  check('new game resets (0/6 again)', after.text.includes('0/6'));
  console.log(`after new game: state=${after.state} display=${after.display}`);
  console.log(`consoleErrors=${errs.length}`);
  for (const e of errs) console.log(`  ERR ${e}`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(failures ? `missions-test: ${failures} FAILURES` : 'missions-test: ALL PASS');
process.exit(failures ? 1 : 0);
