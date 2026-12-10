// playtest.mjs — human-like playtest of Lantern Harbour Pinball build L.
// Plays 3 full games via Playwright on the local server, pressing flippers
// by reading the live ball position (like a player reacting to the ball),
// and reports: stuck/resting ball (esp. L pocket + target tops), flipper
// response, Festival, Dragon Pearl, PLAY AGAIN button, mute (M), errors.
// Usage: node shots/playtest.mjs
import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';

const CHROMIUM_PATH = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const URL = 'http://127.0.0.1:8137/game/index.html';
const POLL_MS = 50;
const GAMES = 3;
const MAX_MS = 9 * 60 * 1000; // 9 min hard cap

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Target centres (row layout) for resting-ball classification.
const TARGETS = [86, 134, 182, 230, 278, 326, 374].map((x) => ({ x, y: 215 }));

function classifyRest(x, y) {
  if (x >= 45 && x <= 100 && y >= 175 && y <= 220) return 'L pocket (70,197)';
  for (const t of TARGETS) {
    if (Math.abs(x - t.x) <= 14 && Math.abs(y - t.y) <= 12) return `on target x=${t.x}`;
  }
  if (y >= 480 && y <= 560) return 'flipper area';
  return `open table (${Math.round(x)},${Math.round(y)})`;
}

