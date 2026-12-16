// Draws the view (320x180 world units at 2x = a 640x360 canvas). Everything
// snaps to whole canvas pixels; the main loop scales that canvas to the screen
// by a whole number with nearest-neighbour, so pixels stay even and sharp.
import { drawBlades } from './grass.js';
import { drawAtmosphere } from './atmos.js';
import { VW as W, VH as H } from './scene.js';
import { linkSprite, LINK_SPRITE_SIZE, LINK_PITCH } from './chainArt.js';
import { enemySprite } from './enemyArt.js';
import { GEN } from './gen-sprites.js';

// NO BLACK OUTLINES, anywhere (the user's rule). selOut() softens any dark
// silhouette edge: an edge pixel that is near-black takes a darkened shade of
// the colour just inside it, so shapes keep a defined but coloured edge.
export function selOut(canvas) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const img = g.getImageData(0, 0, w, h), d = img.data, src = new Uint8ClampedArray(d);
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  const lum = (i) => 0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (!src[i + 3] || lum(i) > 48) continue;
    if (A(x + 1, y) && A(x - 1, y) && A(x, y + 1) && A(x, y - 1)) continue;   // not on the edge
    // the brightest opaque neighbour that isn't itself near-black
    let best = -1, bl = 48;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const X = x + dx, Y = y + dy;
      if (!A(X, Y)) continue;
      const j = (Y * w + X) * 4, l = lum(j);
      if (l > bl) { bl = l; best = j; }
    }
    if (best < 0) { d[i + 3] = 0; continue; }
    d[i] = src[best] * 0.72; d[i + 1] = src[best + 1] * 0.72; d[i + 2] = src[best + 2] * 0.72;
  }
  g.putImageData(img, 0, 0);
}

// Generated sprites (one painted pose each). Poses are made by moving that one
// drawing: a step bob, leaning (shear) into windups and lunges, squash on
// impact, a flap for wings. Until they load, the code-painted sprites are used.

// The Hook and the Iron Mauler, painted around the origin in fine pixels, turned to
// 'ang' (the chain's direction). Shared by the game and the head picker.
export function paintHead(g, kind, ang, flip, time) {
    const P = (px, py, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(px, py, w, h); };
    if (kind === 'hook') {
      // the Hook: a thick J of dark bronze, a bright copper point, a barb
      g.rotate(ang); if (flip < 0) g.scale(1, -1);
      const BZ = ['#2a1a10', '#5a3a1e', '#8a5a2c', '#c08440', '#f0c070'];
      for (let i = -11; i <= 3; i++) { P(i, -2, BZ[3]); P(i, -1, BZ[2]); P(i, 0, BZ[2]); P(i, 1, BZ[1]); P(i, 2, BZ[0]); }   // shank, 5 thick
      for (let k = 0; k < 4; k++) P(-13, -3 + k * 2, BZ[3], 2, 1);  // the eye's wraps
      P(-14, -3, BZ[0], 1, 7);
      for (let a = 0; a <= 20; a++) {                                // the bend, thick and shaded
        const q = -Math.PI / 2 + (a / 20) * Math.PI;
        for (let r = 5; r <= 9; r++) {
          const px = Math.round(3 + Math.cos(q) * r), py = Math.round(7 + Math.sin(q) * r);
          P(px, py, r === 9 ? BZ[0] : r === 5 ? BZ[4] : BZ[r === 6 ? 3 : 2]);
        }
      }
      for (let i = 0; i < 9; i++) { const px = 3 - i, py = 16 - Math.floor(i * 0.55); P(px, py, i < 3 ? '#ffe0a0' : BZ[3]); P(px, py + 1, BZ[1]); }   // the point curling back
      P(-6, 11, '#ffe0a0'); P(-5, 12, BZ[3]); P(-4, 13, BZ[2]);          // barb
    } else {
      // the Iron Mauler, 1.5x: a near-black iron ball, long bone-white spikes, an iron
      // collar where the chain is riveted on; it turns as it goes
      g.rotate(ang);
      for (let i = -10; i <= -6; i++) { P(i, -2, '#4a4652', 1, 3); P(i, -2, '#7a7684'); }   // collar
      g.rotate(time * 5 * (flip || 1));
      const R = 7;
      for (let k = 0; k < 8; k++) {
        const q = (k / 8) * Math.PI * 2, c = Math.cos(q), s2 = Math.sin(q);
        for (let i = R - 1; i < R + 5; i++) {
          const wdt = i < R + 2 ? 2 : 1;
          P(Math.round(c * i - (wdt > 1 ? s2 : 0)), Math.round(s2 * i + (wdt > 1 ? c : 0)), i > R + 3 ? '#f4efe0' : '#c8c0aa');
          if (wdt > 1) P(Math.round(c * i), Math.round(s2 * i), '#8e8670');
        }
      }
      for (let py = -R; py <= R; py++) for (let px = -R; px <= R; px++) {
        const d = px * px + py * py; if (d > R * R) continue;
        const lit = (-px - py) / (R * 1.4);
        P(px, py, d > (R - 1) * (R - 1) ? '#08070a' : lit > 0.5 ? '#5e5a66' : lit > 0.1 ? '#3a3742' : lit > -0.4 ? '#24222a' : '#141218');
      }
      P(-3, -4, '#c8c4d0', 2, 1); P(-4, -3, '#9894a2'); P(-2, -5, '#e8e4ee');   // a glint
      for (const [rx, ry] of [[3, 2], [-1, 4], [4, -2]]) P(rx, ry, '#4e4a56');          // rivets
    }
}

// ---- the forest's creatures, built in code (fine pixels, facing right, feet at the bottom centre) ----
const CREATURE = new Map();
function creatureSprite(look, pose, frame, white) {
  const key = look + pose + frame + (white ? 'w' : '');
  if (CREATURE.has(key)) return CREATURE.get(key);
  const wid = look === 'widow';
  const W = wid ? 44 : 34, H = wid ? 30 : 22;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = white ? '#ffffff' : col; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const ell = (cx, cy, rx, ry, top, mid, low) => {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) > 1) continue;
      P(cx + x, cy + y, y < -ry * 0.45 ? top : y > ry * 0.5 ? low : mid);
    }
  };
  const line = (x0, y0, x1, y1, col, wd = 1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let i = 0; i <= n; i++) P(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, col, wd, wd); };
  if (!wid) {
    // Mire Leech: a slick, segmented body; a pale ring of teeth that opens as it leaps
    const open = pose === 'attack' || pose === 'windup', flop = pose === 'stun' ? (frame ? 2 : -2) : 0;
    const by = H - 7;
    for (let i = 0; i < 5; i++) {
      const sx = 6 + i * 4.5, sy = by - Math.sin(i * 0.9 + frame) * (pose === 'attack' ? 0.5 : 1.5) + (i === 0 ? flop : 0);
      ell(sx, sy, 4, 4 - (i === 0 ? 1 : 0), '#4a7a70', '#22403c', '#0f1f1d');
      P(sx - 1, sy - 3, '#8ab8a8');                                   // wet highlight
    }
    const hx = 28, hy = by - (pose === 'attack' ? 2 : 0);
    ell(hx, hy, 5, 5, '#4a7a70', '#22403c', '#0f1f1d');
    if (open) { ell(hx + 2, hy, 3, 3, '#3a0e10', '#200608', '#200608'); for (let a = 0; a < 8; a++) { const q = a / 8 * Math.PI * 2; P(hx + 2 + Math.cos(q) * 3, hy + Math.sin(q) * 3, '#e8f4c8'); } }
    else { P(hx + 3, hy - 1, '#e8f4c8', 2, 1); P(hx + 4, hy + 1, '#6a8a7a', 2, 1); }
  } else {
    // Hanging Widow: a small dark body slung between long jointed legs, a pale mask
    // with pinpoint eyes. Drawn standing; flipped to hang under its branch.
    const tuck = pose === 'attack' ? 4 : 0, sp = pose === 'walk' ? frame : 0;
    const cy = H - 14 + tuck * 0.3;
    for (let i = 0; i < 4; i++) {                                     // legs: up to a knee, down to a point
      for (const side of [-1, 1]) {
        const reach = 7 + i * 3.2 - tuck, kneeY = cy - 9 + i + (pose === 'walk' && (i + sp) % 2 ? 2 : 0);
        const kx = 22 + side * (reach * 0.65), fx = 22 + side * reach * 1.15, fy = H - 1 - (pose === 'walk' && (i + sp) % 2 ? 1 : 0);
        line(22 + side * 3, cy, kx, kneeY, i % 2 ? '#0c1416' : '#1a2628');
        line(kx, kneeY, fx, fy, i % 2 ? '#0c1416' : '#1a2628');
      }
    }
    ell(22, cy, 7, 5, '#2c3c3c', '#1c2a2c', '#0c1416');               // body
    ell(28, cy - 1, 4, 3, '#d8f0e0', '#b8d0c4', '#8a9e9a');           // the mask
    const eye = pose === 'windup' || pose === 'attack' ? '#ff6a4a' : '#0c1416';
    P(29, cy - 2, eye); P(30, cy - 1, eye); P(27, cy - 2, eye);
    if (pose === 'stun') for (let i = 0; i < 3; i++) P(18 + i * 4, cy - 9, '#d8f0e0');
  }
  CREATURE.set(key, c);
  return c;
}

