// capture.mjs — Playwright checks + screenshot capture for Lantern Harbour
// Pinball. Serves game/ over a static HTTP server, opens the game at
// 1280x720, collects console errors and failed/network requests, plays a
// few seconds interactively, then captures the 4 frozen ?shot= states.
// Usage: node shots/capture.mjs [--serve-port 8901]
// Screenshots land in screenshots/ as 1-cover.jpg .. 4-end.jpg (JPEG q85,
// each must be <= 256 KiB).

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The full Chromium build is already in the Playwright cache (the headless
// shell was not downloaded); launch it by explicit path so the capture does
// not depend on the headless-shell download.
const CHROMIUM_PATH = path.join(
  os.homedir(), '.cache', 'ms-playwright', 'chromium-1255',
  'chrome-linux64', 'chrome',
);

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const gameDir = path.join(root, 'game');
const shotsDir = path.join(root, 'screenshots');
const PORT = parseInt(process.env.PORT || '8901', 10);

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function serve() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://localhost:${PORT}`);
        let p = decodeURIComponent(url.pathname);
        if (p === '/favicon.ico') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (p === '/') p = '/index.html';
        const file = path.join(gameDir, p);
        if (!file.startsWith(gameDir) || !existsSync(file)) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        const data = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch (e) {
        res.writeHead(500);
        res.end(String(e));
      }
    });
    server.listen(PORT, () => resolve(server));
  });
}

const SHOTS = [
  { n: 1, name: '1-cover.jpg', label: 'mid-game TIDE x3' },
  { n: 2, name: '2-action.jpg', label: 'chain x5, 5 lanterns lit' },
  { n: 3, name: '3-skillshot.jpg', label: 'skill shot, power bar' },
  { n: 4, name: '4-end.jpg', label: 'game over + high scores' },
];

async function main() {
  const server = await serve();
  const browser = await chromium.launch({
    executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined,
  });
  const failures = [];
  try {
    // ---- interactive check: plain game, no ?shot= ----
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const consoleErrors = [];
    const failedRequests = [];
    const networkRequests = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
    page.on('request', (r) => {
      if (!r.url().startsWith(`http://localhost:${PORT}`)) networkRequests.push(r.url());
    });
    await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    // Start the game and play a few seconds: Space to start, Space to plunge.
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    await page.keyboard.down('Space');
    await page.waitForTimeout(700);
    await page.keyboard.up('Space');
    // Flip a few times.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('KeyZ');
      await page.waitForTimeout(120);
      await page.keyboard.press('Slash');
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2000);
    const state = await page.evaluate(() => {
      const c = document.getElementById('game');
      return { canvas: !!c, w: c?.width, h: c?.height };
    });
    console.log('interactive check:');
    console.log(`  canvas: ${state.canvas} ${state.w}x${state.h}`);
    console.log(`  console errors: ${consoleErrors.length}`);
    for (const e of consoleErrors) console.log(`    ERR ${e}`);
    console.log(`  failed requests: ${failedRequests.length}`);
    for (const e of failedRequests) console.log(`    FAIL ${e}`);
    console.log(`  off-origin network requests: ${networkRequests.length}`);
    for (const u of networkRequests) console.log(`    NET ${u}`);
    if (consoleErrors.length) failures.push(`${consoleErrors.length} console errors in interactive play`);
    if (failedRequests.length) failures.push(`${failedRequests.length} failed requests`);
    if (networkRequests.length) failures.push(`${networkRequests.length} off-origin requests`);
    await page.close();

    // ---- frozen shots ----
    for (const shot of SHOTS) {
      const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errs = [];
      p.on('console', (m) => {
        if (m.type() === 'error') errs.push(m.text());
      });
      p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
      await p.goto(`http://localhost:${PORT}/index.html?shot=${shot.n}`, { waitUntil: 'load' });
      try {
        await p.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
      } catch {
        failures.push(`shot ${shot.n}: __shotReady never fired`);
      }
      await p.waitForTimeout(300);
      const out = path.join(shotsDir, shot.name);
      await p.screenshot({ path: out, type: 'jpeg', quality: 85 });
      const { size } = await import('node:fs').then((fs) => fs.promises.stat(out));
      const over = size > 262144;
      console.log(`shot ${shot.n} (${shot.label}): ${shot.name} ${size.toLocaleString()} bytes${over ? ' — OVER 256 KiB!' : ''} consoleErrors=${errs.length}`);
      if (over) failures.push(`shot ${shot.n} over 256 KiB (${size})`);
      if (errs.length) failures.push(`shot ${shot.n}: ${errs.length} console errors`);
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures.length ? `capture: ${failures.length} FAILURES\n${failures.map((f) => `  - ${f}`).join('\n')}` : 'capture: ALL PASS');
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error('capture crashed:', e);
  process.exit(2);
});
