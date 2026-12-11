// fps3d-test.mjs — FPS + auto-fallback check for the 3D layer in live play
// (software rendering via SwiftShader in headless Playwright).
// Opens the game, starts it, plunges, then samples rAF fps per 1 s
// window for 8 s and reports window.__fps3d (fallback decision) and
// window.__tex3d (texture re-render counts).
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
const PORT = parseInt(process.env.PORT || '8903', 10);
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
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
    await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await page.keyboard.press('Space'); // start -> serving
    await page.waitForTimeout(300);
    await page.keyboard.down('Space');
    await page.waitForTimeout(700);
    await page.keyboard.up('Space'); // plunge
    await page.waitForTimeout(500);
    // Per-second rAF fps for 8 s (starts the count inside the page).
    const perSec = await page.evaluate(() => new Promise((res) => {
      const buckets = [];
      let frames = 0;
      let last = performance.now();
      function tick() {
        frames++;
        const now = performance.now();
        if (now - last >= 1000) {
          buckets.push(+(frames / ((now - last) / 1000)).toFixed(1));
          frames = 0;
          last = now;
          if (buckets.length >= 8) { res(buckets); return; }
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }));
    const state = await page.evaluate(() => ({
      state: window.__game.state,
      has3d: !!document.getElementById('game3d'),
      visible3d: document.getElementById('game3d') ? document.getElementById('game3d').style.display !== 'none' : false,
      balls: (window.__game.balls || []).length,
      fps3d: window.__fps3d || null,
      tex3d: window.__tex3d || null,
    }));
    console.log(`FPS per 1s window (live play, SwiftShader): ${perSec.join(', ')}`);
    console.log(`state=${state.state} 3dCanvas=${state.has3d} visible3d=${state.visible3d} balls=${state.balls} consoleErrors=${errs.length}`);
    console.log(`__fps3d: ${JSON.stringify(state.fps3d)}`);
    console.log(`__tex3d: ${JSON.stringify(state.tex3d)}`);
    for (const e of errs) console.log(`  ERR ${e}`);
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error('fps test crashed:', e); process.exit(2); });
