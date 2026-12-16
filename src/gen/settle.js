// Settling: the last pass over a generated level, so nothing is misplaced on any
// seed. Things that stand are moved along their floor to the nearest spot where
// both feet are on solid ground with clear air above (never half over a drop,
// half inside a wall or pedestal, or on a smoothed landscape ramp). Things that
// hang are shortened to the air they hang in, or moved to where they fit, or
// left out. Shared with the placement audit and the terrain renderer.

const SOLID = '#-=xM';
const T = 8;

// stretches of open ground: solid cells with air above, one row each
export function surfaceRuns(rows) {
  const H = rows.length, W = rows[0].length;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : rows[y][x]);
  const solid = (x, y) => SOLID.includes(at(x, y));
  const runs = [];
  for (let cy = 1; cy < H; cy++) {
    let st = -1;
    for (let cx = 0; cx <= W; cx++) {
      const ok = cx < W && solid(cx, cy) && at(cx, cy) !== '=' && at(cx, cy) !== 'M' && !solid(cx, cy - 1) && !':,;'.includes(at(cx, cy - 1)) && at(cx, cy - 1) !== ' ';
      if (ok && st < 0) st = cx;
      if (!ok && st >= 0) { runs.push({ y: cy, x0: st, x1: cx - 1 }); st = -1; }
    }
  }
  return runs;
}

// where one stretch steps a single cell up or down into the next: drawn as a ramp
// (cells; T in game px, the half-width of the curve)
export function rampLinks(rows) {
  const runs = surfaceRuns(rows), by = new Map(runs.map((r) => [r.y * 4096 + r.x0, r])), out = [];
  for (const r of runs) for (const dy of [-1, 1]) {
    const q = by.get((r.y + dy) * 4096 + r.x1 + 1);
    if (q) out.push({ left: r, right: q, xb: (r.x1 + 1) * T, T: Math.min(6, (r.x1 - r.x0 + 1) * T / 2, (q.x1 - q.x0 + 1) * T / 2), yL: r.y * T, yR: q.y * T });
  }
  return out;
}
export const SMOOTH_BIOMES = ['yard'];

export function settle(L) {
  const rows = L.grid.rows, H = rows.length, W = rows[0].length;
  const cell = (x, y) => { const cx = Math.floor(x / T), cy = Math.floor(y / T); return cy < 0 || cy >= H || cx < 0 || cx >= W ? '#' : rows[cy][cx]; };
  const solid = (x, y) => SOLID.includes(cell(x, y));
  const ramps = SMOOTH_BIOMES.includes(L.biome) ? rampLinks(rows) : [];
  const onRamp = (x, half) => ramps.some((k) => x + half > k.xb - k.T - 1 && x - half < k.xb + k.T + 1);
  const standsAt = (x, y, half, h, ramp) => {
    for (const dx of [-half, 0, half]) {
      if (!solid(x + dx, y + 1)) return false;
      for (let yy = 2; yy <= h; yy += 4) if (solid(x + dx, y - yy)) return false;
    }
    return !(ramp && onRamp(x, half));
  };
  const moved = { moved: 0, dropped: 0 };
  const OFFS = [];
  for (let d = 4; d <= 64; d += 4) OFFS.push(d, -d);
  const stand = (o, half, h, ramp = true) => {
    if (standsAt(o.x, o.y, half, h, ramp)) return true;
    for (const d of OFFS) if (standsAt(o.x + d, o.y, half, h, ramp)) { o.x += d; if (o.patrol) o.patrol = o.patrol.map((p) => p + d); moved.moved++; return true; }
    return false;
  };
  const keep = (list, half, h, ramp) => list.filter((o) => { const ok = stand(o, half, h, ramp); if (!ok) moved.dropped++; return ok; });
  // standing things (half-width, height in game px)
  L.shrines.forEach((o) => stand(o, 7, 22));                 // shrines are kept even where they cannot move
  L.lore.forEach((o) => stand(o, 4, 10));
  const D = L.decor;
  D.statues = keep(D.statues || [], 9, 34, true);
  D.braziers = keep(D.braziers || [], 4, 14, true);
  D.candles = keep(D.candles || [], 2, 6, true);
  D.rubble = keep(D.rubble || [], 3, 4, true);
  for (const e of L.encounters) for (const w of e.waves) for (const o of w) {
    if (typeof o.x !== 'number' || typeof o.y !== 'number' || o.type === 'flyer' || o.type === 'bat') continue;
    stand(o, 3, 14, false);                                  // walkers may stand on ramps (they are drawn on the curve)
  }
  // hanging things: the air below their top, and what fits in it
  const airBelow = (x, top) => { let y = top + 1; while (y < top + 400 && !solid(x, y)) y += 1; return y - top; };
  const topAt = (x, near) => { let y = near; while (y > 0 && !solid(x, y - 1)) y--; return solid(x, y - 1) ? y : null; };
  const hang = (list, key, body, min) => list.filter((o) => {
    const fits = (x, top) => top !== null && solid(x, top - 2) && airBelow(x, top) - 2 >= Math.max(min, Math.min(o[key], min)) + body;
    if (!fits(o.x, o.top ?? o.y)) {
      let ok = false;
      for (const d of OFFS.slice(0, 12)) {
        const t = topAt(o.x + d, (o.top ?? o.y) + 4);
        if (fits(o.x + d, t)) { o.x += d; if ('top' in o) o.top = t; else o.y = t; ok = true; moved.moved++; break; }
      }
      if (!ok) { moved.dropped++; return false; }
    }
    o[key] = Math.max(Math.min(o[key], min), Math.min(o[key], airBelow(o.x, o.top ?? o.y) - 2 - body));
    return true;
  });
  D.lanterns = hang(D.lanterns || [], 'len', 12, 4);
  D.banners = hang(D.banners || [], 'h', 0, 16);
  L.settled = moved;
  return L;
}
