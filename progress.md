# Lantern Harbour Pinball — progress (phase A)

Competition: best-pinball-game-20261208-1600 ($175, 50 paid, $1 fee approved
by Tien 9/12 11:44). Deadline 23:00 Fri 11/12. Rounds: 17:00 9/12, 11:00 10/12
(round 2), 05:00 11/12, final 23:00 11/12. Resubmission allowed (RULES.txt:
"Submit a better entry before then to move up"; latest before deadline is
final; quota 10/day, 20 total). Tien's brief (his own words):
~/workspace/makefun/pinball-game-20261208-prompt.txt

## Phase A — done 9/12 (build session, started after opening 23:00 8/12)

Work dir: ~/workspace/makefun/pinball-game-20261208/
Run: `node serve.ts` in the work dir, open http://localhost:8080

### What was built
- 2D canvas game, 1280x720 frame: vertical table centre, rule cards +
  harbour skyline left, dot-matrix objective + lantern dots + high scores
  right, commentary ticker below.
- Table: 3 pop bumper lanterns (mid-field triangle — moved down from the
  very top after the bot never reached them in 900 s), 7 L-A-N-T-E-R-N
  standup targets, 2 ramps as guided paths (Pier left, Lighthouse right;
  ball rides the path with a raised shadow, exits with direction), 2
  slingshots, inlane/outlane dividers, kickback outlanes (1 per ball,
  re-lit by 2 ramps in a row), plunger lane with ping-pong skill shot
  (perfect zone 70-88%), 2 flippers, drain gap 35 px, 3 balls/game,
  start screen, game over + high-score table + PLAY AGAIN.
- TIDE CHAIN: only target hits, ramp entries and intentional flipper shots
  extend it (bumpers/slingshots do NOT); expires after 6 s or on drain;
  x1 -> x2 -> x3 -> x5, shown big on HUD + light trail behind the ball.
- Physics: custom 2D, fixed 1/240 s timestep, continuous collision
  (swept circle vs segment, bisection for first contact, normal from the
  pre-move side so the ball can never tunnel); flippers are rotating
  segments with angular velocity imparted to the ball, snap in ~70 ms,
  live catch works; heavy ball (wall restitution 0.35, light rolling
  friction, speed cap 1400 px/s); bumpers/slingshots use fixed impulses.
- Anti-stuck: position-based stillness (a ball staying within 8 px of one
  spot) — a ball wedged anywhere gets an auto-nudge after 3.5 s, except a
  live catch on a raised flipper; a ball resting in the shooter lane during
  play is re-served after 1.5 s. (Speed-based stillness did not work: a
  resting ball micro-bounces at 10–30 px/s and never looks still.)
- Audio: WebAudio synth only, starts after first gesture. No network, no
  CDN, no external assets (verified by grep).
- Sim fully separate from render (sim/ has no DOM/canvas) for the phase B
  3D renderer swap.

### Bugs found by measurement and fixed
1. Right orbit-return guide crossed the plunger lane — a launched ball
   bounced off it back down the lane and rested on the plunger floor
   forever (bot stuck 900 s, 0 drains). Guide now ends at the lane
   divider (408,300).
2. Launch too weak / speed cap too low: full power (1200 px/s) could not
   clear the gate (needs ~1234 px/s over 401 px). Launch is now
   -(650 + power*950), cap 1400; perfect zone 0.70-0.88 always clears.
3. Bumpers at the very top (y=105-135) unreachable in 900 s of bot play
   (target row + arch kept the ball away). Moved to mid-field triangle
   (140,280), (230,255), (320,280); bot then hit them 13 times in 900 s.
4. One-way gate blockSide was +1 (wrong side); the gate's left normal
   points to the lane, so the playfield side is -1. Fixed; tunnel test C
   proves the gate blocks a playfield ball.
5. Target wedge (found after the ball was enlarged to r=10 for legibility):
   target spacing 45 left a 19 px gap between adjacent targets, smaller
   than the 20 px ball — the ball wedged between two targets, hitting them
   6,338 times in 900 s (score 158M, max chain 6,332). Spacing is now 48
   (22 px gap > ball) and chain hits are rate-limited to one per 0.1 s.
   Bot after the fix: target hits 284, max chain 75, score sane.
