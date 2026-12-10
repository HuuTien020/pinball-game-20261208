// table.js — Lantern Harbour Pinball table geometry (460 x 600 units).
// All coordinates are in table space; the renderer scales them to the screen.
// Layout (top to bottom): arched top, 3 lantern pop bumpers, 7 L-A-N-T-E-R-N
// standup targets, 2 ramps (Pier left, Lighthouse right) as guided paths,
// orbit-return guides, slingshots, inlane/outlane dividers, kickback outlanes,
// plunger lane (right), 2 flippers, drain gap in the middle.
// Pure data + builders, no DOM, so Node tests can import it.

export const TABLE_W = 460;
export const TABLE_H = 600;
export const BALL_R = 10; // ~21 px on screen: the ball must read at contact-sheet size
export const DRAIN_Y = 600;

// Build the arched top wall: ellipse centre (230,140), rx 210, ry 115.
function archSegments() {
  const segs = [];
  const N = 14;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const th = Math.PI + (i / N) * Math.PI;
    const x = 230 + 210 * Math.cos(th);
    const y = 140 + 115 * Math.sin(th);
    if (prev) segs.push({ ax: prev.x, ay: prev.y, bx: x, by: y });
    prev = { x, y };
  }
  return segs;
}

// Sample a polyline path and precompute cumulative arc lengths.
function buildPath(points) {
  const pts = points.map((p) => ({ x: p[0], y: p[1] }));
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(total);
  }
  return { pts, cum, total };
}

function pointAt(path, s) {
  const { pts, cum, total } = path;
  const t = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const segLen = cum[i] - cum[i - 1] || 1;
  const f = (t - cum[i - 1]) / segLen;
  return {
    x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f,
    y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f,
  };
}

