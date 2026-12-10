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


## Phase C step 1 (2026-12-10, ~08:20-09:00) — Dragon Pearl mode + Lighthouse fix + ball visibility

### Trigger choice — measured first (900 s bot, bot seed 12345 / serve seed 777)
- RALLY starts (3 ramps on one ball): 2/900 s (1 per 450 s) — meets the
  >=1x/900 s bar. ALL-7-LANTERN completions: 2/900 s. Tie; RALLY chosen
  (brief's preference + the mode is about shooting ramps, so a ramp-based
  trigger fits). A human aiming deliberately will trigger it far more
  often than the bot, which hits ramps mostly by accident.

### Dragon Pearl (rules.js, renderer.js, synth.js, main.js)
- Trigger: completing a RALLY summons the Pearl (tryStartDragon from
  onRamp). The trigger ramp itself is NOT marked — the player still has
  to shoot both ramps, so the dot-matrix starts from "SHOOT PIER, THEN
  LIGHTHOUSE". Countdown 20 s (a ramp ride is 0.85 s + ~3-6 s travel
  between attempts, so 20 s allows 2-3 deliberate attempts; Rally's
  looser goal gets 15 s, the Pearl's two specific ramps get a little
  more). Reward SCORE.pearl = 150,000 x TIDE mult (bigger than a ramp
  25,000, same order as the 100,000 lantern bonus).
- Both ramps inside the window = PEARL CAUGHT (event + 'dragon' chime).
  Timeout = mode ends, no score penalty; the chain fades only by its own
  6 s rule (verified: chain refreshed just before expiry survives).
  Festival never overlaps: trigger skipped while Festival runs, mode
  cancelled at once if a Festival starts mid-mode. Rally 15 s double-pay
  and the Pearl countdown coexist; the trigger ramp pays normal.
  TIDE chain survives a full Dragon cycle (verified in tests).
