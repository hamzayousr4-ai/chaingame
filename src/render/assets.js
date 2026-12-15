// Generated biome art (processed by tools/process_art.py onto the fine pixel grid).
// Loaded in the background at startup; a level built before its art arrives is
// rebuilt once it does.
export const ART_BIOMES = ['yard'];
const BASE = 'art/generated/';
export const ART = {};
const waiting = new Set();

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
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
  return fetch(dir + 'manifest.json').then((r) => r.json()).then(async (man) => {
    const names = new Set(['far.png', 'mid.png', 'near.png', 'ground.png']);
    if (man.sky && man.sky.overlay) names.add(man.sky.overlay);
    for (const list of Object.values(man.edges || {})) for (const e of list) names.add(e.img);
    const img = {};
    await Promise.all([...names].map((n) => loadImg(dir + n).then((i) => { img[n] = i; })));
    ART[biome] = { man, img };
    for (const cb of waiting) cb(biome);
    return ART[biome];
  }).catch(() => null);
}
export function onArt(cb) { waiting.add(cb); }
export function preloadAll() { for (const b of ART_BIOMES) loadBiomeArt(b); }
