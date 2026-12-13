// Enemy sprites, painted in code at the Keeper's full 2x detail (1 canvas
// pixel = half a world pixel). Each pose is drawn once into a small grid,
// outlined, rim-lit from the moon (upper left) and cached.
//
//   grunt: a hunched, hooded ghoul with a rusted hook-blade. Nearly the
//          Keeper's height. Red eyes in the hood; the blade rises in a windup.
//   brute: an armoured hulk, taller than the Keeper and twice as wide, behind a
//          great iron shield. The shield is the armoured front: you can SEE
//          where not to hit. Staggered, the shield drops.
//   flyer: a small hooded wraith on tattered wings.
//
// Sprites face right; the renderer mirrors them. The anchor is bottom centre.

const OUT = '#0d0912';
const cache = new Map();

class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Array(w * h).fill(null); this.ox = w >> 1; this.oy = h - 1; }
  set(x, y, col) { x = Math.round(x + this.ox); y = Math.round(y + this.oy); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = col; }
  get(x, y) { x = Math.round(x + this.ox); y = Math.round(y + this.oy); return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.c[y * this.w + x] : null; }
  rect(x, y, w, h, col) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, col); }
  disc(cx, cy, r, col, sx = 1, sy = 1) {
    for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) if ((x / sx) ** 2 + (y / sy) ** 2 <= r * r + r * 0.6) this.set(cx + x, cy + y, col);
  }
  line(x0, y0, x1, y1, col, wdt = 1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; this.rect(Math.round(x - (wdt - 1) / 2), Math.round(y - (wdt - 1) / 2), wdt, wdt, col); }
  }
  // outline every filled shape, then rim-light filled cells whose upper-left neighbour is empty
  finish(rim, white) {
    const w = this.w, h = this.h, src = this.c.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (src[y * w + x]) continue;
      const n = (dx, dy) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < w && Y < h && src[Y * w + X] && src[Y * w + X] !== OUT; };
      void n;   // no dark outlines (user rule): shapes are defined by their own rim light and shading
    }
    if (rim) for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) {
      const v = src[y * w + x];
      if (!v || v === OUT || v.k === 'eye') continue;
      if (!src[(y - 1) * w + x] && !src[y * w + x - 1]) this.c[y * w + x] = rim;
    }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    for (let i = 0; i < w * h; i++) {
      const v = this.c[i];
      if (!v) continue;
      g.fillStyle = white ? (v === OUT ? '#2a2028' : '#ffffff') : (typeof v === 'string' ? v : v.c);
      g.fillRect(i % w, Math.floor(i / w), 1, 1);
    }
    return { canvas: cv, ax: this.ox, ay: this.oy };
  }
}
const eye = (c) => ({ c, k: 'eye' });

// ---------------- grunt ----------------
// the Chainbreaker wears rust-red rags over the same ghoul
const G_BREAKER = { cloak: '#5a2e34', cloakD: '#381a20', cloakL: '#7a454a', rim: '#b88a8a' };
const G = { cloak: '#4a3a52', cloakD: '#2e2436', cloakL: '#66536f', rim: '#a490ae', hood: '#07050a', leg: '#211a27', bone: '#b8a8b0', boneD: '#7a6a74', blade: '#8f8590', bladeL: '#e8dccb', rust: '#7a4234' };

