import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CHROMIUM_PATH = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const gameDir = '/home/hatch/workspace/makefun/pinball-game-20261208/game';
const PORT = 8911;
const MIME = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    let p = decodeURIComponent(url.pathname);
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (p === '/') p = '/index.html';
    const file = path.join(gameDir, p);
    if (!file.startsWith(gameDir) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch({ executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${PORT}/index.html?nofallback=1`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const g = window.__game;
    g.state = 'playing';
    g.rules.score += 25000;
    g.rules.mult = 5;
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: '/tmp/popup-early.png' });
  const t = await page.evaluate(() => document.getElementById('popups').textContent);
  console.log('popups text:', JSON.stringify(t));
  await ctx.close();
} finally { await browser.close(); server.close(); }
