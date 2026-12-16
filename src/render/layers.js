// Dead Cells-style layered backgrounds for generated runs, drawn on the FINE
// pixel grid (1 canvas pixel = half a world pixel, the Keeper's own density).
// Rule (DESIGN.md): every pixel on screen is the same size, so every layer is
// built and blitted 1:1 on the 640x360 canvas and scrolls in whole pixels.
//
// Outdoors:  sky + moon (0.04) -> distant skyline (0.12) -> ruins in fog (0.3) -> near ruins (0.55) -> [playfield] -> foreground (1.3)
// Indoors:   darkness -> deep colonnade (0.35) -> near back wall with openings (0.8) -> [playfield] -> foreground (1.3)
import { ART } from './assets.js';
const FW = 640, FH = 360;   // the canvas, in fine pixels

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// palettes per biome (cool moonlight outdoors; each interior has its own light)
export const LOOKS = {
  // the open world's first area: a backlit misty forest in one teal family
  forest: { out: true, forest: true,
    ramp: ['#0e3240', '#14303b', '#154a61', '#1d4f60', '#225861', '#286069', '#2c666c', '#2e6c79', '#36717d', '#407c82', '#4d898f', '#599997', '#63a39c', '#69aba0', '#83b69e', '#8bc8ab', '#c3e0af', '#d1f9cd', '#f0fdcd', '#fffddb'] },
  yard: { out: true, sky: ['#170f22', '#1d1429', '#241931', '#2c1f3a', '#352645', '#3e2d4f'], moon: '#d8ccdc', moonD: '#b2a3bd',
    far: '#2a2038', farL: '#3a2d4b', mid: '#211a2c', midL: '#2f263d', near: '#19131f', nearL: '#272030', fog: '#4b3f62', fg: '#0d0912', fgL: '#1a1422', win: '#6a5a7a' },
  bridge: { out: true, sky: ['#0f1220', '#131829', '#182033', '#1d273d', '#232f48', '#2a3752'], moon: '#d4d8e6', moonD: '#a7afc6',
    far: '#222a3c', farL: '#30394f', mid: '#1b2130', midL: '#283044', near: '#141822', nearL: '#1f2533', fog: '#3e4a66', fg: '#0a0c12', fgL: '#161a24', win: '#5a6886' },
  rampart: { out: true, sky: ['#160d1e', '#1d1226', '#26172f', '#2f1d39', '#392444', '#432b4f'], moon: '#e0d2dc', moonD: '#b9a5b8',
    far: '#2c1f37', farL: '#3e2c4b', mid: '#22182b', midL: '#32253f', near: '#1a1220', nearL: '#281d30', fog: '#523f62', fg: '#0d0812', fgL: '#1b1222', win: '#7a5a72' },
  well: { out: false, dark: '#07090a', deep: '#0f1415', deepL: '#172021', light: '#2c4a46', wall: '#131a1b', wallD: '#0c1112', wallL: '#1b2526', fg: '#050708', fgL: '#0e1415' },
  shaft: { out: false, dark: '#090706', deep: '#16110d', deepL: '#211a14', light: '#5a3e24', wall: '#1b1511', wallD: '#120e0b', wallL: '#271f18', fg: '#070504', fgL: '#140f0c' },
  hall: { out: false, dark: '#0a0609', deep: '#180f15', deepL: '#25161f', light: '#5c2a3c', wall: '#1d1218', wallD: '#130c10', wallL: '#2a1a23', fg: '#080507', fgL: '#160c12' },
};