async function main() {
  const browser = await chromium.launch({ executablePath: existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch { /* no origin yet */ } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failedRequests = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const build = await page.evaluate(() => window.__build);
  console.log(`build: ${build} (expect 20261209m)`);

  const report = {
    build,
    games: [],
    stuckEvents: [],
    festivalTriggers: 0,
    dragonTriggers: 0,
    dragonCatches: 0,
    dragonPartial: 0,
    dragonTimeouts: 0,
    muteTest: {},
    playAgainButton: {},
    flipperTest: {},
    consoleErrors,
    failedRequests,
  };

  // ---- flipper response test (before playing): each key engages + releases ----
  async function flipperState() {
    return page.evaluate(() => {
      const f = window.__game.table.flippers;
      return { left: f[0].pressed, right: f[1].pressed };
    });
  }
  // Start the game first so flippers are live.
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  // Launch ball 1 (serving -> playing).
  await page.keyboard.down('Space');
  await page.waitForTimeout(600);
  await page.keyboard.up('Space');
  await page.waitForTimeout(500);
  const flipperFails = [];
  async function checkKey(code, side) {
    await page.keyboard.down(code);
    await page.waitForTimeout(120);
    let s = await flipperState();
    if (!s[side]) flipperFails.push(`${code}: down did not engage ${side}`);
    await page.keyboard.up(code);
    await page.waitForTimeout(80);
    s = await flipperState();
    if (s[side]) flipperFails.push(`${code}: up did not release ${side}`);
  }
  await checkKey('KeyZ', 'left');
  await checkKey('Slash', 'right');
  report.flipperTest = { fails: flipperFails, ok: flipperFails.length === 0 };
  console.log(`flipper keys: ${flipperFails.length ? 'FAIL ' + flipperFails.join('; ') : 'Z + Slash engage + release OK'}`);

  // ---- mute test (during play) ----
  const muteBefore = await page.evaluate(() => window.__music.muted);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(200);
  const muteAfter = await page.evaluate(() => window.__music.muted);
  const muteText = await page.evaluate(() => {
    const el = document.querySelector('#music-status, [id*=music]');
    return el ? el.textContent : null;
  });
  await page.keyboard.press('KeyM'); // unmute
  await page.waitForTimeout(150);
  const muteBack = await page.evaluate(() => window.__music.muted);
  report.muteTest = { before: muteBefore, afterM: muteAfter, afterM2: muteBack, text: muteText };
  console.log(`mute: before=${muteBefore} after M=${muteAfter} after M again=${muteBack} text=${JSON.stringify(muteText)}`);

  // ---- play loop ----
  const t0 = Date.now();
  let gameIdx = 0;
  let gameStart = Date.now();
  let gameStats = null;
  let lastState = '';
  let prevFestival = false;
  let prevDragon = false;
  let prevDragonCatches = 0;
  let prevDragonPartial = 0;
  let prevDragonTimeouts = 0;
  let leftDown = false;
  let rightDown = false;
  let restStart = null; // {x, y, t, kind}
  let restSamples = []; // {x, y, t} last 2s
  let lastNudgeCount = 0;
  let ballsServed = 0;

  async function readGame() {
    return page.evaluate(() => {
      const g = window.__game;
      const b = (g.balls && g.balls[0]) || null;
      return {
        state: g.state,
        score: g.rules.score,
        ballsLeft: g.rules.ballsLeft,
        ballsPlayed: g.rules.ballsPlayed,
        mult: g.rules.mult,
        festival: !!g.rules.festival,
        lockedBalls: g.rules.lockedBalls,
        dragonActive: !!g.rules.dragon.active,
        dragon: { pierHit: g.rules.dragon.pierHit, lightHit: g.rules.dragon.lightHit, rampHits: g.rules.dragon.rampHits },
        ball: b ? { x: b.x, y: b.y, vx: b.vx, vy: b.vy } : null,
        ballCount: (g.balls || []).length,
        stats: { ...g.stats },
      };
    });
  }

  async function releaseFlippers() {
    if (leftDown) { await page.keyboard.up('KeyZ'); leftDown = false; }
    if (rightDown) { await page.keyboard.up('Slash'); rightDown = false; }
  }

  function finishGame(reason) {
    const g = gameStats;
    report.games.push({
      game: gameIdx + 1,
      reason,
      durationSec: Math.round((Date.now() - gameStart) / 1000),
      finalScore: g ? g.score : null,
      ballsPlayed: g ? g.ballsPlayed : null,
      festivals: g ? g.stats.festivals : null,
      locks: g ? g.stats.locks : null,
      dragonTriggers: g ? g.stats.dragonTriggers : null,
      dragonCatches: g ? g.stats.dragonCatches : null,
      maxChain: g ? g.stats.maxChain : null,
      autoNudges: g ? g.stats.autoNudges : null,
    });
    console.log(`game ${gameIdx + 1} over (${reason}): score=${g?.score} festivals=${g?.stats.festivals} dragonTrig=${g?.stats.dragonTriggers} catches=${g?.stats.dragonCatches} nudges=${g?.stats.autoNudges}`);
  }

  // Main loop.
  while (Date.now() - t0 < MAX_MS && gameIdx < GAMES) {
    let s;
    try {
      s = await readGame();
    } catch {
      break;
    }
    gameStats = s;
    const now = Date.now();

    // Track Festival / Dragon transitions.
    if (s.festival && !prevFestival) {
      report.festivalTriggers += 1;
      console.log(`  FESTIVAL triggered (game ${gameIdx + 1}, score ${s.score}, balls ${s.ballCount})`);
    }
    prevFestival = s.festival;
    if (s.dragonActive && !prevDragon) {
      report.dragonTriggers += 1;
      console.log(`  DRAGON PEARL triggered (game ${gameIdx + 1}, score ${s.score})`);
    }
    prevDragon = s.dragonActive;
    if (s.stats.dragonCatches > prevDragonCatches) {
      report.dragonCatches = s.stats.dragonCatches;
      console.log(`  DRAGON PEARL full catch! (score ${s.score})`);
    }
    prevDragonCatches = s.stats.dragonCatches;
    if (s.stats.dragonPartialCatches > prevDragonPartial) {
      report.dragonPartial = s.stats.dragonPartialCatches;
      console.log(`  Dragon Pearl partial catch (score ${s.score})`);
    }
    prevDragonPartial = s.stats.dragonPartialCatches;
    if (s.stats.dragonTimeouts > prevDragonTimeouts) {
      report.dragonTimeouts = s.stats.dragonTimeouts;
      console.log(`  Dragon Pearl timeout (score ${s.score})`);
    }
    prevDragonTimeouts = s.stats.dragonTimeouts;
    lastNudgeCount = s.stats.autoNudges;

    // Resting-ball detection (only while playing with a ball).
    if (s.state === 'playing' && s.ball) {
      restSamples.push({ x: s.ball.x, y: s.ball.y, t: now });
      restSamples = restSamples.filter((p) => now - p.t < 2000);
      if (restSamples.length >= 10) {
        let maxD = 0;
        for (const p of restSamples) {
          for (const q of restSamples) maxD = Math.max(maxD, Math.hypot(p.x - q.x, p.y - q.y));
        }
        if (maxD < 3) {
          if (!restStart) {
            restStart = { x: s.ball.x, y: s.ball.y, t: now, kind: classifyRest(s.ball.x, s.ball.y), nudgesAtStart: s.stats.autoNudges };
            console.log(`  ball RESTING at ${restStart.kind} (t=${Math.round((now - gameStart) / 1000)}s into game ${gameIdx + 1})`);
          }
        } else if (restStart) {
          const dur = (now - restStart.t) / 1000;
          const freedByNudge = s.stats.autoNudges > restStart.nudgesAtStart;
          report.stuckEvents.push({ ...restStart, durationSec: Math.round(dur * 10) / 10, freedByNudge, x: Math.round(restStart.x), y: Math.round(restStart.y) });
          console.log(`  ball freed after ${dur.toFixed(1)}s at ${restStart.kind} (auto-nudge: ${freedByNudge})`);
          restStart = null;
          restSamples = [];
        }
      }
    } else {
      if (restStart) {
        const dur = (now - restStart.t) / 1000;
        report.stuckEvents.push({ ...restStart, durationSec: Math.round(dur * 10) / 10, freedByNudge: s.stats.autoNudges > restStart.nudgesAtStart, endedBy: s.state, x: Math.round(restStart.x), y: Math.round(restStart.y) });
        console.log(`  ball rest ended after ${dur.toFixed(1)}s at ${restStart.kind} (state -> ${s.state})`);
        restStart = null;
      }
      restSamples = [];
    }

    // State machine.
    if (s.state === 'title') {
      await releaseFlippers();
      await page.keyboard.press('Space');
      await page.waitForTimeout(300);
    } else if (s.state === 'serving') {
      await releaseFlippers();
      ballsServed += 1;
      await page.keyboard.down('Space');
      await page.waitForTimeout(550 + Math.random() * 250);
      await page.keyboard.up('Space');
      await page.waitForTimeout(200);
    } else if (s.state === 'playing' && s.ball) {
      const b = s.ball;
      // Human-like flipper: ball falling in the lower third -> flip that side.
      const falling = b.vy > 40;
      const low = b.y > 430;
      if (falling && low) {
        if (b.x < 230 && !leftDown) {
          await page.keyboard.down('KeyZ'); leftDown = true;
          setTimeout(() => { page.keyboard.up('KeyZ').catch(() => {}); leftDown = false; }, 130);
        } else if (b.x >= 230 && !rightDown) {
          await page.keyboard.down('Slash'); rightDown = true;
          setTimeout(() => { page.keyboard.up('Slash').catch(() => {}); rightDown = false; }, 130);
        }
      }
      // Occasionally (human imperfection) flip the other side too.
      if (Math.random() < 0.02) {
        if (Math.random() < 0.5 && !leftDown) {
          await page.keyboard.down('KeyZ'); leftDown = true;
          setTimeout(() => { page.keyboard.up('KeyZ').catch(() => {}); leftDown = false; }, 100);
        } else if (!rightDown) {
          await page.keyboard.down('Slash'); rightDown = true;
          setTimeout(() => { page.keyboard.up('Slash').catch(() => {}); rightDown = false; }, 100);
        }
      }
    } else if (s.state === 'ballEnd') {
      await releaseFlippers();
      await page.waitForTimeout(300);
    } else if (s.state === 'gameOver') {
      await releaseFlippers();
      finishGame('gameOver');
      gameIdx += 1;
      if (gameIdx >= GAMES) break;
      // Test the PLAY AGAIN button by clicking it (screen 520-760, 524-578).
      if (gameIdx === 1) {
        await page.mouse.click(640, 551);
        await page.waitForTimeout(600);
        const st2 = await readGame();
        report.playAgainButton = { clicked: true, stateAfterClick: st2.state, worked: st2.state === 'serving' || st2.state === 'playing' || st2.state === 'title' };
        console.log(`PLAY AGAIN button click: state after = ${st2.state} (worked=${report.playAgainButton.worked})`);
        if (st2.state === 'gameOver') {
          await page.keyboard.press('Space');
          await page.waitForTimeout(300);
        }
      } else {
        await page.keyboard.press('Space');
        await page.waitForTimeout(300);
      }
      gameStart = Date.now();
      prevFestival = false;
      prevDragon = false;
    }
    if (s.state !== lastState) lastState = s.state;
    await sleep(POLL_MS);
  }

  if (gameIdx < GAMES && gameStats) {
    finishGame('time-cap');
  }
  console.log('--- PLAYTEST REPORT ---');
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  process.exit(0);
}

main().catch((e) => { console.error('playtest crashed:', e); process.exit(2); });
