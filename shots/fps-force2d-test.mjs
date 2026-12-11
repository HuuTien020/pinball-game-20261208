// fps-force2d-test.mjs — verify the FPS meter (F: current + MIN + mode)
// and the force-2D key ('2' toggles 2D (forced) / back to 3D), plus the
// DOM shot label in frozen ?shot= states. Serves game/ over a static
// HTTP server (ES modules need http, not file://).
// Run: node shots/fps-force2d-test.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
const PORT = parseInt(process.env.PORT || '8902', 10);
const MIME = { '.html': 'text/html', '.js': 'text/javascript' };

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

const failures = [];
function check(cond, label, extra = '') {
  console.log(`  ${cond ? 'PASS' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failures.push(label);
}

async function main() {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
  try {
    // ---- live page: FPS meter + force-2D ----
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const failedRequests = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
    // ?nofallback=1: the auto-fallback would fire within ~2 s at
    // SwiftShader fps and hide the 3D mode we are toggling against.
    await page.goto(`http://localhost:${PORT}/index.html?nofallback=1`, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await page.keyboard.press('Space'); // title -> serving (3D active)
    await page.waitForTimeout(600);
    const state0 = await page.evaluate(() => window.__game.state);
    console.log(`live check: state=${state0}`);
    check(state0 === 'serving' || state0 === 'playing', 'game started (serving/playing)', `state=${state0}`);

    // Meter hidden before F.
    let meter = await page.evaluate(() => {
      const el = document.getElementById('fps-meter');
      return { display: el.style.display, text: el.textContent, m: window.__fpsMeter };
    });
    check(meter.display === 'none' && meter.m.visible === false, 'meter hidden before F');

    // F turns it on: current + MIN + mode.
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(1600); // let 500 ms windows accumulate
    meter = await page.evaluate(() => {
      const el = document.getElementById('fps-meter');
      return { display: el.style.display, text: el.textContent, m: { fps: window.__fpsMeter.fps, min: window.__fpsMeter.min, mode: window.__fpsMeter.mode, visible: window.__fpsMeter.visible } };
    });
    console.log(`  meter after F: "${meter.text}" (fps=${meter.m.fps} min=${meter.m.min} mode=${meter.m.mode})`);
    check(meter.display === 'block' && meter.m.visible === true, 'meter visible after F');
    check(/^FPS \d+ · MIN \d+ · 3D$/.test(meter.text), 'meter format "FPS <n> · MIN <n> · 3D"', meter.text);
    check(typeof meter.m.min === 'number' && meter.m.min <= meter.m.fps, 'MIN tracked and <= current fps', `min=${meter.m.min} fps=${meter.m.fps}`);

    // '2' forces 2D: mode becomes "2D (forced)" and the 3D canvas hides.
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(600);
    let forced = await page.evaluate(() => {
      const el = document.getElementById('fps-meter');
      const c3 = document.getElementById('game3d');
      return { text: el.textContent, mode: window.__fpsMeter.mode, forced: window.__fpsMeter.forced, canvasDisplay: c3 ? c3.style.display : 'missing', use3D: window.__game ? undefined : undefined };
    });
    console.log(`  after '2': "${forced.text}" canvas display=${forced.canvasDisplay}`);
    check(forced.mode === '2D (forced)' && forced.forced === true, "mode is '2D (forced)' after '2'", forced.text);
    check(forced.canvasDisplay === 'none', '3D canvas hidden (display none) while forced');

    // '2' again: back to 3D, canvas shows.
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(600);
    const back = await page.evaluate(() => {
      const el = document.getElementById('fps-meter');
      const c3 = document.getElementById('game3d');
      return { text: el.textContent, mode: window.__fpsMeter.mode, forced: window.__fpsMeter.forced, canvasDisplay: c3 ? c3.style.display : 'missing' };
    });
    console.log(`  after '2' again: "${back.text}" canvas display=${back.canvasDisplay}`);
    check(back.mode === '3D' && back.forced === false, "mode returns to '3D' after second '2'", back.text);
    check(back.canvasDisplay === 'block', '3D canvas visible again after second 2');

    // F turns the meter off again.
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(200);
    const off = await page.evaluate(() => document.getElementById('fps-meter').style.display);
    check(off === 'none', 'meter hidden after second F');

    console.log(`  console errors: ${consoleErrors.length}`);
    for (const e of consoleErrors) console.log(`    ERR ${e}`);
    console.log(`  failed requests: ${failedRequests.length}`);
    for (const e of failedRequests) console.log(`    FAIL ${e}`);
    check(consoleErrors.length === 0, '0 console errors (live page)');
    check(failedRequests.length === 0, '0 failed requests (live page)');
    await page.close();
    await ctx.close();

    // ---- frozen shots: DOM shot label visible, full text, in frame ----
    for (const n of [1, 2, 3]) {
      const sCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await sCtx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
      const p = await sCtx.newPage();
      const errs = [];
      p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
      await p.goto(`http://localhost:${PORT}/index.html?shot=${n}`, { waitUntil: 'load' });
      await p.waitForFunction(() => window.__shotReady === true, { timeout: 15000 });
      await p.waitForTimeout(300);
      const lab = await p.evaluate(() => {
        const el = document.getElementById('shot-label');
        const r = el.getBoundingClientRect();
        const c3 = document.getElementById('game3d');
        return {
          display: el.style.display, text: el.textContent,
          top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right),
          height: Math.round(r.height), canvas3d: c3 ? c3.style.display : 'missing',
        };
      });
      console.log(`  shot ${n}: label "${lab.text}" display=${lab.display} top=${lab.top} left=${lab.left} right=${lab.right} h=${lab.height} 3d=${lab.canvas3d} errs=${errs.length}`);
      check(lab.display === 'block' && lab.text.length > 10, `shot ${n}: DOM label shown with full text`, lab.text);
      check(lab.top >= 60 && lab.top <= 72, `shot ${n}: label top at canvas y~66`, `top=${lab.top}`);
      check(lab.left >= 0 && lab.right <= 1280, `shot ${n}: label fully inside the frame`, `left=${lab.left} right=${lab.right}`);
      check(lab.canvas3d === 'block', `shot ${n}: 3D canvas active underneath`);
      check(errs.length === 0, `shot ${n}: 0 console errors`);
      await p.close();
      await sCtx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures.length ? `fps-force2d: ${failures.length} FAILURES\n${failures.map((f) => `  - ${f}`).join('\n')}` : 'fps-force2d: ALL PASS');
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => { console.error('fps-force2d crashed:', e); process.exit(2); });
