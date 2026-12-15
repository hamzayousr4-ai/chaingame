// Subtle in-game HUD, drawn in world pixels with a tiny 3x5 pixel font so it
// sits inside the art instead of on top of it.
//   top-left:  hearts
//   top-right: wave number + small pips for enemies left (or a breather bar)
//   centre:    short fading banners ("Wave 7", "Wave 6 cleared  +1 heart")
import { VW as W, VH as H } from './scene.js';
import { CFG } from '../game/config.js';

const F = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101011', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '010101101101010', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010',
  9: '010101011001110', '+': '000010111010000', ':': '000010000010000', '.': '000000000000010', '-': '000000111000000',
  "'": '010010000000000', '/': '001001010100100', ' ': '000000000000000',
};

const WIDE = { W: '1000110001101011010101010', M: '1000111011101011000110001' };
export function textWidth(str, s = 1) { let n = 0; for (const ch of str.toUpperCase()) n += WIDE[ch] ? 6 : 4; return n * s - s; }

export function drawText(g, str, x, y, color, s = 1, shadow = '#0b0810') {
  str = str.toUpperCase();
  const draw = (ox, oy, col) => {
    g.fillStyle = col;
    let cx = ox;
    for (const ch of str) {
      if (WIDE[ch]) {
        const gw = WIDE[ch];
        for (let i = 0; i < 25; i++) if (gw[i] === '1') g.fillRect(cx + (i % 5) * s, oy + Math.floor(i / 5) * s, s, s);
        cx += 6 * s; continue;
      }
      const gl = F[ch] || F[' '];
      for (let i = 0; i < 15; i++) if (gl[i] === '1') g.fillRect(cx + (i % 3) * s, oy + Math.floor(i / 3) * s, s, s);
      cx += 4 * s;
    }
  };
  if (shadow) draw(Math.round(x) + s, Math.round(y) + s, shadow);
  draw(Math.round(x), Math.round(y), color);
}

const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];

function heart(g, x, y, full, pulse) {
  HEART.forEach((row, j) => [...row].forEach((c, i) => {
    if (c !== '1') return;
    const edge = j === 0 || i === 0 || i === 6 || (j > 0 && (HEART[j - 1][i] !== '1'));
    g.fillStyle = full ? (pulse > 0 && edge ? '#ffd6c8' : edge ? '#e2566a' : '#b8303f') : edge ? '#4a3a4e' : '#2a2132';
    g.fillRect(x + i, y + j, 1, 1);
  }));
}

export function drawHud(g, world, t) {
  if (world.state === 'title') return;
  const hero = world.hero, wv = world.waves;
  const a = 0.92;
  g.globalAlpha = a;
  for (let i = 0; i < hero.maxHp; i++) heart(g, 8 + i * 9, 8, i < hero.hp, i === hero.hp - 1 ? hero.healPulse : 0);
  // wave + pips (right side, inside the tower)
  if (world.mode === 'keep' && world.director) drawKeepHud(g, world, t);
  if (world.mode !== 'keep' && wv.current > 0) {
    const label = `WAVE ${wv.current}`;
    drawText(g, label, W - 8 - textWidth(label), 8, '#d8cfdf');
    if (wv.phase === 'fight') {
      const left = wv.remaining;
      const n = Math.min(left, 16);
      for (let i = 0; i < n; i++) { g.fillStyle = '#c43a4a'; g.fillRect(W - 9 - i * 3, 16, 2, 2); }
      if (left > 16) drawText(g, `+${left - 16}`, W - 9 - 16 * 3 - textWidth(`+${left - 16}`) - 1, 15, '#8f8099');
    } else if (wv.phase === 'rest') {
      const k = Math.max(0, wv.timer / 4);
      g.fillStyle = '#3a3044'; g.fillRect(W - 8 - 30, 16, 30, 1);
      g.fillStyle = '#d8cfdf'; g.fillRect(W - 8 - 30, 16, Math.round(30 * (1 - k)), 1);
    }
  }
  g.globalAlpha = 1;
  // banner
  const bn = world.banner;
  if (bn) {
    const life = bn.t;
    const alpha = Math.min(1, life * 2.5, (bn.total || (bn.total = life)) - life < 0.25 ? ((bn.total - life) / 0.25) : 1);
    g.globalAlpha = Math.max(0, alpha) * 0.95;
    const s = bn.small ? 1 : 2;
    drawText(g, bn.text, Math.round(W / 2 - textWidth(bn.text, s) / 2), 36, '#ece4f0', s);
    if (bn.sub) drawText(g, bn.sub, Math.round(W / 2 - textWidth(bn.sub) / 2), 36 + 6 * s + 4, bn.sub.includes('HEART') || bn.sub.includes('heart') ? '#e2566a' : '#a99cb8');
    g.globalAlpha = 1;
  }
  // hint line (keep): bottom centre, fades in and out
  const d = world.director;
  if (d && d.hint) {
    const h = d.hint, txt = world.lastDevice === 'pad' ? h.h.pad : h.h.kbm;
    g.globalAlpha = Math.min(1, h.t * 2, (5 - h.t) * 3) * 0.9;
    // found words are warmer than control hints, and wrap onto two lines when long
    const col = h.h.lore ? '#cdbb9e' : '#d8cfdf';
    if (textWidth(txt) > W - 16) {
      const words = txt.split(' '); let a = '', i = 0;
      while (i < words.length && textWidth(a + words[i]) < textWidth(txt) / 2) a += words[i++] + ' ';
      const b = words.slice(i).join(' '); a = a.trim();
      drawText(g, a, Math.round(W / 2 - textWidth(a) / 2), H - 24, col);
      drawText(g, b, Math.round(W / 2 - textWidth(b) / 2), H - 14, col);
    } else drawText(g, txt, Math.round(W / 2 - textWidth(txt) / 2), H - 14, col);
    g.globalAlpha = 1;
  }
  if (world.lockedTether > 0) {
    const txt = 'the tether is not yours yet';
    g.globalAlpha = Math.min(1, world.lockedTether * 2) * 0.85;
    drawText(g, txt, Math.round(W / 2 - textWidth(txt) / 2), H - 24, '#a99cb8');
    g.globalAlpha = 1;
  }
  void t;
}

// keep: relics found (top right): grip, links, heart; dim until found
function drawKeepHud(g, world) {
  const taken = world.director.relicsTaken;
  const kinds = ['grip', 'links', 'heart'];
  kinds.forEach((k, i) => {
    const x = W - 12 - (2 - i) * 9, y = 8;
    const on = taken.has(k);
    g.fillStyle = on ? (k === 'heart' ? '#e2566a' : '#d9d2e2') : '#3a3044';
    if (k === 'heart') { g.fillRect(x, y + 1, 2, 2); g.fillRect(x + 3, y + 1, 2, 2); g.fillRect(x, y + 2, 5, 2); g.fillRect(x + 1, y + 4, 3, 1); g.fillRect(x + 2, y + 5, 1, 1); }
    else if (k === 'grip') { g.fillRect(x, y + 1, 5, 4); g.fillRect(x + 4, y, 1, 2); }
    else { g.fillRect(x, y, 2, 2); g.fillRect(x + 1, y + 2, 2, 2); g.fillRect(x + 3, y + 4, 2, 2); }
  });
}
