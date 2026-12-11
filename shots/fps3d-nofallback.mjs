// Steady-state 3D fps (no fallback) — measures the 3D render rate after warmup.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
const CHROMIUM_PATH = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const gameDir = path.join(root, 'game');
const PORT = 8905;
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
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  await page.goto(`http://localhost:${PORT}/index.html?nofallback=1${process.env.TEXQUERY || ''}`, { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.keyboard.down('Space');
  await page.waitForTimeout(700);
  await page.keyboard.up('Space');
  await page.waitForTimeout(500);
  const perSec = await page.evaluate(() => new Promise((res) => {
    const buckets = [];
    let frames = 0;
    let last = performance.now();
    function tick() {
      frames++;
      const now = performance.now();
      if (now - last >= 1000) {
        buckets.push(+(frames / ((now - last) / 1000)).toFixed(1));
        frames = 0; last = now;
        if (buckets.length >= 6) { res(buckets); return; }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  const state = await page.evaluate(() => ({
    state: window.__game.state,
    visible3d: document.getElementById('game3d') ? document.getElementById('game3d').style.display !== 'none' : false,
    tex3d: window.__tex3d || null,
  }));
  console.log(`3D steady-state FPS per 1s (nofallback, SwiftShader): ${perSec.join(', ')}`);
  console.log(`state=${state.state} visible3d=${state.visible3d} consoleErrors=${errs.length}`);
  console.log(`__tex3d: ${JSON.stringify(state.tex3d)}`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