function grunt(pose, frame, white, breaker) {
  const G0 = G; const P = breaker ? { ...G, ...G_BREAKER } : G;
  return gruntWith(P, pose, frame, white);
  void G0;
}
function gruntWith(G, pose, frame, white) {
  const g = new Grid(44, 56);
  const lean = { windup: -2, lunge: 4, recover: 1, alert: -1, stun: -2, hurt: -4, tug: -5 }[pose] || 0;
  const crouch = pose === 'windup' ? 3 : pose === 'getup' ? 6 : pose === 'jump' ? -1 : 0;
  // legs (walk cycle: 4 frames)
  const ph = [0, 1, 0, -1][frame % 4];
  const step = pose === 'walk' ? ph * 3 : 0;
  g.line(-3 - step, -13 + crouch * 0.5, -4 - step * 1.4, -2, G.leg, 3); g.rect(-6 - step * 1.4, -2, 4, 2, G.leg);
  g.line(3 + step, -13 + crouch * 0.5, 4 + step * 1.4, -2, G.leg, 3); g.rect(3 + step * 1.4, -2, 4, 2, G.leg);
  // cloak: a ragged bell from the shoulders to the shins
  const top = -37 + crouch, hem = -9 + Math.round(crouch * 0.3);
  for (let y = top; y <= hem; y++) {
    const k = (y - top) / (hem - top);
    const hw = Math.round(7 + 5 * k);
    const cx = Math.round(lean * (1 - k) * 1.5);
    for (let x = -hw; x <= hw; x++) {
      if (y > hem - 4 && ((x * 7 + y * 3 + frame * 5) % 9 + 9) % 9 < (y - (hem - 4)) * 2) continue;   // tatters
      const col = x < -hw + 2 ? G.cloakL : x > hw - 3 ? G.cloakD : (x === -2 || x === 4) && y > top + 6 ? G.cloakD : G.cloak;
      g.set(cx + x, y, col);
    }
  }
  // hood with a point trailing back, dark inside, two red eyes
  const hx = Math.round(lean * 1.6) + 1, hy = top - 6;
  g.disc(hx, hy, 7, G.cloak, 1, 0.95);
  g.line(hx - 5, hy - 3, hx - 10, hy - 9, G.cloak, 3); g.set(hx - 11, hy - 10, G.cloakD);
  for (let x = -6; x <= -2; x++) g.set(hx + x, hy - 6, G.cloakL);
  g.disc(hx + 3, hy + 1, 3, G.hood, 1.2, 1);
  const glow = pose === 'windup' || pose === 'alert';
  if (pose === 'hurt') { g.set(hx + 2, hy, eye('#ff4a3a')); g.set(hx + 3, hy + 1, eye('#ff4a3a')); g.set(hx + 5, hy, eye('#ff4a3a')); g.set(hx + 4, hy + 1, eye('#ff4a3a')); }
  else { g.set(hx + 3, hy, eye(glow ? '#ffd0c0' : '#ff4a3a')); g.set(hx + 5, hy, eye(glow ? '#ffd0c0' : '#ff4a3a')); }
  // arm and hook-blade
  const sx = hx + 2, sy = top + 6;
  let hxp, hyp, bang;
  if (pose === 'windup') { hxp = sx - 9; hyp = sy - 12; bang = -2.2; }
  else if (pose === 'lunge') { hxp = sx + 12; hyp = sy + 2; bang = 0.1; }
  else if (pose === 'recover') { hxp = sx + 8; hyp = sy + 10; bang = 1.2; }
  else if (pose === 'stun') { hxp = sx - 4; hyp = sy + 8; bang = 2.3; }
  else if (pose === 'hurt') { hxp = sx - 7; hyp = sy - 6; bang = -2.6; }
  else if (pose === 'tug') { hxp = sx + 9; hyp = sy + 4; bang = 2.6; }
  else { hxp = sx + 5; hyp = sy + 11 + (frame % 2); bang = 1.45; }
  g.line(sx, sy, hxp, hyp, G.bone, 2); g.rect(hxp - 1, hyp - 1, 3, 3, G.boneD);
  const bx = hxp + Math.cos(bang) * 11, by = hyp + Math.sin(bang) * 11;
  g.line(hxp, hyp, bx, by, G.blade, 2);
  // the hook at the end, with a bright edge
  const hk = bang + 1.9;
  g.line(bx, by, bx + Math.cos(hk) * 5, by + Math.sin(hk) * 5, G.bladeL, 2);
  g.set(Math.round((hxp + bx) / 2), Math.round((hyp + by) / 2), G.rust);
  return g.finish(G.rim, white);
}

// ---------------- brute ----------------
const B = { iron: '#7d7584', ironD: '#4a4350', ironL: '#aaa2b2', mail: '#3a3442', mailL: '#5a5262', leg: '#2a2430', horn: '#cbbcae', hornD: '#8a7a6e', red: '#a8323a', rim: '#c6bccc', maul: '#5c5560' };

