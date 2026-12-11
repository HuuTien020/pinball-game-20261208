// capture3d-test.mjs — A-gate test capture. Serves game/ and captures the
// frozen ?shot= states to /tmp/3d-shots/ (never overwrites screenshots/).
// Usage: node shots/capture3d-test.mjs [--port 8902]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROMIUM_PATH = path.join(
  os.homedir(), '.cache', 'ms-playwright', 'chromium-1255',
  'chrome-linux64', 'chrome',
);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const gameDir = path.join(root, 'game');
const outDir = '/tmp/3d-shots';
const PORT = parseInt(process.env.PORT || '8902', 10);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };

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
  await mkdir(outDir, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined });
  const failures = [];
  try {
    for (const n of [1, 2, 3, 4]) {
      const sCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await sCtx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
      const p = await sCtx.newPage();
      const errs = [];
      p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
      await p.goto(`http://localhost:${PORT}/index.html?shot=${n}`, { waitUntil: 'load' });
      try {
        await p.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
      } catch { failures.push(`shot ${n}: __shotReady never fired`); }
      await p.waitForTimeout(400);
      const info = await p.evaluate(() => {
        const c = document.getElementById('game3d');
        const g = window.__game;
        return {
          has3dCanvas: !!c,
          canvasVisible: c ? c.style.display !== 'none' : false,
          state: g.state,
          balls: (g.balls || []).map((b) => ({ x: Math.round(b.x), y: Math.round(b.y) })),
          use3D: window.__use3D ?? null,
        };
      });
      const out = path.join(outDir, `shot${n}.jpg`);
      await p.screenshot({ path: out, type: 'jpeg', quality: 85 });
      const { size } = await import('node:fs').then((fs) => fs.promises.stat(out));
      console.log(`shot ${n}: ${size.toLocaleString()} bytes, consoleErrors=${errs.length}, 3dCanvas=${info.has3dCanvas} visible=${info.canvasVisible} state=${info.state} balls=${JSON.stringify(info.balls)}`);
      for (const e of errs) console.log(`    ERR ${e}`);
      if (errs.length) failures.push(`shot ${n}: ${errs.length} console errors`);
      await p.close();
      await sCtx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures.length ? `capture3d-test: ${failures.length} FAILURES\n${failures.map((f) => `  - ${f}`).join('\n')}` : 'capture3d-test: ALL PASS');
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error('capture crashed:', e); process.exit(2); });