// Give a silhouette layer the same kind of detail as the playfield stone:
// brick courses and joints, a moonlit edge where open air is to the left or
// above, a shadowed right face, and worn specks. 'k' scales it down with depth.
function texturize(c, k, seed, bw = 12, bh = 6) {
  const g = c.getContext('2d'), w = c.width, h = c.height;
  const img = g.getImageData(0, 0, w, h), d = img.data, r = seeded(seed);
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  const out = new Uint8ClampedArray(d);
  const adj = (i, v) => { out[i] = Math.max(0, Math.min(255, d[i] + v)); out[i + 1] = Math.max(0, Math.min(255, d[i + 1] + v)); out[i + 2] = Math.max(0, Math.min(255, d[i + 2] + v * 1.15)); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (!d[i + 3]) continue;
    let v = 0;
    const row = Math.floor(y / bh);
    if (y % bh === 0) v -= 7 * k;                                                // mortar course
    else if ((x + (row % 2) * (bw >> 1) + (row * 7) % 3) % bw === 0) v -= 6 * k;  // joint
    else if (y % bh === 1) v += 3 * k;                                            // a worn top edge on each block
    if (!op(x - 1, y) || !op(x - 2, y)) v += 14 * k;                              // moonlit left edge
    else if (!op(x, y - 1)) v += 10 * k;                                          // lit top
    else if (!op(x + 1, y) || !op(x + 2, y)) v -= 8 * k;                          // shadowed right face
    if (r() < 0.025) v += (r() < 0.5 ? -9 : 7) * k;                               // specks
    if (v) adj(i, Math.round(v));
  }
  img.data.set(out); g.putImageData(img, 0, 0);
  return c;
}

export class Layers {
  constructor(level) {
    this.L = level;
    this.look = LOOKS[level.biome];
    this.rnd = seeded(level.depth * 977 + 13);
    this.groundY = level.spawn ? level.spawn.y + 10 : level.h * 0.7;
    this.art = ART[level.biome] || null;
    if (this.art && this.art.man.vertical) this.buildVerticalArt();
    else if (this.art && this.art.man.back) this.buildIndoorArt();
    else if (this.art && this.look.out) this.buildOutdoorArt();
    else if (this.look.forest) this.buildForest();
    else if (this.look.out) this.buildOutdoor(); else this.buildIndoor();
  }

