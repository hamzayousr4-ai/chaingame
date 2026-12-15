// Geometry queries: AABB overlap, segment raycasts, swept body movement.
// Boxes are { x, y, w, h } with x,y = top-left. Bodies use centre + half-size.

export function overlapBox(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// Segment p0->p1 vs box. Returns entry t in [0,1] or -1.
export function segBox(x0, y0, x1, y1, b) {
  const dx = x1 - x0, dy = y1 - y0;
  let tmin = 0, tmax = 1;
  if (Math.abs(dx) < 1e-9) {
    if (x0 <= b.x || x0 >= b.x + b.w) return -1;
  } else {
    let t1 = (b.x - x0) / dx, t2 = (b.x + b.w - x0) / dx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin >= tmax) return -1;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y0 <= b.y || y0 >= b.y + b.h) return -1;
  } else {
    let t1 = (b.y - y0) / dy, t2 = (b.y + b.h - y0) / dy;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin >= tmax) return -1;
  }
  return tmin;
}

// Nearest box hit along a segment, or null.
export function raycast(x0, y0, x1, y1, boxes) {
  let best = null;
  for (const b of boxes) {
    const t = segBox(x0, y0, x1, y1, b);
    if (t >= 0 && (!best || t < best.t)) best = { t, box: b };
  }
  return best;
}

// Segment vs circle, returns t or -1.
export function segCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0, dy = y1 - y0;
  const fx = x0 - cx, fy = y0 - cy;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || a < 1e-9) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

export function pointInBoxes(x, y, boxes) {
  for (const b of boxes) if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b;
  return null;
}

// Move a body by (dx,dy) against solid boxes, one axis at a time, in small
// sub-steps so nothing tunnels. Returns which sides were hit and the speed
// the body had into each surface (before it was zeroed / bounced).
// step > 0: a body standing on the ground walks up any edge at most this many
// px above its feet (uneven terrain, stairs, rubble) instead of stopping dead.
export function moveBody(b, dx, dy, solids, restitution = 0, step = 0) {
  const out = { hitX: 0, hitY: 0, vx: 0, vy: 0, boxX: null, boxY: null };
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && !out.hitX) {
      b.x += sx;
      for (const s of solids) {
        if (s === b.selfBox) continue;
        if (b.x - b.hw < s.x + s.w && b.x + b.hw > s.x && b.y - b.hh < s.y + s.h && b.y + b.hh > s.y) {
          const lift = b.y + b.hh - s.y;
          if (step > 0 && b.onGround && lift > 0 && lift <= step && dy >= -1e-6 && clearAt(b, b.x, s.y - b.hh - 0.001, solids)) {
            b.y = s.y - b.hh - 0.001;   // stepped up: keep walking
            out.stepped = (out.stepped || 0) + lift;
            break;
          }
          if (sx > 0) b.x = s.x - b.hw - 0.001; else b.x = s.x + s.w + b.hw + 0.001;
          out.hitX = sx > 0 ? 1 : -1; out.vx = b.vx; out.boxX = s;
          b.vx = -b.vx * restitution;
          break;
        }
      }
    }
    if (sy !== 0 && !out.hitY) {
      b.y += sy;
      for (const s of solids) {
        if (s === b.selfBox) continue;
        if (b.x - b.hw < s.x + s.w && b.x + b.hw > s.x && b.y - b.hh < s.y + s.h && b.y + b.hh > s.y) {
          if (sy > 0) b.y = s.y - b.hh - 0.001; else b.y = s.y + s.h + b.hh + 0.001;
          out.hitY = sy > 0 ? 1 : -1; out.vy = b.vy; out.boxY = s;
          b.vy = -b.vy * restitution;
          break;
        }
      }
    }
  }
  return out;
}

// Would a body fit at (x, y) without overlapping any solid?
export function clearAt(b, x, y, solids) {
  for (const s of solids) {
    if (s === b.selfBox) continue;
    if (x - b.hw < s.x + s.w && x + b.hw > s.x && y - b.hh < s.y + s.h && y + b.hh > s.y) return false;
  }
  return true;
}
