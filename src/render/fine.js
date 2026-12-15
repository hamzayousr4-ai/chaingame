// Small things drawn on the FINE pixel grid (half a world pixel) for anything
// code still draws: hanging chains, rings, and a fine-pixel plotter.
// All coordinates are world units; the caller's transform is the world one.
export const IRON = { dark: '#221c28', mid: '#433c4c', lit: '#6d6577', hi: '#8d8597' };

export function F(g, x, y, c, w = 1, h = 1) { g.fillStyle = c; g.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, w / 2, h / 2); }

// An iron chain between two points: interlocking links every 2.5 world px,
// alternating face-on (a hollow oval, lit on the moon side) and edge-on (a bar).
export function fineChain(g, x0, y0, x1, y1, col = IRON) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 0.5) return;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L, vert = Math.abs(uy) >= Math.abs(ux);
  const n = Math.max(1, Math.round(L / 2.5));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
    if (vert) {
      if (i % 2 === 0) {               // face-on: 3 wide, 5 long, hollow
        F(g, cx - 0.5, cy - 1.5, col.mid, 2, 1); F(g, cx - 0.5, cy + 1, col.dark, 2, 1);
        F(g, cx - 1, cy - 1, col.lit, 1, 4); F(g, cx + 0.5, cy - 1, col.dark, 1, 4);
      } else { F(g, cx - 0.25, cy - 1.5, col.mid, 1, 6); F(g, cx - 0.25, cy - 1.5, col.hi, 1, 1); }
    } else if (i % 2 === 0) {
      F(g, cx - 1.5, cy - 0.5, col.lit, 1, 2); F(g, cx + 1, cy - 0.5, col.dark, 1, 2);
      F(g, cx - 1, cy - 1, col.lit, 4, 1); F(g, cx - 1, cy + 0.5, col.dark, 4, 1);
    } else { F(g, cx - 1.5, cy - 0.25, col.mid, 6, 1); F(g, cx - 1.5, cy - 0.25, col.hi, 1, 1); }
  }
}

// An iron ring of radius r (world px): a shaded torus, lit from the upper left.
const ringCache = new Map();
export function ringSprite(r, hot = false) {
  const key = r * 2 + (hot ? 1 : 0);
  if (ringCache.has(key)) return ringCache.get(key);
  const S = Math.ceil((r + 1.6) * 4), c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d'), R = r * 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 1.6) continue;
    const ang = Math.atan2(dy, dx);
    // facing the moon (upper left) on the outer surface; the inner edge catches the opposite side
    const k = d > R ? -Math.cos(ang + 0.8) : Math.cos(ang + 0.8);
    g.fillStyle = hot ? '#f2e6d8' : k > 0.55 ? IRON.hi : k > 0 ? IRON.lit : k > -0.5 ? IRON.mid : IRON.dark;
    g.fillRect(x, y, 1, 1);
  }
  ringCache.set(key, c);
  return c;
}
export function drawRingFine(g, x, y, r, hot) {
  const s = ringSprite(r, hot), w = s.width / 2;
  g.drawImage(s, Math.round((x - w / 2) * 2) / 2, Math.round((y - w / 2) * 2) / 2, w, w);
}
