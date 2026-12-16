// Placeholder pixel art, built in code at load time.
// The hero follows art/reference/hero-idle.png: spiky white hair, black mask,
// cream scarf and mantle, maroon sash with round buckles, dark baggy pants.

export const PAL = {
  hair: '#d3ccd6', hairS: '#8f8896', skin: '#a88a7e', mask: '#141016', eye: '#e8d9a8',
  scarf: '#e6dccb', scarfS: '#b0a392', mantle: '#d6cbb9', body: '#2a1f28', bodyS: '#1a1319',
  sash: '#742634', buckle: '#cfc4b8', glove: '#1f1822', pants: '#2f2633', pantsS: '#211a26',
  boot: '#544650', bootL: '#8a7a80', bootBuckle: '#bdb2b8',
  iron: '#a7a0a8', ironD: '#5e5862', ironL: '#d9d3da', ironDD: '#3a353e',
  blade: '#dcd7dd', bladeS: '#8d8790',
  red: '#c43a3a', redD: '#6e2a2e',
  wood: '#7a5236', woodD: '#5a3a28', woodDD: '#3a2418', woodL: '#9a6a46',
};

// Upper body of the hero, facing right (16 wide, hips at row 19). Legs are
// drawn procedurally so they can animate. After art/reference/hero-idle.png:
// messy silver hair with a stray strand, bangs over the eyes (one glints),
// black mask, chunky cream scarf and frayed mantle, plum tunic, maroon sash,
// leather belt with silver buckles, fingerless gloves.
const HERO_TOP = [
  '........h.......',
  '.......hh.......',
  '....h.hhhh.h....',
  '...hhhhhhhhhh...',
  '..hhHhhhhhhHhh..',
  '.hhhHhhhhhhHhhh.',
  '..dHhhHhhHhhHd..',
  '..dhHdhhHdhHhd..',
  '...dkkkkkkekd...',
  '....kkkkkkkk....',
  '...cccccccccc...',
  '..cCcccccCcccc..',
  '.mmmCcccccCmmmm.',
  'mMmmbbBbbbbbmmMm',
  'nMmGbbbBbbbbGmMn',
  '..gGbbrrbbbbGg..',
  '..gbRrrrbbbbbg..',
  '...lllollllol...',
  '...brRrbbbbbb...',
];
const HERO_KEY = {
  h: '#e2dce6', H: '#aaa2b4', d: '#6c6478', k: '#141018', e: '#f0e6c8',
  c: '#e6dccb', C: '#b0a392', m: '#d4c8b6', M: '#958877', n: '#6a5f52',
  b: '#2c2332', B: '#1b1521', r: '#742634', R: '#511823', o: '#cfc4b8', l: '#4c3629', g: '#1f1822', G: '#3a2f3d',
};
export const HERO_HIP = HERO_TOP.length;

export function heroPixels() {
  const px = [];
  HERO_TOP.forEach((row, y) => [...row].forEach((ch, x) => { if (HERO_KEY[ch]) px.push([x, y, HERO_KEY[ch]]); }));
  return px;
}

const GRUNT_A = [
  '...aaaa...',
  '..aaaaaa..',
  '.aaaaaaaa.',
  '.aabbbRbR.',
  '.aabbbbbb.',
  '..aaaaaa..',
  '.acccccca.',
  'acccccccca',
  'accccccc.a',
  '.ccccccc..',
  '.cc...cc..',
  '.cc...cc..',
  '.dd...dd..',
  'dd....dd..',
];
const GRUNT_LEGS_B = [
  '..cc.cc...',
  '..cc.cc...',
  '..dd..dd..',
  '.dd...dd..',
];
const GRUNT_KEY = { a: '#86697a', b: '#120d11', R: '#ff5a48', c: '#5e4554', d: '#33242d' };

export function gruntPixels(frame) {
  const rows = frame ? [...GRUNT_A.slice(0, 10), ...GRUNT_LEGS_B] : GRUNT_A;
  const px = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (GRUNT_KEY[ch]) px.push([x, y, GRUNT_KEY[ch]]); }));
  return px;
}

// Scythe blade, pre-rasterised at 32 angles x 2 mirror states so it stays
// crisp (no anti-aliasing) at any rotation.
const BLADE_ANGLES = 32;
let bladeCache = null;
export function bladeSprites() {
  if (bladeCache) return bladeCache;
  bladeCache = [];
  for (let f = 0; f < 2; f++) {
    for (let i = 0; i < BLADE_ANGLES; i++) {
      const a = (i / BLADE_ANGLES) * Math.PI * 2;
      // rasterised at the FINE density (2x): drawn at 40x40 world units
      const S = 80, c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.translate(S / 2, S / 2); g.rotate(a); if (f) g.scale(1, -1); g.scale(1.55, 1.55);
      // a scythe: a short ash snath off the chain, an iron collar, and a long crescent
      // blade swept back from its end, tip pointing toward the chain
      g.fillStyle = '#3a2416'; g.fillRect(-4, -1.4, 13, 2.8);           // snath
      g.fillStyle = '#7a5232'; g.fillRect(-4, -1.4, 13, 1.1);
      g.fillStyle = PAL.ironDD; g.fillRect(7.5, -2.2, 3, 4.4);          // collar
      g.fillStyle = PAL.ironL; g.fillRect(7.5, -2.2, 3, 0.8);
      g.fillStyle = PAL.bladeS;                                         // blade, dark spine side
      g.beginPath(); g.moveTo(8, 0.5);
      g.quadraticCurveTo(16, -12, -7, -19.5);                           // spine to the tip
      g.quadraticCurveTo(3, -9, 7.5, 2.2);                             // cutting edge back
      g.closePath(); g.fill();
      g.fillStyle = PAL.blade;                                          // bright face
      g.beginPath(); g.moveTo(8, 0);
      g.quadraticCurveTo(13.5, -11, -6, -18.8);
      g.quadraticCurveTo(3.8, -9.6, 7.8, 1.6);
      g.closePath(); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 0.8;                     // honed edge glint
      g.beginPath(); g.moveTo(-5, -18.4); g.quadraticCurveTo(3.4, -9.4, 7.6, 0); g.stroke();
      // socket where the chain joins
      g.fillStyle = PAL.ironDD; g.fillRect(-6, -2, 3, 4);
      g.fillStyle = PAL.ironL; g.fillRect(-6, -2, 3, 0.7);
      // threshold to hard pixels
      const d = g.getImageData(0, 0, S, S);
      for (let p = 0; p < d.data.length; p += 4) d.data[p + 3] = d.data[p + 3] > 110 ? 255 : 0;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, S, S);
      g.putImageData(d, 0, 0);
      bladeCache.push(c);
    }
  }
  return bladeCache;
}
export function bladeFor(angle, flip) {
  const s = bladeSprites();
  let i = Math.round((angle / (Math.PI * 2)) * BLADE_ANGLES) % BLADE_ANGLES;
  if (i < 0) i += BLADE_ANGLES;
  return s[(flip < 0 ? BLADE_ANGLES : 0) + i];
}