function dirAt(path, s) {
  const a = pointAt(path, Math.max(0, s - 4));
  const b = pointAt(path, Math.min(path.total, s + 4));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

export function buildTable() {
  const walls = [];
  const oneWay = [];
  const add = (ax, ay, bx, by, tag) => {
    walls.push({ ax, ay, bx, by, tag: tag || null });
  };

  // Arched top.
  for (const s of archSegments()) add(s.ax, s.ay, s.bx, s.by);
  // Side walls.
  add(20, 140, 20, 480);
  add(440, 140, 440, 560);
  // Outlane outer curves: left wall curves in to the drain, right side is
  // bounded by the plunger divider (straight), so only the left curves.
  add(20, 480, 45, 530);
  add(45, 530, 70, 558);
  add(70, 558, 90, 570);
  // Orbit-return guides: keep a ball coming down the outer wall off the
  // outlane and send it toward the slingshot / inlane instead. The right one
  // ends at the plunger divider (x=408) — it must never cross the plunger
  // lane, or a launched ball would bounce off it back down the lane.
  add(20, 280, 95, 420);
  add(408, 300, 365, 420);
  // Left-lane deflector (target-L redesign, 2026-12-09): a short FLOATING
  // rail above target L. It deliberately does NOT touch the left wall:
  // a wall-attached rail caught every wall-hugging ball and funnelled
  // it onto L (270-304 hits/900 s, 3-4x per ball). This narrow floating
  // segment (x 54-62, 8 px) only intercepts balls already drifting
  // through a thin slice of the left column at that height, nudging a
  // fraction of them rightward onto L (86,215). Both ends are free, so
  // no pocket. Kept narrow on purpose: a wider rail kept the ball in
  // the upper playfield too long (avg ball 24.2 s vs 18.4 s baseline).
  // REVERTED 2026-12-10: the Phase D step-3 triangles (L apex (134,172))
  // starved L (3/1/4 per 900 s) and the one L-fix geometry attempt
  // (L (125,168), A (110,215)) measured L 2/4/7, total 240/256/258 -
  // no better than the triangles, worse locks (7/11/12 vs 12/9/11).
  // Triangles dropped; the single row below is restored, so the rail
  // feeds L at (86,215) again, as designed.
  add(54, 197, 62, 203);
  // Apex-L guide rail — TRIED AND NOT KEPT (Phase D step 3, 2026-12-10).
  // L moved to the apex (134,172) and the bot measured L = 3 hits/900 s
  // (was 74): the apex sits in a dead zone — no ball flow passes within
  // 30 px of it. The only live flow nearby is the left-column fall at
  // x60-80, y185-230 (below the apex; it feeds A via the old rail).
  // Three rail placements were A/B-tested on the seeded 900 s
  // reachability run (bot seed 12345 / serve seed 777) and ALL measured
  // ZERO effect (run outputs identical except wall time):
  //   trial 1 (96,148)-(128,166): drafted but never added (comment-only
  //     error); a probe showed its band is a dead zone anyway.
  //   trial 2 (74,152)-(120,168): added; A/B identical. Its start sits
  //     ~2 px from the Pier ramp path (riding balls pass within 2.3 px
  //     of it but never collide — onRamp skips wall checks); free balls
  //     pass just left of it (the flow's right edge is x~73).
  //   trial 3 (55,150)-(120,175): added; A/B identical. It starts in
  //     the flow but CROSSES the Pier ramp path at ~(70,157) — it would
  //     cut through the dragon's body — and still changed nothing.
  // Physics why: with wall restitution 0.25 a rail bounce can never
  // send a falling ball upward, and gravity drops it ~170 px over the
  // 76 px flight from the old rail to the apex; only a slide-rail
  // ending within ~25 px of L could feed it, and every route from the
  // live flow to there crosses the Pier ramp path. Feeding L needs a
  // geometry decision (move the apex / add a left serve feed), not a
  // rail — left for Tien, NOT done here. The old rail above is KEPT:
  // removing it drops A 16->7, locks 12->7, festivals 3->0.
  // Lane dividers (outlane | inlane).
  add(66, 435, 100, 540);
  add(380, 435, 360, 540);
  // Inlane guides: divider bottom -> flipper pivot. Each guide ends
  // exactly AT its flipper pivot, so no notch sits between the guide end
  // and the pivot circle for a ball to wedge in.
  add(100, 530, 153, 548);
  add(360, 530, 307, 548);
  // Slingshot faces (also solid walls; the kick is applied on contact).
  // Kept SHORT on purpose: a long face right above a flipper intercepts
  // almost every ball flipped up from it, and the kick then fires the
  // ball straight at the drain. A shorter face still kicks balls that hit
  // it squarely, but a flipped ball can also fly past it up the table.
  add(100, 463, 144, 507, 'sling-left');
  add(360, 463, 316, 507, 'sling-right');
  // Plunger lane: divider and floor.
  add(408, 170, 408, 560);
  add(408, 560, 440, 560);

  // One-way gate at the top of the plunger lane: a ball launched up the lane
  // passes through; a ball on the playfield side cannot fall back into the
  // lane. The segment's left normal (0.57, 0.83) points to the lane side
  // (down-right), so the playfield side is the -normal side: blockSide = -1.
  oneWay.push({ ax: 408, ay: 168, bx: 440, by: 146, blockSide: -1 });

  // Space Cadet pop bumpers in the mid-field triangle, in the ball's main
  // traffic: a shot up the middle from the flippers passes straight
  // through them. The triangle (140,280) / (230,255) / (320,280) is the
  // cluster — no fourth bumper: the dock (230,340), the ramp mouths and
  // the target row leave no room for one without crowding them.
  // (First placed at the very top, y=105-135, the bot never reached them in
  // 900 s — the target row and the arch kept the ball away — so they moved
  // down into the play. They are still in the upper half of the table.)
  const bumpers = [
    { x: 140, y: 280, r: 22, name: 'Pop Bumper', cool: -1 },
    { x: 230, y: 255, r: 22, name: 'Pop Bumper', cool: -1 },
    { x: 320, y: 280, r: 22, name: 'Pop Bumper', cool: -1 },
  ];

  // LANTERN targets: single row (REVERTED 2026-12-10 - see below).
  // Phase D step 3 put them as two apex-up triangles (L apex (134,172)),
  // but L starved there (3/1/4 hits per 900 s across serve seeds
  // 777/1234/42, vs 74 in the row) and the one geometry fix attempt
  // (L (125,168), A (110,215) - L as far left toward the flow as a valid
  // apex allows, A pushed off the Pier dragon body) measured L 2/4/7
  // and total target hits 240/256/258 - no better than the triangles
  // (242/227/251) and worse locks/festivals on seed 777 (7/0 vs 12/3).
  // The probe (/tmp/probe-flow2.mjs) showed why: the upper-left is dead
  // almost everywhere (1-4 passes per cell at y140-200); the only dense
  // flow is the Pier-exit rebound corridor x170-200, already occupied
  // by the row's N, and the thin left-column fall sits on the deflector
  // rail + the dragon body. No apex-up triangle can feed L, so the
  // triangles are dropped and the row is restored. Do NOT re-triangulate
  // without new flow evidence.
  const letters = ['L', 'A', 'N', 'T', 'E', 'R', 'N'];
  // Spacing 48: the gap between adjacent targets (48 - 2*13 = 22 px) is
  // wider than the ball (20 px), so the ball can never wedge between two
  // targets. (At spacing 45 the gap was 19 px < the ball, and the bot
  // wedged there: 6,338 target hits and a 158M score in 900 s.)
  const targets = letters.map((letter, i) => ({
    x: 86 + i * 48,
    y: 215,
    r: 13,
    letter,
    lit: false,
  }));

  // Ramps: guided paths. The ball enters the mouth, rides the path with a
  // raised shadow, and exits at the far end with the exit direction.
  // The two ramps are deliberately SEPARATE humps: each peaks on its own
  // half of the table (Pier ~x115-198, Lighthouse ~x262-345) with open
  // playfield between them, and each has its own colour — Pier cool teal,
  // Lighthouse warm red-orange. (The first version's two paths shared one
  // apex at the top centre, so the two decks read as a single heart.)
  const pierPath = buildPath([
    [118, 330], [90, 270], [68, 195], [74, 125], [115, 95], [160, 92], [185, 120], [198, 165],
  ]);
  const lightPath = buildPath([
    [342, 330], [370, 270], [392, 195], [386, 125], [345, 95], [300, 92], [275, 120], [262, 165],
  ]);
  const ramps = [
    {
      name: 'Pier Ramp',
      mouth: { x: 118, y: 330, r: 24, dir: { x: -0.42, y: -0.9 } },
      path: pierPath,
      exit: { x: 198, y: 165, dir: { x: 0.55, y: 0.83 } },
      rideTime: 0.85,
      color: '#2ec4b6',
    },
    {
      name: 'Lighthouse Ramp',
      // Mouth stays r 24. Widening was TRIED and REVERTED (Phase C step 1,
      // 2026-12-10): r 26 gave Lighthouse 11 but target L fell 47 -> 19;
      // r 28 gave Lighthouse 8 and L fell to 6 (same test, same seeds).
      // The wider mouth captures balls that would otherwise bounce off
      // the rim and scatter leftward down the orbit to L, starving it.
      // Lighthouse stays the least-reached feature (3 hits/900 s vs Pier
      // 17) but is reachable — all 3 baseline entries came from flipper
      // shots, so a deliberate player aiming the right flipper can hit
      // it, which is what Dragon Pearl needs. The Pier mouth stays at 24.
      mouth: { x: 342, y: 330, r: 24, dir: { x: 0.42, y: -0.9 } },
      path: lightPath,
      exit: { x: 262, y: 165, dir: { x: -0.55, y: 0.83 } },
      rideTime: 0.85,
      color: '#e4572e',
    },
  ];

  const flippers = [
    {
      side: 'left',
      pivot: { x: 153, y: 548 },
      len: 66,
      rest: (26 * Math.PI) / 180,
      active: (-26 * Math.PI) / 180,
      angle: (26 * Math.PI) / 180,
      target: (26 * Math.PI) / 180,
      omega: 0,
      pressed: false,
      shotFlag: false,
    },
    {
      side: 'right',
      pivot: { x: 307, y: 548 },
      len: 66,
      rest: Math.PI - (26 * Math.PI) / 180,
      active: Math.PI + (26 * Math.PI) / 180,
      angle: Math.PI - (26 * Math.PI) / 180,
      target: Math.PI - (26 * Math.PI) / 180,
      omega: 0,
      pressed: false,
      shotFlag: false,
    },
  ];

  return {
    W: TABLE_W,
    H: TABLE_H,
    walls,
    oneWay,
    bumpers,
    targets,
    ramps,
    flippers,
    // The DOCK (phase C): a circular basin in the open centre of the
    // table, below the bumpers and above the slingshots, between the two
    // culvert mouths. Lighting 4 lanterns opens it; a ball entering the
    // open dock is locked, and 3 locked balls start the Lantern Festival.
    // It sits in the ball's main traffic — a ball shot up either ramp
    // exits heading down toward the centre, and balls fall through the
    // middle constantly — so a deliberate player reaches it, and a lucky
    // one stumbles in. (The first placement, at the top middle (230,140)
    // between the ramp peaks, was unreachable: the middle target and the
    // middle bumper block the centre shot, the ramp exits point away
    // from it, and the orbit goes around it — the bot locked 0 balls in
    // 900 s.) While closed it is flush with the playfield — the ball
    // rolls over it, no collision — so it never blocks the centre.
    dock: { x: 230, y: 340, r: 20 },
    // The CULVERT (phase C): a wormhole-style water culvert with two
    // mouths low on the table, one under each ramp. A ball entering one
    // mouth (fast, into it) vanishes and pops out of the other with a
    // flash — the surprise entry that breaks the ramps' symmetry. The
    // mouths sit in open playfield below the ramp mouths, clear of the
    // ramp mouth labels, the orbit guides and the slingshots.
    // The RIGHT mouth is deliberately NOT under the Lighthouse ramp's
    // fall lane: it sits at (300,430), left and below the ramp exit, so a
    // served ball falling down the right side does not drop straight into
    // it — the serve's ball used to enter the right culvert every time
    // (the orbit guide funnels it there). At (300,430) the mouth is
    // reachable from normal play (a ball flipped up from the right
    // flipper, or one rolling down the centre-right, can enter it) but
    // it is no longer the serve's automatic destination.
    culverts: [
      { x: 110, y: 395, r: 16, side: 'left' },
      { x: 300, y: 430, r: 16, side: 'right' },
    ],
    // ROLLOVERS (phase C step 4): three lane sensors in the band just
    // above the target row (y ~186-188), where the bot actually passes
    // (0.26-0.48 passes/ball each — measured with a 900 s bot probe).
    // The arch top itself is dead space (the ball never gets above y~114
    // in 900 s: the serve bounces off the arch's right end and is kicked
    // over the gate), and the left upper channel is cold (0.04-0.06
    // passes/ball), so no rollover goes there. Each lights when the ball
    // passes through (sensor, no collision); all three lit pays the
    // rollover bonus and resets. They never feed the TIDE chain.
    // Positions are clear of the ramp bodies/tails (Pier tail circles at
    // (203,172) r11 / (208,180) r8 and fin (214,190); Lighthouse tail at
    // (257,172) r11 / (252,180) r8 and fin (246,190)), the target row
    // (tops y=202) and the bumpers.
    rollovers: [
      { x: 186, y: 188, r: 9, cool: -1 },
      { x: 275, y: 186, r: 9, cool: -1 },
      { x: 350, y: 186, r: 9, cool: -1 },
    ],
    // SPINNER (phase C step 4): a rotating bar at the TOP of the left
    // inlane (100,445), where the ball enters the lane off the orbit
    // guide — 61 passes/900 s of bot play (0.79/ball), the busiest lane
    // spot, and in open playfield: clear of the sling corner (100,463),
    // the divider and the orbit guide. (The first placement, (108,495)
    // mid-inlane, triggered fine but sat INSIDE the slingshot triangle
    // in table space, so the opaque sling fill painted over the bar.)
    // Sensor only: it never deflects the ball. Passing spins the bar
    // (angular velocity from the ball's speed) and pays 1,000 flat.
    // The bar (30 px long, fix round 2026-12-10) fits the lane entry
    // with room at every angle.
    spinner: { x: 100, y: 445, r: 13, angle: 0, spin: 0, cool: -1 },
    plunger: { x: 424, restY: 550, topY: 150, laneLeft: 408, laneRight: 440 },
    kickbacks: [
      { side: 'left', x0: 25, x1: 85, y0: 480, y1: 560, kick: { x: 0.25, y: -0.97 } },
      { side: 'right', x0: 372, x1: 406, y0: 480, y1: 560, kick: { x: -0.25, y: -0.97 } },
    ],
    drainY: DRAIN_Y,
  };
}

export { pointAt, dirAt };