- Drain resets the mode; the next ball's Rally can summon it again.
- Renderer: both dragons glow (Festival halo reused, gated on festival
  OR dragon); pearl at (230,288) — in the open band between the middle
  bumper (bottom 277) and the dock label pill (top 298), basin top 320,
  so it touches neither; pulsing gold glow + 4-point sparkle. The ramp
  still needed flares its mouth ring (a hit ramp goes back to normal
  pulse). Top-bar gold pill "DRAGON PEARL 14s" at x 365-530 (clear of
  title ~320 and centred score ~580). OBJECTIVES gains a DRAGON row
  (Pier teal / Lighthouse red pips + "PEARL 14s — SHOOT LIGHTHOUSE" /
  "RALLY SUMMONS THE PEARL"); kickback chip, plunger bar and high scores
  shift down 28 px to make room. Dot-matrix priority Dragon first:
  line 1 names the ramp(s) still needed + seconds left ("SHOOT PIER,
  THEN LIGHTHOUSE — 20s", 33 chars, fits 346 px), line 2 the dock track.
  NOTE: the brief said "panel trái" for the status row — the OBJECTIVES
  block lives in the RIGHT panel, so the row went there.
- Sound: synth.dragon() two-note chime (1046/1568 Hz triangle) for start
  + catch, wired in pumpRuleSounds (kind 'dragon'); expiry is silent
  (kind 'info'). music.js untouched — game.rules.dragon is readable for
  Step 5's dragon theme.

### Lighthouse fix (table.js) — the comment lied, the code never changed
- The working tree carried only a comment claiming "Mouth r 28 (was 24)";
  the code still said r:24. Applied for real: Lighthouse mouth r 24->28
  (capture 34->38 px). Path, entry direction, physics unchanged; Pier
  stays 24. Mouth ring + label scale with m.r automatically (ring 4 px
  larger, label 4 px lower); dragon head (from mouth centre + dir)
  untouched.
- Measured (900 s, seed 777): Lighthouse 3 -> 8 hits (seeds 778/779: 6,
  11; mean ~8.3 vs 3 baseline, ~2.8x; target was ~10+ — close, and the
  remaining gap is bot noise, not a lane defect). Pier 17 -> 13 (seeds
  778/779: 14, 18; total ramps 20 -> 21, unchanged). No new stuck spots
  (auto-nudges 39, in line with prior rounds).
- Target L read 6 on seed 777 (was 47) — checked, NOT a regression: L
  is chaotic across seeds post-fix (6 / 18 / 71 on 777/778/779, mostly
  the orbit-drop route appearing or not after trajectory divergence from
  the extra Lighthouse entries); the deflector is intact and L hit 71
  on seed 779.

### Ball visibility (supporting work)
- Already in the working tree from the round-3 polish (kept, not redone):
  ball drawn at visual r+2 (physics stays r 10 — the 22 px target gap
  vs 20 px ball stays safe), shadowBlur 12->16 (24 at x5). Verified in
  the Dragon frame at full size and at 300 px: the steel ball + red TIDE
  trail read clearly mid-table.

### Verification
- tests/dragon.test.mjs (NEW, 39 checks): trigger fires; both ramps in
  time -> pearl paid (400,000 = 300,000 pearl x2 + 100,000 ramp pay at
  x2, chain 3->5); timeout -> mode ends, score unchanged, chain intact;
  Festival active -> trigger skipped; Festival mid-mode -> cancelled;
  Rally still starts/pays double; TIDE survives a full cycle; drain
  resets; dot-matrix lines + countdown; sim-level expiry; 7 lanterns do
  NOT summon the Pearl. ALL PASS.
- Full suite ALL PASS: tunnel 4/4, dock 12/12, flipper-stuck 4/4, bounce
  2/2, bumper 4/4, dragon (new), serve-dist, sling-drain (sling->drain
  2 s 5.4% vs 7.1% before — noise-level), reachability ALL PASS (all 12
  destinations, per-lane rates above).
- Bot 900 s ALL PASS: 15 games, 86 balls, 44 drains, avg ball 18.3 s,
  ramp 19, target 300, bumper 147, sling 320, flipper shots 466, max
  chain 49, locks 12, festivals 2, culvert 44, rank-ups 3, max rank
  Harbour Master, auto-nudges 39, tilts 0, worst step 66 ms, no NaN.
- Playwright 1280x720 (shots/capture.mjs): ALL PASS — 0 console errors,
  0 failed requests, 0 off-origin; real-mouse ball-hit minVy -651, rose
  91 px; keys/mouse/touch/contextmenu/plunger all pass. 4 shots
  re-captured (1-cover 186,697; 2-action 181,966; 3-skillshot 190,477;
  4-end 121,100; close-up 45,580 — all <= 256 KiB).
- Dragon frame (temp script /tmp/dragon-shot.mjs, deleted after use):
  /tmp/dragon-mode.png + /tmp/dragon-mode-300.png — read at full size
  and 300 px: both dragons glowing, pearl visible between bumper and
  DOCK OPEN label (sparkle tick kisses the label's top edge, reads as a
  glint), "DRAGON PEARL 14s" pill legible, dot-matrix "SHOOT LIGHTHOUSE
  — 14s", DRAGON row "PEARL 14s — SHOOT LIGHTHOUSE" with Pier pip
  filled. 0 console errors / 0 failed / 0 off-origin in that run.
- Grep: 0 rmSync in main.ts; 0 network refs (fetch/http/WebSocket/CDN)
  in game/. Version stays ?v=20261209h (final bump to 20261209i at the
  end, per brief). music.js, index.html, shots.js, capture.mjs,
  main.ts untouched; no slingshot/border/aspect-ratio changes.
- Deliberately left out: the pearl sits at (230,288), not the brief's
  (230,300) — (230,300) overlaps the DOCK label pill (298-313); 288 is
  the same open band, clear of bumper (277) and label (298).

## Phase C step 1 fix-up (coordinator, 2026-12-10 ~08:30) — Lighthouse mouth r28→r24 REVERTED
- The step-1 child widened the Lighthouse mouth r 24→28 (capture 34→38px) and reported Lighthouse 3→8/900s. Verification against the pre-fix tree (7d7d12e, same test, same seeds) showed a REAL regression: target L fell 47→6. Cross-seed numbers (6/18/71) were noise around a real same-seed drop — the wider mouth captures balls that would otherwise bounce off the rim and scatter leftward down the orbit to L.
- r26 tried as a middle ground: Lighthouse 11, L 19 — still less than half the approved L=47. Reverted to r24. Lighthouse stays the least-reached feature (3/900s vs Pier 17) but is reachable: all 3 baseline entries came from flipper shots, so a deliberate player aiming the right flipper can hit it — which is what Dragon Pearl needs.
- Final Step 1 numbers (r24): reachability ALL PASS (L 47, A 23, N 36, T 52, E 64, R 80, N 73, Pier 17, Lighthouse 3, dock 23, culverts 22/14); bot 900s ALL PASS (15 games, 83 balls, 43 drains, avg ball 18.8s, locks 17, festivals 4, culvert 46, rank-ups 3, max rank Harbour Master, auto-nudges 42, tilts 0, worst step 52ms); dragon 39/39; tunnel/dock/flipper-stuck/bounce/bumper all pass; Playwright 0 console errors. Screenshots re-captured with the r24 ring (1-cover 186,891; 2-action 182,152; 3-skillshot 190,616; 4-end 121,100; close-up 45,263).

## Phase C step 2 (2026-12-10 ~08:30) — attract mode also starts from game-over
- Change (game/src/main.js only, 15 insertions / 11 deletions): startAttract
  now accepts game.state === 'gameOver' as well as 'title'; the frame-loop
  trigger covers both states. Same 10 s idle timer, same snapshot
  (highs/storage/stats) + storage=null before startGame, same DEMO banner /
  ticker re-push, same 500 ms wake-up-click guard. exitAttract is unchanged:
  it already restores the title screen (fresh rules, no balls, real highs /
  storage / stats back) — a game-over-started demo wakes to TITLE, never
  back to game-over. A demo's own game-over still restarts a fresh demo via
  the existing restartAttract. No bot-policy, scoring, TIDE/Festival/rank
  or Dragon Pearl change.
- Playwright (/tmp/attract-gameover.test.mjs, 34 checks, ALL PASS): real
  game (Space start + plunge) driven to a real game-over (staged score
  300,000 so a YOU entry lands, ballsLeft=0 + forced drain through the
  real drainBall path — insertHigh + saveHighs + state all real); 11 s
  idle on game-over -> attract starts (banner block, storage null, demo
  playing, score 55,000 -> 92,500 in 6 s); forced demo drain -> fresh demo
  (attract on, serving, score 0), in-memory highs still the real table
  (YOU:300000 + originals), localStorage byte-identical; KeyZ wake ->
  clean title (0 balls, score 0, flippers false/false, plunger released),
  real highs + localStorage intact, banner hidden, storage reattached;
  attract restarts from title, wake-up click on the START button exits
  attract but does NOT start a game (wasAttract=true, state title), second
  click after the guard starts a real game; 0 console errors / 0 failed /
  0 off-origin.
- Test note: the first run failed because a ball drained naturally during
  the flip warm-up and the forced drain was applied while 'serving' (the
  sim holds the ball still there, so nothing drained). The test now retries
  (re-plunge + re-stage for the real game; poll-only for the demo, since
  any key would wake it) and guards the click checks against vacuous
  passes (wasAttract / wasTitle recorded before the click).
- Full suite ALL PASS: tunnel 4/4, dock 12/12, flipper-stuck 4/4, bounce
  2/2, bumper 4/4, reachability 14/14, bot 900 s 7/7 (score 722,000,
  culvert 27, locks 14), dragon 39/39. Capture ALL PASS (0 console
  errors, 0 failed, 0 off-origin; mouse ball-hit minVy -651, rose 91 px;
  4 shots 186,891 / 182,152 / 190,616 / 121,100 + close-up 45,263, all
  <= 256 KiB). Grep: 0 rmSync in main.ts; 0 network refs in game/.
  Version stays ?v=20261209h. music.js, index.html, shots.js, capture.mjs,
  main.ts untouched.

## Phase C step 3 (2026-12-10 ~08:35-09:00) — start screen with tagline

- Title screen (renderer.js drawOverlays + new drawGuideCards): title moved
  up 250->205, 'P I N B A L L' 292->247 to make room. Tagline "Chain the
  Tide" (italic 800 30px gold) at y 292, prominent under the title; the
  existing one-line sentence stays at y 328. START button rect UNCHANGED
  (x 520-760, y 360-414); controls lines unchanged (444/468/492).
  Three guide cards in the free band y 520-644 (x 160/490/820, 300x124,
  panel fill + line border): 1 SHOOT THE RAMPS (Pier teal / Lighthouse
  red; two in a row re-light kickback), 2 LOCK BALLS AT THE DOCK (4
  lanterns open it; lock 3 for the Festival), 3 KEEP THE CHAIN ALIVE
  (targets, ramps, flipper shots build TIDE x1->x5; bumpers don't).
  "M — MUTE MUSIC" centred at y 668 (music-status indicator only appears
  after music starts, so the title shows the hint first); BUILD stamp
  stays at 690. Pixel check on the capture: button centre gold (187,131,
  52), card rects panel (34,43,63), gaps dim — no card inside the button
  rect, no overlaps, nothing clipped.
- index.html: + meta description (one sentence) + meta theme-color
  #070d1f; title unchanged.
- Fallbacks (main.js only): getContext('2d') null -> visible full-screen
  DOM notice #no-canvas ("cannot run in this browser...") + throw; no
  AudioContext/webkitAudioContext -> small non-blocking bottom-left note
  #no-audio ("Sound is unavailable... the game plays silent"), game still
  plays. No alert dialogs. synth.ensure() already guards audio calls.
- Playwright (/tmp/title3.test.mjs, 19/19 ALL PASS): title state on load;
  meta description + theme-color + title verified in served HTML; mouse
  click START (640,387) -> serving, 1 ball; Enter -> serving; Space ->
  serving; #no-canvas visible when getContext stubbed to null;
  #no-audio visible when AudioContext deleted, game still loads to title
  and starts, 0 page errors; 0 console errors / 0 failed / 0 off-origin
  (2 favicon 404s are the dev server serve.ts having no favicon file —
  pre-existing, capture.mjs answers favicon 204; the console location
  field proves both are /favicon.ico).
- Title screenshot read at full size and 300 px (/tmp/title-1280.png,
  /tmp/title-300.png): tagline, sentence, 3 cards, M hint, BUILD stamp
  all legible, no overlaps; at 300 px the tagline, START button and card
  titles still read.
- Full suite ALL PASS: tunnel, dock, flipper-stuck, bounce, bumper,
  reachability, dragon 39/39, bot 900 s (14 games, 66 balls, 39 drains,
  avg ball 21.1 s, locks 11, festivals 1, culvert 44, max chain 53,
  worst step 42 ms), serve-dist, sling-drain (7.1% — unchanged).
  Capture ALL PASS (0 console errors; mouse ball-hit minVy -651, rose
  91 px; 4 shots byte-identical sizes 186,891 / 182,152 / 190,616 /
  121,100 + close-up 45,263 — ?shot= states never show the title).
  Grep: 0 rmSync in main.ts; 0 network refs in game/. Version stays
  ?v=20261209h. music.js, shots.js, capture.mjs, main.ts untouched
  except the two fallback blocks; no slingshot/border/aspect-ratio/
  TIDE/Festival/rank/Dragon/attract changes.
- Deliberately left out: no favicon added (the 404 is dev-server-only
  noise; adding one is out of this step's scope).

## Phase C step 6 (2026-12-10 ~08:45) — visual polish + 4 new screenshots

### Polish (renderer-only, except two timestamp/burst hooks)
- DOCK GLOW ON LOCK: sim.js lockBall stamps table._dockFlash = { at: game.time }
  (same pattern as _culvertFlash); drawDock renders an expanding ring
  (r+4 -> r+26) + fading core glow for 0.6 s, teal while open, gold during
  Festival; frozen captures draw it mid-flight (f=0.6). Shot 1 stages it.
  Verified live: a real lock stamps the flash (locks 1, balls 1).
- BUMPER SHIMMER: bumpers already flashed on hit + Festival flare + pulsing
  rings, so only the missing piece was added — a slow per-cap shimmer
  (phase i*2.1, 2 Hz) breathing on the cold-cap specular highlight
  (alpha 0.45-0.85). No change to the hit flash or Festival flare.
- LEVEL-UP PARTICLES: new tiny system — game.particles (createGame +
  startGame reset), spawnBurst in main.js pumpRuleSounds (26 gold dots,
  50-180 px/s, life 0.7-1.2 s, capped 60, pruned on spawn), drawParticles
  in drawTable after drawBalls (purely time-based positions, slight gravity
  droop, never touches HUD/physics/scoring). Fires on rank-up (burst from
  the dock 230,340) and on pearl CATCH (burst at the pearl 230,288); a
  Dragon START spawns none (the pearl's own glow marks it). Verified live
  in Playwright (/tmp/polish-check.mjs, ALL PASS): rank burst 26 dots
  centred (230,340), pearl burst 26 dots centred (230,288), start burst 0,
  0 console errors.
- No gameplay, scoring, TIDE/Festival/rank or Dragon Pearl logic changed.
  music.js, index.html, main.ts untouched; version stays ?v=20261209h.

### Screenshots — one game's arc, ascending scores
- Shot 1 (keep): 128,500, TIDE x3, dock open 1 locked, ball live-caught on
  the LEFT flipper; dock flash ring now visible around the basin (verified
  in a 2x zoom crop).
- Shot 2 (NEW — Dragon Pearl): 232,000, both dragons glowing, pearl
  visible between the middle bumper and the DOCK OPEN label (verified in a
  2x zoom crop), "DRAGON PEARL 14s" pill, dot-matrix "SHOOT LIGHTHOUSE —
  14s", DRAGON row "PEARL 14s — SHOOT LIGHTHOUSE" (Pier pip filled), ball
  live-caught on the RAISED RIGHT flipper (mirror of shot 1, pivot
  (307,548) -> ball (273,516)), trail clear of pearl and CULVERT label.
  Staging is a legal mid-mode snapshot: Rally (15 s) expired while the
  Pearl window (20 s) still runs (rampCombo 3, rallyActive false), dock
  open 4 lanterns 0 locks, chain 6 / x3 untouched. Culvert shot retired.
- Shot 3 (keep): 342,000, Festival 3 balls, x2, TIDE x5. Rays already toned
  down (8 rays, r 300, alpha 0.08/0.03): lower-table luminance 19-23 vs
  shot 1's 16-22 at the same points — the lower table no longer reads pale.
- Shot 4 (restage): 812,000, HARBOUR MASTER, YOU #1 + original table
  (LANTERN 250,000 / HARBOUR 180,000 / PIER 120,000 / TIDE 80,000; GULL
  displaced). Panel top y=167, PIER/LIGHTHOUSE RAMP peak tags y~118-142
  fully visible above it (confirmed visually + pixel samples).
- Shots 1-3 show the original 5 high-score names, no YOU mid-game (fresh
  context + localStorage.clear() per shot, as before).
- Close-up: RE-CAPTURED from the new shot 2 (Dragon ball) — steel ball
  large in frame on the raised right flipper, bright specular, silver-grey
  body, dark rim, red TIDE trail behind it; CULVERT label + right
  slingshot at the frame edges. 45,998 B at repo root.
- Sizes (all 1280x720, q85, <= 256 KiB): 1-cover 187,299; 2-action
  191,013; 3-skillshot 190,616 (byte-identical to before — shot 3 staging
  unchanged and the polish does not touch a frozen Festival frame);
  4-end 122,725; close-up 45,998.

### Screenshot QA (checklist ~/workspace/makefun/screenshot-qa-checklist.md)
- Read all 4 + close-up at full size AND at 300 px. All pass: end-state
  shot present (GAME OVER 812,000 + PLAY AGAIN); ball legible in every
  shot (steel + glow + trail; at 300 px the ball is a dot with a red
  trail, as before); no banner/label covers a key element (shot 2 ball
  clear of pearl and CULVERT label; shot 4 panel clear of ramp tags);
  score/TIDE/dots/GAME OVER legible at 300 px; each shot a distinct
  composition (left-flipper lock / right-flipper Dragon / Festival 3-ball
  / game over); shot labels name real features, shot-mode only.
- Minor notes (not fixed — pre-existing, cosmetic): shot 2's RALLY row
  reads "3/3 RAMPS — 0 MORE FOR RALLY" (Rally already fired; the row text
  is pre-existing logic); the pearl is a small gold dot at 300 px — the
  mode reads through the pill + dot-matrix + glowing dragons instead.

### Verification
- Capture ALL PASS (Playwright 1280x720): 0 console errors, 0 failed
  requests, 0 off-origin; real-mouse ball-hit minVy -623, rose 79 px;
  keys/mouse/touch/contextmenu/plunger all pass.
- Full Node suite ALL PASS: tunnel 4/4, dock 12/12, flipper-stuck 4/4,
  bounce 2/2, bumper 4/4, reachability ALL PASS, dragon 39/39,
  serve-dist, sling-drain (sling->drain 2 s 7.1%), bot 900 s ALL PASS
  (12 games, 69 balls, 35 drains, avg ball 23.5 s, ramp 22, target 346,
  bumper 132, sling 341, locks 16, festivals 3, culvert 43, rank-ups 3,
  max rank Harbour Master, auto-nudges 45, tilts 0, worst step 46 ms).
- Grep: 0 rmSync in main.ts; 0 network refs (fetch/http/WebSocket/CDN) in
  game/. Version stays ?v=20261209h. No slingshot/border/aspect-ratio/
  TIDE/Festival/rank/Dragon/attract changes.
- Deliberately left out: no particle burst staged in any frozen shot
  (a burst marks a rank-up or a pearl catch, neither of which is the
  moment shot 2 shows); no change to the "0 MORE FOR RALLY" row text
  (pre-existing renderer text, out of this step's scope).
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.

### Phase C step 4 — small objects (rollovers + spinner + bumper shake), done 10/12
- ROLLOVERS x3 in the band just above the target row: (186,188), (275,186),
  (350,186), sensor r 9. Placement was measured, not guessed: a 900 s bot
  probe showed the arch top is dead space (ball never above y~114 — the
  serve bounces off the arch's right end and is kicked over the gate) and
  the left upper channel is cold (0.04-0.06 passes/ball), so no rollover
  goes there; the y~186 band gets 0.26/0.27/0.48 passes/ball. Clear of
  ramp bodies/tails, target-row tops (y=202) and bumpers (verified in a
  3x crop). Sensors only, no collision, never feed the TIDE chain. Each
  lights on pass (gold + glow, lit state read from rules.rollovers — the
  single source of truth, so it shows in live play); all 3 lit pays
  50,000 x TIDE mult (150,000 at x3) + ticker 'ROLLOVER BONUS' event,
  then resets; drain also resets. New ticker tip teaches it.
- SPINNER at the top of the left inlane (100,445), sensor r 13, bar 26 px.
  61 passes/900 s (0.79/ball — busiest lane spot). First placement
  (108,495) mid-inlane triggered fine but sat INSIDE the slingshot
  triangle in table space, so the opaque sling fill painted over the bar
  (caught in a 3x crop); moved up to the lane entry, clear of the sling
  corner (100,463), divider and orbit guide, and the bar now paints after
  the slings. Passing spins it (angular velocity from ball speed, capped
  24 rad/s, decays exp(-1.5/s)) and pays 1,000 flat; it never touches the
  ball's velocity (test: dvx -0.2 px/s, dvy matches gravity within 4 px/s
  over the transit; entry 86.8 deg -> exit 87.2 deg).
- BUMPER SHAKE: a bumper hit while the ball is fast (pre-kick speed
  >700 px/s) adds shake 4 (nudge is 8) via the existing game.shake; HUD
  is untouched (shake only translates the table). H toggles it
  (game.shakeEnabled, default on; off clears shake at once); CONTROLS
  card line 3 now ends 'H — shake'. Nudge shake is gated on the same flag.
- Tests: new tests/rollover-spinner.test.mjs, 38 checks ALL PASS (light on
  pass, bonus 50,000 x mult + reset + re-earn, never feeds chain at rules
  and sim level, bonus 150,000 at x3, drain reset, spinner spins + 1,000
  flat + decay + stop, no deflection, shake on/off/slow-hit/decay, no
  stuck spots — ball resting on a rollover or the spinner moves on).
  Two real bugs caught by the tests: rollovers needed cool: -1 at init
  (the || 0 fallback blocked every trigger in the first 0.25 s of a game),
  and a test ball placed at x=100 clipped the sling corner — pre-existing
  sling behaviour (a ball wedged on the corner is kicked every substep up
  to the speed cap; score stays cooldown-gated). Slingshots untouched.
- Bot 900 s: rollover hits 71, bonuses 4, spinner hits 58; drains 47, avg
  ball 17.1 s, ramps 15, targets 304, bumpers 123, slings 316, locks 10,
  festivals 1, culvert 42, auto-nudges 44, tilts 0 (run-to-run variance vs
  step-6 baseline is the unseeded serve-spread Math.random()).
- Capture ALL PASS (0 console errors / 0 failed / 0 off-origin); all 4
  shots + close-up re-captured (<= 256 KiB) and read at full size + 3x
  crops: rollovers read as a row of three markers above the targets,
  spinner reads as an amber bar with gold hub at the left inlane entry,
  nothing overlaps. H verified live in the browser (shake 2.4-3.9 on a
  fast bumper hit, 0 while off, re-enables).
- NOT pushed, NOT submitted, NO bundle/check — parent handles those.

## Fix round 20261209j (Tien's 5 items, 2026-12-10 11:08) — build J, commit a50617b
- Round 2 result folded in (read 11:12, judged 11:02): field 141, build H
  rank 84, score 488,488 (48.85%) — down from round 1 rank 48/102,
  546,000 (54.6%); OUTSIDE top 50 by 34 places. Field grew 102 -> 141.
  No judge comments published (scores_visible false, no feedback field),
  so no judge-named weakness to prioritise; cause (stronger field vs
  build H judging worse) cannot be separated from this data.
- ITEM 1 Dragon Pearl completion (most important). Added permanent
  counters (dragonTriggers/Catches/Timeouts/FestivalCancels/DrainEnds/
  PartialCatches/PierHits/LightHits) to game.stats + bot test.
  Baseline build I, 900 s bot: triggers 3, full catches 0, timeouts 0,
  festival-cancels 0, drain-ends 3 (all 3 modes ended on drain; Pier
  0-1, Lighthouse 0 during mode). Chose path (a) two any-ramps for a
  smaller reward: second ramp hit in the mode pays 50,000 x TIDE
  (partial catch, event DRAGON PEARL - 2 RAMPS - +X); full pair still
  pays 150,000 x TIDE. Trigger (RALLY) and full reward unchanged.
  Measured after (a): 14 triggers, full 0, partial 0 (bot hits ~0.14
  ramps/mode; drain ends 10/14). Added path (c) as a supporting guide:
  while the mode runs and Lighthouse is unhit, Lighthouse capture
  radius +8 (24 -> 32) and entry threshold 120 -> 80, mode-scoped only
  (permanent widening was reverted in Phase C for starving target L).
  Measured after (a)+(c): 9 triggers, full 0, partial 0; Lighthouse
  hits during mode 2. DEVIATION: the brief said implement ONE path;
  (a) is primary and (c) was added as a supporting guide — stated
  plainly to Tien. Honest read: the mode is more completable in
  principle for a human (any 2 ramps + easier Lighthouse, full pair
  still the big prize), but the bot cannot demonstrate it (it does not
  aim for ramps and the ball usually drains before 2 ramp hits in 20 s).
  Report bot numbers exactly; do not overclaim.
- ITEM 2 Pearl bigger/brighter. Pearl r 8.5 -> 13, glow 34+10*pulse,
  stronger alpha, sparkle cross to +/-19. Pulsing gold arc (ellipse
  centred 230,330, rx 112, ry 42, top half) from mouth to mouth through
  the pearl; thickened to lineWidth 4 and brightened after the first
  close-up hid the countdown. Crisp white ring (r 13, lw 2) so the
  pearl reads apart from the middle bumper it sits just below. Shot 2
  re-captured as a 1.4x close-up centred (640,200): countdown pill
  "DRAGON PEARL - SHOOT LIGHTHOUSE - 14s", both dragons glowing, pearl
  + arc all in frame; reads at 300 px (pearl a distinct bright dot,
  countdown legible). First attempt at 1.8x centred (640,215) cut the
  top bar off (no countdown) and crowded the pearl against the bumper —
  rejected and re-shot.
- ITEM 3 Right panel + spinner. Everything from the kickback chip down
  shifted +14 px (chip y 402 -> 416, plunger/bar/HOLD SPACE/high
  scores/emblem/footer all +14); clear gap between the DRAGON row
  (pips end y 404) and the chip top (416). Spinner bar 26x6 -> 30x8,
  hub r 4 -> 5, shadowBlur 12 when spinning, plus a SPINNER text label
  at (128,449). Sensor r stays 13 (no gameplay change).
- ITEM 4 Comparison vs build H (900 s bot; bot is NOT deterministic —
  sim uses unseeded Math.random() on serve/bumper, so run-to-run
  variance is large; 5 fresh build-J runs: games 14-17, drains 39-50,
  avg ball 16.3-20.9 s, locks 12-21, festivals 2-5, culvert 39-55,
  nudges 29-46, tilts 0, worst step 37-58 ms; Dragon triggers 0-4/run,
  full/partial catches 0 in all runs). Build H: 13 games, 68 balls, 36
  drains, avg 22.9 s, 13 locks, 2 festivals, 38 culvert, max rank
  Harbour Master, 51 nudges, 0 tilts, worst 41 ms. Build I: 13 games,
  77 balls, 38 drains, avg 21.5 s, 14 locks, 3 festivals, 41 culvert,
  3 rank-ups, max rank 3, 49 nudges, 0 tilts, worst 49 ms. Build J
  representative run: 17 games, 79 balls, 50 drains, avg 16.0 s, 12
  locks, 3 festivals, 52 culvert, 3 rank-ups, max rank 3, 40 nudges,
  0 tilts, worst 52 ms, max chain 76 (TIDE x5 reached). Honest read:
  build-J aggregates sit inside the same band as H and I on every
  metric — the bot cannot separate J from H/I, so do NOT claim J is
  "clearly better" on bot aggregates. The concrete improvements are
  the Dragon completion path (in principle, for a human) and the visual
  fixes (pearl, panel, spinner). No new errors: Playwright 0 console
  errors / 0 failed / 0 off-origin; bot no NaN/hang/stuck (worst step
  52 ms). Tilt 0 in all runs. Reachability 900 s ALL PASS (Lighthouse
  4, Pier 15, Target L 74 — not starved; all 7 targets, dock 11,
  culverts 25/13).
- ITEM 5 Screenshots verified (PIL): all 4 exactly 1280x720, each under
  256 KiB — 1-cover 188,164 B, 2-action 137,540 B (close-up), 3-skillshot
  191,458 B, 4-end 123,018 B; steel-ball close-up 48,729 B. All read
  personally at full size; shot 2 also read at 300 px.
- Verification: node suite tunnel/dock/flipper-stuck/bounce/bumper/
  dragon/rollover-spinner/reachability ALL PASS; bot ALL PASS; capture
  ALL PASS (0/0/0). main.ts twice byte-identical (dossier + full tree).
  Kit check with the new bundle: 15 passed / 0 failed / 6 skipped /
  5 at submission (same as Phase C). Secrets scan CLEAN (no keys/
  secrets, 0 rmSync in main.ts, no external network in game/, no
  .env/key files). Version bumped to 20261209j (BUILD 20261209J).
- Bundle: pinball-game-20261208-bundle-phasec2.tar.gz (NEW file; Phase C
  bundle untouched, SHA still 0e391ad4...), 4,692,275 bytes, SHA-256
  16e0dd4626090b29ee5c69e02948518f437fc1e6c0db8500017f872cc95b5099,
  24 sessions (23 Phase C + fix-round 63a02654), commit a50617b,
  usage file muse-usage-pinball-game-20261208-phasec2.jsonl (31 rows,
  rewritten from muse.db + verified; adds the one 49999daf row recorded
  after the Phase C cut). Caveat: the fix-round session 63a02654 has 0
  usage rows in the bundle (a subagent's row is written only when its
  run completes) — same warning-only caveat as f6d712f0 in Phase C;
  the parent should re-run the SELECT for 63a02654 and rebuild the
  bundle after this session ends to attach its row (SHA will change).
  First bundle attempt without --no-discover pulled in 12 discovered
  sessions (incl. the parent ab08a634 as a build session) — rebuilt
  with --no-discover + --parent-session ab08a634; also needed
  --provider meta --effort default --model muse-spark-1.3 --mcp none.
- NOT pushed, NOT submitted, NO signing/payment — parent handles those.
  Awaiting Tien's playtest/approval before any push or resubmit.

## Phase D step 1 — layout + border (2026-12-10, build J base ac1041c; NOT version-bumped, step 2 bumps to 20261209k)

Renderer-only (renderer.js + coordinate mappings in main.js inLane + capture.mjs drag/zoom coords). NO sim/physics/rule change: sim/ untouched, git shows no sim diff.
- GEOMETRY (the judgement call): a uniform scale cannot reach 540-580 px wide — 560 px wide at uniform scale needs 730 px height, the frame only has 636 px between top bar and ticker. So the draw transform is non-uniform: TABLE_SX 560/460 (1.2174), TABLE_SY 636/600 (1.06), TABLE_OX 360, TABLE_OY 46. Measured on the screenshot: draw layer 560 px wide (nominal), visible table body 511 px at mid-height (was 434 px, +18%). ~15% horizontal stretch; circles become mild ellipses, EXCEPT the ball (counter-scaled to a true circle, bright core 16x17 px) and the dock locked balls. Pushing the visible body to 540 would need sx 1.286 / 21% stretch — visibly distorting bumpers/dragons; not done.
- Top bar 56->48 px, ticker 44->36 px. Panels 378->215 px each (left x 12, right x 1053); gaps of ~133 px flank the table (plain dark cabinet sides — clean, no filler added).
- Left panel: 4 rule cards with short lines only, stacked by y-cursor; skyline redrawn proportionally for 215 px (moon, lighthouse+beam, 4 buildings, 1 boat, caption).
- Right panel: dot-matrix wraps long objectives to 2 lines each at 13 px Courier (max 4 lines); lantern dots r 12 spacing 28; OBJECTIVES rows stacked (label+pips, status below); TIDE text shortened (no "AT N"); kickback/plunger texts shortened. HIGH-SCORE TABLE REMOVED from the right panel — it shows ONLY on the game-over centre overlay (verified in shots 1-3 vs 4).
- Frame: bold gold frame (4.5 px) + thick dark border (9 px under-stroke) following the REAL table boundary (arch, walls, bottom, left-wall curve) via a shared tableBoundaryPath helper — NOT a rectangle (would float above the arch) and NOT the floral border (drawBorder stays deleted). Dark under-strokes added to walls (8 under 4), flippers (15 under 11), ramp dragon bodies (36 under 30), slings (7), targets (dark disc + ring 3), bumpers (rim 3), dock/culvert rings (4). Playfield top #16406b -> #1a4a7d (more vivid).
- Two pre-existing defects fixed while reading the shots (both visible in build J's shots too): left CULVERT label read "ULVERT" — the left orbit guide's end cap painted over the "C" (drawWalls ran after drawCulverts); drawCulverts now runs after drawWalls. Ticker's first item was clipped by the 4 px red left bar; ticker now tiles from x=8.
- Shot 2 framing UNCHANGED (1.4x zoom at (640,200)): the top-bar countdown pill is NOT in frame — the progress note's claim was wrong (verified against build J's shot 2 from git, same framing); the shot label carries the "14s". Left as-is; the final 4-shot set is the parent's call.
- VERIFICATION (all pass): bot 900 s ALL PASS (17 games, 87 balls, 48 drains, avg ball 16.7 s, ramp 14, target 317, bumper 147, sling 315, flipper shots 421, max chain 70, locks 13, festivals 2, culvert 47, rank-ups 3, max rank Harbour Master, auto-nudges 43, tilts 0, worst step 55 ms, no NaN/escape/hang). Reachability ALL PASS (Pier 15 / 0.18 per ball, Lighthouse 4 / 0.05, targets L 74 A 21 N 37 T 47 E 56 R 72 N 65, dock 11 / 0.13, culverts 25 / 0.30 and 13 / 0.15). Tunnel 4/4, dock 12/12, flipper-stuck, bounce, bumper, dragon, rollover-spinner ALL PASS. Playwright 1280x720 ALL PASS (0 console errors, 0 failed, 0 off-origin; real-mouse ball-hit minVy -651 rose 91 px; plunger drag launches; keys/mouse/touch/contextmenu pass). main.ts twice byte-identical (dossier 936,385 B); 0 rmSync; 0 network refs in game/.
- vs build J: bot/reachability numbers sit inside the known run-to-run band (build J: 16.2-22.9 s avg ball, 36-49 drains; reachability Pier 17, Lighthouse 3, L 47, dock 14, culverts 28/15). Nothing got worse beyond noise — expected, since the sim is untouched.
- Screenshots re-captured, all 1280x720, each <256 KiB (1-cover 169,000; 2-action 115,465; 3-skillshot 174,698; 4-end 116,638) + close-up 45,195 B. Read at full size and at 300 px: table visibly larger, gold frame reads, scores/TIDE legible at 300 px, Festival reads as the warm one, game-over + PLAY AGAIN legible. 300 px notes: the ball is a dot with a trail (as before); the skyline is small; the side gaps read as dark cabinet sides.
- NOT pushed, NOT submitted, NO bundle/check/signing/payment — parent handles those. Version NOT bumped (stays 20261209j); step 2 worker bumps to 20261209k.

## Phase D step 2 — coiled dragon tails (2026-12-10, build K; base c321c43)

Renderer-only (renderer.js drawDragonTail rewritten; sim/ untouched except
the ?v= cache-bust strings in import specifiers — no sim code line
changed; no physics, TIDE, Festival, rank, scoring, Dragon Pearl,
rollover or spinner rule touched; heads/antlers/whiskers/scales/pearls
untouched; no aspect-ratio, slingshot, border or 3D change).
- COIL: each dragon's tail now curls into a 1.25-turn spiral (looped
  coil) at the inner foot of its hump, just past the ramp exit, on the
  UPPER part of the ramp — Pier coil centred table (196,163), Lighthouse
  (264,163), outer radius 10, rope tapering 7 -> 3 px, dark under-stroke
  (3 px fatter, like the body) so the turns stay distinct, glow
  (shadowBlur 8; 16 during Festival/Dragon Pearl), 4 scale arcs on the
  outer turn (dark scale shade), and a larger accent tail fin (diamond,
  10 px) at the spiral's inner tip along the end tangent. Mirrored wind
  (Pier one way, Lighthouse the other). The spiral's outer end points
  back up the body toward the peak, so the coil reads as the body's
  continuation. The ball still exits exactly where it always did (it
  draws over the coil as it leaves).
- Clearances (measured, table coords): nearest target T ~34 px; nearest
  rollover 3.3 px (Pier) / 1.8 px (Lighthouse) — rollovers paint after
  the ramps, so even a touch would only put the marker over the coil's
  edge; middle bumper ~61 px; pearl arc, mouths, peak tags, HUD all far.
- First version REJECTED by the builder's own 3x crop: 1.5 turns + 7
  scale arcs ringing the full outer turn read as a flower/rosette, not
  a coil. Revised to 1.25 turns (groove shows playfield between loops)
  + 4 widely spaced scale arcs + bigger fin. The 3x crop now reads as a
  curled tail with a fin on both dragons (teal Pier / red-orange
  Lighthouse); at 300 px the coils read as coloured curls with pale
  fins at the end of each body — the spiral groove itself is lost at
  that size, as expected for a ~30 px feature.
- VERSION BUMP (step 1 did not bump): 20261209j -> 20261209k — all 18
  ?v= imports (main.js, renderer.js, shots.js, sim.js, physics.js,
  index.html) + ui.build + window.__build; title-screen stamp now
  "BUILD 20261209K — PHASE D" (verified live in the browser + in a
  title screenshot crop).
- VERIFICATION (all pass): bot 900 s ALL PASS (13 games, 87 balls, 38
  drains, avg ball 21.2 s, ramp 24, target 350, bumper 170, sling 307,
  flipper shots 437, max chain 64, locks 28, festivals 6, culvert 53,
  rank-ups 3, max rank Harbour Master, auto-nudges 44, tilts 0, rollover
  78 / 11 bonuses, spinner 75, dragon triggers 2 / 0 catches, worst step
  42 ms, no NaN/escape/hang). Reachability ALL PASS (Pier 15 / 0.18 per
  ball, Lighthouse 4 / 0.05, targets L 74 A 21 N 37 T 47 E 56 R 72 N 65,
  dock 11 / 0.13, culverts 25 / 0.30 and 13 / 0.15 — IDENTICAL to step 1,
  same seeded run, sim untouched). Tunnel 4/4, dock 12/12,
  flipper-stuck, bounce, bumper, dragon, rollover-spinner, serve-dist,
  sling-drain (sling->drain 2 s 8.5%, in the known 7.1-10.0% noise band)
  ALL PASS. Playwright 1280x720 ALL PASS (0 console errors, 0 failed,
  0 off-origin; real-mouse ball-hit minVy -651 rose 91 px; plunger drag
  launches; keys/mouse/touch/contextmenu pass). main.ts twice
  byte-identical (dossier 935,976 B, sha e9ec78b4…); 0 rmSync; 0 network
  refs in game/.
- vs step 1 (c321c43): NOTHING got worse beyond bot noise — bot
  aggregates sit inside the known band (step 1: 16.7 s avg ball / 48
  drains / 2 festivals; this run: 21.2 s / 38 drains / 6 festivals;
  build-J band: 16.2-22.9 s, 36-49 drains). Reachability identical.
  Expected: the sim is untouched, only pixels changed.
- Screenshots re-captured, all 1280x720, each <256 KiB (1-cover 168,770;
  2-action 115,446; 3-skillshot 174,642; 4-end 116,638 byte-identical to
  step 1 — the game-over panel covers the coils) + close-up 45,195 B
  (unchanged). Read at full size and at 300 px + 3x coil crops: coils
  clear of ramp mouths, targets, rollovers and HUD; dragons still read
  as two distinct coloured bodies; Festival reads as the warm one;
  game-over + PLAY AGAIN legible.
- Honest notes: (1) at full-frame size the coils are small (~36 px
  screen) — they read as curled tail-ends with fins, and only the 3x
  crop shows the spiral winding clearly; (2) the ice fin reads almost
  white (accent #d6f7ff) and can look like a pale shard at a glance,
  though it is attached to the coil tip; (3) the Lighthouse ramp stays
  the least-reached feature (4/900 s) — unchanged, render-only step.
- NOT pushed, NOT submitted, NO bundle/check/signing/payment — parent
  handles those. Step 3 (LANTERN triangles) is the sibling worker's
  draft image, awaiting Tien's approval before any code change.

## Phase D step 3 (2026-12-10) — LANTERN targets as two apex-up triangles (Tien-approved draft + 2 edits)

Work: implement the approved draft (apex-up, mirror-symmetric about x=230),
Tien's edit 1 (widen N–T / T–R gaps to ≥30 px) and edit 2 (separate the E
apex from the right rollover). No rule change: still 7 targets, dock at 4,
all 7 = BONUS +100,000, HUD 7 dots in L-A-N-T-E-R-N order. No step 4
(obstacles) — that comes after this report. BUILD stamp stays 20261209K
(no version bump until the very end, after step 4). Local HEAD before:
d1d5ca7 (build K).

### Final positions (sim px, r=13) + measured edge gaps
- L apex (134,172), A (86,215), N (174,215), T (230,215) unchanged,
  E apex (326,172), R (286,215), N (374,215).
- EDIT 1: inner base targets moved outward 8 px each (N 182->174,
  R 278->286). N–T and T–R centre gaps 56 px, EDGE GAPS 30.0 px each
  (was 22 px vs the 20 px ball). A and right N unmoved, so the triangles
  stay exact mirror images (A 86 <-> N 374, N 174 <-> R 286,
  L 134 <-> E 326). Base width 88 (was 96); apex 4 px off base centre.
  N/R to middle bumper now 33.8 px edge (was 27.5). Apex-to-base edge
  gaps 38.4 (outer) / 32.7 (inner). Smallest gap anywhere is 30 px >
  ball 20 px, so no wedge.
- EDIT 2: right rollover moved (350,186) -> (364,176) (E apex untouched,
  symmetry kept). E apex -> rollover clearance now 16.2 px edge
  (was 5.8 px); rollover -> right N target 18.3 px edge. Sensor only;
  rollover rules unchanged.
- Verified programmatically from the live table data (not hand-measured).

### The L problem (honest, headline finding)
- After the move, reachability 900 s (seeded, bot 12345 / serve 777):
  L 74 -> 3, A 21 -> 16, N 37 -> 32, T 47 -> 31, E 56 -> 30, R 72 -> 53,
  N 65 -> 77. Total target hits 361 -> 242. L is STARVED on all three
  serve seeds tried (777: 3, 1234: 1, 42: 4).
- Root cause (measured, not guessed): the L apex sits in a dead zone —
  no ball flow passes within 30 px of (134,172). The left-column fall
  runs at x60-80, y185-230 (below the apex); serves fall down the RIGHT
  side (0/200 serves cross y=172 at x111-157; E apex gets 54 serve-first
  hits, L gets 0). With wall restitution 0.25 a rail bounce can never
  send a falling ball upward, and gravity drops it ~170 px over the
  76 px flight from the old rail to the apex.
- Three apex-rail placements were A/B-tested on the seeded reachability
  run and ALL measured ZERO effect (outputs identical except wall time):
  (96,148)-(128,166) [drafted but never added — comment-only error,
  caught by the identical re-run; its band is a dead zone anyway],
  (74,152)-(120,168) [added; its start sits ~2 px from the Pier ramp
  path — riding balls pass within 2.3 px but never collide, free balls
  pass just left of it], (55,150)-(120,175) [added; starts in the flow
  but CROSSES the Pier ramp path at ~(70,157) — would cut the dragon —
  and still changed nothing]. Every route from the live flow to the apex
  crosses the Pier ramp path. Feeding L needs a geometry decision (move
  the apex / add a left serve feed), NOT a rail — left for Tien, NOT done
  here. The old rail is KEPT: it now feeds A (removing it drops A 16->7,
  locks 12->7, festivals 3->0 on the seeded run).
- Consequence: the dock still opens (any 4) and Festival still works,
  but less often — unseeded bot band (4 runs): locks 6-12 (K band 16-21),
  festivals 0-2 (K band 3-4). Seeded reachability: locks 12 (K 11),
  festivals 3 (K 3). The all-7 BONUS is nearly unreachable for the bot
  while L sits at ~0-4/900 s.

### Lighthouse (the hard requirement)
- NOT worse: Lighthouse 4/900 s seeded (K 4, submitted H 3); across
  serve seeds 4 / 6 / 5. Pier 14 (K 15, H 17). Dock 12 locks (K 11,
  H 14). Culverts 11/20 (K 25/13, H 28/15) — total 31 vs 38/43, left
  down / right up, within the observed seed swing.

### Per-lane / serve (seeded 900 s, seed 777 unless noted)
- Per-letter: L 3, A 16, N 32, T 31, E 30, R 53, N 77 (K: 74/21/37/47/
  56/72/65; H: 47/24/46/48/58/74/64).
- Per-lane: Pier 14, Lighthouse 4, dock 12, culverts L 11 / R 20.
- Serve (200 launches, seed 777): first feature N#6 131 (65.5%, same),
  E#4 54 (was 33 — serves now hit the E apex first), R#5 0 (was 31),
  T#3 0 (was 5), bumper 14 (new); first sink drain 186 (was 175),
  right culvert 10 (was 15), left culvert 3 (was 9). Landing x at y=500
  unchanged (median 296, min 157, max 304).
- Rollover (seeded probe): lights 10/10/41 (K 14/17/36) — the MOVED
  rollover 3 went UP 36->41; the total drop (hits 73->64, bonuses 6->3)
  is rollovers 1-2, i.e. less upper-table traffic, not the move.

### Stuck counts
- Bot 900 s (4 unseeded runs): auto-nudges 41-49 (K band 33-43 across
  its 4 runs — same order, no wedge/stuck regression), tilts 0, no NaN,
  no escaped ball, worst step 56 ms. No wedge events observed; the
  smallest target gap is 30 px > the 20 px ball.

### DOCK / Festival / Rally / Dragon Pearl
- DOCK, Festival, Rally, Dragon Pearl all still work: dock.test 12/12,
  dragon.test ALL PASS, reachability locks 12 / festivals 3, bot
  festivals 0-2/run, rank-ups 3, max rank Harbour Master (3) every run.
  Dragon Pearl triggers 0-1/run in the bot (K band 1-2) — rare as
  before, not a regression signal on its own.

### Ticker check (explicit)
- NOT covered. In all 4 screenshots the ticker is its own band at the
  very bottom (y~700-720), below the gold table frame (table bottom /
  DRAIN at y~680). It never paints over the table bottom or drain area.
  Shot 4's PLAY AGAIN button and DRAIN label are fully visible above it.

### Tests — two stale assumptions fixed (not game bugs)
- tunnel C and bumper FAILED deterministically 5/5 after the move,
  passed 5/5 on baseline K. Both are test setups that assumed the old
  row geometry: (a) tunnel C's ball legitimately drains via the
  flippers within 2 s now (moved R bounces it via the right bumper and
  sling to the drain; 8 probed starts all drain in 289-448 steps, none
  enters the lane) — the test now asserts the gate's real invariant
  continuously (never enters the lane band x>408, y 170-560) and no
  longer asserts "must not drain". (b) bumper's drop-onto-left-bumper
  setup: before, A (134,215) sat directly above the bumper and capped
  the rebound; now the second rebound reaches N (174,215) and that
  target hit legitimately feeds the chain — the test now reads
  chain/mult/score at the FIRST bumper hit (chain 0->0, mult x1->x1,
  first hit pays exactly the flat 1,000) instead of at the end of the
  window. The game behaviour (bumper pays flat, never feeds the chain;
  target hits feed it) is unchanged and correct.
- Full suite after the fixes: tunnel 4/4, dock 12/12, flipper-stuck 4/4,
  bounce 2/2, bumper 4/4, dragon ALL PASS, rollover-spinner ALL PASS,
  sling-drain (sling->drain 2 s 5.9%, flipper control 8.5%),
  serve-dist, bot ALL PASS, reachability ALL PASS. Repeated x3 stable.

### Playwright + screenshots (read at full size + 300 px + 3x crops)
- Capture ALL PASS: 0 console errors, 0 failed requests, 0 off-origin;
  real-mouse ball-hit, keys/mouse/touch/contextmenu/plunger all pass.
- 4 shots 1280x720, <256 KiB (1-cover 168,797; 2-action 115,458;
  3-skillshot 174,663; 4-end 116,638) + close-up 45,195 B. Triangles
  read clearly at full size (L-A-N / T / E-R-N, apexes up, lit vs unlit
  distinct); E apex and the moved rollover dot are visibly separated in
  the 3x crop; letters legible at full size; at 300 px the triangles
  read as two dot-clusters with apexes up (letters themselves read as
  dots, same as the old row). Shot 2 Dragon Pearl close-up (pearl + arc
  + 14 s countdown), shot 3 Festival 3 balls x2 TIDE x5, shot 4 game
  over 812,000 HARBOUR MASTER YOU #1 + original table, PLAY AGAIN
  clear, ramp tags not covered.
- main.ts twice byte-identical (exit 0 both, dossier 935,992 B, under
  cap); 0 rmSync in main.ts; 0 network refs in game/.

### 3 biggest weaknesses (honest)
1. Target L is nearly unreachable (1-4/900 s across seeds) — the
   all-7 BONUS is near-impossible for the bot, and Festival fires less
   often (locks 6-12/run vs 16-21). Needs a geometry decision from Tien.
2. Total target hits fell a third (361 -> 242 seeded) — E/R/T also
   dropped as the serve funnel shifted onto the E apex and N#6.
3. The A target now sits on the Pier dragon body's edge (gold circle on
   teal, legible but overlapping the dragon's flank); the old deflector
   rail still floats visibly in the left column, now feeding A.
- NOT pushed, NOT submitted, NO bundle/check/signing/payment — parent
  handles those. Step 4 (obstacles) NOT started.

## Phase D step 3 L-fix — ONE geometry attempt, then REVERT to the row (2026-12-10)

Tien chose option (b): move the L apex toward the left flow / widen the
left triangle, one attempt, max ~90 min; push A off the Pier dragon
body's edge; do NOT move E; accept slight asymmetry. Success: L >= ~15,
total >= ~330, locks >= 14, festivals >= 3, Lighthouse >= 4, no extra
stuck. If not met: revert to build K's single-row layout and drop the
triangles. No step 4, no left-serve, no version bump (stays 20261209K).

### Probe first (measured, not guessed)
- New headless probe (/tmp/probe-flow2.mjs, segment-based — probe 1's
  post-step sampling missed target hits because the sim pushes the ball
  out of a hit target's circle in the same step; the segment method
  tests the ball's step segment against each candidate circle):
  900 s bot, same policy/seeds as reachability. Upper-left y140-200,
  x30-165 is DEAD: 1-4 passes per 5px candidate cell in 900 s. The only
  dense flow is the Pier-exit -> middle-bumper rebound corridor x170-200
  (15-50 passes), already occupied by N (174,215) and blocked above by
  rollover (186,188). The left-column fall x60-80 is thin (3-7/cell)
  and sits on the deflector rail + the Pier dragon body (body band ~30
  sim px wide on the path), so no apex can sit in it without overlapping
  the rail/body. Side findings: a ball can rest balanced on target A
  (77,194) for ~3.5 s until the auto-nudge (that rest re-triggers A
  every 0.25 s, so A's 16 hits are partly ONE resting ball, not 16
  passes); the (65,220) "162 passes" spike in probe 1 was that resting
  ball's jitter, not flow.
- Step-3 baselines re-measured on all 3 seeds (reachability 900 s):
  777: L 3 A 16 N 32 T 31 E 30 R 53 N 77 total 242, Pier 14 Light 4,
  dock 12, locks 12, fest 3. 1234: L 1 A 5 N 35 T 26 E 31 R 43 N 86
  total 227, Pier 15 Light 6, dock 9, locks 9, fest 1. 42: L 4 A 19
  N 33 T 28 E 30 R 50 N 87 total 251, Pier 13 Light 5, dock 11,
  locks 11, fest 2.

### The attempt (ONE implementation, table.js targets only)
- L (134,172) -> (125,168): as far left toward the flow as a valid apex
  allows (49.3 px from A, edge gap 23.3 > ball 20; 67.9 from N; 64.2
  from the nearest rollover; 56 px clear of the Pier ramp path).
  A (86,215) -> (110,215): off the dragon body's edge (path at y215 is
  x~74, body dark edge ~92, A's left edge now 97, clear by 5 px).
  N stays (174,215): keeps the corridor feed; N-T / T-R edge gaps stay
  30 px. T, E, R, right N unchanged; rail, rollovers, ramps, bumpers,
  dock, culverts, tails untouched.
- MEASURED (reachability 900 s, 3 seeds) — FAILED on every criterion
  except Lighthouse:
  777: L 2 A 4 N 36 T 40 E 30 R 53 N 75 total 240, Pier 16 Light 5,
  dock 7, locks 7, fest 0. 1234: L 4 A 7 N 40 T 34 E 31 R 48 N 92
  total 256, Pier 15 Light 6, dock 11, locks 11, fest 2. 42: L 7 A 9
  N 44 T 32 E 32 R 46 N 88 total 258, Pier 15 Light 5, dock 12,
  locks 12, fest 1.
  L 2/4/7 (need >= ~15); total 240/256/258 (need >= ~330); locks
  7/11/12 (need >= 14); festivals 0/2/1 (need >= 3); Lighthouse 5/6/5
  (PASS). Moving A right cost its rail feed (16->4 on seed 777, 19->9
  on 42) and seed-777 locks fell 12->7. The probe was right: no valid
  apex-up placement can feed L — the flow simply is not there.

### REVERT — triangles dropped, single row restored
- Targets restored EXACTLY from `git show d1d5ca7:game/src/sim/table.js`:
  L(86,215) A(134,215) N(182,215) T(230,215) E(278,215) R(326,215)
  N(374,215), spacing 48, edge gap 22 px. Rollovers restored to
  (186,188) (275,186) (350,186). The rail feeds L at (86,215) again,
  as designed. Zero non-comment code lines differ vs d1d5ca7 table.js
  (the step-3 rail-trial record block stays as history). Do NOT
  re-triangulate without new flow evidence.
- MEASURED (reachability 900 s, 3 seeds) — row restored, healthy:
  777: L 74 A 21 N 37 T 47 E 56 R 72 N 65 total 372, Pier 15 Light 4,
  dock 11, culverts 25/13, locks 11, fest 1. 1234: L 23 A 22 N 40 T 44
  E 64 R 91 N 83 total 367, Pier 13 Light 4, dock 15, culverts 31/21,
  locks 15, fest 2. 42: L 3 A 25 N 37 T 56 E 76 R 82 N 66 total 345,
  Pier 11 Light 6, dock 12, culverts 22/27, locks 12, fest 3.
  Seed-777 per-letter numbers are IDENTICAL to the build-K baseline
  (L 74 A 21 N 37 T 47 E 56 R 72 N 65); totals 345-372 all clear ~330.
  (L itself is chaotic across seeds in the row too — 74/23/3 — the
  orbit-drop route appears or not; the row's strength is the total,
  not any one seed's L.) Unseeded bot 900 s: 15 games, 74 balls,
  42 drains, avg ball 19.4 s, locks 16, festivals 4, culvert 41,
  auto-nudges 41, tilts 0 — inside the build-K band (locks 16-21,
  festivals 3-4, nudges 33-43).
- Full suite ALL PASS: tunnel 4/4, dock 12/12, flipper-stuck 4/4,
  bounce 2/2, bumper 4/4, dragon ALL PASS, rollover-spinner ALL PASS,
  reachability ALL PASS, serve-dist exit 0, sling-drain exit 0
  (sling->drain 2 s 8.5%, flipper control 10.9%), bot ALL PASS. The
  step-3 test fixes (tunnel C gate invariant, bumper first-hit read)
  were KEPT — they are valid under both geometries.

### Shot 2 re-framed to FULL TABLE (Tien, separate instruction)
- capture.mjs only: the 1.4x close-up zoom for 2-action.jpg is removed;
  shot 2 is now framed 1280x720 exactly like shots 1, 3, 4 (full table
  + side panels) so the contact sheet reads as one consistent set.
  Staging in shots.js unchanged (Dragon Pearl, ball on the raised right
  flipper). The mode still reads in the full frame: "DRAGON PEARL 14s"
  pill (top bar), dot-matrix "DRAGON PEARL — SHOOT LIGHTHOUSE — 14s",
  both dragons glowing, pearl r 13 + white ring + pulsing gold arc
  (verified in a 2x crop: pearl is a distinct bright dot just below
  the middle bumper, arc mouth-to-mouth through it), DRAGON row
  "PEARL 14s — SHOOT LIGHTHOUSE" (Pier pip filled). At 300 px the mode
  reads through pill + glowing dragons + pearl dot, as build I's
  full-table shot 2 did. The repo-root steel-ball close-up (4x zoom of
  the same ?shot=2 state) is unchanged.
- Capture ALL PASS (Playwright 1280x720): 0 console errors, 0 failed
  requests, 0 off-origin; real-mouse ball-hit minVy -651, rose 91 px;
  keys/mouse/touch/contextmenu/plunger all pass. 4 shots 1280x720,
  each <256 KiB: 1-cover 168,770; 2-action 175,209 (was 115,458
  close-up); 3-skillshot 174,642; 4-end 116,638 + close-up 45,195 B
  (byte-identical to before). All 4 read at full size + 300 px + 2x
  pearl crop against the QA checklist: end-state shot present, ball
  legible (steel + glow + trail; a dot with trail at 300 px, as
  before), distinct compositions, no banner covers a key element,
  score/TIDE/GAME OVER legible at 300 px, labels name real features.
- Layout image: ~/workspace/makefun/row-layout-revert.png (1000x1180,
  schematic of the reverted row with coordinates, spacing, clearances,
  per-seed numbers).
- main.ts twice byte-identical (exit 0 both, dossier 1,015,615 B,
  under cap); 0 rmSync in main.ts; 0 network refs in game/. Version
  stays 20261209K (no bump). No step 4, no left-serve, no orbs/BTC,
  no aspect/slingshot/border/dragon-head/3D changes.
- NOT pushed, NOT submitted, NO bundle/check/signing/payment — parent
  handles those. Step 4 (obstacles) NOT started — needs Tien's call on
  whether the reverted row build is the round-3 submission base.
