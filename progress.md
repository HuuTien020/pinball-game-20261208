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

## Phase C (9/12 16:26–17:00) — ball-lock Festival, wormhole, Harbour ranks, parallel objectives, rule guidance + right-flipper fix
- 1. BALL LOCK → FESTIVAL (rules.js, sim.js, table.js, renderer.js): 4 lanterns
  open a DOCK basin in the open centre of the table (230,340), below the
  bumpers and above the slings, between the two culvert mouths. A ball whose
  centre enters the open dock is locked (drawn in the basin, shown in the
  HUD DOCK row as 1/3 slots) and a fresh ball is served — no ball lost.
  3 locks start the LANTERN FESTIVAL: 3 balls released from the dock in
  three directions, x2 points on top of TIDE, 4 s ball save at the start
  (a drained Festival ball drops back in from the dock), ends at 1 ball
  (dock closes, lanterns reset) or as a normal drain if the last ball goes.
  No ball-ball collision (sim has none); TIDE still counts. The closed dock
  is flush with the playfield (no collision), so it never blocks the centre.
  Two bugs found and fixed while testing: (a) the first dock was a solid
  rim collider — the rim pushed the ball out to d=30 while capture needed
  d<18, and the ball moves at most 5.8 px/substep, so the dock was
  unreachable (bot: 0 locks in 900 s); (b) the first dock position, top
  middle (230,140) between the ramp peaks, was unreachable even with a
  working rim — the middle target (230,215) and middle bumper (230,255)
  block the centre shot, the ramp exits point away from it, the orbit goes
  around it. Moved to (230,340), in the ball's main traffic. New test
  tests/dock.test.mjs: 12/12 PASS (closed dock no lock, lock serves a fresh
  ball, 3rd lock starts Festival with 3 balls, save window, Festival ends
  at 1 ball, drains cost no ball). Bot 900 s now: 15 locks, 3 festivals.
- 2. WORMHOLE / CULVERT (table.js, sim.js, renderer.js): two mouths at
  (110,395) and (350,395), low on the table under each ramp, joined by a
  faint dashed pipe line. A ball falling into a mouth (vy>120, speed>150)
  is swallowed, hidden 0.5 s, pops out of the other mouth (vx ±190,
  vy 320) with an expanding flash ring; otherwise the rim is solid
  (restitution 0.3). 0.8 s post-exit cooldown stops immediate re-swallow.
  Feeds the TIDE chain like a ramp, pays 15,000 x mult. A ball in the pipe
  is drawn as a teal swirl at the entry mouth. Bot 900 s: 67 culvert hits.
- 3. HARBOUR RANKS (rules.js, renderer.js): Deckhand 0, Mate 150,000, Pilot
  400,000, Harbour Master 800,000. Top-bar pill shows the current rank +
  a progress bar to the next rank; rank-up pushes a ticker event. Game-over
  panel adds a "HARBOUR RANK: PILOT" line under the score (NEW HIGH SCORE
  moves to 360, table rows start 386 at 24 px). Bot reached max rank 3
  (Harbour Master), 3 rank-ups in 900 s.
- 4. TEACH THE RULES (rules.js nextObjective, renderer.js): the dot-matrix
  always states the next step (Festival > dock lock > dock opening > chain,
  line 2 names the parallel track, lines shortened to fit 346 px). The
  ticker switches to objective guidance when no rule event has fired for
  8 s; otherwise it shows recent events, with generic tips only before play.
- 5. PARALLEL OBJECTIVES (renderer.js right panel): an OBJECTIVES block
  with three rows — TIDE chain bar + "NEXT xN AT M", DOCK 3 lock slots +
  status, RALLY 3 ramp pips + status — plus the existing lantern dots and
  kickback chip. Ramp Rally: 3 ramps on one ball starts a 15 s Rally,
  every ramp during it pays double (50,000 x mult), one Rally per ball,
  counter resets on drain. The 2-ramp kickback re-light is unchanged.
- 6. PHYSICS IN RANGE (sim.js, renderer.js): no change to MAX_SPEED (1400),
  gravity or restitution. Nudge shake 6 -> 8. TILT warning bug fixed: the
  renderer's `else if (tiltFlash > 0 && !tilted)` branch was unreachable
  because the preceding `if (tilted || tiltFlash > 0)` caught every
  tiltFlash — a mere warning showed the full red TILT overlay. Now the
  full overlay shows only when tilted, the warning is a single line.
  Anti-stuck still fires (bot: 54 auto-nudges in 900 s). Bot avg ball time
  24.4 s (up from ~18 s — Festival multiball keeps balls alive longer),
  still far from Space Cadet's punishing 5–15 s.
