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

// Structure: nothing built floats. A mass of stone that touches nothing (not the
// ground, the level's edge, the masonry or rock behind it, a beam) is given what
// holds it: chains from the ceiling if one is near above it, otherwise a pillar
// beneath it down to the ground (or down out of the level into the chasm). The
// pillar stands behind the playfield, so jumps are unchanged. (Specks of one or two
// cells that touch nothing are swept away when the pieces are built.)
export function supportStructures(L) {
  const rows = L.grid.rows.map((r) => r.split('')), H = rows.length, W = rows[0].length;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : rows[y][x]);
  const STONE = '#Mx-', BACK = ',;', HARD = '#Mx-=';
  const seen = new Uint8Array(W * H), out = { chains: 0, posts: 0, swept: 0 };
  L.pillars ||= [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !STONE.includes(at(x, y))) continue;
    const q = [[x, y]]; seen[y * W + x] = 1; let held = false;
    for (let i = 0; i < q.length; i++) {
      const [cx, cy] = q[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, c = at(nx, ny);
        if (c === null) { if (ny >= H || nx < 0 || nx >= W) held = true; continue; }
        if (c === ' ' || BACK.includes(c) || (c === '=' && dy !== 0)) held = true;
        if (STONE.includes(c) && !seen[ny * W + nx]) { seen[ny * W + nx] = 1; q.push([nx, ny]); }
      }
    }
    if (held) continue;
    const xs = q.map((c) => c[0]), ys = q.map((c) => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), top = Math.min(...ys);
    const bottomAt = (cx) => Math.max(...q.filter((c) => c[0] === cx).map((c) => c[1]));
    // a ceiling close above both ends: chains
    const ceilAbove = (cx) => { let yy = top - 1; while (yy >= 0 && !HARD.includes(at(cx, yy)) && at(cx, yy) !== ' ' && top - yy < 11) yy--; return yy >= 0 && top - yy < 11 && (HARD.includes(at(cx, yy)) || at(cx, yy) === ' ') ? yy : null; };
    const ca = ceilAbove(x0), cb = ceilAbove(x1);
    if (ca !== null && cb !== null) {
      for (const [cx, cy] of [[x0, ca], [x1, cb]]) L.decor.hangingChains.push({ x: cx * T + 4, top: (cy + 1) * T, len: (top - cy - 1) * T });
      out.chains++; continue;
    }
    // otherwise a pillar beneath its middle, down to what is below
    const w = x1 - x0 + 1, px = x0 + Math.max(0, Math.floor((w - 3) / 2)) - (w < 3 ? 1 : 0);
    let by = Math.max(bottomAt(Math.min(x1, Math.max(x0, px + 1))), ...[px, px + 1, px + 2].filter((c) => c >= x0 && c <= x1).map(bottomAt)) + 1;
    let yy = by;
    while (yy < H && [px, px + 1, px + 2].every((c) => !HARD.includes(at(c, yy)) && at(c, yy) !== ' ')) yy++;
    if (yy - by < 1) continue;
    L.pillars.push({ x: px * T, y: by * T, w: 3 * T, h: (yy - by) * T, kind: 'post' });
    out.posts++;
  }
  L.supported = out;
  return L;
}

export function settle(L) {
  supportStructures(L);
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
