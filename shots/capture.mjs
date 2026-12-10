// capture.mjs — Playwright checks + screenshot capture for Lantern Harbour
// Pinball. Serves game/ over a static HTTP server, opens the game at
// 1280x720, collects console errors and failed/network requests, plays a
// few seconds interactively, then captures the 4 frozen ?shot= states.
// Usage: node shots/capture.mjs [--serve-port 8901]
// Screenshots land in screenshots/ as 1-cover.jpg .. 4-end.jpg (JPEG q85,
// each must be <= 256 KiB), plus steel-ball-closeup.jpg at the repo root.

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
  { n: 1, name: '1-cover.jpg', label: 'TIDE x3, dock open, 1 ball locked' },
  // Shot 2 — DRAGON PEARL, FULL TABLE (Tien, 2026-12-10): the 1.4x
  // close-up framing is dropped — shot 2 is framed 1280x720 exactly
  // like shots 1, 3 and 4 (full table + side panels), so the contact
  // sheet reads as one consistent set. The mode must still read in the
  // full frame: top-bar "DRAGON PEARL 14s" pill, both dragons glowing,
  // pearl (now r 17, white ring + pulsing gold arc) between the ramp
  // mouths, single-line gold DRAGON PEARL pill in the lower-middle band
  // (30 px tall, clear of both culvert mouths),
  // dot-matrix "SHOOT LIGHTHOUSE — 14s". The staging in
  // shots.js is unchanged (ball live-caught on the raised right
  // flipper, trail clear of the pearl and the CULVERT label).
  { n: 2, name: '2-action.jpg', label: 'Dragon Pearl, full table — both dragons glowing, pearl + countdown' },
  { n: 3, name: '3-skillshot.jpg', label: 'Lantern Festival multiball, 3 balls, x2' },
  { n: 4, name: '4-end.jpg', label: 'game over, rank Harbour Master + high scores' },
  // Shot 5 — steel-ball close-up: the same frozen ?shot=2 state (the
  // Dragon ball caught on the right flipper, with its trail), but the
  // canvas is CSS-zoomed 4x around the ball so the steel rendering fills
  // the frame. main.js only routes ?shot=1..4, so there is no ?shot=5
  // frozen state; the zoom is done here instead. The context renders at
  // deviceScaleFactor 2 and the screenshot is taken at CSS scale, so the
  // zoomed ball is rendered from a 2x backing store, not a 1x upscale.
  // NOTE: the close-up is NOT a submission screenshot — the dossier caps
  // screenshots/ at 4 files, so a 5th file there breaks buildDossier.
  // It is written to the repo root instead (for Tien to inspect the steel
  // ball), and screenshots/ keeps exactly the 4 standard shots.
  { n: 2, name: 'steel-ball-closeup.jpg', dir: 'root', label: 'steel ball close-up, 4x zoom on the Dragon ball', zoom: 4 },
];

