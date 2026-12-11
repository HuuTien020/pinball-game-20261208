// Micro-benchmark: time drawTable (the 3D texture re-render) at 2x
// (1120x1272) vs 1x, in the live page, using the real game state.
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
const PORT = 8906;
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
  await page.goto(`http://localhost:${PORT}/index.html?shot=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
  const res = await page.evaluate(async () => {
    const { drawTable } = await import('/src/render/renderer.js?v=20261209m');
    const game = window.__game;
    const ui = { time: 0, frozen: true, shotLabel: null, paused: false, build: '20261209m' };
    function bench(w, h, tex3d, n) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d');
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        x.save();
        x.clearRect(0, 0, w, h);
        x.scale(2, 2);
        x.translate(-360, -46);
        drawTable(x, game, 0, { ...ui, texture3D: tex3d });
        x.restore();
      }
      return (performance.now() - t0) / n;
    }
    const ms2x = bench(1120, 1272, true, 20);
    const ms2xPlain = bench(1120, 1272, false, 20);
    return { ms2x: +ms2x.toFixed(1), ms2xPlain: +ms2xPlain.toFixed(1) };
  });
  console.log(`drawTable 2x (1120x1272) texture3D: ${res.ms2x} ms/call; plain 2D: ${res.ms2xPlain} ms/call`);
  console.log(`At 60 fps, re-rendering every frame costs ~${(res.ms2x * 60 / 1000).toFixed(2)} s of CPU per second; at 4 Hz it costs ~${(res.ms2x * 4 / 1000).toFixed(2)} s/s.`);
  await ctx.close();
} finally { await browser.close(); server.close(); }
