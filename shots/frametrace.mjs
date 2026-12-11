// Diagnostic: record per-rAF {now, gameTime} for 5 s to see exactly how
// game.time advances relative to wall time, frame by frame.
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
const PORT = 8907;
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
  await page.goto(`http://localhost:${PORT}/index.html${process.env.TRACEQUERY || ''}`, { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.keyboard.down('Space');
  await page.waitForTimeout(700);
  await page.keyboard.up('Space');
  await page.waitForTimeout(200);
  const trace = await page.evaluate(() => new Promise((res) => {
    const rows = [];
    const t0 = performance.now();
    const g0 = window.__game.time;
    function tick() {
      rows.push({ wall: +((performance.now() - t0) / 1000).toFixed(3), game: +(window.__game.time - g0).toFixed(3), fb: !!window.__fps3d.fallback });
      if (performance.now() - t0 < 5000) requestAnimationFrame(tick);
      else res(rows);
    }
    requestAnimationFrame(tick);
  }));
  console.log('wall    game    dWall  dGame  fallback');
  let prev = trace[0];
  console.log(`${prev.wall.toFixed(3)}  ${prev.game.toFixed(3)}  ------ ------  ${prev.fb}`);
  for (const r of trace.slice(1)) {
    console.log(`${r.wall.toFixed(3)}  ${r.game.toFixed(3)}  ${(r.wall - prev.wall).toFixed(3)}  ${(r.game - prev.game).toFixed(3)}  ${r.fb}`);
    prev = r;
  }
  await ctx.close();
} finally { await browser.close(); server.close(); }