const genArt = {};
for (const [k, src] of Object.entries(GEN)) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    selOut(c); selOut(c);   // twice: the painted art has a 1-2 px dark rim
    const w = document.createElement('canvas'); w.width = img.width; w.height = img.height;
    const wg = w.getContext('2d'); wg.drawImage(img, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#ffffff'; wg.fillRect(0, 0, w.width, w.height);
    genArt[k] = { canvas: c, white: w };
  };
  img.src = src;
}
import { drawText, textWidth } from './hud.js';
import { PAL, heroPixels, gruntPixels, bladeFor } from './sprites.js';
import { drawProp, HERO } from './assets.js';

// Which painted frame the hero shows. Animations the sheets don't have yet borrow
// the nearest one; run and sprint step with the feet (runPhase), the rest by time.
const HERO_FALLBACK = {
  wallSlide: ['wallSlide', 'fall'], climb: ['climb', 'wallSlide', 'rise'], wallKick: ['wallKick', 'rise'], roll: ['roll', 'land'],
  swing: ['swing', 'apex'], zip: ['zip', 'apex'], slam: ['slam', 'fall'], slamWind: ['slamWind', 'land'],
  throw: ['throw', 'idle'], hurt: ['hurt', 'skid'], slamLand: ['slamLand', 'land'], mantle: ['mantle', 'land'], slide: ['slide', 'land'], skid: ['skid', 'land'],
};
function heroFrame(hero) {
  const names = HERO_FALLBACK[hero.anim] || [hero.anim, 'idle'];
  let A = null;
  for (const n of names) if (HERO.anims[n]) { A = HERO.anims[n]; break; }
  if (!A) A = HERO.anims.idle;
  if (!A) return null;
  const n = A.frames.length;
  let i;
  if (hero.anim === 'run' || hero.anim === 'sprint') i = Math.floor((hero.runPhase / (Math.PI * 2)) * n) % n;
  else if (hero.anim === 'roll' || hero.anim === 'slam') i = n - 1;
  else if (hero.anim === 'swing' && A === HERO.anims.swing) {
    // the frame follows where you hang in the swing: far back, under, far forward
    const p = hero.world.chain.heroPivot(), b = hero.body;
    const t = (b.x - p.x) / Math.max(10, Math.hypot(b.x - p.x, b.y - p.y)) * hero.facing;
    i = Math.max(0, Math.min(n - 1, Math.round((t + 0.75) / 1.5 * (n - 1))));
  }
  else { i = Math.floor(hero.animT * A.fps); i = A.loop ? i % n : Math.min(n - 1, i); }
  const f = A.frames[(i + n) % n];
  f.wall = A === HERO.anims.wallSlide || (A === HERO.anims.wallKick && i < 2);
  return f;
}
import { fineChain, drawRingFine } from './fine.js';
import { KEEPER_PAL, KEEPER_UPPER, KEEPER_HIP, KEEPER_CX } from './keeper.js';
import { Scene } from './scene.js';
import { drawHud } from './hud.js';

// The game renders at 2x the world resolution: physics stays in world units,
// the hero, enemies and chain are drawn at full 2x detail.
export const RS = 2;
import { CFG } from '../game/config.js';

