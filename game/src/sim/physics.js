// physics.js — continuous collision detection for a heavy pinball.
// A fast ball must never tunnel through a wall or a flipper: every move is
// checked as a swept circle (capsule) against every segment, and the hit is
// resolved on the side the ball came from (the pre-move position decides the
// normal), never on the side it landed on. Pure JS, no DOM.

import { clamp, closestOnSegment, segSegDistance } from './vec.js?v=20261209g';

// Swept circle (centre moves p0 -> p1, radius r) against segment (a,b).
// Returns null when the swept circle never touches the segment, otherwise
// { t, nx, ny } where t is the fraction along p0->p1 of first contact and
// (nx,ny) is the unit normal pointing from the segment toward the ball's
// pre-move side. blockSide: +1 means the segment only blocks a ball whose
// centre is on the +normal side, -1 the opposite side, 0 both sides.
// The segment normal is the left normal of (a -> b).
export function sweptCircleSegment(p0x, p0y, p1x, p1y, r, ax, ay, bx, by, blockSide = 0) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  // Left normal of a -> b.
  const nx0 = -dy / len;
  const ny0 = dx / len;
  if (blockSide !== 0) {
    // Ball must be on the blocking side at the start of the step to collide.
    const side0 = (p0x - ax) * nx0 + (p0y - ay) * ny0;
    if (side0 * blockSide <= 0) return null;
  }
  const start = closestOnSegment(p0x, p0y, ax, ay, bx, by);
  if (start.d2 < r * r) {
    // Already overlapping: report contact at t = 0 with the normal from the
    // segment toward the ball (from the pre-move side, so the push-out goes
    // back the way the ball came).
    const d = Math.sqrt(start.d2) || 0.0001;
    return { t: 0, nx: (p0x - start.x) / d, ny: (p0y - start.y) / d };
  }
  // The swept capsule never reaches the segment.
  if (segSegDistance(p0x, p0y, p1x, p1y, ax, ay, bx, by) >= r) return null;
  // Bisect for the first t where the moving centre is exactly r from the segment.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const mx = p0x + (p1x - p0x) * mid;
    const my = p0y + (p1y - p0y) * mid;
    const d2 = closestOnSegment(mx, my, ax, ay, bx, by).d2;
    if (d2 < r * r) hi = mid;
    else lo = mid;
  }
  const cx = p0x + (p1x - p0x) * hi;
  const cy = p0y + (p1y - p0y) * hi;
  const c = closestOnSegment(cx, cy, ax, ay, bx, by);
  const d = Math.sqrt(c.d2) || 0.0001;
  return { t: hi, nx: (cx - c.x) / d, ny: (cy - c.y) / d };
}

// Reflect velocity (vx,vy) off a surface with unit normal (nx,ny).
// restitution 0 = dead stop, 1 = perfectly bouncy. Tangential velocity is
// kept (a little rolling friction is applied by the caller).
export function reflect(vx, vy, nx, ny, restitution) {
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return { vx, vy };
  const j = -(1 + restitution) * vn;
  return { vx: vx + j * nx, vy: vy + j * ny };
}

// Circle (ball) vs fixed circle (bumper / target / pivot). Returns the push-out
// normal and penetration, or null when apart.
export function circleCircle(px, py, r, cx, cy, cr) {
  const dx = px - cx;
  const dy = py - cy;
  const d2 = dx * dx + dy * dy;
  const rr = r + cr;
  if (d2 >= rr * rr || d2 === 0) return null;
  const d = Math.sqrt(d2);
  return { nx: dx / d, ny: dy / d, depth: rr - d };
}

// Clamp a velocity vector to a maximum speed.
export function capSpeed(vx, vy, max) {
  const s2 = vx * vx + vy * vy;
  if (s2 <= max * max) return { vx, vy };
  const s = Math.sqrt(s2);
  return { vx: (vx / s) * max, vy: (vy / s) * max };
}

export { clamp };
