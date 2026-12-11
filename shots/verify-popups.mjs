// verify-popups.mjs — floating score popups + combo callouts (Item 3).
// Start a game, force a scoring event (target hit via the sim), and check
// a "+N" popup appears at the ball and fades; force a TIDE rise and check
// the "TIDE xN!" callout appears.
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
const PORT = 8910;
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
  await page.goto(`http://localhost:${PORT}/index.html?nofallback=1`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  // Force a scoring event: raise the score the way the sim would (the
  // popup is driven by the score delta, not the event text).
  await page.evaluate(() => {
    const g = window.__game;
    g.state = 'playing';
    g.rules.score += 15000;
  });
  await page.waitForTimeout(250);
  let pop = await page.evaluate(() => {
    const layer = document.getElementById('popups');
    return { count: layer ? layer.children.length : -1, text: layer ? layer.textContent : '' };
  });
  check('score popup appears (+15,000)', pop.count >= 1 && pop.text.includes('+15,000'));
  await page.screenshot({ path: '/tmp/popup-score.png' });
  // Combo callout: raise the TIDE multiplier the way the sim would.
  // (Re-assert playing: the unlaunched ball may have drained meanwhile.)
  await page.evaluate(() => {
    const g = window.__game;
    g.state = 'playing';
    g.rules.mult = 3;
  });
  await page.waitForTimeout(250);
  pop = await page.evaluate(() => document.getElementById('popups').textContent);
  check('combo callout appears (TIDE x3!)', pop.includes('TIDE ×3!'));
  await page.screenshot({ path: '/tmp/popup-combo.png' });
  // Popups fade and are removed after ~1 s.
  await page.waitForTimeout(1200);
  pop = await page.evaluate(() => document.getElementById('popups').children.length);
  check('popups removed after fade', pop === 0);
  console.log(`consoleErrors=${errs.length}`);
  for (const e of errs) console.log(`  ERR ${e}`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(failures ? `verify-popups: ${failures} FAILURES` : 'verify-popups: ALL PASS');
process.exit(failures ? 1 : 0);