const HERO_PX = heroPixels();
const GRUNT_PX = [gruntPixels(0), gruntPixels(1)];

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.c.width = W * RS; this.c.height = H * RS;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.scene = new Scene();
    this.buildKeeper();
  }

  // ---------- crossing a join: the old biome's look melts into the new one ----------
  // The geometry is the same on both sides, so only the art changes: a frame of
  // the old biome's backdrop and terrain is held and faded out over the new one,
  // following the camera.
  captureBack(world, time) {
    if (!this.blendC) { this.blendC = document.createElement('canvas'); this.blendC.width = this.c.width; this.blendC.height = this.c.height; }
    const bg = this.blendC.getContext('2d');
    bg.setTransform(1, 0, 0, 1, 0, 0); bg.clearRect(0, 0, this.blendC.width, this.blendC.height);
    bg.imageSmoothingEnabled = false;
    this.scene.drawBack(bg, world, time, world.camera, RS);
    bg.setTransform(1, 0, 0, 1, 0, 0);
    // feather the held frame's edges, so as the camera moves on there is no line where it ends
    const Wc = this.blendC.width, Hc = this.blendC.height, f = 90;
    bg.globalCompositeOperation = 'destination-out';
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, f, 0, 0, 0, f, Hc], [Wc, 0, Wc - f, 0, Wc - f, 0, f, Hc], [0, 0, 0, f, 0, 0, Wc, f], [0, Hc, 0, Hc - f, 0, Hc - f, Wc, f]]) {
      const gr = bg.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      bg.fillStyle = gr; bg.fillRect(rx, ry, rw, rh);
    }
    bg.globalCompositeOperation = 'source-over';
    this.blendCam = { x: world.camera.x, y: world.camera.y };
  }
  startBlend(world) {
    if (!world.joinDelta || !this.blendCam) { this.blend = null; return; }
    this.blend = { t: 0, dur: 1.1, cx: this.blendCam.x + world.joinDelta.dx, cy: this.blendCam.y + world.joinDelta.dy, last: performance.now() };
  }
  drawBlend(world) {
    const b = this.blend;
    if (!b) return;
    const now = performance.now(); b.t += Math.min(0.05, (now - b.last) / 1000); b.last = now;
    if (b.t >= b.dur) { this.blend = null; return; }
    const g = this.g, cam = world.camera, a = 1 - b.t / b.dur;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = a * a * (3 - 2 * a);
    g.drawImage(this.blendC, Math.round((b.cx - cam.x) * RS), Math.round((b.cy - cam.y) * RS));
    g.restore();
  }

  // ---------- frame ----------
  draw(world, input, time) {
    const g = this.g;
    this.world = world;
    const cam = world.camera;
    g.imageSmoothingEnabled = false;
    // scene.drawBack leaves the transform at world scale with camera shake applied
    this.scene.drawBack(g, world, time, cam, RS);
    this.drawBlend(world);
    // build the next biome ahead, a little each frame
    if (world.run && world.state === 'play') {
      const next = world.run.peek();
      if (next && (!this.scene.job || this.scene.job.key !== next.id)) this.scene.prebuild(next);
      // work harder as the hero nears the join, so it is ready when he gets there
      const J = world.level.join && world.level.join.out, hb = world.hero.body;
      const near = J && Math.hypot(hb.x - J.x, hb.y - J.y) < 700;
      this.scene.tick(near ? 12 : 6);
      world.nextReady = !next || (this.scene.job && this.scene.job.key === next.id && this.scene.job.done);
    }
    if (world.critters) world.critters.draw(g, cam, time);
    this.drawRing(world);
    for (const c of world.crates) this.drawCrate(c, time);
    this.drawDecals(world);
    for (const e of world.enemies) {
      if (e.body.x < cam.x - 40 || e.body.x > cam.x + W + 40 || e.body.y < cam.y - 50 || e.body.y > cam.y + H + 50) continue;
      if (e.fade > 0) g.globalAlpha = Math.max(0.15, 1 - e.fade / 0.4);
      const eo = e.body.onGround ? rampLift(world.level, e.body) : 0;
      e.body.y += eo;
      this.drawEnemy(e, time, world);
      e.body.y -= eo;
      g.globalAlpha = 1;
    }
    for (const c of world.corpses) this.drawCorpse(c, time);
    this.drawMarks(world, time);
    // a stowed chain hangs at his side, behind the body (like the art); a thrown one is in front
    const behind = world.chain.state === 'stowed' || world.chain.state === 'retract';
    if (behind) this.drawChain(world.chain);
    // on a smoothed ramp the feet sit on the drawn curve, not the cell top beneath it
    const hb0 = world.hero.body, ho = hb0.onGround ? rampLift(world.level, hb0) : 0;
    hb0.y += ho;
    this.drawHero(world.hero, time);
    hb0.y -= ho;
    if (!behind) this.drawChain(world.chain);
    // loose grass in front of everyone's feet
    drawBlades(g, world.level.grass, world, time, cam, W);
    this.drawParticles(world);
    this.drawAim(world, input);
    if (world.debug) this.drawDebug(world);
    this.scene.drawFront(g, world, time, cam, RS);
    drawAtmosphere(g, world, time, cam, RS, W * RS, H * RS);
    if (world.slowmo && world.slowmo.k > 0.01) this.drawSlowmo(world);
    if (world.impacts.frame) this.drawImpactFrame(world, time);
    g.setTransform(RS, 0, 0, RS, 0, 0);
    drawHud(g, world, time);
    const hero = world.hero;
    if (hero.hurtFlash > 0) {
      g.fillStyle = `rgba(160,30,40,${hero.hurtFlash * 0.9})`;
      g.fillRect(0, 0, W, 2); g.fillRect(0, H - 2, W, 2); g.fillRect(0, 0, 2, H); g.fillRect(W - 2, 0, 2, H);
    }
  }

  px(x, y, c, w = 1, h = 1) { this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), w, h); }
  // a FINE pixel (half a world pixel): x, y in world units, w, h in fine pixels
  hp(x, y, c, w = 1, h = 1) { this.g.fillStyle = c; this.g.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, w / 2, h / 2); }

  // slow motion: a dithered dark border closes in and the budget shows as a thin bar under the hero
  drawSlowmo(world) {
    const g = this.g, k = world.slowmo.k;
    if (!this.vig) {
      this.vig = document.createElement('canvas'); this.vig.width = W; this.vig.height = H;
      const v = this.vig.getContext('2d');
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2), r = Math.sqrt(dx * dx * 0.8 + dy * dy * 1.1);
        const t = (r - 0.93) / 0.3, bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
        if (t > bayer) { v.fillStyle = '#07040a'; v.fillRect(x, y, 1, 1); }
      }
    }
    const cam = world.camera;
    g.setTransform(RS, 0, 0, RS, 0, 0);
    g.globalAlpha = 0.14 * k; g.fillStyle = '#0a0612'; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.6 * k; g.drawImage(this.vig, 0, 0); g.globalAlpha = 1;
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    const s = world.slowmo, hb = world.hero.body;
    if (s.active) {
      const w = Math.round(14 * Math.max(0, s.budget) / CFG.slowmoMax);
      this.px(hb.x - 7, hb.y + hb.hh + 4, '#2a2030', 14, 1);
      this.px(hb.x - 7, hb.y + hb.hh + 4, '#e8dccb', w, 1);
    }
  }

  // ---------------- impact frame ----------------
  // Crushing hits only. Two beats of two frames (about 67 ms, played inside
  // the hit-stop, never added to it), confined to a dithered disc around the
  // hit instead of the whole screen:
  //   beat 1: dark disc, the struck body / hero / chain as white silhouettes
  //           with a red smear trailing back along the hit, chunky star burst
  //   beat 2: the disc inverts (pale), silhouettes go to ink, burst shrinks
  // Silhouettes are true size and every shape sits on the world pixel grid,
  // so nothing is scaled off-grid or drawn finer than the art around it.
  drawImpactFrame(world, time) {
    const f = world.impacts.frame, g = this.g, cam = world.camera;
    const CW = W * RS, CH = H * RS;
    const mk = () => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; };
    if (!this.ifc) { const [a, ag] = mk(), [b, bg] = mk(), [c, cg] = mk(); this.ifc = { sil: a, silg: ag, red: b, redg: bg, tmp: c, tmpg: cg }; }
    const F = this.ifc;
    const A = f.t / f.dur < 0.5;
    const ink = A ? '#ffffff' : '#140a16', bgc = A ? '#0b0610' : '#eee3e9', accent = A ? '#e0384c' : '#7a1424';
    // disc mask in world pixels with a dithered rim (built once per impact)
    const R = Math.round(24 + 18 * f.I);
    if (!f.disc) {
      this.discs = this.discs || new Map();
      let d = this.discs.get(R);
      if (!d) {
        d = document.createElement('canvas'); d.width = d.height = R * 2 + 1;
        const dg = d.getContext('2d'), img = dg.createImageData(R * 2 + 1, R * 2 + 1);
        for (let y = 0; y <= R * 2; y++) for (let x = 0; x <= R * 2; x++) {
          const r = Math.hypot(x - R, y - R) / R;
          const bay = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
          if (r < 0.72 || (r < 1 && (1 - r) / 0.28 > bay)) { const p = (y * (R * 2 + 1) + x) * 4; img.data[p] = img.data[p + 1] = img.data[p + 2] = img.data[p + 3] = 255; }
        }
        dg.putImageData(img, 0, 0);
        this.discs.set(R, d);
      }
      f.disc = d;
    }
    // 1) silhouettes (true size) of the hero, the chain and what was hit
    const mainG = this.g;
    F.silg.setTransform(1, 0, 0, 1, 0, 0); F.silg.clearRect(0, 0, CW, CH);
    this.g = F.silg;
    F.silg.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    for (const e of f.targets) if (e.body) { const wasDead = e.dead; e.dead = false; this.drawEnemy(e, time, world); e.dead = wasDead; }
    this.drawChain(world.chain);
    this.drawHero(world.hero, time);
    this.g = mainG;
    F.silg.setTransform(1, 0, 0, 1, 0, 0);
    F.redg.setTransform(1, 0, 0, 1, 0, 0); F.redg.clearRect(0, 0, CW, CH); F.redg.drawImage(F.sil, 0, 0);
    F.redg.globalCompositeOperation = 'source-in'; F.redg.fillStyle = accent; F.redg.fillRect(0, 0, CW, CH); F.redg.globalCompositeOperation = 'source-over';
    F.silg.globalCompositeOperation = 'source-in'; F.silg.fillStyle = ink; F.silg.fillRect(0, 0, CW, CH); F.silg.globalCompositeOperation = 'source-over';
    // 2) compose the frame
    const T = F.tmpg;
    T.setTransform(1, 0, 0, 1, 0, 0); T.clearRect(0, 0, CW, CH);
    T.fillStyle = bgc; T.fillRect(0, 0, CW, CH);
    // burst: chunky rays on the world grid
    T.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    let sd = f.seed;
    const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
    const base = Math.atan2(f.ny, f.nx), cx = Math.round(f.x), cy = Math.round(f.y);
    const rays = 9 + Math.floor(rnd() * 3);
    for (let k = 0; k < rays; k++) {
      const a = base + (k / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
      const along = Math.cos(a - base);
      const len = (8 + 16 * f.I) * (0.7 + 0.6 * Math.max(0, along) + rnd() * 0.3) * (A ? 1 : 0.7);
      for (let t = 3; t < len; t += 1) {
        const wdt = t < len * 0.4 ? 3 : t < len * 0.75 ? 2 : 1;
        T.fillStyle = t < len * 0.3 ? accent : ink;
        T.fillRect(Math.round(cx + Math.cos(a) * t - wdt / 2), Math.round(cy + Math.sin(a) * t - wdt / 2), wdt, wdt);
      }
    }
    T.fillStyle = ink; T.fillRect(cx - 3, cy - 3, 7, 7); T.fillStyle = accent; T.fillRect(cx - 1, cy - 1, 3, 3);
    // red smear back along the hit, then the silhouettes
    T.setTransform(1, 0, 0, 1, 0, 0);
    if (A) for (const k of [6, 3]) T.drawImage(F.red, Math.round(-f.nx * k) * RS, Math.round(-f.ny * k) * RS);
    T.drawImage(F.sil, 0, 0);
    // 3) keep only the disc (beat 2's disc is a little smaller)
    const scale = A ? 1 : 0.8, dr = Math.round(R * scale);
    T.globalCompositeOperation = 'destination-in';
    T.drawImage(f.disc, Math.round((cx - dr + cam.ox) * RS), Math.round((cy - dr + cam.oy) * RS), (dr * 2 + 1) * RS, (dr * 2 + 1) * RS);
    T.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(F.tmp, 0, 0);
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
  }



  // cracks left in the stone by heavy environmental impacts (fade out)
  // Blood: a canvas the size of the level that stains are painted into and never wiped
  // (until the level changes). Drops that land paint a splat on a floor, a run down a
  // wall; resting corpses spread a pool along the ground under them.
  paintBlood(world) {
    const L = world.level;
    if (!this.bloodC || this.bloodKey !== world.levelSerial) {
      this.bloodC = document.createElement('canvas'); this.bloodC.width = Math.ceil(L.w * RS); this.bloodC.height = Math.ceil(L.h * RS);
      this.bloodKey = world.levelSerial; world.particles.stains.length = 0;
    }
    const b = this.bloodC.getContext('2d');
    const F = (x, y, c, w = 1, h = 1) => { b.fillStyle = c; b.fillRect(Math.round(x), Math.round(y), w, h); };
    for (const st of world.particles.stains) {
      const X = st.x * RS, Y = st.y * RS;
      if (st.floor) {
        // a splat on the ground: smeared the way it was flying
        const n = 1 + st.size + ((Math.abs(st.vx) / 120) | 0), dir = Math.sign(st.vx) || 1;
        for (let k = 0; k < n; k++) F(X + dir * k, Y + (k > 1 && Math.random() < 0.3 ? 1 : 0), k ? st.c : '#4a0408');
        if (st.size > 1) F(X - dir, Y, st.c);
      } else {
        // on a wall or a trunk: it runs down
        const run = 1 + ((Math.random() * (st.size > 1 ? 7 : 4)) | 0);
        for (let k = 0; k < run; k++) F(X, Y + k, k === run - 1 ? '#4a0408' : st.c);
      }
    }
    world.particles.stains.length = 0;
    // pools spreading under resting corpses
    for (const c of world.corpses) {
      if (!c.rest || !c.pool) continue;
      const r = Math.floor(c.pool * RS), drawn = c.poolDrawn || 0;
      if (r <= drawn) continue;
      const cx = c.e.body.x * RS, gy = Math.round(c.groundY * RS);
      for (let x = -r; x <= r; x++) {
        if (Math.abs(x) < drawn) continue;
        const wx = (cx + x) / RS;
        if (!world.solidAt(wx, c.groundY + 1) || world.solidAt(wx, c.groundY - 1)) continue;   // only on the ground's top
        const edge = Math.abs(x) > r - 2;
        F(cx + x, gy - 1, edge ? '#5a080c' : '#7a0c12');
        if (!edge && Math.abs(x) < r * 0.6) F(cx + x, gy - 2, '#8a0e14');
        F(cx + x, gy, '#3a0306');
      }
      c.poolDrawn = r;
    }
  }

  drawDecals(world) {
    this.paintBlood(world);
    if (this.bloodC) this.g.drawImage(this.bloodC, 0, 0, this.bloodC.width / RS, this.bloodC.height / RS);
    for (const d of world.impacts.decals) {
      const a = Math.min(1, d.t / 1.5);
      this.g.globalAlpha = 0.85 * a;
      let s = d.seed;
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      // crack lines run along the surface (perpendicular to the normal)
      const tx = -d.ny, ty = d.nx;
      for (let arm = 0; arm < 3; arm++) {
        let x = d.x - d.nx * 1, y = d.y - d.ny * 1;
        const dir = arm === 0 ? 1 : arm === 1 ? -1 : (rnd() < 0.5 ? 1 : -1);
        const L = d.len * (arm === 2 ? 0.5 : 1);
        for (let k = 0; k < L; k++) {
          this.hp(x + d.nx * 0.5, y + d.ny * 0.5, '#7c6479');   // lit lip on the open side
          this.hp(x, y, '#060309'); this.hp(x + tx * dir * 0.5, y + ty * dir * 0.5, '#060309');
          if (k < 3) this.hp(x - d.nx * 0.5, y - d.ny * 0.5, '#060309');
          x += tx * dir + (rnd() - 0.5) * 1.2 - d.nx * (arm === 2 ? 0.6 : 0);
          y += ty * dir + (rnd() - 0.5) * 1.2 - d.ny * (arm === 2 ? 0.6 : 0);
        }
      }
      this.g.globalAlpha = 1;
    }
  }

  drawRing(world) {
    for (const r of world.rings) {
      if (r.plant) {
        // a driven iron spike with a ring-eye, standing out of the stone (fine pixels)
        for (let k = -4; k <= 6; k++) {
          const x = r.x - r.nx * k * 0.5, y = r.y - r.ny * k * 0.5;
          this.hp(x - 0.5, y - 0.5, k < 0 ? PAL.ironD : PAL.iron, 2, 2);
          if (k >= 0) this.hp(x - 0.5 - r.ny * 0.5, y - 0.5 + r.nx * 0.5, '#8d8597');
        }
        drawRingFine(this.g, r.x + r.nx * 3.5, r.y + r.ny * 3.5, 1.5);
        continue;
      }
      drawRingFine(this.g, r.x, r.y, r.r);
    }
  }

  drawMarkers(world, time) {
    for (const m of world.markers) {
      if (m.kind === 'spawn') {
        const on = Math.floor(time * 16) % 2 === 0;
        if (on) { this.px(m.x - 2, 2, '#c43a3a', 5, 1); this.px(m.x - 1, 3, '#c43a3a', 3, 1); this.px(m.x, 4, '#c43a3a'); }
      }
    }
  }

  drawCrate(c, time) {
    if (c.cage) { this.drawCage(c, time); return; }
    const b = c.body;
    if (drawProp(this.g, 'crate', b.x, b.y + 8)) { if (c.hooked) this.hp(b.x - 1, b.y - 8.5, PAL.ironL, 4, 1); return; }
    const x = Math.round(b.x - 8), y = Math.round(b.y - 8);
    this.px(x, y, PAL.woodDD, 16, 16);
    this.px(x + 1, y + 1, PAL.wood, 14, 14);
    for (let i = 0; i < 3; i++) this.px(x + 1, y + 4 + i * 4, PAL.woodD, 14, 1);
    this.px(x + 1, y + 1, PAL.woodL, 14, 1);
    // diagonal brace
    for (let i = 0; i < 13; i++) this.px(x + 1 + i, y + 14 - i, PAL.woodD);
    if (c.hooked) this.px(x + 7, y - 1, PAL.ironL, 2, 1);
  }

  // an iron gibbet cage: hangs on a chain until cut, then lies where it fell
  drawCage(c, time) {
    const b = c.body, x = Math.round(b.x - b.hw), y = Math.round(b.y - b.hh), w = b.hw * 2, h = b.hh * 2;
    if (c.hang && !c.cut) {
      const H2 = c.hang, tx = H2.ax + Math.sin(H2.th) * H2.len, ty = H2.ay + Math.cos(H2.th) * H2.len;
      fineChain(this.g, H2.ax, H2.ay, tx, ty - 9);
    }
    if (drawProp(this.g, 'cage', b.x, b.y + b.hh)) { if (c.hooked) this.hp(b.x - 1, b.y + b.hh - 28, '#ffffff', 4, 1); return; }
    this.px(x, y, '#1a1420', w, h);
    // bones inside
    this.px(x + 4, y + h - 5, '#b8a8a0', 6, 2); this.px(x + 9, y + h - 7, '#d8ccc4', 3, 3); this.px(x + 10, y + h - 6, '#1a1420', 1, 1);
    for (let i = 0; i < 5; i++) this.px(x + 1 + i * 3.5, y, PAL.iron, 1, h);
    this.px(x, y, PAL.ironL, w, 2); this.px(x, y + h - 2, PAL.iron, w, 2); this.px(x, Math.round(y + h / 2), PAL.ironD, w, 1);
    this.px(x + w / 2 - 1, y - 3, PAL.ironL, 2, 3);
    if (c.hooked) this.px(x + w / 2 - 1, y - 4, '#ffffff', 2, 1);
    void time;
  }

  // Which painted pose an enemy is in right now.
  enemyPose(e, time) {
    const b = e.body, moving = Math.abs(b.vx) > 12 && b.onGround;
    const walkF = Math.floor(e.anim * (e.state === 'charge' ? 12 : 7)) % 4;
    const hurt = e.hurtT > 0 && !e.dead;
    if (e.type === 'flyer') {
      if (hurt) return ['hurt', 0];
      if (e.state === 'telegraph') return ['telegraph', 0];
      if (e.state === 'dive' || e.stun > 0 || e.flung) return ['dive', 0];
      return ['hover', Math.floor(time * 9 + e.id) % 3];
    }
    if (e.type === 'brute') {
      if (e.stun > 0) return ['stagger', 0];
      if (hurt) return ['hurt', 0];
      if (e.turnTimer > 0.12) return ['turn', 0];
      if (e.state === 'windup' || e.state === 'charge') return ['charge', e.state === 'charge' ? walkF : 0];
      if (e.state === 'smashWindup') return ['smashWindup', 0];
      if (e.state === 'smash') return ['smash', 0];
      return moving ? ['walk', walkF] : ['idle', 0];
    }
    const st = e.state;
    if (st === 'tug') return ['tug', 0];
    if (hurt && st !== 'down') return ['hurt', 0];
    if (st === 'windup') return ['windup', 0];
    if (st === 'lunge') return ['lunge', 0];
    if (st === 'recover') return ['recover', 0];
    if (st === 'alert' || e.alertMark > 0.5) return ['alert', 0];
    if (st === 'getup') return ['getup', 0];
    if (e.stun > 0 || e.flung || st === 'down') return ['stun', 0];
    if (!b.onGround) return ['jump', 0];
    return moving ? ['walk', walkF] : ['idle', Math.floor(time * 1.5 + e.id) % 2];
  }

  // The forest's creatures, drawn in code until their art exists (creatureSprite).
  drawCreature(e, time, rot) {
    const g = this.g, cam = this.world.camera, b = e.body;
    const st = e.state, moving = Math.abs(b.vx) > 12 && (b.onGround || e.look === 'widow');
    // a leech under the water is only a ripple (and bubbles as it rises)
    if (e.look === 'leech' && (st === 'submerged' || st === 'rise')) {
      const S = this.world.level.voidY, k = st === 'rise' ? 1 : 0.4, ph = time * 3 + e.id;
      for (let i = -3; i <= 3; i++) if (Math.sin(ph + i) > 0.2) this.hp(b.x + i * 2 * (1 + k), S + (Math.abs(i) > 2 ? 0.5 : 0), st === 'rise' ? '#d8f0e8' : '#9cc8c0', 1, 0.5);
      return;
    }
    // the widow's silk thread back up to its branch
    if (e.look === 'widow' && e.thread && e.nest) for (let y = e.nest.y; y < b.y - b.hh; y += 1) this.hp(e.threadX ?? b.x, y, (y | 0) % 3 ? '#d8f0e0' : '#8a9e9a', 0.5, 1);
    let pose = 'idle';
    if (e.stun > 0 || e.flung || st === 'down') pose = 'stun';
    else if (st === 'tense' || st === 'rise') pose = 'windup';
    else if (st === 'leap' || st === 'drop') pose = 'attack';
    else if (st === 'beached' || st === 'torn' || st === 'down') pose = 'stun';
    else if (st === 'hang' || st === 'climb') pose = moving ? 'walk' : 'hang';
    else if (!b.onGround) pose = 'air';
    else if (moving) pose = 'walk';
    const frame = pose === 'walk' ? Math.floor(time * 8 + e.id) % 4 : Math.floor(time * 3 + e.id) % 2;
    const spr = creatureSprite(e.look, pose, frame, e.flash > 0);
    const flip = e.facing < 0 ? -1 : 1;
    // a hanging widow is drawn upside down from its branch
    const hang = e.look === 'widow' && (st === 'hang' || st === 'tense' || st === 'climb');
    const ox = Math.round((b.x + cam.ox) * RS), oy = Math.round(((hang ? b.y - b.hh : b.y + b.hh) + cam.oy) * RS);
    g.save();
    g.setTransform(1, 0, 0, 1, ox, oy - (rot ? 10 : 0));
    if (rot) g.rotate(rot);
    if (e.fade > 0) g.globalAlpha = 1 - e.fade / 0.4;
    const crush = e.crushLie ? [0.45, 1.3] : [1, 1];                    // a crushed corpse lies flattened
    g.scale(flip * crush[0], (hang ? -1 : 1) * crush[1]);
    g.drawImage(spr, -Math.round(spr.width / 2), -spr.height + 1);
    g.restore();
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    if (e.look === 'widow' && e.hp < e.maxHp && !e.dead) {
      const w = Math.max(0, Math.round((e.hp / e.maxHp) * 22)), y = Math.round(hang ? b.y + b.hh + 4 : b.y - b.hh - 6);
      this.px(Math.round(b.x - 11), y, '#10201b', 22, 2); this.px(Math.round(b.x - 11), y, '#c8503a', w, 2);
    }
  }

  // Draw an enemy at full 2x detail: painted sprite, mirrored to its facing,
  // squashed along an impact (impact pose), tipped over when knocked down.
  drawEnemy(e, time, world, rot = 0) {
    if (e.look === 'leech' || e.look === 'widow') { this.drawCreature(e, time, rot); return; }
    if (this.drawEnemyGen(e, time, rot)) return;
    const g = this.g, cam = this.world.camera, b = e.body;
    const [pose, frame] = this.enemyPose(e, time);
    const spr = enemySprite(e.type, pose, frame, e.flash > 0, e.breaker);
    const feetY = e.type === 'flyer' ? b.y + 12 : b.y + b.hh;
    let sx = 1, sy = 1;
    if (e.pose) {
      const a = e.pose.amt * Math.min(1, e.pose.t / 0.08);
      const horiz = Math.abs(e.pose.nx) > Math.abs(e.pose.ny);
      sx = horiz ? 1 - 0.3 * a : 1 + 0.18 * a; sy = horiz ? 1 + 0.18 * a : 1 - 0.3 * a;
    }
    const flip = e.facing < 0 ? -1 : 1;
    let r = rot;
    if (e.state === 'down' && e.type === 'grunt') r = (e.downSide > 0 ? 1 : -1) * Math.PI / 2;
    const ox = Math.round((b.x + cam.ox) * RS), oy = Math.round((feetY + cam.oy) * RS);
    g.save();
    g.setTransform(1, 0, 0, 1, ox, oy - (r ? 8 : 0));
    if (r) g.rotate(r);
    g.scale(flip * sx, sy);
    g.drawImage(spr.canvas, -spr.ax, -spr.ay);
    g.restore();
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    // brute health, only once hurt
    if (e.type === 'brute' && e.hp < e.maxHp && !e.dead) {
      const w = Math.max(0, Math.round((e.hp / e.maxHp) * 22));
      const y = Math.round(b.y - b.hh - 14);
      this.px(Math.round(b.x - 11), y, '#1a1319', 22, 2); this.px(Math.round(b.x - 11), y, e.stun > 0 ? '#f2a65a' : '#a8323a', w, 2);
    }
    // lunge streak
    if (e.state === 'lunge') for (let i = 0; i < 6; i++) this.px(b.x + e.facing * (b.hw + 3 + i), b.y - 2 + Math.abs(i - 3), '#e8dccb');
    if (e.type === 'flyer' && e.state === 'telegraph' && e.diveTarget) {
      const x = b.x, y = b.y, dx = e.diveTarget.x - x, dy = e.diveTarget.y - y, L = Math.hypot(dx, dy);
      for (let s = 6; s < L; s += 6) if (Math.floor(s / 6 + time * 12) % 2) this.px(x + dx * s / L, y + dy * s / L, '#a8323a');
    }
  }

  // The generated sprite, posed by transforms. Returns false if not loaded yet.
  drawEnemyGen(e, time, rot) {
    const b = e.body, g = this.g, cam = this.world.camera;
    const [pose, frame] = this.enemyPose(e, time);
    const key = e.type === 'grunt' ? (e.breaker && pose === 'tug' ? 'breaker' : 'grunt') : e.type;
    const art = genArt[key];
    if (!art) return false;
    const spr = e.flash > 0 ? art.white : art.canvas;
    // pose: lean (shear), squash/stretch, bob
    let shear = 0, sx = 1, sy = 1, bob = 0;
    const lean = { windup: -0.18, lunge: 0.22, recover: 0.08, alert: -0.08, hurt: -0.22, stun: -0.12, charge: 0.16, smashWindup: -0.16, smash: 0.2, stagger: -0.14, jump: 0.05 };
    shear = lean[pose] || 0;
    if (pose === 'walk') bob = frame % 2 ? -1 : 0;
    if (pose === 'idle') sy = frame ? 1.0 : 0.985;
    if (pose === 'getup') sy = 0.85;
    if (pose === 'turn') sx = 0.82;
    if (pose === 'smashWindup') sy = 1.06;
    if (e.type === 'flyer') { const f = Math.sin(time * 14 + e.id); sy = pose === 'dive' ? 0.85 : 0.9 + 0.1 * f; bob = Math.round(f * 1.5); }
    if (pose === 'telegraph') sy = 1.08;
    if (e.pose) {
      const a = e.pose.amt * Math.min(1, e.pose.t / 0.08), horiz = Math.abs(e.pose.nx) > Math.abs(e.pose.ny);
      sx *= horiz ? 1 - 0.3 * a : 1 + 0.18 * a; sy *= horiz ? 1 + 0.18 * a : 1 - 0.3 * a;
    }
    if (e.crushLie) { sx *= 0.45; sy *= 1.3; }                          // crushed corpse: flat, spread long
    let r = rot;
    if (e.state === 'down' && e.type === 'grunt') r = (e.downSide > 0 ? 1 : -1) * Math.PI / 2;
    const flip = e.facing < 0 ? -1 : 1;
    const feetY = e.type === 'flyer' ? b.y + 9 : b.y + b.hh;
    const ox = Math.round((b.x + cam.ox) * RS), oy = Math.round((feetY + cam.oy) * RS) + bob * RS;
    g.save();
    g.setTransform(1, 0, 0, 1, ox, oy - (r ? 10 : 0));
    if (r) g.rotate(r);
    g.transform(flip * sx, 0, -shear * flip, sy, 0, 0);   // lean: the top moves toward (or away from) the facing
    g.drawImage(spr, -Math.round(spr.width / 2), -spr.height + 1);
    g.restore();
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    if (e.type === 'brute' && e.hp < e.maxHp && !e.dead) {
      const w = Math.max(0, Math.round((e.hp / e.maxHp) * 22)), y = Math.round(b.y - b.hh - 14);
      this.px(Math.round(b.x - 11), y, '#1a1319', 22, 2); this.px(Math.round(b.x - 11), y, e.stun > 0 ? '#f2a65a' : '#a8323a', w, 2);
    }
    if (e.type === 'flyer' && e.state === 'telegraph' && e.diveTarget) {
      const x = b.x, y = b.y, dx = e.diveTarget.x - x, dy = e.diveTarget.y - y, L = Math.hypot(dx, dy);
      for (let s = 6; s < L; s += 6) if (Math.floor(s / 6 + time * 12) % 2) this.px(x + dx * s / L, y + dy * s / L, '#a8323a');
    }
    return true;
  }

  // Corpses: the body topples away from the killing blow and lies where it comes to
  // rest, darkened; a crushed one (blunt force) lies flattened and spread
  drawCorpse(c, time) {
    const e = c.e, t = c.t;
    const rot = Math.min(1, t / 0.35) * (Math.PI / 2) * c.side * (e.type === 'flyer' ? 2 : 1);
    e.flash = t < 0.06 ? 1 : 0;
    e.pose = null;
    e.crushLie = e.crushed && c.landed;                                   // lying flattened through its thickness
    const g = this.g;
    g.save();
    g.filter = t < 0.1 ? 'none' : 'brightness(0.55) saturate(0.7)';
    this.drawEnemy(e, time, this.world, rot);
    g.restore();
  }

  // little floating words (debug only now)
  drawMarks(world, time) {
    for (const m of world.markers) {
      if (m.kind !== 'text' || !world.debug) continue;
      this.g.globalAlpha = Math.min(1, m.t * 3);
      drawText(this.g, m.text, Math.round(m.x - textWidth(m.text) / 2), Math.round(m.y - (0.8 - m.t) * 10), '#ffe9c4');
      this.g.globalAlpha = 1;
    }
    void time;
  }

  // ---------------- the Keeper (hero), drawn at full 2x detail ----------------
  buildKeeper() {
    const mk = (flip, tintCol) => {
      const rows = KEEPER_UPPER, w = rows[0].length, h = rows.length;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '.') return;
        g.fillStyle = tintCol || KEEPER_PAL[ch];
        g.fillRect(flip ? w - 1 - x : x, y, 1, 1);
      }));
      selOut(c);
      return c;
    };
    this.keeper = { r: mk(false), l: mk(true), wr: mk(false, '#ffffff'), wl: mk(true, '#ffffff'), tr: mk(false, '#8f7f96'), tl: mk(true, '#8f7f96') };
    this.hc = document.createElement('canvas'); this.hc.width = 56; this.hc.height = 64;
    this.hcg = this.hc.getContext('2d');
  }

  // Compose the hero into a 56x64 hi-res canvas, feet at the bottom centre.
  heroSprite(hero, mode) {
    const g = this.hcg, b = hero.body, f = hero.facing;
    g.clearRect(0, 0, 56, 64);
    const CX = 28, FEET = 63;
    const tint = mode === 'white' ? '#ffffff' : mode === 'trail' ? '#8f7f96' : null;
    const P = (x, y, c, w = 1, h = 1) => { g.fillStyle = tint || c; g.fillRect(f > 0 ? CX + x : CX - x - w, y, w, h); };
    const ground = b.onGround, ph = hero.runPhase;
    const sliding = hero.sliding, wall = hero.wallSliding, kick = hero.wallKick > 0;
    const running = ground && Math.abs(b.vx) > 20 && !sliding;
    const swinging = !ground && hero.world.chain.state === 'hooked' && hero.world.chain.heroAttached;
    const LEG = 18;                                   // hip to sole, hi-res px
    const crouch = sliding ? 6 : wall ? 2 : 0;
    const bob = running ? Math.round(Math.abs(Math.sin(ph)) * 1.5) : 0;
    const hipY = FEET - LEG + crouch + bob;
    const C = { pants: '#383037', fold: '#4b4049', dark: '#292127', out: '#0e0a0e', boot: '#231c21', bootL: '#836b6b', strap: '#c3b0a8', sole: '#0c080c' };
    // legs (back leg first)
    for (const [hx, off] of [[-3, Math.PI], [3, 0]]) {
      let fx = hx, fy = FEET;
      if (hero.dead) fx = hx + (off ? 4 : -2);
      else if (sliding) { fx = hx + (off ? 9 : 6); fy = FEET; }
      else if (wall) { fx = hx - (off ? 5 : 2); fy = off ? FEET - 2 : FEET - 6; }
      else if (kick) { fx = hx - (off ? 4 : 0); fy = FEET - 8; }
      else if (running) { fx = hx + Math.sin(ph + off) * 7; fy = FEET - Math.max(0, -Math.cos(ph + off)) * 5; }
      else if (hero.anim === 'slamWind' || hero.anim === 'roll') { fx = hx + (off ? -2 : 3); fy = FEET - 9; }
      else if (hero.fastFall) { fx = hx + (off ? -1 : 1); fy = FEET; }
      else if (hero.anim === 'climb') { fx = hx - (off ? 4 : 1); fy = off ? FEET - 9 : FEET - 2; }
      else if (swinging) { fx = hx - Math.sign(b.vx * f) * 3 + (off ? -2 : 2); fy = FEET - 1; }
      else if (!ground) { fx = hx + (off ? -3 : 3); fy = b.vy < 0 ? FEET - 6 + (off ? 2 : 0) : FEET - 2; }
      else fx = hx + (off ? -2 : 2);
      const back = off !== 0;
      const top = hipY, bottom = Math.round(fy) - 6;      // trousers end where the boot starts
      for (let y = top; y <= bottom; y++) {
        const t = (y - top) / Math.max(1, bottom - top);
        const cx = Math.round(hx + (fx - hx) * t);
        const wdt = t < 0.35 ? 5 : t < 0.78 ? 6 : 4;      // baggy at the knee, gathered at the shin
        P(cx - Math.floor(wdt / 2) - 1, y, C.out, 1, 1);
        P(cx - Math.floor(wdt / 2), y, back ? C.dark : C.pants, wdt, 1);
        P(cx - Math.floor(wdt / 2) + wdt, y, C.out, 1, 1);
        if (!back && t > 0.2 && t < 0.8 && (y % 3 === 0)) P(cx + 1, y, C.fold, 1, 1);
      }
      // strapped boot
      const bx = Math.round(fx), by = Math.round(fy);
      P(bx - 3, by - 6, C.boot, 5, 5);
      P(bx - 3, by - 5, C.bootL, 5, 1); P(bx - 1, by - 5, C.strap, 2, 1);
      P(bx - 3, by - 3, C.bootL, 5, 1); P(bx, by - 3, C.strap, 1, 1);
      P(bx - 3, by - 1, C.sole, 7, 1); P(bx + 2, by - 2, C.boot, 2, 1);
    }
    // upper body from the reference sprite
    const spr = tint === '#ffffff' ? (f > 0 ? this.keeper.wr : this.keeper.wl) : tint ? (f > 0 ? this.keeper.tr : this.keeper.tl) : (f > 0 ? this.keeper.r : this.keeper.l);
    const ux = f > 0 ? CX - KEEPER_CX : CX - (spr.width - 1 - KEEPER_CX);
    g.drawImage(spr, ux, hipY - KEEPER_HIP);
    // a gloved hand on the wall behind while wall-sliding
    if (wall) { P(-12, hipY - 14, '#231b22', 3, 3); P(-13, hipY - 13, '#3d3139', 1, 2); }
    selOut(this.hc);
    return this.hc;
  }

  drawHero(hero, time) {
    const b = hero.body, g = this.g;
    const cam = this.world.camera;
    const blink = hero.inv > 0 && !hero.dead && Math.floor(time * 14) % 2 === 0;
    // a short scarf end fluttering behind, drawn at full 2x detail
    const half = (v) => Math.round(v * RS) / RS;
    for (let i = 1; i < 5 && !HERO.ready; i++) {
      const s = hero.scarf[i];
      g.fillStyle = i < 2 ? '#b8ada2' : i < 4 ? '#8f8478' : '#6a6058';
      g.fillRect(half(s.x), half(s.y), (i < 3 ? 2 : 1) / RS, 1 / RS);
    }
    const sq = hero.squash, sy = 1 - sq, sx = 1 + sq * 0.6;
    // a landing roll spins the whole body once, forward
    const rot = hero.anim === 'roll' ? Math.min(1, hero.animT / 0.28) * Math.PI * 2 * hero.facing : 0;
    const draw = (spr, x, y, lean, alpha) => {
      g.globalAlpha = alpha;
      // hi-res: drop to 1:1 screen pixels for the hero
      g.setTransform(sx, 0, -lean * sy, sy, Math.round((x + cam.ox) * RS), Math.round((y + cam.oy) * RS));
      if (rot) { g.translate(0, -20); g.rotate(rot); g.translate(0, 20); }
      g.drawImage(spr, -28, -64);
      g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
      g.globalAlpha = 1;
    };
    if (hero.trail.length && HERO.ready && heroFrame(hero)) {
      const fr = heroFrame(hero);
      hero.trail.forEach((t, i) => {
        const L = t.f < 0, im = L ? fr.tl : fr.tr, ax = L ? fr.w - 1 - fr.ax : fr.ax;
        g.globalAlpha = 0.1 + i * 0.07;
        g.setTransform(1, 0, -t.lean * 0.6, 1, Math.round((t.x + cam.ox) * RS), Math.round((t.y + b.hh + cam.oy) * RS));
        g.drawImage(im, -ax, -fr.h - fr.lift);
      });
      g.globalAlpha = 1; g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    } else if (hero.trail.length) {
      const spr = this.heroSprite(hero, 'trail');
      hero.trail.forEach((t, i) => draw(spr, t.x, t.y + b.hh, t.lean, 0.1 + i * 0.07));
    }
    if (blink) return;
    const fr = HERO.ready && heroFrame(hero);
    if (fr) {
      // the painted hero: frame anchored at the feet, mirrored for facing left
      // wall poses are painted with the wall on the right: mirror by the wall's side
      const wallPose = fr.wall;
      const L = wallPose ? hero.lastWallDir < 0 : hero.facing < 0, k = hero.hurtFlash > 0.15 ? 'w' : '';
      const im = fr[k + (L ? 'l' : 'r')], ax = wallPose ? (L ? 9 : fr.w - 10) : L ? fr.w - 1 - fr.ax : fr.ax;   // wall poses: the hand side touches the wall
      // where the chain leaves his hand in this frame (game px from the feet): the
      // hero eases his grip toward it, and the chain hangs from there
      const hx = L ? fr.w - 1 - fr.hx : fr.hx, hy = fr.hy - fr.h - fr.lift;
      hero.handTarget = { x: ((hx - ax) - hero.lean * 0.6 * hy) / RS, y: hy / RS };
      g.globalAlpha = 1;
      g.setTransform(sx, 0, -hero.lean * 0.6 * sy, sy, Math.round((b.x + cam.ox) * RS), Math.round((b.y + b.hh + cam.oy) * RS));
      if (rot) { g.translate(0, -20); g.rotate(rot); g.translate(0, 20); }
      g.drawImage(im, -ax, -fr.h - fr.lift);
      g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    } else {
      const spr = this.heroSprite(hero, hero.hurtFlash > 0.15 ? 'white' : null);
      draw(spr, b.x, b.y + b.hh, hero.lean, 1);
    }
    if (hero.fastFall) { for (let i = 0; i < 4; i++) { const k = (time * 30 + i * 7) % 14; this.hp(b.x - 6 + i * 4, b.y - 14 - k, '#d8e6e0', 0.5, 4); } }
    if (hero.launchGlow > 0) this.px(Math.round(b.x) - 1, Math.round(b.y) - 16, '#ffe9c4', 3, 1);
  }

  // The chain: real iron links laid along the rope every LINK_PITCH world px,
  // alternating face-on and edge-on so they read as interlocking, each turned
  // to the rope's direction there. Drawn at full 2x detail. Links near the
  // head flash white for a moment when the chain strikes something.
  drawChain(chain) {
    const lx = chain.lx, ly = chain.ly, n = lx.length, g = this.g, cam = this.world.camera;
    const half = Math.floor(LINK_SPRITE_SIZE / 2);
    const pts = [];
    let carry = 0;
    for (let i = n - 1; i > 0; i--) {
      const x0 = lx[i], y0 = ly[i], x1 = lx[i - 1], y1 = ly[i - 1];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-6) continue;
      const ang = Math.atan2(y1 - y0, x1 - x0);
      let s = carry;
      while (s < L) { const t = s / L; pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, ang, hot: chain.flashT > 0 && i <= 9 }); s += LINK_PITCH; }
      carry = s - L;
    }
    const strip = genArt.chain;
    if (strip) {
      // generated iron links: one link of the painted strip every 4.6 world px, turned to the rope
      const S = strip.canvas;
      g.save();
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], q = pts[Math.min(pts.length - 1, k + 1)], o = pts[Math.max(0, k - 1)];
        const ang = Math.atan2(q.y - o.y, q.x - o.x) || p.ang;
        const c = Math.cos(ang), sn = Math.sin(ang);
        g.setTransform(c, sn, -sn, c, Math.round((p.x + cam.ox) * RS), Math.round((p.y + cam.oy) * RS));
        g.drawImage(p.hot ? strip.white : S, 0, 0, 10, S.height, -5, -Math.floor(S.height / 2), 10, S.height);
      }
      g.restore();
      g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    } else for (const pass of [1, 0]) {
      for (let k = pass; k < pts.length; k += 2) {
        const p = pts[k];
        const q = pts[Math.min(pts.length - 1, k + 1)], o = pts[Math.max(0, k - 1)];
        const ang = Math.atan2(q.y - o.y, q.x - o.x) || p.ang;
        g.drawImage(linkSprite(pass, ang, p.hot), Math.round(p.x - half), Math.round(p.y - half));
      }
    }
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    // scythe head
    const h = chain.head;
    const ang = Math.atan2(h.y - ly[1], h.x - lx[1]);
    const rk = chain.recoilKick || { x: 0, y: 0 };
    const head = this.world.head || 'scythe';
    if (head === 'scythe') {
      const spr = bladeFor(ang, chain.bladeFlip);
      this.g.drawImage(spr, Math.round((h.x - 20 + rk.x) * 2) / 2, Math.round((h.y - 20 + rk.y) * 2) / 2, 40, 40);
    } else this.drawHead(head, h.x + rk.x, h.y + rk.y, ang, chain.bladeFlip);
    if (chain.state === 'tetherOut' || chain.state === 'tethered') {
      const t = chain.b.kind === 'free' ? chain.tail : null;
      if (t) { this.hp(t.x - 1, t.y - 1, PAL.iron, 4, 4); this.hp(t.x - 1, t.y - 1, PAL.ironL, 2, 1); this.hp(t.x - 0.5, t.y - 0.5, '#1a141e', 2, 2); }
    }
  }

  // the Hook and the Iron Mauler at the chain's end (fine pixels, turned to the chain)
  drawHead(kind, x, y, ang, flip) {
    const g = this.g, cam = this.world.camera;
    g.save();
    g.setTransform(1, 0, 0, 1, Math.round((x + this.world.camera.ox) * RS), Math.round((y + cam.oy) * RS));
    paintHead(g, kind, ang, flip, this.world.time);
    g.restore();
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
  }

  drawParticles(world) {
    const fine = (x, y, c, vx, vy, size) => {
      // one fine pixel, a short fine streak along its motion, or a small plus for bigger bits
      this.hp(x, y, c);
      const sp = Math.hypot(vx || 0, vy || 0);
      if (sp > 40) this.hp(x - (vx / sp) * 0.5, y - (vy / sp) * 0.5, c);
      if (size >= 2) { this.hp(x + 0.5, y, c); this.hp(x - 0.5, y, c); this.hp(x, y + 0.5, c); this.hp(x, y - 0.5, c); }
      if (size >= 3) { this.hp(x + 0.5, y + 0.5, c); this.hp(x - 0.5, y - 0.5, c); this.hp(x + 1, y, c); this.hp(x, y + 1, c); }
    };
    for (const p of world.particles.list) {
      if (p.kind === 'ring') {
        const r = (1 - p.life / p.max) * 10 + 2;
        for (let a = 0; a < 40; a++) { const t = (a / 40) * Math.PI * 2; this.hp(p.x + Math.cos(t) * r, p.y + Math.sin(t) * r, p.color); }
        continue;
      }
      if (p.kind === 'streak') {
        const sp = Math.hypot(p.vx, p.vy) || 1, L = Math.min(14, 2 + sp / 25);
        for (let k = 0; k < L; k++) this.hp(p.x - (p.vx / sp) * k * 0.5, p.y - (p.vy / sp) * k * 0.5, k < 4 ? p.color : '#c9a8a0');
        continue;
      }
      if (p.kind === 'flash') {
        const r = p.size * 2 + 1;
        for (let k = -r; k <= r; k++) { this.hp(p.x + k * 0.5, p.y, '#ffffff'); this.hp(p.x, p.y + k * 0.5, '#ffffff'); }
        for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) this.hp(p.x + k * 0.5, p.y + j * 0.5, '#ffffff');
        continue;
      }
      if (p.kind === 'spark' && p.life < p.max * 0.3 && Math.random() < 0.5) continue;
      fine(p.x, p.y, p.color, p.vx, p.vy, p.size);
    }
    for (const m of world.markers) if (m.kind === 'dmg') {
      this.g.fillStyle = '#ffe9c4'; this.g.font = '8px monospace'; this.g.fillText(String(m.v), Math.round(m.x), Math.round(m.y - (0.8 - m.t) * 20));
    }
  }

  drawAim(world, input) {
    const hero = world.hero, chain = world.chain;
    if (hero.dead) return;
    const canLaunch = chain.canRelaunch();
    const tetherAim = chain.state === 'hooked';
    if (!canLaunch && !tetherAim) return;
    const h = hero.hand(), a = hero.aim;
    const col = tetherAim ? '#8f8896' : '#e8dccb';
    const k = world.slowmo ? world.slowmo.k : 0;
    if (k > 0.05 && canLaunch) {
      // focused aim: a dotted line out to the full chain length, stopping at stone
      for (let d = 8; d < CFG.chainLength; d += 4) {
        const x = h.x + a.x * d, y = h.y + a.y * d;
        if (world.solidAt(x, y)) { this.hp(x - 1, y, '#ffffff', 5, 1); this.hp(x, y - 1, '#ffffff', 1, 5); break; }
        this.g.globalAlpha = k * (1 - d / CFG.chainLength * 0.6);
        this.hp(x, y, (d / 4) % 2 ? '#e8dccb' : '#b9a9a0', 2, 1); this.hp(x + 0.5, y + 0.5, '#8a7e80');
      }
      this.g.globalAlpha = 1;
    } else for (let i = 1; i <= 6; i++) {
      if (tetherAim && i % 2) continue;
      const ax = h.x + a.x * (6 + i * 6), ay = h.y + a.y * (6 + i * 6);
      this.hp(ax, ay, col, 2, 1); this.hp(ax, ay + 0.5, col, 1, 1);
    }
    const t = world.aimTarget();
    if (t && t.ref && t.ref.kind === 'ring' && canLaunch) {
      // a targeted ring brightens
      const r = t.ref; this.g.globalAlpha = 0.9;
      drawRingFine(this.g, r.x, r.y, r.r + 1, true);
      this.g.globalAlpha = 1;
    }
    if (t && t.ref && t.ref.body && canLaunch) {
      this.g.globalAlpha = k > 0.05 ? 1 : 0.55;
      // lock-on brackets around the enemy the throw will connect with
      const b = t.ref.body, x0 = Math.round(b.x - b.hw - 3), x1 = Math.round(b.x + b.hw + 2), y0 = Math.round(b.y - b.hh - 3), y1 = Math.round(b.y + b.hh + 2);
      const c = '#f2e6d8';
      for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
        this.hp(x, y, c); for (let k = 1; k <= 5; k++) { this.hp(x + sx * k * 0.5, y, c); this.hp(x, y + sy * k * 0.5, c); }
      }
      this.g.globalAlpha = 1;
    }
    if (t && t.ref !== chain.a.ref) {
      const x = Math.round(t.x), y = Math.round(t.y);
      // tether: can the far end actually reach it from what we're hooked to?
      const A = chain.points()[0];
      const reach = !tetherAim || Math.hypot(t.x - A.x, t.y - A.y) <= CFG.chainLength;
      if (reach) { for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { this.hp(x + dx, y + dy, col); this.hp(x + dx * 0.75, y + dy * 0.75, col); } }
      else for (let k = -2; k <= 2; k++) { this.hp(x + k * 0.5, y + k * 0.5, '#a8323a'); this.hp(x + k * 0.5, y - k * 0.5, '#a8323a'); }
    }
    void input;
  }

  drawDebug(world) {
    const g = this.g, ch = world.chain;
    const pts = ch.points();
    g.strokeStyle = '#3cf'; g.lineWidth = 1; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x + 0.5, p.y + 0.5) : g.moveTo(p.x + 0.5, p.y + 0.5)));
    g.stroke();
    for (const p of ch.pivots) this.px(p.x - 1, p.y - 1, '#ff0', 3, 3);
    g.strokeStyle = '#0f8';
    const box = (b) => g.strokeRect(Math.round(b.x - b.hw) + 0.5, Math.round(b.y - b.hh) + 0.5, b.hw * 2, b.hh * 2);
    box(world.hero.body);
    for (const e of world.enemies) box(e.body);
    g.fillStyle = '#fff'; g.font = '8px monospace';
    g.fillText(`${ch.state} len ${ch.len.toFixed(0)} path ${ch.pathLen.toFixed(0)} piv ${ch.pivots.length}`, 4, 262);
    void CFG;
  }
}

// how far a grounded body's drawn feet move to sit on a ramp's curve (game px)
function rampLift(level, b) {
  const R = level && level.ramps;
  if (!R || !R.length) return 0;
  const fy = b.y + b.hh;
  for (const k of R) {
    if (b.x < k.xb - k.T || b.x >= k.xb + k.T) continue;
    const y0 = Math.min(k.yL, k.yR), y1 = Math.max(k.yL, k.yR);
    if (fy < y0 - 2 || fy > y1 + 2) continue;
    const t = (b.x - (k.xb - k.T)) / (2 * k.T), sm = t * t * (3 - 2 * t);
    return Math.max(-8, Math.min(8, k.yL + (k.yR - k.yL) * sm - fy));
  }
  return 0;
}
