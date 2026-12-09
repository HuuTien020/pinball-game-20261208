// vec.js — tiny 2D vector helpers (pure, no DOM).
// Part of the Lantern Harbour Pinball simulation. All simulation code is
// written fresh in-session for the best-pinball-game-20261208-1600 bounty.

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Distance squared from point (px,py) to segment (ax,ay)-(bx,by); also returns
// the closest point on the segment.
export function closestOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) {
    t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = clamp(t, 0, 1);
  }
  const x = ax + dx * t;
  const y = ay + dy * t;
  const ex = px - x;
  const ey = py - y;
  return { x, y, t, d2: ex * ex + ey * ey };
}

function orient(ax, ay, bx, by, cx, cy) {
  const v = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (v > 0) return 1;
  if (v < 0) return -1;
  return 0;
}

export function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);
  return o1 !== o2 && o3 !== o4;
}

// Minimum distance between segments (p0,p1) and (a,b). 0 when they cross.
export function segSegDistance(p0x, p0y, p1x, p1y, ax, ay, bx, by) {
  if (segmentsIntersect(p0x, p0y, p1x, p1y, ax, ay, bx, by)) return 0;
  const d1 = closestOnSegment(p0x, p0y, ax, ay, bx, by).d2;
  const d2 = closestOnSegment(p1x, p1y, ax, ay, bx, by).d2;
  const d3 = closestOnSegment(ax, ay, p0x, p0y, p1x, p1y).d2;
  const d4 = closestOnSegment(bx, by, p0x, p0y, p1x, p1y).d2;
  return Math.sqrt(Math.min(d1, d2, d3, d4));
}
