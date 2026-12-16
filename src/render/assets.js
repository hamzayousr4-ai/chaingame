// Generated biome art (processed by tools/process_art.py onto the fine pixel grid).
// Loaded in the background at startup; a level built before its art arrives is
// rebuilt once it does.
export const ART_BIOMES = ['yard', 'bridge', 'well', 'shaft', 'forest'];
import { ART_DATA } from './art-data.js';
const BASE = 'art/generated/';
// baked copies first (tools/bake_art.py), the files themselves as a fallback
const getJSON = (path) => (ART_DATA[path] ? Promise.resolve(ART_DATA[path]) : fetch(path).then((r) => r.json()));
export const ART = {};
const waiting = new Set();

// Images come in as blobs, so they count as same-origin wherever the game is
// hosted: a plain <img> from another origin (an artifact's file host) taints any
// canvas it is drawn to, and the terrain reads pixels back from its texture.
function loadImg(src) {
  if (ART_DATA[src]) return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = ART_DATA[src]; });
  const viaImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  if (typeof fetch === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return viaImg(src);
  return fetch(src).then((r) => { if (!r.ok) throw new Error(src + ' ' + r.status); return r.blob(); })
    .then((b) => viaImg(URL.createObjectURL(b)))
    .catch(() => viaImg(src));
}

// pixels of an image, for per-pixel terrain sampling
export function pixels(img) {
  if (img._px) return img._px;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  img._px = g.getImageData(0, 0, img.width, img.height);
  return img._px;
}

export function loadBiomeArt(biome) {
  if (ART[biome] || !ART_BIOMES.includes(biome) || typeof Image === 'undefined') return Promise.resolve(ART[biome] || null);
  const dir = BASE + biome + '/';
  return getJSON(dir + 'manifest.json').then(async (man) => {
    const names = new Set(['far', 'mid', 'near', 'ground'].filter((k) => man[k]).map((k) => k + '.png'));
    if (man.sky && man.sky.overlay) names.add(man.sky.overlay);
    if (man.back) names.add('back.png');
    for (const f of Object.values(man.fg || {})) names.add(f.img);
    if (man.bark) names.add(man.bark.img);
    for (const v of Object.values(man.trees || {})) names.add(v.img);
    for (const list of Object.values(man.edges || {})) for (const e of list) names.add(e.img);
    const img = {};
    await Promise.all([...names].map((n) => loadImg(dir + n).then((i) => { img[n] = i; })));
    ART[biome] = { man, img };
    for (const cb of waiting) cb(biome);
    return ART[biome];
  }).catch(() => null);
}
export function onArt(cb) { waiting.add(cb); }
export function preloadAll() { for (const b of ART_BIOMES) loadBiomeArt(b); loadProps(); loadPillars(); loadHero(); }

// The hero's animations (tools/process_hero.py): one strip per animation, every
// frame cut out with a mirrored copy and white (hit) and ghost (trail) tints.
export const HERO = { ready: false, anims: {} };
export function loadHero() {
  if (HERO.ready || HERO.loading || typeof Image === 'undefined') return;
  HERO.loading = true;
  getJSON(BASE + 'hero/manifest.json').then(async (man) => {
    await Promise.all(Object.entries(man.anims).map(([name, a]) => loadImg(BASE + 'hero/' + a.img).then((img) => {
      const cut = (f, flip, tint) => {
        const [x, y, w, h] = f, c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d');
        if (flip) { g.translate(w, 0); g.scale(-1, 1); }
        g.drawImage(img, x, y, w, h, 0, 0, w, h);
        if (tint) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = tint; g.fillRect(0, 0, w, h); }
        return c;
      };
      HERO.anims[name] = { fps: a.fps, loop: a.loop, frames: a.frames.map((f) => ({
        w: f[2], h: f[3], ax: f[4], hx: f[5] ?? f[4] + 5, hy: f[6] ?? f[3] * 0.55, lift: f[7] || 0,
        r: cut(f, false), l: cut(f, true), wr: cut(f, false, '#ffffff'), wl: cut(f, true, '#ffffff'),
        tr: cut(f, false, 'rgba(143,127,150,0.85)'), tl: cut(f, true, 'rgba(143,127,150,0.85)'),
      })) };
    })));
    HERO.ready = true;
  }).catch(() => { HERO.loading = false; });
}

// Props (one sheet, used in every biome): crate, cage, lantern, banner, shrine,
// statue, relic icons, candles, pipe, exit archway, tablet.
export const PROPS = { ready: false, img: {}, man: null };
export function loadProps() {
  if (PROPS.ready || PROPS.loading || typeof Image === 'undefined') return;
  PROPS.loading = true;
  getJSON(BASE + 'props/manifest.json').then(async (man) => {
    await Promise.all(Object.keys(man).map((n) => loadImg(BASE + 'props/' + n + '.png').then((i) => { PROPS.img[n] = i; })));
    PROPS.man = man; PROPS.ready = true;
    for (const cb of waiting) cb('*props');
  }).catch(() => { PROPS.loading = false; });
}
// draw a prop at fine density under the world transform (1 sprite pixel = half a world pixel)
// anchor: 'bottom' (feet at y), 'top' (hangs from y) or 'center'
export function drawProp(g, name, x, y, anchor = 'bottom', flip = false) {
  const im = PROPS.img[name];
  if (!im) return false;
  const w = im.width / 2, h = im.height / 2;
  const sx = Math.round((x - w / 2) * 2) / 2;
  const sy = Math.round((anchor === 'bottom' ? y - h : anchor === 'top' ? y : y - h / 2) * 2) / 2;
  if (!flip) g.drawImage(im, sx, sy, w, h);
  else { g.save(); g.translate(sx + w, sy); g.scale(-1, 1); g.drawImage(im, 0, 0, w, h); g.restore(); }
  return true;
}

// Pillars (one sheet, every biome): three whole pillars and a crumbling one, each
// split into capital / repeating shaft / base (tools/process_pillars.py).
export const PILLARS = { ready: false, man: null, px: [] };
export function loadPillars() {
  if (PILLARS.ready || PILLARS.loading || typeof Image === 'undefined') return;
  PILLARS.loading = true;
  getJSON(BASE + 'pillars/manifest.json').then(async (man) => {
    const imgs = await Promise.all(man.pillars.map((p) => loadImg(BASE + 'pillars/' + p.img)));
    PILLARS.img = imgs; PILLARS.px = imgs.map((i) => pixels(i)); PILLARS.man = man; PILLARS.ready = true;
    for (const cb of waiting) cb('*props');
  }).catch(() => { PILLARS.loading = false; });
}