- RIGHT-FLIPPER FIX (input.js, main.js, renderer.js, README.md, capture.mjs):
  Tien reported the right flipper dead on his setup (only Z worked). The
  right flipper was bound only to e.code === 'Slash', which his keyboard /
  layout / IME never reports (and on his external keyboard '/' is
  NumpadDivide). Now each side matches on BOTH e.code and e.key, with
  per-side held-key sets: left = KeyZ / key z/Z / ShiftLeft; right = Slash /
  key '/' / NumpadDivide / Period / key '.' / NumpadDecimal / ShiftRight.
  Mouse: left button = left flipper, right button = right flipper, anywhere
  on the table, while held (context menu suppressed on the canvas so
  right-click flips instead of opening it). Touch/pen: hold the left/right
  half of the table. Plunger-lane drag keeps priority (a press starting in
  the lane is a plunger drag, never a flipper). A pointer press during play
  is a flipper, never a nudge — nudge stays on keys only (N, ArrowLeft,
  ArrowRight). Controls text updated in the CONTROLS card, title overlay
  and README. Headless check in capture.mjs (window.__game handle added in
  main.js): all 6 keys + both mouse buttons + both touch halves engage and
  release the correct flipper, contextmenu is suppressed, plunger drag
  launches. Phone/mobile is NOT a priority (desktop-only bounty): the touch
  flipper stays because it comes free with the pointer-events handler, and
  is covered by the synthetic pointer-event check above — no phone viewport
  testing, no phone layout changes.
- Sounds (synth.js, main.js): lock(), festival() fanfare, culvert() whoosh,
  rally() arpeggio, rank() two-note; wired to the 'dock'/'festival'/
  'rally'/'rank' rule events and the 'culvert' sim event.
- Screenshots re-staged (shots.js): 1 = dock open, 1 ball locked, TIDE x3,
  ball caught live on left flipper; 2 = Festival multiball, 3 balls, x2,
  TIDE x5; 3 = wormhole moment, ball just exited the right culvert mouth
  with flash (ball moved clear of the CULVERT label after the first capture
  showed it overlapping the label); 4 = game over, rank PILOT + high-score
  table. All 4 read by Pip: ball, flippers, bumpers, ramps, drain, score,
  dock, rank, wormhole all visible.
- Verified: Playwright 1280x720, 0 console errors, 0 failed requests,
  0 off-origin requests; tunnel 4/4; bot 900 s ALL PASS (12 games, 57 balls
  served, 34 drains, avg ball 24.4 s, 15 locks, 3 festivals, 67 culvert
  hits, max chain 40, 54 auto-nudges, 0 tilts, worst step 42 ms); dock
  12/12; flipper input check ALL PASS; plunger drag launches; main.ts
  twice byte-identical; dossier 946,054 bytes (under 1,572,864);
  0 rmSync in main.ts; 0 network refs in game/.
- Weaknesses seen in the new screenshots: (1) the ball is still the
  smallest element in every frame — in shot 3 it reads mainly through its
  glow + flash + trail, not its size; (2) the locked ball in the dock
  (shot 1) is a small white dot inside the basin — visible, but subtle at
  contact-sheet size; (3) shot 2's Festival reads as 3 balls only if the
  viewer finds all three — the mid-table ball is small and the ramp ball
  sits on the red ramp band.

## Fix round 2026-12-09 evening — Tien playtest (5 issues + pop bumpers)
- (1) Mouse flipper: real Playwright mouse (page.mouse, real CDP input) works
  end-to-end locally — left/right engage the correct flipper, hold 500 ms,
  release on mouseup, flipper actually hits a resting ball (min vy -651,
  ball rose 84 px in the capture check), context menu suppressed
  (defaultPrevented=true on a real right-click), keys Z/Shift/Slash/Period/
  ShiftRight/NumpadDivide all work, 0 console errors. Live Pages code
  verified to contain the fix (same byte sizes; pointerType/setPointerCapture
  present). Root cause: STALE CODE in Tien's session — he played version A
  at 16:28 (no mouse flipper; clicks were nudges) and likely kept the tab
  open; GitHub Pages sends Cache-Control: max-age=600. Robustness fixes:
  cache-bust the whole module graph (?v=20261209e on the entry script + all
  14 static imports), a visible BUILD 20261209E stamp on the title screen,
  pointercancel/lostpointercapture/window-blur handlers release stuck
  flippers/plunger. Parent must tell Tien to hard-reload / close the old tab.