6. Resting-ball jitter (found by the same bot run): a ball resting on the
   lane floor micro-bounces at 10–30 px/s, so the speed-based stillness
   checks never fired — the ball sat in the lane for 300 s in 'playing'
   state. Stillness is now position-based (stays within 8 px of one spot):
   lane re-serve after 1.5 s, auto-nudge after 3.5 s (never for a live catch
   on a raised flipper). Bot after the fix: 31 drains, avg ball time 27.2 s.
7. `shots.js` imported `./sim/sim.js` (wrong — it lives in render/, the sim
   is at `../sim/`). The capture's 404s exposed it; fixed. Also removed the
   unused rules import.

### Tests (headless, Node)
- tests/tunnel.test.mjs: 4/4 PASS — 1100 px/s ball vs left wall, vs raised
  flipper, gate blocks playfield ball, full-power launch reaches the arch.
- tests/bot.test.mjs (900 simulated s, 216,000 steps, 0.008 ms/step avg):
  ALL PASS — 11 games, 44 balls served, 31 drains, avg ball time 27.2 s,
  ramp 85, target 284, bumper 114, sling 484, flipper shots 558, max chain
  75 (x5 reached), auto-nudges 21, tilts 0, no NaN, no escaped ball.
  (Earlier runs before the wedge/jitter fixes: 3 games, 7 balls, 6 drains,
  avg ball time 148 s, target hits 26 — then the wedge run: 6,338 target
  hits, 158M score. Both failure modes are fixed and recorded above.)

### Screenshots (phase A)
- 1-cover.jpg: mid-game, TIDE x3, ball caught live on the raised left
  flipper, 3 lanterns lit.
- 2-action.jpg: chain x5, 5 lanterns lit, ball just out of the Lighthouse
  Ramp. (Festival multiball is phase C — NOT faked.)
- 3-skillshot.jpg: skill shot, ball in the plunger lane, power bar in the
  green zone.
- 4-end.jpg: game over, final score 486,250, high-score table with the new
  entry #1, PLAY AGAIN.
- All 1280x720, JPEG q85, each <= 256 KiB. Captured with Playwright
  (Tien asked for Playwright 1280x720 console-error checks 9/12 12:04).
- QA checklist (~/workspace/makefun/screenshot-qa-checklist.md) run on
  each shot — see "Screenshot QA" below.

### Checks (phase A)
- Playwright 1280x720 interactive play: 0 console errors, 0 failed
  requests, 0 off-origin network requests. (shots/capture.mjs)
- grep main.ts for rmSync: 0 calls (kit starter pattern, mkdir + copy).
- grep game/ for fetch/http/WebSocket: 0 matches.
- main.ts local run (MAKEFUN_OUTPUT_DIR=/tmp/pinball-out1 and
  /tmp/pinball-out2): exit 0 both times, output trees byte-identical
  (diff -r clean), dossier.json 831,803 bytes (cap 1,572,864).

## Screenshot QA (per shot, read at full size)

All 1280×720, JPEG q85, each ≤256 KiB. Checklist:
~/workspace/makefun/screenshot-qa-checklist.md. Read each shot personally.

- Shot 1 — 1-cover.jpg, 148,341 bytes. Mid-game, TIDE ×3, ball caught
  live on the raised left flipper, 3 lanterns lit (L A N), red TIDE trail,
  chain meter 7 hits, dot-matrix "CHAIN x3 — 3 HITS TO x5 / 3/7 LANTERNS
  LIT". PASS. (Fixed during review: title "LANTERN HARBOUR / PINBALL"
  overlapped; rule card 1's 5th line was clipped; the apron logo collided
  with the DRAIN label; the shot was in 'serving' state so the plunger bar
  and skill-shot objective showed mid-game; the high-score table carried a
  stale "YOU 342,000". All fixed and re-captured.)