async function main() {
  const server = await serve();
  const browser = await chromium.launch({
    executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined,
  });
  const failures = [];
  try {
    // ---- interactive check: plain game, no ?shot= ----
    // A fresh context per page (and localStorage cleared before any page
    // script runs) so no earlier run's test-machine high scores can leak
    // into this session: the submitted build must carry no test scores.
    const iCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await iCtx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
    const page = await iCtx.newPage();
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
    // ---- flipper input check: every key, mouse button, touch half ----
    // The game is in 'playing' state after the plunge above. Each input
    // must engage the correct flipper (pressed + target = active) and
    // release it on key/button/pointer up, without touching the other side.
    const flipperFails = [];
    async function flipperState() {
      return page.evaluate(() => {
        const f = window.__game.table.flippers;
        return {
          left: { pressed: f[0].pressed, target: f[0].target, active: f[0].active },
          right: { pressed: f[1].pressed, target: f[1].target, active: f[1].active },
        };
      });
    }
    async function checkKey(code, side, label) {
      await page.keyboard.down(code);
      await page.waitForTimeout(120);
      let s = await flipperState();
      const other = side === 'left' ? 'right' : 'left';
      if (!(s[side].pressed && s[side].target === s[side].active)) {
        flipperFails.push(`${label}: down did not engage ${side} (pressed=${s[side].pressed})`);
      }
      if (s[other].pressed) flipperFails.push(`${label}: down also engaged ${other}`);
      await page.keyboard.up(code);
      await page.waitForTimeout(60);
      s = await flipperState();
      if (s[side].pressed) flipperFails.push(`${label}: up did not release ${side}`);
    }
    await checkKey('KeyZ', 'left', 'KeyZ');
    await checkKey('ShiftLeft', 'left', 'ShiftLeft');
    await checkKey('Slash', 'right', 'Slash');
    await checkKey('Period', 'right', 'Period');
    await checkKey('ShiftRight', 'right', 'ShiftRight');
    await checkKey('NumpadDivide', 'right', 'NumpadDivide');
    // The ball can drain while the key checks run, leaving the game in
    // 'ballEnd'/'serving' (pointer flippers only work in 'playing').
    // Bring it back to 'playing' before a pointer check.
    async function ensurePlaying() {
      for (let i = 0; i < 20; i++) {
        const st = await page.evaluate(() => window.__game.state);
        if (st === 'playing') return true;
        if (st === 'title' || st === 'gameOver') await page.keyboard.press('Space');
        else if (st === 'serving') {
          await page.keyboard.down('Space');
          await page.waitForTimeout(400);
          await page.keyboard.up('Space');
        } else if (st === 'ballEnd') {
          await page.waitForTimeout(1300);
        }
        await page.waitForTimeout(300);
      }
      return false;
    }
    // Mouse buttons: left button = left flipper, right button = right
    // flipper, wherever on the table (the table centre is screen ~640,400).
    async function checkMouse(button, side, label) {
      if (!(await ensurePlaying())) { flipperFails.push(`${label}: could not reach playing state`); return; }
      await page.mouse.move(640, 400);
      await page.mouse.down({ button });
      await page.waitForTimeout(120);
      let s = await flipperState();
      if (!s[side].pressed) flipperFails.push(`${label}: mousedown did not engage ${side}`);
      await page.mouse.up({ button });
      await page.waitForTimeout(60);
      s = await flipperState();
      if (s[side].pressed) flipperFails.push(`${label}: mouseup did not release ${side}`);
    }
    await checkMouse('left', 'left', 'mouse left');
    await checkMouse('right', 'right', 'mouse right');
    // Real-mouse ball hit: rest the ball just above the left flipper,
    // then press the REAL left mouse button while a frame-by-frame
    // recorder watches the ball. The flipper must actually HIT it
    // (negative vy, the ball rises), not just set a pressed flag — the
    // synthetic check could never prove this.
    async function checkMouseHitsBall() {
      if (!(await ensurePlaying())) { flipperFails.push('mouse ball-hit: could not reach playing state'); return; }
      await page.evaluate(() => {
        const g = window.__game;
        const b = g.balls[0];
        const f = g.table.flippers[0];
        f.angle = f.rest; f.target = f.rest; f.pressed = false;
        b.x = 187; b.y = 540; b.vx = 0; b.vy = 0; b.trail = [];
      });
      const recPromise = page.evaluate(() => {
        return new Promise((resolve) => {
          const g = window.__game;
          // Rise is measured from the ball's LOWEST point before the hit
          // (it falls onto the flipper first), not from the placement y —
          // measuring from the placement y understates the rise by the
          // fall distance and failed a good hit.
          const rec = { minVy: 0, minY: 1e9, preHitLowY: 0, hit: false, n: 0 };
          const t0 = performance.now();
          function tick() {
            rec.n++;
            const bb = g.balls[0];
            if (bb) {
              if (!rec.hit && bb.vy < -100) rec.hit = true;
              if (!rec.hit) rec.preHitLowY = Math.max(rec.preHitLowY, bb.y);
              else rec.minY = Math.min(rec.minY, bb.y);
              rec.minVy = Math.min(rec.minVy, bb.vy);
            }
            if (performance.now() - t0 < 700) requestAnimationFrame(tick);
            else resolve(rec);
          }
          requestAnimationFrame(tick);
        });
      });
      // Let the ball settle onto the lowered flipper before pressing
      // (200 ms, as in the probe that measured a clean 73 px rise).
      await page.waitForTimeout(200);
      await page.mouse.move(640, 400);
      await page.mouse.down({ button: 'left' });
      const rec = await recPromise;
      await page.mouse.up({ button: 'left' });
      const rose = Math.round(rec.preHitLowY - rec.minY);
      console.log(`  mouse ball-hit: minVy=${Math.round(rec.minVy)} rose=${rose}px frames=${rec.n}`);
      if (!(rec.minVy < -150 && rose > 40)) {
        flipperFails.push(`mouse ball-hit: flipper did not hit the ball (minVy=${Math.round(rec.minVy)} rose=${rose}px)`);
      }
    }
    await checkMouseHitsBall();
    // Context menu suppressed on the canvas (right-click must flip, not
    // open a menu). A REAL right-click: a window-level listener (bubble
    // phase, so it runs after the canvas handler) records whether the
    // event was already prevented.
    await page.evaluate(() => {
      window.__ctxSeen = null;
      window.addEventListener('contextmenu', (e) => { window.__ctxSeen = e.defaultPrevented; }, { once: true });
    });
    await page.mouse.move(640, 400);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);
    const ctxSeen = await page.evaluate(() => window.__ctxSeen);
    if (ctxSeen !== true) flipperFails.push('contextmenu not prevented on canvas (real right-click)');
    // Touch / pen: a REAL touch (CDP Input.dispatchTouchEvent, held
    // 120 ms) on a table half flips that side. No synthetic PointerEvent.
    async function checkTouch(clientX, side, label) {
      if (!(await ensurePlaying())) { flipperFails.push(`${label}: could not reach playing state`); return; }
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: clientX, y: 400, id: 1 }] });
      await page.waitForTimeout(120);
      let s = await flipperState();
      if (!s[side].pressed) flipperFails.push(`${label}: real touch down did not engage ${side}`);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(60);
      s = await flipperState();
      if (s[side].pressed) flipperFails.push(`${label}: real touch up did not release ${side}`);
    }
    await checkTouch(500, 'left', 'touch left half');
    await checkTouch(780, 'right', 'touch right half');
    console.log('flipper input check:');
    if (flipperFails.length) {
      for (const f of flipperFails) console.log(`    FAIL ${f}`);
      failures.push(...flipperFails.map((f) => `flipper: ${f}`));
    } else {
      console.log('  keys Z/ShiftLeft/Slash/Period/ShiftRight/NumpadDivide, mouse left/right + real ball-hit, real touch halves, contextmenu suppressed — all engage + release the correct flipper');
    }
    // Plunger-lane drag (mouse): reload for a fresh serving state, then
    // drag down the lane (screen x ~876, y 500 -> 600 = power ~0.81).
    await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await page.keyboard.press('Space'); // start -> serving
    await page.waitForTimeout(300);
    const servingBefore = await page.evaluate(() => window.__game.state);
    await page.mouse.move(876, 500);
    await page.mouse.down();
    await page.mouse.move(876, 600, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const dragLaunched = await page.evaluate(() => window.__game.state === 'playing');
    console.log(`plunger drag check: serving=${servingBefore} launched=${dragLaunched}`);
    if (servingBefore !== 'serving' || !dragLaunched) {
      failures.push(`plunger-lane mouse drag did not launch the ball (serving=${servingBefore} launched=${dragLaunched})`);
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
    await iCtx.close();

    // ---- frozen shots ----
    // Each shot gets its own fresh browser context (a clean profile:
    // empty localStorage, cleared again before any page script runs), so
    // the screenshots show the ORIGINAL high-score table (LANTERN /
    // HARBOUR / PIER / TIDE / GULL) and no test-machine "YOU" scores.
    for (const shot of SHOTS) {
      const sCtx = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: shot.zoom ? 2 : 1,
      });
      await sCtx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
      const p = await sCtx.newPage();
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
      const out = shot.dir === 'root' ? path.join(root, shot.name) : path.join(shotsDir, shot.name);
      if (shot.zoom) {
        // Close-up: CSS-zoom the canvas around a screen position.
        // By default the ball's screen position (table coords -> screen:
        // TABLE_OX 360 + x*560/460, 46 + y*636/600). A shot may give
        // an explicit zoomAt {x, y} screen point instead (shot 2 centres
        // on the Dragon Pearl scene, not the ball). The canvas fills the
        // viewport 1:1, so transform-origin in px is the screen position.
        // Frozen mode does not redraw, and the zoom is compositor-level,
        // so the frozen frame zooms as-is.
        let sx, sy;
        if (shot.zoomAt) {
          sx = shot.zoomAt.x;
          sy = shot.zoomAt.y;
        } else {
          const ball = await p.evaluate(() => {
            const b = window.__game.balls[0];
            return { sx: 360 + b.x * (560 / 460), sy: 46 + b.y * (636 / 600) };
          });
          sx = ball.sx;
          sy = ball.sy;
        }
        await p.evaluate(({ sx, sy, z }) => {
          const c = document.getElementById('game');
          c.style.transformOrigin = `${sx}px ${sy}px`;
          c.style.transform = `scale(${z})`;
        }, { sx, sy, z: shot.zoom });
        await p.waitForTimeout(300);
        console.log(`  close-up zoom: centre (${Math.round(sx)}, ${Math.round(sy)}) scale ${shot.zoom}x`);
      }
      await p.screenshot({ path: out, type: 'jpeg', quality: 85, scale: shot.zoom ? 'css' : 'device' });
      const { size } = await import('node:fs').then((fs) => fs.promises.stat(out));
      const over = size > 262144;
      console.log(`shot ${shot.n} (${shot.label}): ${shot.name} ${size.toLocaleString()} bytes${over ? ' — OVER 256 KiB!' : ''} consoleErrors=${errs.length}`);
      if (over) failures.push(`shot ${shot.n} over 256 KiB (${size})`);
      if (errs.length) failures.push(`shot ${shot.n}: ${errs.length} console errors`);
      await p.close();
      await sCtx.close();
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
