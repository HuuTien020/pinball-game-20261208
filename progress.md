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

## Fix round 2 (9/12 evening, session cda8a89a) — Tien playtest round 2 (5 issues) + 3 approved items + 7 pre-submission refinements

Work: 3 parallel subagents (renderer / attract+music / tests) + parent integration.
Cache-bust bumped 20261209e -> 20261209f (entry script, all 14 static imports,
ui.build, title stamp now "BUILD 20261209F — EASTERN DRAGONS").
Local HEAD before: ba5beff (fix round 1). NOT pushed, NOT submitted, NO bundle/check.

### (1) Eastern (Chinese) dragons — redrawn with full Chinese features
- drawDragonHead rewritten + drawDragonClaw new: MUCH bigger head (skull r 20 +
  snout to 54 px), dark open mouth between upper/lower jaws, teeth on both jaws,
  big bright eye with pupil/glint/brow, BRANCHING ANTLERS (beam + 2 tines per
  side, sweeping back along the neck), TWO LONG FLOWING WHISKERS (~50 px, curled
  ends), MANE of 4 flame tufts along the outer neck, CLEARER SCALES (two
  staggered rows of r 8 arcs every ~13 px along the path), a CLAWED FOOT
  (leg + foot + 3 white claws) on the mid-body segment, and a GLOWING PEARL
  with sparkle just ahead of the snout (dragon chasing the pearl).
- Ice/fire palettes and ramp paths/physics UNCHANGED (rendering only).
- Background: the 3 plain cloud ellipses are now xiangyun spiral scrolls
  (ice-teal left, gold right). SONG LONG emblem kept.
- Verified at 300 px: the two dragons still read as two distinct coloured
  serpentine bodies with heads; the gold border reads as a frame edge.
  Weakness: at 300 px the antler/whisker detail is lost — the dragons read as
  dragons, but the specifically *Chinese* features only resolve at full size.
  The ice (Pier) dragon's head is busier than the fire head (whiskers +
  antlers + teeth + mouth ring + nearby bumper + PIER label converge).

### (2) Serve randomisation — right culvert no longer dominates
- Root cause found by diagnostics: the launch is fully deterministic
  (launchBall sets vx=0, vy=-(650+power*950)); the ball bounces around the
  top-right arch and funnels down the right side into the right culvert 20/20.
- Fix: serveSpread kick in stepBall — when a freshly launched ball FIRST starts
  falling from the arch (vy>0, y<200) it gets a strong random sideways kick
  (vx += (Math.random()-0.5)*1400, ±700). It must fire at the top, not lower:
  a kick at y=320 is erased by the right-side funnel (orbit guide + right wall
  + right slingshot collect every ball to x~297). An earlier small gate kick
  while rising was REMOVED: it fired while the ball was still in the plunger
  lane and pushed it left over the gate early, so its apex sat at y~140 and
  tunnel test D went flaky (2/5 runs failed); gating it to x<405 made it dead
  code (the ball's x never drops below 405 while rising), so it was deleted.
  The spread kick alone is the randomiser.
- Right culvert mouth moved (350,395) -> (300,430): deliberately NOT under the
  Lighthouse ramp's fall lane; reachable from normal play (flipper shot, or
  rolling down centre-right) but no longer the serve's automatic destination.
- Measured (40 serves, power 0.7-1.0, no input): right culvert as first
  destination 20/20 BEFORE -> 5/40 (12.5%) AFTER; landing x at y=500 spread
  156-305 (min 156, p25 295, median 297) vs deterministic ~297 before; first
  feature hit is a target 40/40. The remaining concentration at x~296 is the
  target-row funnel (the ball falls through a gap in the target row, usually
  the right-side gap at x~302) — fundamental table geometry, not fixable with
  a velocity kick (a wider ±1200 kick made the culvert rate WORSE, 55%, via
  the dock-rim deflection into the culvert).

### (3) Slingshots — shrunk + softened, confirmed with bot numbers
- SLING_FIRE 400 -> 280; kick dirs (0.55,0.83)/(-0.55,0.83) ->
  (0.85,0.53)/(-0.85,0.53) (mostly ACROSS the table toward the other flipper,
  not straight down at the drain); faces shortened in table.js: left
  (96,458)-(150,512) -> (100,463)-(144,507), right (364,458)-(310,512) ->
  (360,463)-(316,507) (face length 76.4 -> 62.2 px, ~19% shorter). Downward
  kick component 332 -> 148 px/s; sideways 220 -> 238 px/s.