function brute(pose, frame, white) {
  const g = new Grid(80, 84);
  const charge = pose === 'charge', stag = pose === 'stagger', raise = pose === 'smashWindup', smash = pose === 'smash';
  const turn = pose === 'turn', hurt = pose === 'hurt';
  const lean = charge ? 5 : stag ? -3 : hurt ? -2 : 0;
  const ph = [0, 1, 0, -1][frame % 4], step = pose === 'walk' || charge ? ph * 3 : 0;
  // legs: armoured greaves
  for (const [lx, s] of [[-8, -step], [6, step]]) { g.rect(lx + s - 3, -18, 8, 16, B.leg); g.rect(lx + s - 4, -10, 10, 3, B.iron); g.rect(lx + s - 5, -3, 11, 3, B.ironD); }
  // torso: a barrel of mail under plate
  const top = -60 + (stag ? 4 : 0), bot = -16;
  for (let y = top; y <= bot; y++) {
    const k = (y - top) / (bot - top), hw = Math.round(17 - 4 * Math.abs(k - 0.35));
    const cx = Math.round(lean * (1 - k));
    for (let x = -hw; x <= hw; x++) g.set(cx + x, y, (x + y) % 3 === 0 ? B.mailL : B.mail);
  }
  g.rect(-14 + lean, top + 18, 28, 4, B.ironD); g.rect(-14 + lean, top + 18, 28, 1, B.iron);   // belt
  // pauldrons
  g.disc(-13 + lean, top + 3, 7, B.iron, 1.2, 0.8); g.disc(12 + lean, top + 3, 7, B.iron, 1.2, 0.8);
  g.rect(-19 + lean, top + 1, 12, 1, B.ironL); g.rect(6 + lean, top + 1, 12, 1, B.ironL);
  // horned helm with a burning visor slit
  const hx = (turn ? -1 : 2) + lean * 1.3, hy = top - 6;
  g.disc(hx, hy, 7, B.iron, 1, 1.05); g.rect(hx - 6, hy - 2, 12, 2, B.ironD);
  g.set(hx - 7, hy - 7, B.ironL);
  g.line(hx - 6, hy - 4, hx - 12, hy - 13, B.horn, 2); g.line(hx + 6, hy - 4, hx + 11, hy - 13, B.horn, 2);
  g.set(hx - 13, hy - 14, B.hornD); g.set(hx + 12, hy - 14, B.hornD);
  if (turn) g.rect(hx - 3, hy + 1, 6, 1, eye('#ff4a3a'));
  else g.rect(hx, hy + 1, 6, 1, eye(raise || charge || hurt ? '#ffd0c0' : '#ff4a3a'));
  // the maul in the back hand
  if (raise) { g.line(hx - 8, top + 6, hx - 4, top - 22, B.maul, 3); g.rect(hx - 11, top - 30, 14, 9, B.iron); g.rect(hx - 11, top - 30, 14, 2, B.ironL); }
  else if (smash) { g.line(10, top + 10, 30, -10, B.maul, 3); g.rect(26, -16, 9, 14, B.iron); g.rect(26, -16, 2, 14, B.ironL); }
  else { g.line(-16 + lean, top + 8, -24 + lean, -4, B.maul, 3); g.rect(-30 + lean, -8, 12, 8, B.iron); g.rect(-30 + lean, -8, 12, 2, B.ironL); }
  // the great shield on the front: tall plate, rivets, red sigil. Lowered when staggered.
  if (!smash) {
    // turning, the shield swings across the body: for a moment the front is open
    const sx = (turn ? 2 : 17) + lean + (charge ? 4 : 0), sy = top + (stag ? 20 : turn ? 6 : 2), sh = 40;
    g.rect(sx, sy, 9, sh, B.iron); g.rect(sx, sy, 1, sh, B.ironL); g.rect(sx + 8, sy, 1, sh, B.ironD);
    g.rect(sx, sy, 9, 2, B.ironL); g.rect(sx, sy + sh - 2, 9, 2, B.ironD);
    for (const ry of [4, sh - 6]) { g.set(sx + 2, sy + ry, B.ironL); g.set(sx + 6, sy + ry, B.ironL); }
    g.rect(sx + 3, sy + 12, 3, 12, B.red); g.rect(sx + 1, sy + 16, 7, 3, B.red);
    if (stag) { g.line(sx + 2, sy + 6, sx + 6, sy + 16, OUT, 1); }
  }
  return g.finish(B.rim, white);
}

// ---------------- flyer ----------------
const F = { body: '#5e4b66', bodyD: '#3a2c42', wing: '#2a2030', wingL: '#6e5a78', rim: '#c9b4c2' };

function flyer(pose, frame, white) {
  const g = new Grid(44, 30);
  const up = pose === 'telegraph' ? 2 : pose === 'dive' ? 3 : pose === 'hurt' ? 1 : frame % 3;   // 0 mid, 1 down, 2 up, 3 folded
  const oy = -12;
  // wings: three tattered fingers each side
  for (const side of [-1, 1]) {
    for (let f = 0; f < 3; f++) {
      const ang = up === 3 ? -0.2 : up === 2 ? -0.9 + f * 0.25 : up === 1 ? 0.6 - f * 0.15 : -0.1 + f * 0.15;
      const len = 13 - f * 2 - (up === 3 ? 6 : 0);
      const x1 = side * (5 + Math.cos(ang) * len), y1 = oy + Math.sin(ang) * len;
      g.line(side * 4, oy, x1, y1, f === 0 ? F.wingL : F.wing, 2);
    }
  }
  // small hooded body
  g.disc(0, oy, 5, F.body, 1, 1.1); g.rect(-4, oy + 2, 8, 4, F.bodyD);
  g.rect(-2, oy + 5, 1, 3, F.bodyD); g.rect(1, oy + 5, 1, 4, F.bodyD);
  g.disc(2, oy - 1, 2, '#07050a');
  const glow = pose === 'telegraph';
  if (pose === 'hurt') { g.rect(1, oy - 1, 2, 1, eye('#ff4a3a')); g.rect(4, oy - 1, 2, 1, eye('#ff4a3a')); }
  else { g.set(2, oy - 1, eye(glow ? '#ffd0c0' : '#ff4a3a')); g.set(4, oy - 1, eye(glow ? '#ffd0c0' : '#ff4a3a')); }
  return g.finish(F.rim, white);
}

export function enemySprite(type, pose, frame, white, variant) {
  const key = `${type}|${pose}|${frame}|${white ? 1 : 0}|${variant ? 1 : 0}`;
  let s = cache.get(key);
  if (!s) { s = type === 'grunt' ? grunt(pose, frame, white, variant) : type === 'brute' ? brute(pose, frame, white) : flyer(pose, frame, white); cache.set(key, s); }
  return s;
}