- Shot 2 — 2-action.jpg, 147,649 bytes. Chain ×5 (MAXIMUM), 5 lanterns
  lit, ball just out of the Lighthouse Ramp, dot-matrix "TIDE x5 — MAXIMUM
  / KEEP THE CHAIN ALIVE". PASS. NOT a faked Festival frame — Festival is
  phase C. (Same fixes as shot 1, plus the chain meter now reads "MAX x5 —
  CHAIN 10 HITS" instead of the contradictory "NEXT x5 AT 10 HITS".)
- Shot 3 — 3-skillshot.jpg, 149,309 bytes. Skill shot: ball in the plunger
  lane, power 0.79 in the green zone, dot-matrix "SKILL SHOT / RELEASE IN
  THE GREEN", ticker "BALL 1 — HOLD SPACE, RELEASE IN THE GREEN". PASS.
  (Removed a "SKILL SHOT" lane label the arch clipped.)
- Shot 4 — 4-end.jpg, 115,071 bytes. Game over: "GAME OVER", final score
  486,250, "NEW HIGH SCORE — #1 ON THE TABLE!", high-score table with YOU
  #1, PLAY AGAIN button. Overlay alpha 0.55 (≤0.60). PASS.
- Checklist items 1–8 all pass: end-state shot present; ball ~20 px, white
  with dark outline + shadow + trail; lantern/TIDE/ticker reactions differ
  between shots; shot labels sit above the playfield and hide nothing;
  score/TIDE clean; overlay ≤0.60; labels are real features, only in shot
  mode; 4 shots, correct size, all read by the builder.

## 3 biggest weaknesses (phase A, honest)

1. The table is forgiving for a decent player. Bot avg ball time is 27 s,
   but a bot that flips with 85% success and 0–90 ms delay is better than
   a human at saving balls; a human mistimes more. Still, the drain gap is
   35 px and the outlanes are the only real danger — the upper table is a
   safe orbit. If the dev board shows long ball times, tighten the drain
   gap or the outlane geometry in phase C.
2. The ramps read as a heart, not as two ramps. The two guided paths meet
   at the top and form one heart shape; a judge glancing at the contact
   sheet may see one decoration rather than two distinct ramps. The mouth
   rings + labels help, but the paths' shared apex is ambiguous.
3. Shot 2 is the weakest frame. The ball is small at the top of the table
   and the "ramp exit" moment reads as a ball floating near the arch rather
   than a scored ramp. It is the best available phase-A action frame
   (Festival multiball is phase C), but it does not sell the ramp as well
   as shot 3 sells the skill shot.

## Rework (9 Dec ~13:19–13:35, session 09f3899a) — layout errors fixed, 4 shots re-captured

- Ramps now read as TWO ramps: separate peaks (Pier ~x115–160, Lighthouse ~x300–345, y92–95), distinct colours (Pier teal #2ec4b6, Lighthouse red-orange #e4572e), each hump named with a dark pill tag at its peak ("PIER RAMP"/"LIGHTHOUSE RAMP") and a bold pill label at its mouth ("PIER"/"LIGHTHOUSE"). Mouths, exit dirs, rideTime unchanged; guided-path physics unchanged. Weakness 2 above is fixed.
- Shot 2 re-staged: ball MID-RIDE on the Lighthouse Ramp (t=0.45, z=sin(π·0.45)·26) with a 20-point trail sampled along the ramp path behind it; ball glow (shadowBlur 12, 20 at ×5) and trail (alpha to 0.7, larger dots) stronger in the renderer. Label: "CHAIN x5 — 5 LANTERNS LIT — LIGHTHOUSE RAMP". Weakness 3 above is fixed — the ball now sits on the contrasting red ramp band with a glow and a visible curved trail (still the smallest element in the frame, honestly).
- Shot 4: right-panel HIGH SCORES list and KICKBACK READY chip hidden on the game-over screen (centre overlay is the only table). Shot 3: HIGH SCORES heading moved 402 → 424 while serving, clear gap under the "HOLD SPACE…" line. RAMPS card names the colours ("PIER RAMP — left, teal." / "LIGHTHOUSE RAMP — right, red.").
- Test fix: tunnel test A moved its start from (120,300) to (60,450) and detects the bounce when it happens — the old start sat inside the Pier mouth's capture radius, so the ball rode the ramp and the vx>0 assertion was vacuous; the no-tunnel (minX) assertion passed even in the failing run. Not a game bug.
- Verification: tunnel 4/4 PASS; bot 900 s ALL PASS (14 games, 40 drains, 47 ramp hits, max chain 54, no NaN, no escaped ball, worst step 52 ms). Playwright 1280×720: 0 console errors, 0 failed requests, 0 off-origin. main.ts twice byte-identical; new dossier sha256 2b075cca75e32c5a56f82302e7042affd8f4e9ed28c35230a8a59443096683fb, 837,094 bytes (was a25342ba…/831,803). rmSync 0 in main.ts; network calls 0 in game/. All 4 new shots 1280×720, ≤256 KiB (150,577 / 150,773 / 151,153 / 109,377 bytes), QA checklist re-run on all 4 at full size — pass.

## Next (phases B/C — NOT started)
- B: optional 3D three.js renderer (physics stays 2D); revert to A if
  screenshots break.
- C: Festival multiball (3 balls, x2, ball save at start, ends at 1 ball,
  no ball-ball collision), Storm Surge (after 3 ramps in a row, timed),
  polish, README tidy.
- Submission (main agent): Tien creates the empty public repo
  (pinball-game-20261208), signs the entry message, Pip submits via API;
  $1 fee deducted once at first submission — report back to Tien.

## Fix round 2 (Tien, 9/12 13:39) — triangle, shot 3 score 0, shot 4 panel
- TRIANGLE WAS A BUG, not intentional: drawTable's playfield fill path closed
  with a long diagonal (408,170)->(90,570). It made the playfield's lower edge
  a hard diagonal (lower table sat on dark background, playfield read as a
  bright triangle) and the fill spilled past the white rail at the bottom-left
  (sim left wall curves in to (90,570) but the fill ran straight to (20,600)).
  The skyline lighthouse beam is a separate intentional element (clear source,
  inside its panel) and is untouched. Fix: fill now follows the real boundary
  (outer walls, arch, bottom edge, left wall curve); corner triangle below the
  curve stays page background. Lane overlay 0.25->0.5 (lane now sits on the
  fill, needs the stronger darkening to keep its dark look).
- Shot 3 is now a real new game: score 0 (startGame reset, no override),
  ball 1, 3 balls, TIDE x1, 0 lanterns, ball in lane, power 0.79 in green.
- Shot 4: one opaque panel behind the whole final-score block (title, score,
  NEW HIGH SCORE line, high-score table); NEW HIGH SCORE shrunk 18px->14px.
  Lantern row no longer shows through behind the score.
- Verified: Playwright 0 console errors; tunnel 4/4; bot 900s ALL PASS
  (12 games, 34 drains, avg ball 24.7s, max chain 38, no NaN/escape/hang,
  worst step 49ms); main.ts twice byte-identical; dossier 824,768 bytes.

## Fix round 3 (Tien, 9/12 13:51) — panel clips ramp tags, drain reads as attached rectangle
- Shot 4: game-over panel top sat at y=132 and cut through the PIER /
  LIGHTHOUSE RAMP peak tags (screen y~121-142). Panel lowered 35px to
  y=167 (height 368->333, same bottom y=500); inside tightened so PLAY
  AGAIN (y=524) does not move: GAME OVER 190->222, FINAL SCORE 232->262,
  score 278->306, NEW HIGH SCORE 312->338, rows 362+i*30 -> 380+i*25.
  Pixel check: tags fully visible at y~118-142, panel starts at y=167.
- Drain: the band below the flippers was the playfield gradient's darkest
  end and carried no texture, so it read as a separate brighter rectangle
  pasted on. Fix (renderer only, no sim change): gradient bottom eased
  #0c2340 -> #0f2c50 (close to the mid-table tone), and the water dots now
  run the full table height (py % 500 -> % 540, down to the bottom edge),
  so the drain carries the same surface treatment as the rest of the
  playfield. Pixel check: mid-table (18,52,90) vs drain (13,48,78) —
  same family now; DRAIN label still legible.
- Verified: Playwright 0 console errors; tunnel 4/4; bot 900s ALL PASS
  (12 games, 35 drains, no NaN/escape/hang, worst step 33ms); main.ts
  twice byte-identical; dossier 826,964 bytes.