- drawSlings updated to match the new faces (was still drawing the old
  larger triangles). Slingshots visibly smaller in the screenshots.
- Bot numbers (same bot policy/seed, 900 s each; BEFORE = ba5beff, AFTER =
  working tree; sling-only control isolates the sling change):
  flipper hit -> drain within 2 s: 22.7% (99/437) BEFORE -> 18.4% (89/483)
  AFTER (-4.3 pp, -19% relative); sling-only control 23.8% -> 18.4%.
  Sling hit -> drain within 1 s: 7.2% -> 4.5% (-37% relative). Median ball
  speed after a sling kick: 646 -> 578 px/s.

### (4) Steel ball
- drawBalls re-rendered as polished steel (steelBallBody/steelBallShine):
  near-white specular offset top-left -> silver-grey -> dark steel rim, dark
  outline, crisp specular dot (drawn shadow-free). Glow halo + TIDE trail +
  shadow ellipse kept. Dock locked balls use the same steel look (r 6).
- Close-up: steel-ball-closeup.jpg at the repo root (4x CSS zoom of the
  frozen ?shot=3 state around the ball; ball large in frame, bright specular,
  silver-grey body, dark rim — unambiguously steel; red TIDE trail, culvert
  mouth + CULVERT label, LIGHTHOUSE label, fire dragon's clawed foot at the
  top edge). NOTE: the close-up is NOT in screenshots/ — the dossier caps
  screenshots/ at 4 files, so a 5th file there breaks buildDossier (found by
  main.ts failing). capture.mjs now writes it to the repo root.

### (5) Border pattern — clearer
- drawBorder (new) + cloudScroll: repeating xiangyun scroll band in muted
  gold at the extreme edges (top 0-10, bottom 710-720, left 0-10, right
  1270-1280) plus corner diamonds. Stays inside its 10 px band — clear of
  the title, score, ticker text, shot label, BUILD stamp. Visible at
  1280x720 and at 300 px (reads as a gold frame edge) without competing
  with the ball/flippers/ramps/HUD.

### (6) Shot-path reachability — every objective shootable (tests/reachability.test.mjs)
- One shared 900 s bot run (bot.test.mjs policy, seed 12345), per-destination
  counters via the sim event queue + stats.locks. ALL PASS.
- Pier ramp 18 hits (1.34/60 s), Lighthouse ramp 7 (0.52/60 s), targets:
  L #0 2 (0.15/60 s) ⚠️, A #1 24, N #2 55, T #3 58, E #4 53, R #5 78,
  N #6 74; dock locks 20 (1.48/60 s); left culvert 24, right culvert 19.
