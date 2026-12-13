// Placeholder pixel art, built in code at load time.
// The hero follows art/reference/hero-idle.png: spiky white hair, black mask,
// cream scarf and mantle, maroon sash with round buckles, dark baggy pants.

export const PAL = {
  hair: '#d3ccd6', hairS: '#8f8896', skin: '#a88a7e', mask: '#141016', eye: '#e8d9a8',
  scarf: '#ddd3c3', scarfS: '#a99d8e', mantle: '#d6cbb9', body: '#2a1f28', bodyS: '#1a1319',
  sash: '#6e2a2e', buckle: '#c2b4a2', glove: '#1c1519', pants: '#2e232c', pantsS: '#1f171e',
  boot: '#4a3c42', bootL: '#7d6d72',
  iron: '#a7a0a8', ironD: '#5e5862', ironL: '#d9d3da', ironDD: '#3a353e',
  blade: '#dcd7dd', bladeS: '#8d8790',
  red: '#c43a3a', redD: '#6e2a2e',
  wood: '#7a5236', woodD: '#5a3a28', woodDD: '#3a2418', woodL: '#9a6a46',
};

// Upper body of the hero, facing right. Legs are drawn procedurally.
const HERO_TOP = [
  '......h.......',
  '.....hh.h.....',
  '...hhhhhhh....',
  '..hhhhhhhhh...',
  '.hhHhhhhhhhh..',
  '..hHhfffhHh...',
  '..HhkkkkkeH...',
  '...Hkkkkkk....',
  '...cccccccc...',
  '..cCccccccCc..',
  '.mmmbbbbbmmm..',
  '.mmbbbbbbbmm..',
  '..gbbrrrrbbg..',
  '..gbrroorrbg..',
  '...bbrrrrbb...',
];
const HERO_KEY = {
  h: PAL.hair, H: PAL.hairS, f: PAL.skin, k: PAL.mask, e: PAL.eye, c: PAL.scarf, C: PAL.scarfS,
  m: PAL.mantle, b: PAL.body, r: PAL.sash, o: PAL.buckle, g: PAL.glove,
};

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
      const S = 40, c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.translate(S / 2, S / 2); g.rotate(a); if (f) g.scale(1, -1);
      // blade body
      g.fillStyle = PAL.blade;
      g.beginPath(); g.moveTo(0, -1.5);
      g.quadraticCurveTo(8, -11, 16, -5);
      g.quadraticCurveTo(9, -6.5, 2.5, 2);
      g.closePath(); g.fill();
      // spine shadow
      g.strokeStyle = PAL.bladeS; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(2.5, 1.5); g.quadraticCurveTo(9, -6, 15.5, -5); g.stroke();
      // socket
      g.fillStyle = PAL.ironDD; g.fillRect(-3, -2.5, 5, 5);
      g.fillStyle = PAL.ironD; g.fillRect(-2, -1.5, 3, 3);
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