  // ---------- the forest (drawn in code until its painted layers arrive) ----------
  // Backlit: the sky glows warm near the top, every layer further back is lighter
  // and closer to the fog, the trees are big simple shapes lit only along their
  // upper edges, and fog pools at the foot of each layer.
  buildForest() {
    const R = this.look.ramp.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const r = seeded(4242);
    // the sky: a vertical ramp from pale glow to mid teal, a warm sun-haze high in the middle
    const SW = FW + 64, sky = mk(SW, FH), sg = sky.getContext('2d'), id = sg.createImageData(SW, FH), D = id.data;
    for (let y = 0; y < FH; y++) for (let x = 0; x < SW; x++) {
      const glow = Math.max(0, 1 - Math.hypot((x - FW * 0.55) / (FW * 0.55), (y - FH * 0.12) / (FH * 0.7)));
      const t = Math.min(1, 0.35 + glow * 0.75 - y / FH * 0.25);
      const idx = 9 + t * 10, i0 = Math.floor(idx), f = idx - i0;
      const c = f > BAYER[(y & 3) * 4 + (x & 3)] / 16 ? R[Math.min(19, i0 + 1)] : R[Math.min(19, i0)], k = (y * SW + x) * 4;
      D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = 255;
    }
    sg.putImageData(id, 0, 0);
    this.sky = sky;
    // a strip of trees: trunks rising off the top, canopies as clusters of soft round
    // blobs, lit (one step lighter) only on their upper-left edges
    const trees = (w, h, body, lit, fog, n, trunkW, canopy, seed) => {
      const c = mk(w, h), g = c.getContext('2d'), rr = seeded(seed);
      g.fillStyle = rgb(body);
      for (let i = 0; i < n; i++) {
        const x = (i + rr() * 0.6) * (w / n), tw = trunkW * (0.6 + rr() * 0.7), lean = (rr() - 0.5) * 0.15;
        for (let y = 0; y < h; y++) { const xx = x + (h - y) * lean; g.fillRect(Math.round(xx - tw / 2), y, Math.round(tw), 1); }
        // roots flaring at the foot
        for (let k = 0; k < 6; k++) { const ry = h - k * 2; g.fillRect(Math.round(x - tw / 2 - (6 - k)), ry, Math.round(tw + (6 - k) * 2), 2); }
        // the crown: many small lumps inside a loose, flattened mass (leafy, never a ball),
        // a few branches reaching into it, its underside hanging in ragged tufts
        const cy = h * (0.04 + rr() * 0.26), RX = trunkW * (3.2 + rr() * 2.6) * (canopy / 6), RY = RX * (0.45 + rr() * 0.2);
        for (let k = 0; k < 3; k++) {
          const ex = x + (rr() - 0.5) * RX * 1.4, len = 40;
          for (let t = 0; t <= len; t++) { const px = x + (ex - x) * t / len, py = cy + RY * 0.9 + (1 - t / len) * RY * 1.2; g.fillRect(Math.round(px), Math.round(py), Math.max(1, Math.round(tw * 0.25)), 2); }
        }
        for (let b = 0; b < 46; b++) {
          const a = rr() * Math.PI * 2, d = Math.sqrt(rr());
          const bx = x + Math.cos(a) * RX * d, by = cy + Math.sin(a) * RY * d, br = RX * (0.12 + rr() * 0.16);
          g.beginPath(); g.arc(Math.round(bx), Math.round(by), Math.max(1, Math.round(br)), 0, Math.PI * 2); g.fill();
        }
        for (let k = 0; k < 12; k++) { const tx = x + (rr() - 0.5) * RX * 1.6, tl = 3 + rr() * RY * 0.6; g.fillRect(Math.round(tx), Math.round(cy + RY * 0.7), 2, Math.round(tl)); }
      }
      // light the upper-left rims, then fog pooling at the foot
      const im = g.getImageData(0, 0, w, h), d = im.data, op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
      const out = new Uint8ClampedArray(d);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (!d[i + 3]) continue;
        let col = body;
        if (!op(x, y - 2) || !op(x - 2, y - 1)) col = lit;
        const fz = Math.max(0, (y - h * 0.55) / (h * 0.45));
        col = mix(col, fog, Math.min(1, fz * fz * 0.9 + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.08));
        out[i] = col[0]; out[i + 1] = col[1]; out[i + 2] = col[2]; out[i + 3] = 255;
      }
      im.data.set(out); g.putImageData(im, 0, 0);
      return c;
    };
    this.strips = [
      { c: trees(1280, 300, R[11], R[14], R[15], 14, 7, 5, 11), f: 0.1, art: true, drop: 40, rgb: R[15] },
      { c: trees(1280, 320, R[7], R[11], R[12], 9, 11, 6, 22), f: 0.25, art: true, drop: 34, rgb: R[12] },
      { c: trees(1280, 340, R[3], R[7], R[9], 6, 16, 7, 33), f: 0.45, art: true, drop: 30, rgb: R[9] },
    ];
    void r;
  }

  // ---------- outdoor ----------
  buildOutdoor() {
    const P = this.look, r = this.rnd;
    // sky: dithered bands from deep violet at the top to a lighter horizon, a moon and stars
    const sky = mk(FW + 64, FH), g = sky.getContext('2d');
    const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const SK = P.sky.map(hexRgb), id = g.createImageData(sky.width, FH), D = id.data;
    for (let y = 0; y < FH; y++) {
      const t = Math.min(0.999, y / (FH * 0.85)) * (P.sky.length - 1), i = Math.floor(t), f = t - i;
      for (let x = 0; x < sky.width; x++) {
        const c = f > BAYER[(y & 3) * 4 + (x & 3)] / 16 ? SK[Math.min(SK.length - 1, i + 1)] : SK[i], k = (y * sky.width + x) * 4;
        D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    for (let i = 0; i < 70; i++) { g.fillStyle = r() < 0.2 ? '#cfc6dc' : '#7d7392'; g.fillRect(Math.floor(r() * sky.width), Math.floor(r() * FH * 0.55), 1, 1); }
    const mx = 470, my = 74, mr = 30;
    for (let y = -mr; y <= mr; y++) for (let x = -mr; x <= mr; x++) {
      const d = Math.hypot(x, y);
      if (d > mr) continue;
      // lit from the upper left; a few soft maria
      const shade = (x + y) / (mr * 2) + (Math.sin(x * 0.21) * Math.cos(y * 0.17) > 0.55 ? 0.35 : 0);
      g.fillStyle = shade > BAYER[((y + 64) & 3) * 4 + ((x + 64) & 3)] / 16 + 0.15 ? P.moonD : P.moon;
      g.fillRect(mx + x, my + y, 1, 1);
    }
    for (let k = 0; k < 3; k++) {   // two or three thin cloud streaks
      const cy = 40 + Math.floor(r() * 90), cx = Math.floor(r() * sky.width), len = 80 + Math.floor(r() * 120);
      for (let x = 0; x < len; x++) { const h = Math.round(2 + Math.sin((x / len) * Math.PI) * 4); g.fillStyle = P.sky[4]; g.fillRect((cx + x) % sky.width, cy - h, 1, h); g.fillStyle = P.sky[5]; g.fillRect((cx + x) % sky.width, cy - h, 1, 1); }
    }
    this.sky = sky;
    // the three strips, each tiles horizontally
    this.strips = [
      { c: texturize(this.skyline(960, 240, P.far, P.farL, P.win, 'castle'), 0.45, 1, 8, 4), f: 0.12, base: 0.62 },
      { c: texturize(this.ruins(1280, 260, P.mid, P.midL, P.fog), 0.7, 2, 10, 5), f: 0.3, base: 0.72 },
      { c: texturize(this.nearRuins(1280, 260, P.near, P.nearL), 1, 3, 12, 6), f: 0.55, base: 0.85 },
    ];
  }

  // generated art: the sky's gradient rebuilt at full size in its own colours
  // (dithered between stops), its moon, clouds and stars at their true size;
  // the three strips as drawn, every art pixel one game pixel
  buildOutdoorArt() {
    const { man, img } = this.art;
    const sky = mk(FW + 64, FH), g = sky.getContext('2d'), st = man.sky.stops;
    // written straight into the pixels (one fillRect per pixel took a quarter of a second)
    const id = g.createImageData(sky.width, FH), D = id.data;
    for (let y = 0; y < FH; y++) {
      const t = (y / (FH - 1)) * (st.length - 1), i = Math.min(st.length - 2, Math.floor(t)), f = t - i;
      for (let x = 0; x < sky.width; x++) {
        const c = f > BAYER[(y & 3) * 4 + (x & 3)] / 16 ? st[i + 1] : st[i], k = (y * sky.width + x) * 4;
        D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    g.drawImage(img[man.sky.overlay], 0, 0);
    this.sky = sky;
    // atmospheric depth: the further the layer, the more it takes on the horizon's colour
    const hz = st[Math.round((st.length - 1) * 0.5)];   // the sky's colour about where the skylines stand
    const haze = (im, k) => {
      const c = mk(im.width, im.height), cg = c.getContext('2d');
      cg.drawImage(im, 0, 0);
      cg.globalCompositeOperation = 'source-atop'; cg.fillStyle = `rgba(${hz[0]},${hz[1]},${hz[2]},${k})`; cg.fillRect(0, 0, c.width, c.height);
      return c;
    };
    const mixBase = (b, k) => b.map((v, i) => Math.round(v + (hz[i] - v) * k));
    // 'drop': how far below the ground line the strip's base sits (fine px), so each skyline rises from behind the playfield
    this.strips = [
      { c: haze(img['far.png'], 0.32), f: 0.12, rgb: mixBase(man.far.base, 0.32), drop: 30, art: true },
      { c: haze(img['mid.png'], 0.14), f: 0.3, rgb: mixBase(man.mid.base, 0.14), drop: 18, art: true },
      { c: img['near.png'], f: 0.55, rgb: man.near.base, drop: 24, art: true },
    ];
  }

  // distant castle: towers, spires, crenellations, a few faint windows
  skyline(w, h, col, rim, win, kind) {
    const c = mk(w, h), g = c.getContext('2d'), r = this.rnd;
    const F = (x, y, cl, ww = 1, hh = 1) => { g.fillStyle = cl; g.fillRect(x, y, ww, hh); };
    F(0, h - 40, col, w, 40);
    let x = 0;
    while (x < w) {
      const tw = 14 + Math.floor(r() * 30), th = 40 + Math.floor(r() * (kind === 'castle' ? 130 : 80)), top = h - 40 - th;
      F(x, top, col, tw, th + 1);
      F(x, top, rim, 1, th);                                                   // moonlit left edge
      if (r() < 0.5) { for (let k = 0; k < tw; k += 4) F(x + k, top - 3, col, 2, 3); }          // crenellations
      else { const sh = 10 + Math.floor(r() * 26); for (let k = 0; k < sh; k++) { const half = Math.max(0, Math.floor((tw / 2) * (1 - k / sh))); F(x + Math.floor(tw / 2) - half, top - k, col, half * 2 + 1, 1); } F(x + Math.floor(tw / 2), top - sh - 4, rim, 1, 5); }
      for (let k = 0; k < 3; k++) if (r() < 0.45) F(x + 3 + Math.floor(r() * Math.max(1, tw - 6)), top + 8 + Math.floor(r() * (th - 20)), win, 1, 2);
      x += tw + (r() < 0.4 ? Math.floor(r() * 20) : 0);
      if (r() < 0.3) { const ww = 20 + Math.floor(r() * 40); F(x, h - 40 - 24, col, ww, 25); for (let k = 0; k < ww; k += 5) F(x + k, h - 40 - 27, col, 3, 3); x += ww; }   // curtain wall
    }
    return c;
  }

  // the middle distance: a broken aqueduct and ruined towers, with fog banding in front
  ruins(w, h, col, rim, fog) {
    const c = mk(w, h), g = c.getContext('2d'), r = this.rnd;
    const F = (x, y, cl, ww = 1, hh = 1) => { g.fillStyle = cl; g.fillRect(x, y, ww, hh); };
    const deck = h - 110;
    F(0, h - 60, col, w, 60);
    for (let x = 0; x < w; x += 64) {
      if (r() < 0.25) continue;                                               // a fallen span
      F(x, deck, col, 64, 14); F(x, deck, rim, 64, 1);
      F(x + 4, deck + 14, col, 12, h - deck - 14); F(x + 4, deck + 14, rim, 1, h - deck - 14);
      for (let k = 0; k < 40; k++) { const half = Math.floor(Math.sqrt(Math.max(0, 1 - (k / 40) ** 2)) * 22); F(x + 16, deck + 14 + k, col, 48 - 22 - half, 1); F(x + 42 + half, deck + 14 + k, col, 22 - half, 1); }
    }
    for (let i = 0; i < 4; i++) { const tx = Math.floor(r() * w), tw = 18 + Math.floor(r() * 16), th = 90 + Math.floor(r() * 70); F(tx, h - 60 - th, col, tw, th); F(tx, h - 60 - th, rim, 1, th); for (let k = 0; k < tw; k += 2) if (r() < 0.6) F(tx + k, h - 60 - th - Math.floor(r() * 6), col, 2, 6); }
    // fog: dithered band over the lower part
    for (let y = h - 70; y < h; y++) for (let x = 0; x < w; x++) {
      const k = Math.sin(((y - (h - 70)) / 70) * Math.PI) * (0.55 + 0.35 * Math.sin(x / 41) * Math.sin(x / 97 + 1));
      if (k > BAYER[(y & 3) * 4 + (x & 3)] / 16 + 0.25) F(x, y, fog);
    }
    return c;
  }

  // near ruins: broken walls with window holes and a dead tree or two
  nearRuins(w, h, col, rim) {
    const c = mk(w, h), g = c.getContext('2d'), r = this.rnd;
    const F = (x, y, cl, ww = 1, hh = 1) => { g.fillStyle = cl; g.fillRect(x, y, ww, hh); };
    F(0, h - 30, col, w, 30);
    for (let x = 0; x < w; x += 2) F(x, h - 30 - Math.floor(2 + Math.sin(x / 23) * 2 + r() * 2), col, 2, 6);
    let x = 20;
    while (x < w - 80) {
      if (r() < 0.6) {
        const ww = 40 + Math.floor(r() * 60), wh = 50 + Math.floor(r() * 90), top = h - 30 - wh;
        for (let k = 0; k < ww; k++) { const jag = Math.floor(Math.abs(Math.sin(k * 0.7 + x)) * 10 * (k / ww)); F(x + k, top + jag, col, 1, wh - jag); }
        F(x, top, rim, 1, wh);
        const holes = Math.floor(ww / 22);
        for (let k = 0; k < holes; k++) { const hx = x + 8 + k * 22, hy = top + 18; g.clearRect(hx, hy + 4, 8, 14); g.clearRect(hx + 1, hy + 2, 6, 2); g.clearRect(hx + 2, hy + 1, 4, 1); }
        x += ww + 30 + Math.floor(r() * 90);
      } else {
        // a dead tree
        const tx = x + 10, th = 60 + Math.floor(r() * 50);
        F(tx, h - 30 - th, col, 3, th);
        const branch = (bx, by, dir, len, depth) => { let px = bx, py = by; for (let k = 0; k < len; k++) { px += dir * (r() < 0.7 ? 1 : 0); py -= r() < 0.6 ? 1 : 0; F(px, py, col, depth > 1 ? 2 : 1, 1); if (depth > 0 && k > 4 && r() < 0.12) branch(px, py, r() < 0.5 ? -1 : 1, Math.floor(len * 0.6), depth - 1); } };
        for (let k = 0; k < 4; k++) branch(tx + 1, h - 30 - th + 10 + k * 12, k % 2 ? 1 : -1, 16 + Math.floor(r() * 14), 2);
        x += 70 + Math.floor(r() * 60);
      }
    }
    return c;
  }

  // ---------- indoor, from the biome's art ----------
  // the back wall image (its true pixel size) far behind, its top and bottom colours
  // carried on above and below it; then the three strips, hazed toward the wall's colour
  buildIndoorArt() {
    const { man, img } = this.art, b = man.back;
    this.back = { c: img['back.png'], top: b.top, bottom: b.bottom };
    const hz = b.bottom;
    const haze = (im, k) => {
      const c = mk(im.width, im.height), cg = c.getContext('2d');
      cg.drawImage(im, 0, 0);
      cg.globalCompositeOperation = 'source-atop'; cg.fillStyle = `rgba(${hz[0]},${hz[1]},${hz[2]},${k})`; cg.fillRect(0, 0, c.width, c.height);
      return c;
    };
    const mixBase = (v, k) => v.map((x, i) => Math.round(x + (hz[i] - x) * k));
    this.strips = [
      { c: haze(img['far.png'], 0.3), f: 0.12, rgb: mixBase(man.far.base, 0.3), drop: 26, art: true },
      { c: haze(img['mid.png'], 0.12), f: 0.3, rgb: mixBase(man.mid.base, 0.12), drop: 16, art: true },
      { c: img['near.png'], f: 0.55, rgb: man.near.base, drop: 20, art: true },
    ];
  }

  // ---------- vertical (the Shaft), from the biome's art ----------
  // every layer tiles both ways and scrolls with the climb: the back wall barely
  // moves, the scaffolds in front of it move more; the further, the more they
  // take on the back wall's colour
  buildVerticalArt() {
    // the haze is darker than the wall, so the playfield's planks and ledges stay the brightest thing
    const { man, img } = this.art, hz = man.back.avg.map((v) => Math.round(v * 0.55));
    const haze = (im, k) => {
      const c = mk(im.width, im.height), cg = c.getContext('2d');
      cg.drawImage(im, 0, 0);
      cg.globalCompositeOperation = 'source-atop'; cg.fillStyle = `rgba(${hz[0]},${hz[1]},${hz[2]},${k})`; cg.fillRect(0, 0, c.width, c.height);
      return c;
    };
    this.strips = [{ c: haze(img['back.png'], 0.35), f: 0.06, center: true }];
    this.strips.push({ c: haze(img['far.png'], 0.55), f: 0.16, center: true });
    this.strips.push({ c: haze(img['mid.png'], 0.36), f: 0.34, center: true });
    if (img['near.png']) this.strips.push({ c: haze(img['near.png'], 0.5), f: 0.58, center: true });
  }

  // ---------- indoor ----------
  buildIndoor() {
    const P = this.look;
    this.strips = [
      { c: texturize(this.colonnade(1024, 720, P), 0.6, 4, 16, 8), f: 0.35, base: 0.5, center: true },
      { c: this.backWall(768, 720, P), f: 0.8, base: 0.5, center: true },
    ];
  }

  // deep interior: tall piers and arches, and high windows giving a little coloured light
  colonnade(w, h, P) {
    const c = mk(w, h), g = c.getContext('2d'), r = this.rnd;
    const F = (x, y, cl, ww = 1, hh = 1) => { g.fillStyle = cl; g.fillRect(x, y, ww, hh); };
    F(0, 0, P.deep, w, h);
    const bay = 128;
    for (let x = 0; x < w; x += bay) {
      // a window high in the bay, with a dithered shaft of its light falling down
      const wx = x + bay / 2 - 10, wy = 120;
      for (let k = 0; k < 60; k++) { const half = k < 10 ? Math.floor(Math.sqrt(100 - (10 - k) ** 2)) : 10; F(wx + 10 - half, wy + k, P.light, half * 2, 1); }
      F(wx + 9, wy, P.deep, 2, 60); F(wx, wy + 30, P.deep, 20, 2);
      for (let y = wy + 60; y < h; y++) for (let xx = -14; xx < 34; xx++) {
        const k = 0.32 * (1 - (y - wy - 60) / (h - wy - 60)) * (1 - Math.abs(xx - 10) / 24);
        if (k > BAYER[(y & 3) * 4 + ((xx + 64) & 3)] / 16) F(wx + xx + Math.floor((y - wy) * 0.15), y, P.deepL);
      }
      // the pier between bays
      F(x - 10, 0, P.dark, 20, h); F(x - 10, 0, P.deepL, 1, h);
      for (let y = 40; y < h; y += 90) { F(x - 13, y, P.dark, 26, 6); F(x - 13, y, P.deepL, 26, 1); }
      // arches springing from the piers
      for (let k = 0; k < 40; k++) { const half = Math.floor(Math.sqrt(Math.max(0, 1 - (k / 40) ** 2)) * (bay / 2 - 10)); F(x + 10, 40 + 40 - k, P.dark, bay / 2 - 10 - half, 1); F(x + bay / 2 + half, 40 + 40 - k, P.dark, bay / 2 - 10 - half, 1); }
      F(x + 10, 0, P.dark, bay - 20, 41);
    }
    for (let i = 0; i < 80; i++) F(Math.floor(r() * w), Math.floor(r() * h), P.deepL, 2, 1);
    return c;
  }

  // the near back wall: big blocks in shadow, pilasters, and openings onto the colonnade
  backWall(w, h, P) {
    const c = mk(w, h), g = c.getContext('2d'), r = this.rnd;
    const F = (x, y, cl, ww = 1, hh = 1) => { g.fillStyle = cl; g.fillRect(x, y, ww, hh); };
    F(0, 0, P.wall, w, h);
    for (let y = 0; y < h; y += 12) {
      F(0, y, P.wallD, w, 1);
      for (let x = (y / 12) % 2 ? -10 : 0; x < w; x += 20 + Math.floor(r() * 6)) {
        F(x, y + 1, P.wallD, 1, 11);
        if (r() < 0.5) F(x + 1, y + 1, P.wallL, 6 + Math.floor(r() * 10), 1);           // worn top edges catch a little light
        if (r() < 0.08) { F(x + 4, y + 5, P.wallD, 3, 2); }                                // a chip
      }
    }
    // tall openings onto the deep interior, one per span, separated by pilasters
    const span = 192;
    for (let x = 0; x < w; x += span) {
      const ox = x + 54, ow = 84, oy = 150, oh = 380;
      for (let k = 0; k < oh; k++) {
        const half = k < ow / 2 ? Math.floor(Math.sqrt((ow / 2) ** 2 - (ow / 2 - k) ** 2)) : ow / 2;
        g.clearRect(ox + ow / 2 - half, oy + k, half * 2, 1);
      }
      F(ox - 4, oy + oh, P.wallL, ow + 8, 4); F(ox - 4, oy + oh + 4, P.wallD, ow + 8, 2);     // the sill
      F(x + span - 14, 0, P.wallD, 14, h); F(x + span - 14, 0, P.wallL, 2, h);                  // pilaster
    }
    return c;
  }

  // ---------- foreground ----------
  // dark silhouettes passing in front of the camera, kept to the top and
  // bottom edges of the view so they never hide a fight
  // ---------- drawing (all at 1 canvas px = fine pixel) ----------
  drawBack(g, cam) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const P = this.look;
    if (this.back) {
      const B = this.back, w = B.c.width, f = 0.06;
      const ground = (this.groundY - cam.y) * 2, ref = FH * 0.7;
      // (out of doors the painted sky is at infinity: pinned to the top of the view)
      const oy = P.forest ? 0 : Math.round(ref + (ground - ref) * (0.35 + 0.65 * f) + 34 - B.c.height);
      g.fillStyle = `rgb(${B.top[0]},${B.top[1]},${B.top[2]})`; g.fillRect(0, 0, FW, Math.max(0, oy));
      g.fillStyle = `rgb(${B.bottom[0]},${B.bottom[1]},${B.bottom[2]})`; g.fillRect(0, oy + B.c.height, FW, FH);
      const ox = -Math.round(cam.x * f * 2), x0 = ((ox % w) + w) % w - w;
      for (let x = x0; x < FW; x += w) g.drawImage(B.c, x, oy);
    } else if (P.out) {
      g.drawImage(this.sky, -Math.round(cam.x * 0.04 * 2) % 64, 0);
    } else {
      g.fillStyle = P.dark; g.fillRect(0, 0, FW, FH);
    }
    for (const s of this.strips) {
      const ox = -Math.round(cam.x * s.f * 2), w = s.c.width;
      let oy;
      if (s.center) oy = -Math.round(cam.y * s.f * 2) % s.c.height;
      else if (s.art) {
        // the ground line on screen, followed only partly by distant layers (parallax in y)
        const ground = (this.groundY - cam.y) * 2, ref = FH * 0.7, k = 0.35 + 0.65 * s.f;
        oy = Math.round(ref + (ground - ref) * k + s.drop - s.c.height);
      } else oy = Math.round(((this.groundY - cam.y) * s.f + 180 * s.base) * 2 - s.c.height + 60 * (1 - s.f));
      const x0 = ((ox % w) + w) % w - w;
      const rows = [oy];
      if (s.center) { rows.length = 0; for (let y = oy - s.c.height; y < FH; y += s.c.height) rows.push(y); }
      for (const y of rows) for (let x = x0; x < FW; x += w) g.drawImage(s.c, x, y);
      if (!s.center && P.forest && oy + s.c.height < FH) {
        // the drowned forest: below each tree line lies distant water, the trees standing
        // in it mirrored (rippled in bands, sinking into the fog with depth)
        const top = oy + s.c.height, h = FH - top, sh = s.c.height;
        if (!s.rgb) { const px = s.c.getContext('2d').getImageData(0, s.c.height - 1, 1, 1).data; s.rgb = [px[0], px[1], px[2]]; }
        g.fillStyle = `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]})`; g.fillRect(0, top, FW, h);
        for (let y = 0; y < Math.min(h, sh); y += 2) {
          const dx = Math.round(Math.sin(y * 0.45 + cam.x * 0.01) * (1 + y / 40));
          for (let x = x0; x < FW; x += w) g.drawImage(s.c, 0, sh - 1 - y - 1, w, 2, x + dx, top + y, w, 2);
        }
        const fog = this.fogRGB || (this.fogRGB = this.back ? this.back.bottom : s.rgb);
        const grad = g.createLinearGradient(0, top, 0, FH);
        grad.addColorStop(0, `rgba(${fog[0]},${fog[1]},${fog[2]},0.45)`); grad.addColorStop(1, `rgba(${fog[0]},${fog[1]},${fog[2]},0.9)`);
        g.fillStyle = grad; g.fillRect(0, top, FW, h);
        // the water's lit line where it meets the trees, and a few long glints
        g.fillStyle = 'rgba(195,224,175,0.35)'; g.fillRect(0, top, FW, 1);
        for (let i = 0; i < 6; i++) { const gx = ((i * 211 - cam.x * s.f * 2) % FW + FW) % FW; g.fillRect(Math.round(gx), top + 6 + i * 7, 10 + (i % 3) * 6, 1); }
      } else if (!s.center && oy + s.c.height < FH) {
        // the strip's base continues down to the bottom of the view
        if (!s.rgb) { const px = s.c.getContext('2d').getImageData(0, s.c.height - 1, 1, 1).data; s.rgb = [px[0], px[1], px[2]]; }
        g.fillStyle = `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]})`; g.fillRect(0, oy + s.c.height, FW, FH);
      }
    }
  }

  // The old random foreground silhouettes (grass, rubble, vines, chains along
  // the screen edges) were removed: foreground is now placed by the pieces
  // themselves (Scene.fgArch), so it always belongs to the architecture.
  drawFront() {}
}