- ⚠️ Target L (#0, 86,215) nearly unreachable: 1-6 hits/900 s across 3 serve
  seeds (vs 18-88 for every other target). No flipper-shot lane (both
  flippers shoot up the middle); no ramp-exit feed (Pier exit fires
  down-right, away from #0); the Pier ramp mouth sits in the only rising lane
  below #0; the orbit guide deflects left-wall fallers rightward. Only route
  in the data is the serve (hard-left serve-spread kick). NOT fixed this
  round (would need a target-row redesign); the dock needs any 4 lanterns,
  so #0 does not block Festival. Lighthouse ramp is low (7-9/900 s) but
  clearly reachable. Per-path entry rates (same run): Pier 0.22/ball,
  Lighthouse 0.08/ball, dock 0.24/ball, left culvert 0.29/ball, right
  culvert 0.23/ball.

### (7) Attract mode (self-play demo)
- main.js attract controller + attractBot (~45 lines, reuses bot.test.mjs flip
  policy: falling ball over a flipper noticed 85%, 0-90 ms late, flip held
  ~80 ms, seeded LCG; plays the lowest ball; plunger auto-launches at power
  0.72-0.88). Trigger: 10 s with no input (key/mouse/touch/hover) on the
  title screen. Frozen ?shot= states never attract (screenshots stay
  deterministic).
- Label: DOM banner #demo-banner ("DEMO — ATTRACT MODE · PRESS ANY KEY TO
  PLAY") + a DEMO event re-pushed into the ticker every ~6 s + screen-reader
  #status. Exposed as window.__attract.active.
- Safety: attract runs on the same game object but with game.storage = null
  (saveHighs physically cannot persist) and highs/stats snapshotted at start;
  a demo game-over restarts a fresh demo and drops demo scores from the
  in-memory table. Any input exits IMMEDIATELY and is swallowed (the waking
  press never flips/plunges/starts a game) + a 500 ms guard so a wake-up click
  can't also press START. Exit restores the title screen exactly (fresh rules,
  no balls, flippers/plunger released, real highs/storage/stats restored).
- Playwright test (/tmp/attract.test.mjs, 29 checks, ALL PASS): 11.5 s idle ->
  attract starts, banner visible, demo playing, storage null; over 8 s the
  ball moved 114 px, flippers flipped 13x, score 71,000 -> 195,500, chain x3;
  forced demo drain -> fresh demo, nothing in localStorage, highs still
  defaults; KeyZ wake -> clean title (0 balls, score 0, no stuck
  flippers/plunger); Space after waking starts a real game; M mutes/unmutes;
  0 console errors / 0 failed / 0 off-origin.

### (8) Music changes by mode (game/src/audio/music.js, NEW, Web Audio only)
- Lookahead scheduler (100 ms tick, 0.3 s lookahead), triangle pads + sine
  bass + sparse pentatonic plucks, master gain 0.5, gentle attacks. NO external
  audio files, no network. Starts ONLY after the player's first interaction
  (onFirstGesture -> music.start()); setMode() switches at the next bar
  boundary. main.js picks the mode every frame from rules.festival/rules.mult.
- Themes: harbour (normal play) — slow Am-F-C-G pad, 4 s/chord, no arpeggio,
  soft pluck melody; festival (Festival multiball) — faster C-G-Am-F arpeggio,
  1.6 s/chord (~120 BPM feel), brighter; tide5 (TIDE x5) — driving Am-G-F-E
  arpeggio, 2 s/chord.
- Mute: press M to mute/unmute; #music-status indicator bottom-right once
  music has started ("♪ MUSIC ON — M TO MUTE" / "♪ MUSIC MUTED — M TO
  UNMUTE"). Exposed as window.__music.

### (9) High-score table reset + shot 4 staging fix
- Capture uses a fresh browser context per page + localStorage.clear() via
  addInitScript, so screenshots show the original table (DEFAULT_HIGHS in
  rules.js: LANTERN 250,000 / HARBOUR 180,000 / PIER 120,000 / TIDE 80,000 /
  GULL 50,000). Shots 1-3 show the original 5 names, no YOU.
- Shot 4 staging had a stale LANTERN 342,000 (not the original 250,000) —
  fixed to 250,000. Shot 4 now shows YOU 486,250 #1 (the staged game's own
  score, by design) + LANTERN 250,000 / HARBOUR 180,000 / PIER 120,000 /
  TIDE 80,000; GULL is displaced off the 5-row panel by the YOU entry.

### Verification (fix round 2, all run by the parent after integration)
- Tunnel 4/4 (5/5 runs after the serveKick removal); dock 12/12;
  flipper-stuck 4/4; bounce 2/2; bumper 4/4; reachability ALL PASS.
- Bot 900 s ALL PASS (17 games, 81 balls, 48 drains, avg ball 16.7 s,
  ramp 10, target 313, bumper 161, sling 352, flipper shots 501, max chain
  33, dock locks 12, festivals 0 — locks spread across games, same as fix
  round 1; culvert 33, rank-ups 3, max rank Harbour Master, 43 auto-nudges,
  0 tilts, worst step 49 ms).
- Capture ALL PASS (real-mouse ball-hit minVy -586, rose 79 px; real touch
  halves; contextmenu suppressed; plunger drag launches; 0 console errors,
  0 failed requests, 0 off-origin). 4 screenshots 1280x720, ≤256 KiB
  (1-cover 204,722; 2-action 204,023; 3-skillshot 200,212; 4-end 141,194)
  + close-up 44,459 B at repo root. All 5 read by the parent at full size
  and at 300 px.
- main.ts twice byte-identical; dossier.json 1,169,036 bytes (under
  1,572,864); 0 rmSync; 0 network refs in game/.
- Screenshots read: (1) cover — TIDE x3, dock open 1 steel ball locked,
  ball live-caught on left flipper, 4 lanterns lit, dragons + scales +
  pearls + border + original high scores all read; (2) Festival — 3 steel
  balls (one riding the fire dragon), TIDE x5, all 7 lanterns lit;
  (3) culvert exit — steel ball just out of the right mouth with flash ring
  + trail, "1 MORE TARGET TO OPEN" grammar correct, slingshots visibly
  smaller; (4) game over 486,250, PILOT, PLAY AGAIN, YOU #1 + original
  table; (5) close-up — steel ball unambiguously steel.
- 3 biggest remaining weaknesses (honest): (1) Target L (#0) is nearly
  unreachable (2 hits/900 s) — the far-left column has no flipper-shot lane;
  (2) at 300 px the dragons read as dragons but the specifically *Chinese*
  features (antlers, whiskers) are lost — only the coloured serpentine
  bodies + heads survive shrinking; the ice dragon's head is busier than
  the fire head; (3) the ball is still the smallest element in every frame
  (steel helps, but it is r 10 on a 460x600 table); the dock's locked steel
  ball reads dark at r 6 (dark rim dominates); the claw is subtle at
  full-frame size (reads clearly only in the close-up).
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.

## Target-L redesign + border removal (2026-12-09, ~20:00)
- PROBLEM: target L (#0, 86,215) nearly unreachable — 5 hits/900 s bot run
  (baseline re-measured; A 17, N 33, T 48, E 66, R 76, N 64). Reached only
  via serve (4) + Pier ramp exit (1). Root cause: orbit falls hug the left
  wall (x~30-34), missing L by 56 px; Pier ramp mouth (118,330) sat in the
  only rising lane below L; no flipper shot reaches y=215 directly (a hard
  shot tops out ~y=285 — targets are fed by serve + ramp exits, not shots).
- FIX: a short FLOATING deflector rail in table.js, add(54,197, 62,203) —
  an 8 px segment above L, deliberately NOT touching the left wall. A
  wall-attached rail (20,182)-(55,212) caught every wall-hugger and
  funnelled it onto L: 270-304 hits/900 s (3-4x per ball), total targets
  561-577, game far too easy. A 14 px floating rail (52,195)-(66,205) gave
  L=25 but pushed avg ball to 24.2 s / 34 drains (baseline 18.4 s / 44).
  The 8 px rail gives L=47 with balance intact. Both ends free, no pocket;
  sits left of the Pier dragon body, clear of the ramp path.
- Pier mouth move was TRIED and REVERTED: moving the mouth to (148,338)
  and re-routing the path right of x=105 left L at 5 hits — the left
  column at y=215 was already free; the mouth was not the blocker. The
  original Pier path/mouth (118,330) is restored.
- REACHABILITY (900 s, bot seed 12345 / serve seed 777, deterministic,
  re-run twice identical): L 47, A 24, N 46, T 48, E 58, R 74, N 64;
  Pier ramp 17, Lighthouse ramp 3 (within its observed 2-6 fluctuation),
  dock 14 locks, culverts 28/15. L is now mid-pack, same order as the
  others. Approaches for L: dropped from top/orbit (35), serve (10).
- BOT 900 s: 17 games, 92 balls, 49 drains, avg ball 16.2 s (fix round 2:
  16.7 s / 48 drains — balance held), locks 16, festivals 3, culvert 51,
  max rank Harbour Master (3), auto-nudges 36, tilts 0, worst step 49 ms,
  score 263,000. (No-deflector baseline for this bot config: 18.4 s /
  44 drains / 507,000.)
- FULL SUITE ALL PASS: tunnel 4/4, dock 12/12, flipper-stuck 4/4,
  bounce 2/2, bumper 4/4, reachability ALL PASS, bot ALL PASS.
- BORDER REMOVED (Tien 19:53: "bỏ viền hoa văn, nhìn không đẹp"): the gold
  xiangyun scroll band + corner diamonds are DELETED — drawBorder() and its
  drawFrame() call removed from renderer.js (cloudScroll kept: the sky
  background still uses it). No drawBorder references remain. Frame edges
  are now a clean plain edge; confirmed in all 4 screenshots.
- CAPTURE ALL PASS (Playwright, 1280x720): 0 console errors, 0 failed
  requests, 0 off-origin; real-mouse ball-hit minVy -663, rose 94 px;
  keys/mouse/touch/contextmenu/plunger all pass. 4 screenshots re-captured
  (border gone, target row changed): 1-cover 184,712; 2-action 184,171;
  3-skillshot 180,079; 4-end 119,360 (all ≤256 KiB) + close-up 44,459 B
  (byte-identical to before). All 5 read at full size and at 300 px.
- Screenshots read: (1) cover — TIDE x3, dock open 1 locked, L/A/N/T lit,
  dragons + original high scores, clean frame; (2) Festival — 3 balls, TIDE
  x5, ALL 7 lanterns lit incl. L, clean frame; (3) culvert — ball out the
  right mouth with flash, "1 MORE TARGET TO OPEN", L/A/N lit, clean frame;
  (4) game over 486,250 PILOT, YOU #1 + original table, PLAY AGAIN, clean
  frame. At 300 px the ice/fire dragon contrast reads clearly, the target
  row reads as dots, GAME OVER + score + PLAY AGAIN stay legible.
- main.ts twice byte-identical (sha 1b3dae20…); dossier.json 1,059,977
  bytes (under 1,572,864), contains all 4 new screenshot hashes; 0 rmSync;
  0 network refs in game/.
- 3 biggest remaining weaknesses (honest): (1) the ball is still the
  smallest element in every frame (steel helps, but r 10 on a 460x600
  table); at 300 px the ball is a dot and the dragon's specifically
  *Chinese* features (antlers, whiskers, scales, pearl) are lost — only
  the coloured serpentine bodies + heads survive shrinking; (2) the
  Lighthouse ramp is the least-reached feature (3 hits/900 s vs Pier 17)
  — it was already marginal (6 baseline) and the deflector did not help
  it; if it drops further it may need its own lane nudge; (3) the floating
  deflector is a subtle, slightly odd visual — a short rail floating in
  the left column with no support; at full size it reads as a guide rail,
  at 300 px it is nearly invisible, so a player cannot tell *why* balls
  drift toward L (it works, but the cause is not legible).
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.

## Pre-submission round (2026-12-09, ~20:45) — Tien approved the target-L build, 6 items

### (1) Festival effects — the Festival now glows (renderer.js only)
- Bumpers: during Festival every bumper lantern burns bright (hot cap
  gradient + shadowBlur 30-34) plus a pulsing outer ring (r+12, gold)
  around each cap — the whole triangle cluster flashes as one.
- Warmer background: a warm golden radial glow washes over the playfield
  from the dock, and the skyline sky warms to golden (ice #1c2a44 ->
  ember #5a2c08) with a golden halo around the moon.
- Dragons glowing: a wide soft halo stroke (lineWidth 46, pal.glow,
  shadowBlur 30) under each dragon body + the mouth rings flare brighter
  and wider (alpha 0.95, lineWidth 5).
- Ball halos: a soft gold glow disc + bright gold ring (r+9) around each
  live ball during Festival, shadowBlur 28 — all three multiball balls
  read at a glance.
- Light rays: 12 golden wedges radiating from the dock (alternating
  alpha 0.13/0.06), rotating slowly live, fixed when frozen; clipped to
  the table rect so they never paint the top bar/panels/ticker; plus a
  bright core glow at the dock. All effects gated on game.rules.festival
  only — physics, TIDE and Festival rules untouched.

### (2) Screenshots reordered into one game's arc (ascending score)
- shots.js: shot2 (Festival, 342,000) <-> shot3 (culvert, 215,000)
  swapped. capture.mjs SHOTS labels updated; the steel-ball close-up
  still zooms the culvert ball — its entry moved from n:3 to n:2.
- Final order, verified by reading each file: 1-cover 128,500 (TIDE x3,
  dock open 1 locked) -> 2-action 215,000 (culvert ball-out) ->
  3-skillshot 342,000 (Festival, with effects) -> 4-end 486,250
  (game over, PILOT, YOU #1).

### (3) Border — NOT re-added (Tien 19:53: "bỏ viền hoa văn")
- Verified: 0 references to drawBorder in renderer.js. The frame stays
  a clean plain edge. Confirmed in all 4 new screenshots.

### (4) Measurements (new tests: tests/sling-drain.test.mjs, tests/serve-dist.test.mjs)
- SLINGSHOTS, drain within 2 s after a sling hit, 900 s bot (bot seed
  12345, Math.random seeded 777, same policy as bot.test.mjs):
  BEFORE (ba5beff, SLING_FIRE 400, old faces/dirs): sling -> drain 1 s
  6.1% (22/362), sling -> drain 2 s 9.4% (34/362); flipper-shot control
  -> drain 2 s 11.2% (49/437).
  AFTER (current, SLING_FIRE 280, softened): sling -> drain 1 s 3.4%
  (10/297), sling -> drain 2 s 7.1% (21/297); flipper-shot control
  -> drain 2 s 9.9% (41/415).
  Read: sling->drain 2 s improved 9.4% -> 7.1% (-2.3 pp, -24%
  relative); 1 s improved 6.1% -> 3.4%. Sling hits fell 362 -> 297
  (faces ~19% shorter). Caveat: the flipper control also improved
  (11.2% -> 9.9%), so part of the gain is general ball flow (deflector,
  serve randomisation), not the sling change alone; and an unseeded
  re-run gave 10.0% for the current build, so run-to-run noise is
  ~±2-3 pp — the improvement is real but modest. (The fix-round-2
  recorded numbers used a different association — flipper 22.7% ->
  18.4% — and could not be reproduced; the paired seeded comparison
  above is the one to quote.)
- SERVE, 200 launches, power 0.7-1.0, no input (serve seed 777):
  (A) first feature touched: target N (#6) 131 (65.5%), E (#4) 33
  (16.5%), R (#5) 31 (15.5%), T (#3) 5 (2.5%) — a target first in
  200/200 (the serve drops through the target-row funnel; matches the
  fix-round-2 "first feature hit is a target 40/40").
  (B) first sink (culvert entered / drain): drain 175 (87.5%), right
  culvert 15 (7.5%), left culvert 9 (4.5%), still in play 1 (0.5%).
  Right culvert as first sink 7.5% vs 12.5% on the 40-serve sample in
  fix round 2 (small-sample noise, same order).
  Landing x at y=500 after the arch fall (n=175): min 155, p25 275,
  median 296, max 305 (fix round 2: 156-305, median 297 — unchanged).

### (5) Dragon antlers bigger (done — time remained)
- drawDragonHead antlers: lineWidth 4.5 -> 6, beam reach P(28,±26) ->
  P(34,±32), tines longer (to ±38/±42). They now read as branching
  antlers at a glance. Render-only; all 4 shots re-captured after.

### Verification (item 6)
- Tunnel 4/4; dock 12/12; flipper-stuck 4/4; bounce 2/2; bumper 4/4;
  reachability ALL PASS (L 47 — same order as the others; Pier 17,
  Lighthouse 3, dock 14 locks, culverts 28/15).
- Bot 900 s ALL PASS (13 games, 68 balls, 36 drains, avg ball 22.9 s,
  ramp 19, target 328, bumper 179, sling 286, flipper shots 451, max
  chain 84, locks 13, festivals 2, culvert 38, rank-ups 3, max rank
  Harbour Master, auto-nudges 51, tilts 0, worst step 41 ms). Note: bot
  runs vary (unseeded Math.random) — the target-L round measured 16.2 s
  / 49 drains; this run 22.9 s / 36 drains; both pass all checks.
- Capture ALL PASS (Playwright 1280x720): 0 console errors, 0 failed
  requests, 0 off-origin; real-mouse ball-hit, keys/mouse/touch/
  contextmenu/plunger all pass. 4 screenshots 1280x720, ≤256 KiB
  (1-cover 184,958; 2-action 180,311; 3-skillshot 190,925; 4-end
  119,360) + close-up 44,839 B at repo root.
- main.ts twice byte-identical (dossier sha 2b836636… both runs);
  dossier.json 1,069,595 bytes (under 1,572,864), contains all 4 new
  screenshot hashes; 0 rmSync; 0 network refs in game/.
- Screenshots read at full size and at 300 px: (1) 128,500 TIDE x3 dock
  open 1 locked, L/A/N/T lit, antlers bigger on both dragons; (2)
  215,000 culvert ball-out with flash, "1 MORE TARGET TO OPEN"; (3)
  342,000 Festival — rays, warm golden table + sky, glowing dragons,
  flashing bumpers with outer rings, gold halo rings on all 3 balls,
  all 7 lanterns lit, TIDE x5; (4) 486,250 game over PILOT YOU #1 +
  original table. At 300 px the Festival shot reads as the warm golden
  one of the four; scores, TIDE pills, lantern dots and GAME OVER stay
  legible; the close-up shows the steel ball unambiguously.
- 3 biggest remaining weaknesses (honest): (1) the ball is still the
  smallest element in every frame; at 300 px the dragons' specifically
  *Chinese* features (antlers, whiskers, scales, pearl) are lost —
  only the coloured serpentine bodies + heads survive shrinking; the
  Festival warmth/glow DOES survive at 300 px; (2) the Lighthouse ramp
  is the least-reached feature (3 hits/900 s vs Pier 17) — unchanged
  across rounds, marginal but reachable; (3) in the Festival shot the
  mid-table ball (near the culvert) sits close to the CULVERT label and
  the light rays wash the lower table slightly pale — the rays are
  visible but they lighten the playfield where the ball travels.
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.