- (2) Ball stuck at flippers: genuine wedge at (140,530)/(320,530) — the
  pocket between the inlane guide end, slingshot bottom, pivot circle and
  the raised flipper; nearRaisedFlipper exempted it from auto-nudge forever.
  Fixes: inlane guides now end exactly at the pivots (no notch); flipper
  GRIP — a ball resting on a raised (held) flipper is held by static
  friction (tangential velocity damped 90% when the flipper is settled at
  active and the ball is slow), so a live catch no longer rolls into the
  pocket; anti-stuck nudge is now DIRECTED toward the flipper tip/centre
  near ANY flipper (raised: 6 s wait; lowered: 3.5 s) — a random nudge could
  push the ball back into the pocket, which made the live-catch test flaky
  (~50% fail). flipper-stuck test 10/10 PASS.
- (3) Bounce/trail: WALL_REST 0.35->0.25, target restitution 0.5->0.35, sling
  0.4->0.3, ramp/culvert rim 0.3->0.25, ROLL_FRICTION 0.12->0.18; trail now
  1 point per 4th substep, capped at 12. Drop 350 px: first rebound
  48 px (13.7%) -> 19 px (5.4%), settles 0.74 s; trail 16 pts -> 12 pts
  spanning 183-196 ms. MAX_SPEED 1400, flipper snap 60-80 ms, TIDE rules
  unchanged. bounce test ALL PASS.
- (4) Dragon ramps: Pier = ICE dragon (teal #2ec4b6, pale ice-blue belly,
  frost-white spikes, cool glow), Lighthouse = FIRE dragon (red-orange
  #e4572e, ember-gold belly, flame spikes, warm glow). Open mouth at the
  ramp entry (upper-jaw snout up the ramp, lower jaw toward the ball, mouth
  ring between them, gold eye, horns, teeth), body along the guided path
  (belly stripe offset to the inner side so the white ball keeps contrast),
  tail at the exit (tapering circles + accent fin). Rendering only;
  physics/scoring/TIDE unchanged. Shot 2 re-staged (ball on the fire
  dragon). Weakness: the heads read as a flare of the body rather than a
  distinct open-jawed head at a glance — the eye/horns/teeth are small.
- (5) Background: richer + twin-dragons theme. Skyline: ice->fire sky
  gradient, 12 stars, clouds, 7 buildings with two-tone windows (ice-blue
  left / amber right), 2 boats with lanterns, wave/scale arcs (pale blue
  ice side / warm orange fire side). Top bar: faint ice->fire wash.
  Right panel: SONG LONG twin-dragons yin-yang emblem below HIGH SCORES.
  No HUD/table/rule-card moved or resized. Background stays behind the
  playfield and score.
- (6) Space Cadet pop bumpers: the existing 3-bumper triangle
  (140,280)/(230,255)/(320,280) IS the cluster — no 4th bumper (dock,
  ramp mouths, target row leave no room). Reworked to Space Cadet style:
  dark base skirt, light ring that flares on hit, bright domed cap with
  highlight (lantern ribs removed). Kick 430->500 fixed impulse; flash
  actually wired now (b.flashUntil, sim time — the old _bumperFlash was
  never set anywhere, so bumpers never flashed). Sound already existed
  (synth.bumper). Points flat 1,000, NEVER feeds the TIDE chain (verified
  by test: chain 0->0, mult x1->x1). Bumper test ALL PASS (kick 862 px/s,
  flash set, cooldown caps at 7 hits/s). A/B: kick 430 vs 500 barely
  changes drains (48 vs 49) — the stronger kick does not drain faster;
  the avg-ball-time drop (19.9 -> 16.2 s) is the grip fixing pocket-stuck
  (balls no longer waste time wedged).
- Verified: tunnel 4/4; dock 12/12; flipper-stuck 4/4 (10/10 runs);
  bounce 2/2; bumper 4/4; bot 900 s ALL PASS (17 games, 89 balls, 49
  drains, avg ball 16.2 s, 73 bumper hits, 10 locks, 0 festivals,
  99 culvert hits, max rank Harbour Master, 31 auto-nudges, 0 tilts);
  capture ALL PASS (real-mouse ball-hit 84 px rise, real touch via CDP,
  real right-click contextmenu, plunger drag launches, 0 console errors,
  0 failed requests, 0 off-origin); main.ts twice byte-identical;
  dossier.json 1,009,775 bytes (under 1,572,864); 0 rmSync; 0 network refs.
- Weaknesses seen in the new screenshots: (1) dragon heads are subtle —
  the open mouth reads as a flare, not a distinct jawed head, at a glance;
  (2) the ball is still the smallest element in every frame; (3) the
  skyline's ice/fire split is quieter than the dragons themselves.
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.
