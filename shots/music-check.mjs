// music-check.mjs — verify the MUSIC ON indicator sits above the ticker
// in live play: load the plain game, click to start music, read the
// #music-status bounding box, screenshot the bottom-right corner.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROMIUM_PATH = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const here = path.dirname(fileURLToPath(import.meta.url));
const gameDir = path.resolve(here, '..', 'game');
const PORT = 8902;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    let p = decodeURIComponent(url.pathname);
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (p === '/') p = '/index.html';
    const file = path.join(gameDir, p);
    if (!file.startsWith(gameDir) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`http://localhost:${PORT}/index.html`);
await page.waitForTimeout(800);
// Click the title START button area to start the game + music (first gesture).
await page.mouse.click(640, 387);
await page.waitForTimeout(1200);
const box = await page.evaluate(() => {
  const el = document.getElementById('music-status');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { text: el.textContent, display: getComputedStyle(el).display, x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, musicStarted: !!window.__music && window.__music.started };
});
console.log('music-status:', JSON.stringify(box));
console.log('missions list is y 606-670 (right), ticker y 684-720; status must clear both:', box ? box.y >= 46 && box.bottom <= 68 && box.x < 300 : 'n/a');
await page.screenshot({ path: '/home/hatch/workspace/makefun/3d-fix3/music-check.png', clip: { x: 0, y: 40, width: 400, height: 140 } });
await page.screenshot({ path: '/home/hatch/workspace/makefun/3d-fix3/music-check-full.png' });
console.log('console errors:', errs.length, errs);
await browser.close();
server.close();
