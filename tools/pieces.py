# Builds src/gen/pieces.js: hand-authored set pieces for the open-air biomes
# and the authored joins between biomes.
#
# A set piece is a multi-screen chunk of landscape drawn on the 8 px grid with
# a purpose (a fight in a bowl, a climb up terraces, a crossing over a moat).
# Unlike rooms they have no box: their left and right edges are "open" (sky
# above the floor), so pieces join by matching floor heights and the level
# reads as one continuous landscape. Each piece is a function with a few
# authored variants (where the crag stands, how wide the gaps are, whether
# the cave is there), so a seed picks among designed versions, never noise.
#
# Extra cells beyond room.js's legend:
#   ,  enclosed air with a masonry back wall (tunnels, tower insides)
#   ;  enclosed air with a rock back wall (caves)
#   Z  the swap point of a join (where one biome hands over to the next)
import json, sys

class P:
    def __init__(s, id, W, H, type, biomes, L='open', R='open', **meta):
        s.id, s.W, s.H, s.type, s.biomes = id, W, H, type, biomes
        s.edges = {'L': L, 'R': R}
        s.meta = meta
        s.g = [['.'] * W for _ in range(H)]
        s.fl = [None] * W
        s.fg = []
        s.pillars = []

    # ---- terrain ----
    def seg(s, x0, x1, row):
        for x in range(x0, x1 + 1): s.fl[x] = row
        return s
    def slope(s, x0, r0, x1, r1):
        # stepped slope, one row per column at most (walkable)
        for i, x in enumerate(range(x0, x1 + 1)):
            t = i / max(1, x1 - x0)
            s.fl[x] = round(r0 + (r1 - r0) * t)
        return s
    def void(s, x0, x1):
        # chasm: open all the way down (falling in costs a heart and returns you)
        for x in range(x0, x1 + 1): s.fl[x] = s.H
        return s
    def apply(s):
        for x in range(s.W):
            if s.fl[x] is None: raise SystemExit(f'{s.id}: no floor at column {x}')
            for y in range(s.fl[x], s.H): s.g[y][x] = '#'
        return s
    def rect(s, x0, y0, x1, y1, c='#'):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1): s.g[y][x] = c
        return s
    def air(s, x0, y0, x1, y1): return s.rect(x0, y0, x1, y1, '.')
    def back(s, x0, y0, x1, y1): return s.rect(x0, y0, x1, y1, ',')
    def cave(s, x0, y0, x1, y1): return s.rect(x0, y0, x1, y1, ';')
    def plat(s, x0, x1, row, c='-'): return s.rect(x0, row, x1, row, c)
    def crag(s, x0, x1, top, base, lean=0):
        # a rock outcrop: narrow at the top, widening toward its foot, leaning a little
        for y in range(top, base):
            d = base - 1 - y
            k = min((x1 - x0) // 2 - 1, d // 3)
            s.rect(x0 + max(0, k - lean), y, x1 - max(0, k + lean) + (lean if k + lean < 0 else 0), y)
        return s
    def arch(s, x0, x1, ytop, yfloor, c=';'):
        # an opening with a rounded top: two stepped rows, then straight sides
        for y in range(ytop, yfloor):
            k = 2 if y == ytop else 1 if y == ytop + 1 else 0
            s.rect(x0 + k, y, x1 - k, y, c)
        return s
    def at(s, x, y, c): s.g[y][x] = c; return s
    def top(s, x):
        # the first floor under open space (indoors, skip the rock ceiling first)
        seen_air = False
        for y in range(s.H):
            if s.g[y][x] not in '#M-=x': seen_air = True
            elif seen_air: return y
        raise SystemExit(f'{s.id}: no ground at {x}')
    def on(s, x, c):
        s.g[s.top(x) - 1][x] = c
        return s
    def low(s, x, c):
        # stand c on the lowest floor of column x
        for y in range(s.H - 2, 0, -1):
            if s.g[y][x] not in '#M-=x' and s.g[y + 1][x] in '#M-=x':
                s.g[y][x] = c; return s
        raise SystemExit(f'{s.id}: no floor at {x}')

    def mirror(s):
        s.g = [list(reversed(r)) for r in s.g]
        s.edges = {'L': s.edges['R'], 'R': s.edges['L']}
        s.fg = [[s.W - 1 - x1, y0, s.W - 1 - x0, y1, k] for x0, y0, x1, y1, k in s.fg]
        s.pillars = [[s.W - 1 - x1, y0, s.W - 1 - x0, y1, k] for x0, y0, x1, y1, k in s.pillars]
        s.id += '~m'
        return s

    # ---- the terrain and architecture kit ----
    def _rng(s, salt=0):
        h = 2166136261
        for ch in s.id.replace('~m', '').split('@')[0] + str(salt):     # both halves of a join alike
            h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
        state = [h or 1]
        def r():
            state[0] = (state[0] * 1103515245 + 12345) & 0x7fffffff
            return state[0] / 0x7fffffff
        return r

    def surface(s, x):
        # the walkable top of column x: a solid cell with open space above it
        for y in range(1, s.H):
            if s.g[y][x] in '#M-=x' and s.g[y - 1][x] not in '#M-=x': return y
        return None

    def rough(s, x0=None, x1=None, salt=0, edge=4, amp=2):
        # Uneven ground: the surface heaves and sinks by up to `amp` cells in
        # short stretches, ramping one cell per column so it stays walkable.
        # Never at the joins (the first and last few columns), never under or
        # beside anything placed on the ground.
        r = s._rng(salt)
        x0 = edge if x0 is None else max(edge, x0)
        x1 = s.W - 1 - edge if x1 is None else min(s.W - 1 - edge, x1)
        target, x = [], x0
        while x <= x1:
            n = 3 + int(r() * 6)
            o = int(r() * (2 * amp + 1)) - amp if r() < 0.85 else 0
            target += [o] * n; x += n
        target = target[:x1 - x0 + 1]
        # ramps: at most one cell of change from column to column, and back to 0 at both ends
        prof = [0] * len(target)
        for i in range(len(target)):
            prev = prof[i - 1] if i else 0
            prof[i] = prev + max(-1, min(1, target[i] - prev))
        for i in range(len(prof) - 1, -1, -1):
            nxt = prof[i + 1] if i + 1 < len(prof) else 0
            if abs(prof[i] - nxt) > 1: prof[i] = nxt + (1 if prof[i] > nxt else -1)
        for i, o in enumerate(prof):
            k = x0 + i
            t = s.surface(k)
            if t is None or o == 0 or s.g[t][k] != '#' or s.g[t - 1][k] != '.': continue
            near = [s.g[y][j] for j in range(max(0, k - 2), min(s.W, k + 3)) for y in (t - 1, t - 2) if y >= 0]
            if any(c not in '.#M-=x,;' for c in near): continue
            if o > 0:
                if t - o - 5 < 0 or not all(s.g[t - j][k] == '.' for j in range(1, o + 6)): continue
                for j in range(1, o + 1): s.g[t - j][k] = '#'
            else:
                d = -o
                if t + d >= s.H or not all(s.g[t + j][k] == '#' for j in range(0, d + 1)): continue
                for j in range(0, d): s.g[t + j][k] = '.'
        return s

    def mound(s, xc, w, h, c='#'):
        # a rubble heap: a rounded hump of fallen stone on the ground
        for k in range(-w // 2, w // 2 + 1):
            x = xc + k
            if x < 1 or x >= s.W - 1: continue
            hh = round(h * (1 - (2 * k / max(1, w)) ** 2))
            t = s.surface(x)
            if t is None: continue
            for y in range(t - hh, t): s.g[y][x] = c
        return s

    def stairs(s, x0, floor, n, w=3, h=2, dir=1, gaps=(), c='M'):
        # a stone stair of n steps (w wide, h high), some steps missing (gaps)
        for i in range(n):
            if i in gaps: continue
            xa = x0 + dir * i * w
            for x in range(min(xa, xa + dir * (w - 1)), max(xa, xa + dir * (w - 1)) + 1):
                s.rect(x, floor - (i + 1) * h, x, floor - 1, c)
        return s

    def ceiling(s, x0, x1, salt=0, clear=5, edge=3, c='#'):
        # Shape a flat ceiling: stone hanging down one to three cells and
        # recesses cut up into it, in short stretches, keeping at least
        # `clear` cells of headroom over the floor below.
        r = s._rng(salt + 7)
        x0, x1 = max(edge, x0), min(s.W - 1 - edge, x1)
        x = x0
        while x <= x1:
            n = 2 + int(r() * 4)
            d = int(r() * 6) - 2          # -2..-1: cut up, 0: leave, 1..3: hang down
            for k in range(x, min(x1 + 1, x + n)):
                for f in range(s.H - 1, 1, -1):
                    if not (s.g[f][k] in '#M-=x' and s.g[f - 1][k] not in '#M-=x'): continue
                    top = f - 1
                    while top > 0 and s.g[top][k] not in '#M-=x': top -= 1
                    if top <= 0 or s.g[top][k] not in '#M': continue
                    if d < 0:
                        for j in range(0, -d):
                            if top - j - 1 > 0 and s.g[top - j - 1][k] in '#M': s.g[top - j][k] = s.g[top + 1][k] if s.g[top + 1][k] in ',;' else '.'
                    elif d > 0:
                        # headroom over the highest floor nearby (you jump up onto it here)
                        fe = f
                        for kk in range(max(0, k - 3), min(s.W, k + 4)):
                            for yy in range(top + 1, f + 1):
                                if s.g[yy][kk] in '#M-=x' and s.g[yy - 1][kk] not in '#M-=x': fe = min(fe, yy); break
                        for j in range(1, d + 1):
                            if fe - (top + j) >= clear + 1 and s.g[top + j][k] in '.,;': s.g[top + j][k] = c
                    break
            x += n
        return s

    def pillar(s, x, y0, y1, solid=False):
        # a pillar: always three cells wide (the painted pillars' footprint), either
        # solid stone you can stand on and push against, or standing behind you.
        # It is drawn from the pillar sprites: a capital where it carries something,
        # the shaft repeated to its height, a base where it meets the ground.
        for yy in range(y0, y1 + 1):
            for xx in range(x, x + 3): s.g[yy][xx] = 'M' if solid else ','
        s.pillars.append([x, y0, x + 2, y1, 'solid' if solid else 'back'])
        return s

    def fgshape(s, x0, y0, x1, y1, kind='wall'):
        # architecture in FRONT of the playfield (drawn over the hero, never solid)
        s.fg.append([x0, y0, x1, y1, kind])
        return s

    def rock(s, c='#'):
        # indoors: start from solid rock and carve the spaces out
        s.fl = [s.H] * s.W
        s.g = [[c] * s.W for _ in range(s.H)]
        return s

    def check(s):
        for side, x in (('L', 0), ('R', s.W - 1)):
            if s.edges[side] == 'pass':
                col = [s.g[y][x] not in '#M-=x' for y in range(s.H)]
                runs = [y for y in range(s.H) if col[y] and (y == 0 or not col[y - 1])]
                if len(runs) != 1: raise SystemExit(f'{s.id}: pass edge {side} needs exactly one opening')
                y0 = runs[0]; y1 = y0
                while y1 + 1 < s.H and col[y1 + 1]: y1 += 1
                if y1 - y0 + 1 < 4: raise SystemExit(f'{s.id}: pass edge {side} is too low')
                if y1 + 1 >= s.H: raise SystemExit(f'{s.id}: pass edge {side} has no floor')
                continue
            if s.edges[side] != 'open': continue
            col = [s.g[y][x] for y in range(s.H)]
            f = next((y for y, c in enumerate(col) if c in '#M-=x'), None)
            if f is None: raise SystemExit(f'{s.id}: open edge {side} has no floor')
            if any(c not in '.' for c in col[:f]): raise SystemExit(f'{s.id}: open edge {side} is not open sky above its floor')
            if f < 8: raise SystemExit(f'{s.id}: open edge {side} floor too high ({f})')
        return s

    def settle_pillars(s):
        # every pillar stands on something: one standing behind is carried on down
        # through open air until it meets stone (or the foot of the piece)
        for pl in s.pillars:
            x0, y0, x1, y1, k = pl
            if k != 'back': continue
            y = y1
            # (through anything that is not stone: air, back wall, markers, spikes, water)
            while y + 1 < s.H and all(s.g[y + 1][x] not in '#M=-x' for x in range(x0, x1 + 1)):
                y += 1
                for x in range(x0, x1 + 1):
                    if s.g[y][x] == '.': s.g[y][x] = ','
            pl[3] = y
        return s

    def sweep_specks(s):
        # one- or two-cell crumbs of stone that touch nothing at all (left by the
        # roughening passes) are not architecture: clear them
        seen = set()
        for y in range(s.H):
            for x in range(s.W):
                if (x, y) in seen or s.g[y][x] not in '#M': continue
                comp, stack, touch = [], [(x, y)], False
                seen.add((x, y))
                while stack:
                    cx, cy = stack.pop(); comp.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if not (0 <= nx < s.W and 0 <= ny < s.H): touch = True; continue
                        c = s.g[ny][nx]
                        if c in '#M' and (nx, ny) not in seen: seen.add((nx, ny)); stack.append((nx, ny))
                        elif c not in '.': touch = True
                if not touch and len(comp) <= 2:
                    for cx, cy in comp: s.g[cy][cx] = '.'
        return s

    def js(s):
        s.sweep_specks()
        s.settle_pillars()
        s.check()
        rows = ',\n      '.join(json.dumps(''.join(r)) for r in s.g)
        meta = {'type': s.type, 'biomes': s.biomes, 'piece': True, 'edges': s.edges, **s.meta}
        if s.fg: meta['fg'] = s.fg
        if s.pillars: meta['pillars'] = s.pillars
        m = ', '.join(f'{k}: {json.dumps(v)}' for k, v in meta.items())
        return f"  {{ id: {json.dumps(s.id)}, {m},\n    rows: [\n      {rows},\n    ] }}"

pieces = []

EXTRA = {}
def extra(name):
    def deco(f): EXTRA[name] = f; return f
    return deco

def build(fn, v):
    p = fn(*v) if isinstance(v, tuple) else fn(v)
    base = fn.__name__
    if base in EXTRA: EXTRA[base](p, v)
    # then the whole open-air surface, wherever it is still flat
    if p.type not in ('start', 'exit') and any(b in p.biomes for b in ('yard', 'bridge', 'rampart')): p.rough(salt=9, amp=1)
    return p

def emit(fn, variants, mirror=True):
    for v in variants:
        pieces.append(build(fn, v))
        if mirror: pieces.append(build(fn, v).mirror())

YARD = ['yard']

# ===================== THE OUTER YARD =====================
# Overgrown ground between the outer wall and the keep: earth, grass, ruins.

def yard_wake(v):
    # You wake on a rise under the outer wall, by an unlit shrine and the remains
    # of the Keeper before you. A low ruined wall teaches the hop.
    p = P(f'yard_wake{v}', 48, 30, 'start', YARD, L='wall')
    p.seg(0, 13, 19).slope(14, 20, 17, 23).seg(18, 47, 23)
    p.apply()
    p.rect(0, 6, 2, 18)                                     # the outer wall at your back
    if v == 0:
        p.rect(27, 20, 30, 22)                              # a low ruined wall to hop
        p.on(35, 'T').on(24, 'r')
    else:
        p.rect(24, 21, 26, 22).rect(33, 20, 36, 22)         # two broken courses
        p.on(42, 'T').on(29, 'r')
    p.on(4, 'P').on(8, 'S').on(11, '?')
    return p

def yard_bowl(v):
    # A sunken bowl under a crag. A stump to fling them into, a trench of stakes,
    # and a relic on a ledge under the crag's lip: visible from the fight,
    # reached only by swinging from the ring that hangs from the lip.
    W = 66
    p = P(f'yard_bowl{v}', W, 30, 'combat', YARD)
    p.seg(0, 9, 20).slope(10, 21, 13, 24).seg(14, 45, 24).seg(46, W - 1, 19)
    p.apply()
    stump = 27 if v == 0 else 22
    p.rect(stump, 20, stump + 1, 23)                         # stump, 4 tall
    tr = 35 if v == 0 else 31
    p.air(tr, 24, tr + 3, 24)
    for x in range(tr, tr + 4): p.at(x, 24, '^')             # trench of stakes
    # the crag: a rock tower with a tunnel through its foot and a lip over the bowl
    p.crag(49, 62, 4, 19)
    p.arch(49, 62, 14, 19)                                   # a tunnel worn through its foot
    p.rect(44, 5, 54, 6).rect(42, 5, 43, 5).rect(47, 7, 52, 7)  # the lip, thinning out over the bowl
    p.plat(47, 51, 11)                                       # ledge on the crag face
    p.at(49, 10, '$')
    p.at(44, 10, 'o')                                        # ring under the lip
    p.on(18, 'e').on(33 if v == 0 else 38, 'e').on(40 if v == 0 else 26, 'E')
    p.at(30, 15, 'a')
    p.on(62, 'r')
    return p

def yard_terraces(v):
    # Climb three terraces toward the keep. A crack in the first terrace hides a
    # cave (slam it open); a stake pit guards the top.
    W = 60
    p = P(f'yard_terraces{v}', W, 32, 'traverse', YARD)
    p.seg(0, 11, 24).seg(12, 23, 19).seg(24, 33, 15).seg(34, 38, 19).seg(39, W - 1, 14)
    p.apply()
    # cave under the first terrace
    p.cave(2, 26, 10, 28)
    for x, y in ((6, 24), (7, 24), (6, 25), (7, 25)): p.at(x, y, 'x')
    p.at(9, 28, '$').at(3, 28, '?')
    # a fallen column on the second terrace (something to fling into)
    p.rect(17, 17, 19, 18)
    # landmark on the third
    p.on(29, 'T')
    # stake pit between the third terrace and the far ground
    for x in range(35, 38): p.at(x, 18, '^')
    p.at(44, 8, 'a')
    p.on(50, 'e')
    if v == 1:
        p.on(14, 'r').on(56, '?')
    else:
        p.on(55, 'r')
    return p

def yard_moat(v):
    # A broken causeway over the old moat. Gaps drop into the culvert below, with
    # stakes under them: fling enemies through. Fall in and the culvert leads
    # out at the far end. The culvert keeps a lost relic in its dark.
    W = 68
    p = P(f'yard_moat{v}', W, 32, 'combat', YARD)
    p.seg(0, W - 1, 20)
    p.apply()
    p.back(12, 25, 52, 27)                                   # culvert, floor 28
    gaps = [(18, 22), (30, 34), (42, 46)] if v == 0 else [(16, 20), (27, 32), (40, 44)]
    for a, b in gaps: p.cave(a, 21, b, 24).air(a, 20, b, 20)
    for a, b in gaps[:2]:
        for x in range(a, b + 1): p.at(x, 27, '^')
    for x in range(gaps[2][0], gaps[2][1] + 1): p.at(x, 27, '~')
    # the culvert's outflow: a step and an open shaft up to the far bank
    p.back(53, 25, 58, 27)
    p.air(56, 20, 58, 24)
    p.rect(55, 25, 56, 27)
    p.at(13, 27, '$')
    p.on(9, 'r')
    p.on(26 if v == 0 else 24, 'e').on(38 if v == 0 else 36, 'e').on(51, 'e')
    p.at(36, 12, 'a')
    p.on(62, 'T')
    return p

def yard_tower(v):
    # A ruined watchtower: walk through its foot, or climb inside it to the roof
    # for the relic and the view over the keep. Drop off the far side.
    W = 52
    p = P(f'yard_tower{v}', W, 34, 'traverse', YARD)
    p.seg(0, W - 1, 24)
    p.apply()
    x0, x1 = 18, 31
    p.rect(x0, 4, x1, 25, 'M')
    p.back(x0 + 2, 6, x1 - 2, 23)                            # the inside
    p.back(x0, 21, x0 + 1, 23).back(x1 - 1, 21, x1, 23)      # doorways at the foot
    # floors inside, staggered so you climb
    p.plat(x0 + 2, x0 + 7, 19).plat(x1 - 7, x1 - 2, 15).plat(x0 + 2, x0 + 7, 11)
    p.back(x1 - 6, 4, x1 - 2, 6)                             # the hatch onto the roof
    p.at(x0 + 3, 3, '$').at(x1, 3, '?')
    p.at(x0 + 4, 10, 'L')
    p.at(40, 12, 'a')
    p.on(8, 'r').on(42, 'e')
    if v == 1: p.on(46, 'T')
    return p

def yard_camp(v):
    # A sheltered hollow under an overhanging crag: a shrine, candles, a dead
    # Keeper. Rest before the gate. A relic sits on the crag top in plain view.
    W = 46
    p = P(f'yard_camp{v}', W, 30, 'rest', YARD)
    p.seg(0, W - 1, 20)
    p.apply()
    p.crag(28, 40, 6, 20)                                    # the crag
    p.arch(28, 40, 15, 20)                                   # a tunnel worn through its foot
    p.rect(16, 7, 31, 8).rect(13, 7, 15, 7).rect(20, 9, 30, 9)  # its overhang, thinning out
    p.at(22, 19, 'S').at(18, 19, 'n').at(26, 19, '?')          # in the hollow, under the overhang
    p.at(20, 10, 'h').at(26, 10, 'h')
    p.at(34, 5, '$')
    p.on(8, 'r').on(42, 'r')
    return p


def yard_chapel(v):
    # The roofless chapel of the outer ward. Fight in the nave between broken
    # pillars; climb a pillar to the fallen roof beam for the relic left there;
    # the altar dais at the far end carries the lore.
    W = 72
    p = P(f'yard_chapel{v}', W, 34, 'combat', YARD)
    p.seg(0, W - 1, 24).apply()
    # walls with arched doorways, the west end standing higher
    p.rect(14, 6, 16, 23, 'M').rect(55, 9, 57, 23, 'M')
    p.arch(14, 16, 18, 24, '.').arch(55, 57, 18, 24, '.')
    p.rect(13, 4, 17, 5, 'M')
    # the back wall of the nave, behind you, with tall windows
    p.back(17, 10, 54, 23)
    for x in (22, 34, 46): p.arch(x, x + 3, 12, 18, '.')
    # broken pillars and the fallen beam
    p.pillar(26, 19, 23, solid=True).pillar(41, 17, 23, solid=True)
    p.plat(17, 24, 13, '=')
    p.at(19, 12, '$')
    # the altar dais
    p.rect(47, 22, 53, 23, 'M')
    p.at(50, 21, 'T').at(48, 21, 'n').at(52, 21, '?')
    p.on(31, 'e').on(36, 'E' if v == 0 else 'e').on(45, 'e')
    p.at(34, 9, 'a')
    # headstones outside
    for x in (62, 66) if v == 0 else (61, 67): p.rect(x, 22, x, 23, 'M')
    p.on(6, 'r')
    return p

def yard_aqueduct(v):
    # A broken aqueduct crosses the ward. Walk the low road under its arches
    # through the fight, or climb the rubble onto the channel and run the high
    # road: past the gap where a span fell, to a relic at its far end.
    W = 82
    p = P(f'yard_aqueduct{v}', W, 38, 'traverse', YARD)
    p.seg(0, 5, 26).slope(6, 27, 9, 30).seg(10, 71, 30).slope(72, 29, 75, 26).seg(76, W - 1, 26)
    p.apply()
    # the piers stand behind you, each capital wholly under the channel, and the
    # channel's two whole ends resting on the first and last capitals; only the
    # fallen span leaves broken ends hanging
    for x0 in (16, 30, 45, 59):
        p.pillar(x0, 16, 29)
    p.rect(15, 14, 62, 15, 'M')                                   # the channel
    gap = (36, 41) if v == 0 else (50, 55)
    p.air(gap[0], 14, gap[1], 15)
    # rubble heaped against the first pier: the way up
    p.rect(6, 26, 17, 29).rect(9, 22, 15, 25).rect(12, 18, 13, 21)
    p.at(61, 13, '$')
    p.at(44, 6, 'a')
    p.at(34, 29, 'e').on(50, 'e')                                 # one on the low road, one on the high
    for x in range(20, 27): p.at(x, 29, '~')
    p.on(78, 'r')
    return p

def yard_graves(v):
    # The old graveyard on its mound: headstones to fling them against, and the
    # mausoleum on the crest. Its cracked floor drops into the crypt below.
    W = 66
    p = P(f'yard_graves{v}', W, 36, 'combat', YARD)
    p.seg(0, 9, 26).slope(10, 25, 15, 21).seg(16, 47, 21).slope(48, 22, 51, 25).seg(52, W - 1, 25)
    p.apply()
    for x in (5, 19, 25, 57) if v == 0 else (6, 21, 28, 59):
        p.rect(x, p.top(x) - 2, x, p.top(x) - 1, 'M')
    # the mausoleum
    p.rect(31, 11, 45, 20, 'M').rect(30, 10, 46, 11, 'M')
    p.back(33, 15, 43, 20)
    p.arch(31, 32, 16, 21, ',').arch(44, 45, 16, 21, ',')
    for x in (37, 38):
        for y in (21, 22): p.at(x, y, 'x')
    p.cave(32, 23, 44, 26)                                        # the crypt
    p.at(34, 26, '$').at(42, 26, '?')
    p.at(35, 15, 'L')
    p.on(12, 'e').on(27, 'E').on(55, 'e')
    p.at(38, 6, 'a')
    return p

def yard_cliff(v):
    # A cliff up to the inner ward. Ledges up its face to a shelf, a cave in the
    # rock behind the shelf, and a last climb to the top where the statue looks
    # back over the way you came.
    W = 60
    p = P(f'yard_cliff{v}', W, 42, 'traverse', YARD)
    p.seg(0, 13, 34).seg(14, 25, 24).seg(26, W - 1, 13)
    p.apply()
    p.plat(9, 13, 30)
    p.plat(21, 25, 20).plat(16, 19, 17)
    p.rect(20, 12, 25, 12)                                        # the lip of the upper cliff
    p.at(22, 15, 'o')
    p.arch(26, 29, 20, 24).cave(30, 19, 40, 23)                   # the cave behind the shelf
    p.at(37, 23, '$').at(33, 23, '?')
    p.on(50, 'T').on(45, 'r')
    p.at(36, 6, 'a')
    p.on(48, 'e')
    return p

BRIDGE = ['bridge']
D = 20          # the bridge deck's walking surface (top row of the deck)

def deck(p, x0, x1, top=D):
    for x in range(x0, x1 + 1): p.fl[x] = p.H
    p.apply_cols = True
    return (x0, x1, top)

def bridge_base(id, W, type, spans, piers, H=44):
    # spans: deck stretches [(x0, x1)]; piers: [(x0, x1)] standing on the chasm floor
    p = P(id, W, H, type, BRIDGE, chasm=True)
    p.void(0, W - 1).apply()
    for a, b in spans: p.rect(a, D, b, D + 2)
    for a, b in piers:
        # each pier is one pillar (a wide one, a row of them) standing up out of the
        # chasm under the deck
        n = max(1, round((b - a + 1) / 9))
        for k in range(n):
            c = a + 1 + round((b - a - 2) * (k + 0.5) / n) if n > 1 else (a + b) // 2
            p.pillar(c - 1, D + 3, H - 1, solid=True)
    return p

# ===================== THE BROKEN BRIDGE =====================
# A stone bridge over a chasm, broken and patched with timber. Falling costs a
# heart; flinging an enemy off the deck ends it.

def bridge_span(v):
    # Open deck with holes punched through it: fight on the edge of the drop.
    W = 64
    holes = [(26, 30)] if v == 0 else [(24, 29), (50, 53)]
    p = bridge_base(f'bridge_span{v}', W, 'combat', [(0, W - 1)], [(12, 17), (38, 43)])
    for a, b in holes: p.air(a, D, b, D + 2)
    p.rect(7, D - 2, 8, D - 1).rect(56, D - 2, 57, D - 1)  # parapet stones to fling into
    p.on(20, 'e').on(34, 'e').on(46 if v == 0 else 44, 'e')
    p.at(30, 12, 'a')
    p.on(3, 'r')
    return p

def bridge_scaffold(v):
    # The span is gone. Two gate towers hold a gantry; timber planks hang from it
    # over the drop. The rings on the gantry are the fast way across. The brave
    # climb the tower and walk the gantry itself for the relic at its middle.
    W = 72
    p = bridge_base(f'bridge_scaffold{v}', W, 'traverse', [(0, 17), (54, W - 1)], [(10, 17), (54, 61)])
    for a in (10, 54):
        p.rect(a, 5, a + 7, D - 1, 'M')
        p.back(a + 1, 7, a + 6, D - 1)                          # hollow tower
        p.back(a, D - 3, a, D - 1).back(a + 7, D - 3, a + 7, D - 1)   # doorways
    # climb inside the first tower to its roof
    p.plat(11, 13, 15).plat(14, 16, 11).back(14, 5, 16, 6)      # stair inside, hatch onto the roof
    p.rect(18, 5, 53, 5, '=')                                   # the gantry
    planks = [(21, 25, 21), (29, 33, 19), (37, 41, 21), (45, 49, 19)] if v == 0 else [(21, 24, 20), (28, 32, 21), (36, 40, 19), (44, 48, 21)]
    for a, b, r in planks:
        p.plat(a, b, r, '=')
        p.at(a, 6, 'h').at(b, 6, 'h')
    for x in (27, 35, 43): p.at(x, 10, 'o')
    p.at(36, 4, '$')
    p.at(33, 13, 'a')
    p.on(4, 'r').on(66, 'T')
    return p

def bridge_house(v):
    # The toll house still stands on the deck: a shrine inside, the last light.
    W = 46
    p = bridge_base(f'bridge_house{v}', W, 'rest', [(0, W - 1)], [(6, 11), (32, 37)])
    p.rect(14, 8, 31, D, 'M')
    p.back(15, 11, 30, D - 1)
    p.back(14, D - 4, 14, D - 1).back(31, D - 4, 31, D - 1)
    p.rect(13, 7, 32, 8, 'M')                                   # eaves
    p.at(22, D - 1, 'S').at(18, D - 1, 'n').at(27, D - 1, '?')   # inside the house
    p.at(20, 11, 'L').at(25, 11, 'b')
    return p

def bridge_lower(v):
    # The deck has fallen in. Drop to the old maintenance walk slung between the
    # piers, cross under the ruin, and climb the far pier back up.
    W = 74
    p = bridge_base(f'bridge_lower{v}', W, 'traverse', [(0, 21), (52, W - 1)], [(19, 21), (52, 54)])
    p.plat(22, 51, 31, '=')                                     # the walk
    p.plat(47, 51, 27).plat(48, 51, 24)                         # ledges up the far pier face
    p.plat(22, 25, 24)                                          # and a foothold under the near deck
    p.on(30, 'e').on(42, 'e')
    p.at(36, 24, 'a')
    # a relic in a niche cut into the near pier, behind cracked stone
    p.back(19, 27, 20, 30)
    for y in (28, 29, 30): p.at(21, y, 'x')
    p.at(19, 30, '$')
    p.on(6, 'r').on(66, 'T')
    return p

def bridge_pylon(v):
    # The great pylon where the bridge kinks: a wide platform with a raised dais
    # and a rack of broken spears, open to the drop on the far side.
    W = 62
    p = bridge_base(f'bridge_pylon{v}', W, 'combat', [(0, W - 1)], [(18, 41)])
    p.rect(25, D - 3, 34, D - 1)                                # the dais
    for x in range(8, 13): p.at(x, D - 1, '^')
    p.air(47, D, 51, D + 2)                                     # a hole to the drop
    p.on(29, 'E').on(14, 'e').on(44, 'e')
    p.at(30, 9, 'a')
    p.on(3, 'r').on(57, 'r')
    return p

def bridge_fallen(v):
    # A whole span has dropped at one end and lies tilted into the chasm. Fight
    # down the slope and up the other side, with nothing at the edges but air.
    W = 72
    p = bridge_base(f'bridge_fallen{v}', W, 'combat', [(0, 15), (56, W - 1)], [(10, 15), (56, 61)])
    drop = 9 if v == 0 else 7
    for x in range(16, 32):
        t = D + round((x - 16) * drop / 15); p.rect(x, t, x, t + 2)
    for x in range(32, 40): p.rect(x, D + drop, x, D + drop + 2)
    for x in range(40, 56):
        t = D + drop - round((x - 40) * drop / 15); p.rect(x, t, x, t + 2)
    p.pillar(34, D + drop + 3, p.H - 1, solid=True)             # the pier it came to rest on
    p.on(22, 'e').on(36, 'E' if v == 0 else 'e').on(50, 'e')
    p.at(29, 16, 'a')
    p.on(4, 'r').on(66, 'r')
    return p

def bridge_guard(v):
    # The guard post straddles the deck: fight around it, pass through its gate,
    # and climb from the passage through the hatch to the guard room above,
    # where the last guard left something behind.
    W = 66
    p = bridge_base(f'bridge_guard{v}', W, 'combat', [(0, W - 1)], [(8, 13), (26, 39), (52, 57)])
    p.rect(26, 2, 39, D - 1, 'M')
    for x in range(26, 40, 2): p.at(x, 1, 'M')
    p.back(26, 12, 39, 19)                                      # the gate passage
    p.plat(30, 33, 15)
    p.back(32, 9, 35, 11)                                       # hatch up
    p.back(28, 4, 37, 8)                                        # the guard room
    p.at(29, 8, '$')
    p.at(32, 4, 'L')
    if v == 0: p.air(45, D, 48, D + 2)
    else: p.air(17, D, 20, D + 2)
    p.on(18 if v == 0 else 46, 'e').on(52 if v == 0 else 54, 'e').on(55 if v == 0 else 14, 'e')
    p.at(46, 10, 'a')
    return p

def bridge_highway(v):
    # A tower fell across the bridge. Climb its stump, cross the rope walk slung
    # to the next stump over the drop, and come down onto the deck beyond.
    W = 70
    p = bridge_base(f'bridge_highway{v}', W, 'traverse', [(0, 19), (52, W - 1)], [(20, 31), (44, 51)])
    p.rect(20, 15, 31, D - 1, 'M').rect(44, 15, 51, D - 1, 'M')
    p.rect(16, 18, 19, 19).rect(52, 18, 55, 19)                 # rubble steps up
    gap = (37, 39) if v == 0 else (35, 38)
    p.plat(32, 43, 15, '=')
    p.air(gap[0], 15, gap[1], 15)
    p.at(25, 14, '?').at(48, 14, 'r')
    p.at(38, 8, 'a')
    p.on(58, 'e')
    return p

def bridge_niche(v):
    # A bastion on the bridge's parapet holds a statue of a Keeper and a shrine.
    W = 46
    p = bridge_base(f'bridge_niche{v}', W, 'rest', [(0, W - 1)], [(8, 13), (30, 37)])
    p.rect(18, D - 2, 28, D - 1, 'M')                            # the bastion step
    p.back(17, 6, 29, D - 3)                                    # the niche behind
    p.arch(17, 29, 6, D - 2, ',')
    p.rect(16, 4, 30, 5, 'M')
    p.at(23, D - 3, 'T').at(20, D - 3, 'S').at(27, D - 3, 'n').on(10, '?')
    return p

RAMP = ['rampart']
# ===================== THE RAMPART =====================
# The top of the curtain wall: a long wall-walk broken by towers, breaches and
# stairs. Thick masonry under your feet all the way down.

def tower(p, x0, x1, top, floor, slit=True):
    p.rect(x0, top, x1, floor, 'M')
    p.back(x0, floor - 4, x1, floor - 1)                        # the passage through
    if slit: p.at((x0 + x1) // 2, floor - 3, 'w')
    for x in range(x0, x1 + 1, 2): p.at(x, top - 1, 'M')        # merlons
    return p

def ramp_walk(v):
    # The wall-walk between two towers. Pass through their gate passages; fight
    # on the open walk between them with the towers at your back.
    W = 70
    p = P(f'ramp_walk{v}', W, 32, 'combat', RAMP)
    p.seg(0, W - 1, 20).apply()
    tower(p, 18, 25, 7, 20)
    tower(p, 48, 55, 5, 20)
    p.at(21, 16, 'L').at(51, 16, 'L')
    p.on(33, 'e').on(41, 'e').on(58 if v == 0 else 12, 'e')
    p.at(37, 12, 'a')
    p.rect(36, 18, 37, 19)                                      # a fallen merlon
    p.on(4, 'r')
    return p

def ramp_breach(v):
    # The wall has been breached: drop into the rubble, past the broken spears,
    # and climb the fallen blocks out. Behind cracked stone in the breach's wall,
    # a forgotten stair chamber keeps a relic.
    W = 64
    p = P(f'ramp_breach{v}', W, 34, 'traverse', RAMP)
    p.seg(0, 17, 20).seg(18, 39, 27).seg(40, 43, 24).seg(44, 47, 21).seg(48, W - 1, 20)
    p.apply()
    for x in range(28, 33): p.at(x, 26, '^')
    p.rect(35, 25, 37, 26)                                      # fallen block
    p.back(9, 24, 16, 26)                                       # the hidden chamber
    for y in (24, 25, 26): p.at(17, y, 'x')
    p.at(11, 26, '$').at(14, 26, '?')
    p.on(52, 'e')
    p.at(32, 16, 'a')
    p.on(5, 'r').on(22, 'r')
    return p

def ramp_stairs(v):
    # Broad steps up to the higher wall, under the eye of the flyers.
    W = 56
    p = P(f'ramp_stairs{v}', W, 34, 'traverse', RAMP)
    p.seg(0, 11, 26).seg(12, 17, 24).seg(18, 23, 22).seg(24, 29, 20).seg(30, 35, 18).seg(36, W - 1, 16)
    p.apply()
    p.on(44, 'T').on(50, '?')
    p.at(20, 12, 'a').at(34, 8, 'a')
    p.on(4, 'r')
    return p

def ramp_bastion(v):
    # A bastion juts from the wall: a wide platform with the old gun step in the
    # middle and caltrops strewn by both walls.
    W = 64
    p = P(f'ramp_bastion{v}', W, 32, 'combat', RAMP)
    p.seg(0, W - 1, 20).apply()
    p.rect(26, 17, 37, 19)
    for x in list(range(9, 13)) + list(range(51, 55)): p.at(x, 19, '^')
    if v == 1: tower(p, 41, 48, 6, 20)
    p.on(31, 'E').on(18, 'e').on(45 if v == 0 else 53, 'e')
    p.at(31, 9, 'a')
    p.on(4, 'r')
    return p

def ramp_watch(v):
    # A watch room in a tower: shrine, candles, the names of the last watch.
    W = 42
    p = P(f'ramp_watch{v}', W, 32, 'rest', RAMP)
    p.seg(0, W - 1, 20).apply()
    p.rect(10, 4, 31, 19, 'M')
    p.back(11, 8, 30, 19)
    p.back(10, 16, 10, 19).back(31, 16, 31, 19)
    for x in range(10, 32, 2): p.at(x, 3, 'M')
    p.at(20, 19, 'S').at(15, 19, 'n').at(26, 19, '?')          # inside the watch room
    p.at(18, 8, 'L').at(24, 8, 'b')
    return p

def ramp_court(v):
    # The wall-walk ends at a drop into the inner court. Fight among the barrels
    # below the keep's wall, and take the stair up the far side.
    W = 74
    p = P(f'ramp_court{v}', W, 40, 'combat', RAMP)
    p.seg(0, 13, 18).seg(14, 57, 30).seg(58, 61, 27).seg(62, 65, 24).seg(66, W - 1, 21)
    p.apply()
    p.back(14, 12, 57, 29)                                      # the keep's wall behind the court
    for x in (22, 36, 50): p.arch(x, x + 2, 16, 21, '.')        # its windows
    p.rect(30, 28, 33, 29, 'M')                                 # the well head
    for x in ((24, 42) if v == 0 else (20, 45)): p.at(x, 29, 'c')
    p.on(27, 'e').on(38, 'E').on(52, 'e')
    p.at(36, 18, 'a')
    p.on(6, 'r')
    return p

def ramp_crane(v):
    # Two towers and the old hoist between them. The walk between has fallen
    # into the wall's gallery: drop in (the gallery keeps a relic), climb out
    # the far side, or swing the hoist rings straight across.
    W = 68
    p = P(f'ramp_crane{v}', W, 36, 'traverse', RAMP)
    p.seg(0, W - 1, 20).apply()
    tower(p, 10, 17, 6, 20)
    tower(p, 48, 55, 6, 20)
    p.rect(18, 6, 47, 6, '=')                                   # the hoist beam
    p.air(24, 20, 39, 20).back(22, 21, 41, 27)                  # the breach and the gallery
    p.rect(38, 25, 41, 27)                                      # rubble to climb out
    for x in (28, 34): p.at(x, 12, 'o')
    p.at(25, 27, '$').at(31, 27, '?')
    p.at(30, 7, 'h')
    p.at(32, 11, 'a')
    p.on(58, 'e')
    return p

def ramp_chapel(v):
    # The wall chapel: a shrine under a Keeper's statue, the names of the dead.
    W = 44
    p = P(f'ramp_chapel{v}', W, 34, 'rest', RAMP)
    p.seg(0, W - 1, 20).apply()
    p.rect(9, 3, 34, 20, 'M')
    p.back(10, 8, 33, 19)
    p.arch(9, 10, 15, 20, ',').arch(33, 34, 15, 20, ',')
    p.rect(19, 18, 24, 19, 'M')                                  # the altar step
    p.at(21, 17, 'T').at(14, 19, 'S').at(30, 19, 'n').at(17, 19, '?')
    p.at(21, 8, 'L').at(13, 8, 'b').at(30, 8, 'b')
    for x in range(9, 35, 2): p.at(x, 2, 'M')
    return p

# ===================== THE WELL (indoors) =====================
# The flooded cisterns under the keep: vaulted halls, channels, sluices, pipes.
# Carved out of rock; pieces join where their passage floors meet.
WELL = ['well']

def well_hall(v):
    # A long vaulted cistern hall. Its floor channel is sunk two deep, with old
    # iron grating spikes in it: fling them in. The ring hangs from the vault.
    W = 66
    p = P(f'well_hall{v}', W, 28, 'combat', WELL, L='pass', R='pass').rock()
    p.air(0, 8, W - 1, 21)
    for x0 in range(4, W - 6, 12): p.arch(x0, x0 + 9, 6, 9, '.')     # the vault's bays
    for x0 in range(2, W - 4, 12): p.pillar(x0, 9, 21)               # pillars behind
    ch = (24, 35) if v == 0 else (34, 45)
    p.air(ch[0], 22, ch[1], 23)
    for x in range(ch[0] + 2, ch[1] - 1): p.at(x, 23, '^')
    p.at(ch[0], 23, '~').at(ch[1], 23, '~')
    p.at((ch[0] + ch[1]) // 2, 13, 'o')
    p.at(14, 9, 'p').at(52, 9, 'p')
    p.on(15, 'e').on(44 if v == 0 else 22, 'e').on(56, 'E' if v == 1 else 'e')
    p.at(40, 13, 'a')
    return p

def well_pipes(v):
    # The pipe gallery: a low walk under a timber catwalk. Fight on both levels;
    # the ledges at each end join them. A relic waits on the catwalk's far end.
    W = 60
    p = P(f'well_pipes{v}', W, 30, 'combat', WELL, L='pass', R='pass').rock()
    p.air(0, 8, W - 1, 22)
    p.plat(8, 51, 14, '=')                                          # the catwalk
    p.air(26, 14, 30, 14)                                           # a broken plank
    p.plat(3, 6, 18).plat(53, 56, 18)                               # ledges up to it
    for x in (12, 24, 36, 48): p.at(x, 8, 'p')
    p.at(50, 13, '$')
    p.on(20, 'e').at(38, 13, 'e').on(44, 'e')
    p.at(30, 18, 'a')
    return p

def well_sluice(v):
    # A sluice dam across the channel. Climb the stepped dam, cross its crest,
    # and step down the low side. In the low side's first block, a drain
    # alcove is walled up with cracked stone: slam it open.
    W = 58
    p = P(f'well_sluice{v}', W, 34, 'traverse', WELL, L='pass', R='pass').rock()
    p.air(0, 6, W - 1, 27)
    p.rect(0, 22, 15, 27)                                           # the high side's floor
    p.rect(13, 19, 15, 21)                                          # a step up to the crest
    p.rect(16, 16, 33, 27)                                          # the dam
    p.rect(34, 20, 41, 27)                                          # the low side's first block
    p.rect(42, 24, 44, 27)                                          # and a step down
    p.back(35, 21, 40, 23)                                          # the drain alcove
    for y in (21, 22, 23): p.at(41, y, 'x')
    p.at(36, 23, '$').at(39, 23, '?')
    p.at(26, 11, 'a')
    p.on(46, 'e')
    for x in range(46, W, 5): p.at(x, 27, '~')
    return p

def well_drop(v):
    # The cisterns step down into the dark: a stair of broken basins, each one
    # spilling into the next. You come out a storey lower.
    W = 56
    p = P(f'well_drop{v}', W, 40, 'traverse', WELL, L='pass', R='pass').rock()
    p.air(0, 6, 13, 15).air(14, 6, 27, 20).air(28, 10, 41, 25).air(42, 16, W - 1, 31)
    p.at(20, 19, '~').at(34, 24, '~')
    p.plat(30, 34, 18)
    p.at(32, 17, '$')
    p.at(26, 12, 'a')
    p.on(46, 'e')
    p.at(8, 6, 'p').at(22, 6, 'p')
    return p

def well_rest(v):
    # A dry alcove above the waterline: a shrine, candles, someone's last notes.
    W = 40
    p = P(f'well_rest{v}', W, 26, 'rest', WELL, L='pass', R='pass').rock()
    p.air(0, 8, W - 1, 19)
    p.air(12, 4, 27, 7)                                              # the alcove's vault
    p.rect(14, 18, 25, 19)                                           # the dry step
    p.at(19, 17, 'S').at(16, 17, 'n').at(23, 17, '?')
    p.at(19, 4, 'L')
    return p

def well_cistern(v):
    # The great round cistern: a dark pool with spiked grates in its bed, and
    # stepping stones around the rim. Everything you fling ends up in the pool.
    W = 64
    p = P(f'well_cistern{v}', W, 34, 'combat', WELL, L='pass', R='pass').rock()
    p.air(0, 6, W - 1, 21)
    p.arch(6, W - 7, 2, 6, '.')                                      # the dome
    p.air(14, 22, 49, 26)                                            # the pool
    for x in range(16, 48): p.at(x, 26, '^' if x % 4 else '~')
    for x0 in (20, 31, 42) if v == 0 else (18, 29, 40): p.rect(x0, 22, x0 + 3, 26)   # stepping stones
    p.at(32, 9, 'o')
    p.on(12, 'e').on(33, 'E').on(52, 'e')
    p.at(26, 12, 'a')
    return p

# ===================== THE KEEPER'S HALL (indoors) =====================
HALL = ['hall']

def hall_gallery(v):
    # The long gallery: statues of the Keepers on plinths you can fling them
    # into, banners between the windows, a raised dais at the far end.
    W = 68
    p = P(f'hall_gallery{v}', W, 28, 'combat', HALL, L='pass', R='pass').rock()
    p.air(0, 6, W - 1, 21)
    for x0 in range(6, W - 4, 14): p.pillar(x0, 7, 21)               # pillars behind
    for x in ((18, 32, 46) if v == 0 else (14, 28, 42)):
        p.rect(x, 20, x + 2, 21, 'M'); p.at(x + 1, 19, 'T')
    if v == 0: p.rect(54, 19, W - 1, 21, 'M')
    else: p.rect(0, 19, 12, 21, 'M')
    for x in (12, 26, 40, 54): p.at(x, 7, 'b')
    for x in (19, 47): p.at(x, 6, 'L')
    p.on(24, 'e').on(38, 'e').on(56 if v == 0 else 12, 'E')
    p.at(33, 11, 'a')
    return p

def hall_library(v):
    # The library: climb the stacks to cross over the fallen shelves; a reading
    # room at the top holds a relic and the Keepers' records.
    W = 60
    p = P(f'hall_library{v}', W, 34, 'traverse', HALL, L='pass', R='pass').rock()
    p.air(0, 4, W - 1, 27)
    p.rect(20, 18, 39, 27, 'M')                                      # the fallen stacks
    for x0, y in ((8, 24), (12, 20), (16, 16)): p.plat(x0, x0 + 4, y, '=')
    for x0, y in ((43, 16), (47, 20), (51, 24)): p.plat(x0, x0 + 4, y, '=')
    p.plat(22, 37, 10, '=')                                          # the reading room floor
    p.at(24, 9, '$').at(35, 9, '?')
    p.at(30, 4, 'L')
    p.at(30, 14, 'a')
    p.on(50, 'e')
    return p

def hall_crypt(v):
    # A broken floor drops into the crypt under the hall. Fight among the
    # sarcophagi, then climb the toppled lid back up.
    W = 62
    p = P(f'hall_crypt{v}', W, 36, 'combat', HALL, L='pass', R='pass').rock()
    p.air(0, 6, 17, 17).air(44, 6, W - 1, 17)                        # the hall above, either side
    p.air(14, 18, 47, 29)                                            # the crypt
    p.air(18, 6, 43, 17)                                             # the broken floor between
    for x0 in (22, 33): p.rect(x0, 27, x0 + 4, 29, 'M')             # sarcophagi
    p.rect(42, 25, 47, 29, 'M').rect(44, 21, 47, 24, 'M')            # the toppled lid: a way up
    p.rect(14, 25, 17, 29, 'M').rect(14, 21, 15, 24, 'M')
    p.on(29, 'e').on(38, 'E').on(20, 'e')
    p.at(30, 12, 'a')
    p.at(24, 26, 'n').at(35, 26, 'n')
    return p

def hall_stair(v):
    # The grand stair: up from the lower hall to the upper gallery.
    W = 50
    p = P(f'hall_stair{v}', W, 36, 'traverse', HALL, L='pass', R='pass').rock()
    p.air(0, 6, W - 1, 29)
    p.rect(0, 26, 9, 29, 'M')
    for i, x0 in enumerate(range(10, 40, 5)):
        p.rect(x0, 26 - i * 3, x0 + 4, 29, 'M')
    p.rect(40, 8, W - 1, 29, 'M').air(40, 6, W - 1, 7)
    p.air(0, 2, W - 1, 5)
    p.at(30, 4, 'L').at(18, 4, 'b')
    p.at(25, 12, 'a')
    return p

def hall_chapel(v):
    # The Keepers' chapel: a shrine under the window, their names on the wall.
    W = 42
    p = P(f'hall_chapel{v}', W, 28, 'rest', HALL, L='pass', R='pass').rock()
    p.air(0, 8, W - 1, 21)
    p.air(10, 3, 31, 7)
    p.rect(17, 20, 24, 21, 'M')
    p.at(20, 19, 'T').at(14, 21, 'S').at(27, 21, 'n').at(11, 21, '?')
    p.at(20, 3, 'L').at(13, 8, 'b').at(28, 8, 'b')
    return p

def hall_throne(v):
    # The throne room. The doors close behind you. Rings in the vault, a pit of
    # spikes before the dais, the throne at the far end.
    W = 66
    p = P(f'hall_throne{v}', W, 30, 'boss', HALL, L='pass', R='wall', seal=[[1, 19, 1, 4]]).rock()
    p.air(0, 19, 3, 22)
    p.air(2, 4, W - 3, 22)
    p.arch(6, W - 7, 2, 5, '.')
    p.air(20, 23, 27, 23)
    for x in range(20, 28): p.at(x, 23, '^')
    p.rect(48, 20, W - 3, 22, 'M').rect(45, 21, 47, 22, 'M').rect(42, 22, 44, 22, 'M')   # the dais
    p.plat(4, 11, 14).plat(55, 62, 12)
    p.at(16, 10, 'o').at(32, 8, 'o').at(42, 10, 'o')
    p.on(10, 'e').on(36, 'e').at(52, 19, 'E').at(30, 7, 'a').at(46, 8, 'a')
    p.at(58, 19, 'T').at(12, 5, 'b').at(30, 5, 'L').at(50, 5, 'b').at(40, 5, 'L')
    return p

# ===================== THE SHAFT (vertical) =====================
# The climb out of the cisterns: a shaft through the rock, braced with timber.
# Pieces stack: each one's bottom opening sits under the last one's top.
SHAFT = ['shaft']

def shaft_base(id, W, H, type, bottom, top, bw=10, tw=10, bulge=3):
    # the shaft through the rock: walls ragged, bulging out and pinching in as
    # it climbs, open wide at the bottom and the top so pieces run into each other
    p = P(id, W, H, type, SHAFT, L='wall', R='wall', vertical=True).rock()
    r = p._rng(5)
    import math
    ph = r() * 6.28
    for y in range(1, H - 1):
        b = int(bulge * (0.5 + 0.5 * math.sin(y / 7 + ph)))
        a = 3 + int(r() * 2) + (bulge - b) // 2; bb = W - 4 - int(r() * 2) - (bulge - b) // 2
        p.air(a, y, bb, y)
    p.cave(bottom, H - 1, bottom + bw - 1, H - 1)                # wide openings: the shaft runs on
    p.cave(top, 0, top + tw - 1, 0)
    return p

def zigzag(p, y0, y1, left, right, c='=', step=5):
    # ledges up the shaft, braced against one wall then the other
    for i, y in enumerate(range(y0, y1 - 1, -step)):
        a, b = left if i % 2 == 0 else right
        p.plat(a, b, y, c)
    return p

def ascent(p, top, y_from, left, right, c='=', last=None):
    # the way up to the opening at `top`: a landing under it at row 4, and
    # ledges every five rows below it, alternating walls, clear of the landing
    p.plat(top - 2, top + 5, 4, last or c)
    y, i = 9, 0
    while y <= y_from:
        a, b = left if i % 2 == 0 else right
        p.plat(a, b, y, c)
        y += 5; i += 1
    return p

def shaft_scaffold(v):
    # Timber scaffolding zigzags up the shaft. A ring on the crossbeam is the
    # fast way up the middle; a cracked seam in the wall hides a relic.
    W, H = 34, 44
    p = shaft_base(f'shaft_scaffold{v}', W, H, 'traverse', 11, 12)
    ascent(p, 15, 39, (4, 12), (19, 27))
    p.at(17, 10, 'o')                                            # a ring under the landing
    p.air(30, 24, 32, 26).back(30, 24, 32, 26)
    for y in (24, 25, 26): p.at(29, y, 'x')
    p.at(31, 26, '$')
    p.at(16, 29, 'a').at(16, 11, 'a')
    return p

def shaft_bell(v):
    # The bell chamber: the shaft widens round the great bell that rang for every
    # Keeper who climbed. Fight on the galleries round its walls.
    W, H = 46, 40
    p = shaft_base(f'shaft_bell{v}', W, H, 'combat', 17, 18)
    p.air(3, 8, W - 4, 30)                                       # the chamber
    p.plat(3, 14, 31).plat(W - 15, W - 4, 31)                    # its floor, broken in the middle
    p.plat(3, 12, 25).plat(W - 13, W - 4, 25)                    # the lower galleries
    p.plat(3, 8, 19).plat(W - 9, W - 4, 19)                      # the upper galleries, set back
    p.plat(15, 30, 13, 'M')                                      # the bell frame
    p.at(22, 14, 'h').at(23, 14, 'h')
    p.at(22, 17, 'o')
    p.plat(18, 27, 6)                                            # under the way on
    p.plat(17, 20, 35).plat(25, 28, 35)                          # steps up from below
    p.at(6, 18, 'e').at(W - 7, 18, 'e').at(10, 30, 'e')
    p.at(30, 22, 'a')
    p.at(5, 24, '?') if v == 0 else p.at(W - 6, 24, '?')
    return p

def shaft_collapse(v):
    # A fall of beams has jammed across the shaft at every angle: climb the
    # wreck. Loose rubble on the beams.
    W, H = 36, 46
    p = shaft_base(f'shaft_collapse{v}', W, H, 'traverse', 13, 12)
    beams = [(5, 14, 41), (18, 29, 37), (8, 16, 32), (20, 30, 28), (6, 15, 23), (17, 27, 19), (7, 16, 14), (19, 28, 10)]
    for a, b, y in beams:
        p.plat(a, b, y, '=')
    p.plat(13, 20, 4)
    p.at(24, 24, 'o')
    p.at(11, 22, 'r').at(24, 27, 'r')
    p.at(12, 35, 'a').at(24, 15, 'a')
    return p

def shaft_gallery(v):
    # A mining gallery breaks off the shaft halfway up: the fight spills into
    # it, and its far end keeps an old tool cache.
    W, H = 50, 42
    p = shaft_base(f'shaft_gallery{v}', W, H, 'combat', 4, 5, tw=8)
    p.air(3, 3, 16, 40)
    for x in range(17, W): p.at(x, 0, '#')
    p.air(14, 18, W - 3, 24)                                     # the gallery
    p.rect(14, 25, W - 3, 25)
    zigzag(p, 36, 27, (3, 8), (10, 15))
    p.plat(8, 15, 4).plat(3, 6, 9).plat(11, 15, 14).plat(3, 8, 19)
    p.at(W - 6, 24, '$').at(W - 9, 24, 'c')
    p.at(26, 24, 'e').at(38, 24, 'E')
    p.at(30, 20, 'a')
    return p

def shaft_ledge(v):
    # A dry ledge cut into the shaft wall: a shrine and a lamp, a breath.
    W, H = 34, 30
    p = shaft_base(f'shaft_ledge{v}', W, H, 'rest', 11, 12)
    ascent(p, 15, 25, (4, 11), (18, 25))
    p.air(W - 7, 14, W - 2, 18)                                  # the ledge cut into the wall
    p.rect(W - 7, 19, W - 2, 19)
    p.at(W - 4, 18, 'S').at(W - 6, 18, 'n').at(W - 3, 18, '?')
    p.at(W - 5, 14, 'L')
    return p

def shaft_chimney(v):
    # The shaft pinches to a chimney: climb it wall to wall on narrow footholds,
    # past a ring set in the rock where it widens again.
    W, H = 30, 46
    p = shaft_base(f'shaft_chimney{v}', W, H, 'traverse', 10, 10, bulge=6)
    for i, y in enumerate(range(40, 8, -5)):
        if i % 2 == 0: p.plat(4, 9, y)
        else: p.plat(17, 23, y)
    p.plat(11, 19, 4)
    p.at(15, 12, 'o')
    p.at(20, 30, 'a')
    return p

def shaft_lift(v):
    # The old lift: its cage platform hangs jammed on its chains mid-shaft, the
    # winch beam above. Climb to it, ride nothing, climb on.
    W, H = 40, 44
    p = shaft_base(f'shaft_lift{v}', W, H, 'traverse', 15, 15)
    p.plat(6, 14, 7, '=').plat(25, 33, 7, '=')                   # the winch beam, broken through
    p.plat(14, 25, 24, '=')                                      # the jammed cage floor
    for x in (14, 25): p.at(x, 8, 'h')
    for a, b, y in [(4, 10, 39), (13, 19, 34), (4, 10, 29), (28, 35, 19), (17, 23, 14), (16, 23, 11)]: p.plat(a, b, y)
    p.plat(6, 13, 4)
    p.at(20, 16, 'o').at(18, 23, '$')
    p.at(30, 26, 'a').at(10, 20, 'a')
    return p

def shaft_cavern(v):
    # A natural cavern opens off the shaft: you climb out onto its floor of
    # fallen rock, fight under the stalactites, and climb on up its far wall.
    W, H = 54, 36
    p = shaft_base(f'shaft_cavern{v}', W, H, 'combat', 6, 36, bulge=2)
    p.air(3, 8, W - 4, H - 2)
    for x0 in range(8, W - 6, 7): p.rect(x0, 8, x0 + 1, 9 + (x0 % 3))   # stalactites
    p.mound(26, 11, 2).mound(41, 7, 1)
    for i, y in enumerate(range(H - 6, 4, -5)):
        if i % 2 == 0: p.plat(W - 12, W - 6, y)
        else: p.plat(W - 22, W - 15, y)
    p.low(22, 'e').low(33, 'e').low(29, 'E')
    p.at(30, 18, 'a')
    p.low(5, '?')
    return p

# ===================== THE JOINS (no portals) =====================
# Each join is one authored piece that ends one biome and begins the next. The
# same piece sits in both levels; you cross from one to the other at Z, deep
# inside it, where everything in view is identical in both, so the hand-over
# is invisible. A portcullis or grate closes behind you once you are through.

def join(id, a, b, W, H, L, R, swap, back_gate, build):
    out = []
    for role, biome in (('exit', a), ('start', b)):
        p = P(f'{id}@{role}', W, H, role, [biome], L=L, R=R, join=f'{a}>{b}', swap=swap,
              backGate=back_gate if role == 'start' else None)
        build(p, role)
        out.append(p)
    return out

def gatehouse(p, role):
    # Yard -> Bridge: through the gatehouse of the outer wall onto the bridge.
    p.seg(0, p.W - 1, 24).apply()
    p.rect(10, 2, 73, 23, 'M').rect(10, 24, 73, 25, 'M')
    p.back(10, 18, 73, 23)
    for x in range(10, 74, 3): p.at(x, 1, 'M')
    p.rect(10, 0, 13, 1, 'M').rect(70, 0, 73, 1, 'M')                     # corner turrets
    p.rect(20, 22, 27, 23, 'M').rect(22, 21, 25, 21, 'M')        # a fallen block of the vault
    p.rect(56, 22, 61, 23, 'M')                                  # and the old guard step
    p.ceiling(12, 71, salt=3, clear=5, c='M')
    for x in (18, 30, 54, 66): p.at(x, 18, 'L')
    for x in (24, 48, 60): p.at(x, 18, 'b')
    p.at(42, 20, 'Z')
    if role == 'exit': p.at(46, 23, 'X')
    else: p.at(78, 23, 'P').at(81, 23, 'S')

def wellhouse(p, role):
    # Bridge -> Well: the bridge ends at the well-house on the cliff. Its well
    # drops straight into the cistern.
    W = p.W
    p.seg(0, W - 1, 20).apply()
    p.rect(12, 6, 44, 19, 'M').rect(12, 20, 44, 21, 'M')
    p.back(12, 14, 44, 19)
    p.rect(11, 5, 45, 6, 'M')
    p.back(24, 20, 29, 50)                                       # the well shaft
    p.plat(24, 25, 40).plat(28, 29, 46)
    p.back(14, 51, W - 2, 56)                                    # the cistern chamber
    p.back(W - 1, 53, W - 1, 56)                                 # its way on
    p.rect(W - 1, 0, W - 1, 52)
    p.at(20, 14, 'L').at(36, 14, 'L')
    p.at(16, 19, 'n').at(40, 19, 'n')
    p.at(27, 34, 'Z')
    if role == 'exit': p.at(30, 56, 'X')
    else: p.at(34, 56, 'P').at(40, 56, 'S').at(50, 51, 'L')

def cistern_climb(p, role):
    # Well -> Shaft: the cistern's overflow climbs up into the shaft. Solid rock
    # all round: the climb is the only way, and both biomes see the same stone.
    W, o = p.W, 22                                               # o: the climb's left wall
    p.seg(0, W - 1, p.H).apply()
    p.rect(0, 0, W - 1, p.H - 1)
    p.back(1, 44, o + 22, 49)                                    # chamber, floor 50
    p.back(0, 46, 0, 49)                                         # door in from the well
    p.back(o, 1, o + 14, 43)                                     # the climb
    for i, y in enumerate(range(45, 3, -5)):
        if y == 5: p.plat(o + 2, o + 11, y)                      # right under the way up
        elif i % 2 == 0: p.plat(o, o + 4, y)
        else: p.plat(o + 10, o + 14, y)
    p.back(o + 5, 0, o + 8, 0)                                   # door up into the shaft
    p.at(5, 44, 'L').at(o + 18, 44, 'L').at(8, 49, 'n')
    p.at(o + 7, 24, 'Z')
    if role == 'exit': p.at(o + 12, 19, 'X')
    else: p.at(o + 2, 14, 'P').at(o + 12, 9, 'S')

def tower_stair(p, role):
    # Shaft -> Rampart: up the stair of a wall tower and out onto the wall-walk.
    W, o = p.W, 16                                               # o: the stairwell's left wall
    p.seg(0, W - 1, 14).apply()
    p.rect(0, 2, o + 27, p.H - 1, 'M')
    for x in range(0, o + 28, 2): p.at(x, 1, 'M')
    p.back(o + 4, 6, o + 22, p.H - 2)                            # the stairwell
    p.back(o + 10, p.H - 1, o + 13, p.H - 1)                     # door down to the shaft
    for i, y in enumerate(range(p.H - 6, 9, -5)):
        if i % 2 == 0: p.plat(o + 4, o + 9, y)
        else: p.plat(o + 17, o + 22, y)
    p.back(o + 23, 9, o + 27, 13)                                # out onto the walk
    p.at(o + 13, 7, 'L').at(o + 8, 20, 'w').at(o + 18, 34, 'w')
    p.at(o + 13, 30, 'Z')
    if role == 'exit': p.at(o + 6, 9, 'X')
    else: p.at(o + 32, 13, 'P').at(o + 36, 13, 'S')

def hall_gate(p, role):
    # Rampart -> Hall: the wall-walk ends at the keep's great door. A long gate
    # passage leads into the hall.
    W = p.W
    p.seg(0, W - 1, 20).apply()
    p.rect(12, 0, W - 1, 21, 'M')
    p.back(12, 14, W - 1, 19)
    p.rect(W - 1, 14, W - 1, 15, 'M')                                 # door height on the far side
    p.rect(24, 18, 31, 19, 'M').rect(26, 17, 29, 17, 'M')        # a toppled statue base
    p.rect(62, 18, 69, 19, 'M')                                  # the steps up to the inner door
    p.ceiling(14, W - 4, salt=4, clear=5, c='M')
    for x in (22, 36, 60, 74): p.at(x, 14, 'L')
    for x in (29, 53, 67): p.at(x, 14, 'b')
    p.at(48, 18, 'Z')
    if role == 'exit': p.at(52, 19, 'X')
    else: p.at(78, 19, 'P').at(70, 19, 'S')

JOINS = []
JOINS += join('gatehouse', 'yard', 'bridge', 84, 30, 'open', 'open', 'x', [36, 18, 1, 6], gatehouse)
JOINS += join('wellhouse', 'bridge', 'well', 62, 58, 'open', 'pass', 'y', [24, 20, 6, 1], wellhouse)
JOINS += join('cistern', 'well', 'shaft', 58, 51, 'pass', 'wall', 'y-', [0, 46, 1, 4], cistern_climb)
JOINS += join('towerstair', 'shaft', 'rampart', 58, 56, 'wall', 'open', 'y-', [26, 55, 4, 1], tower_stair)
JOINS += join('hallgate', 'rampart', 'hall', 88, 26, 'open', 'pass', 'x', [42, 14, 1, 6], hall_gate)

# ===================== ARCHITECTURE PASS (Dec 16) =====================
# Each piece's terrain and architecture, refined: uneven ground, rubble, broken
# stairs, ruined arches whose lintels carry chain rings, hoists between towers,
# raised battlements, shaped ceilings and foreground silhouettes. Applied after
# the piece's own layout (and before mirroring), so both faces get it.

def ruin_arch(p, x0, x1, top, legs_to, ring=None):
    # a ruined arch over the path: its legs stand behind (background masonry,
    # not solid), its lintel is real stone, and a ring hangs from it
    p.rect(x0, top, x1, top + 1, 'M')
    p.pillar(x0, top + 2, legs_to).pillar(x1 - 2, top + 2, legs_to)
    if ring: p.at(ring[0], ring[1], 'o')
    return p

@extra('yard_wake')
def _(p, v):
    p.rough(20, 44)
    ruin_arch(p, 30, 41, 11, 22, ring=(36, 15))
    p.mound(45, 5, 1)

@extra('yard_bowl')
def _(p, v):
    p.rough(14, 44)
    p.fgshape(0, 22, 4, 29, 'rock')

@extra('yard_terraces')
def _(p, v):
    p.rough(26, 33).rough(40, 55)
    ruin_arch(p, 31, 42, 6, 13, ring=(36, 9))

@extra('yard_moat')
def _(p, v):
    p.rough(0, 15).rough(55, 67)
    a, b = (18, 46) if v == 0 else (16, 44)
    ruin_arch(p, a - 3, b + 3, 9, 19, ring=None)
    for x in ((20, 32, 44) if v == 0 else (18, 29, 42)): p.at(x, 13, 'o')
    p.fgshape(60, 22, 62, 31, 'pillar')

@extra('yard_tower')
def _(p, v):
    p.rough(0, 16).rough(33, 51)
    p.mound(10, 7, 2).mound(44, 5, 1)

@extra('yard_camp')
def _(p, v):
    p.rough(0, 12).rough(41, 45)

@extra('yard_chapel')
def _(p, v):
    p.rough(0, 12).rough(58, 71)
    p.plat(48, 54, 13, '=')
    p.at(22, 17, 'o').at(50, 17, 'o')
    p.fgshape(10, 3, 12, 23, 'pillar')

@extra('yard_aqueduct')
def _(p, v):
    p.rough(26, 70, salt=3)
    p.fgshape(0, 31, 6, 37, 'rock')

@extra('yard_graves')
def _(p, v):
    p.rough(0, 9).rough(52, 65)
    p.mound(8, 5, 1)

@extra('yard_cliff')
def _(p, v):
    p.rough(0, 8).rough(30, 59, salt=2)
    p.fgshape(0, 36, 5, 41, 'rock')

@extra('bridge_span')
def _(p, v):
    p.rough(2, 22).rough(32, 61, salt=1)
    a, b = (24, 32) if v == 0 else (22, 31)
    ruin_arch(p, a - 2, b + 2, 8, 19, ring=((a + b) // 2, 12))
    p.mound(10, 5, 1)

@extra('bridge_pylon')
def _(p, v):
    p.rough(2, 22).rough(38, 45)
    ruin_arch(p, 21, 38, 5, 16, ring=(26, 9))

@extra('bridge_fallen')
def _(p, v):
    ruin_arch(p, 22, 50, 10, 19, ring=(36, 15))

@extra('bridge_guard')
def _(p, v):
    p.rough(2, 24).rough(41, 63)

@extra('bridge_highway')
def _(p, v):
    p.rough(2, 15).rough(57, 67)

@extra('bridge_niche')
def _(p, v):
    p.rough(2, 15).rough(31, 43)

@extra('bridge_scaffold')
def _(p, v):
    p.rough(2, 9).rough(63, 69)

@extra('bridge_lower')
def _(p, v):
    p.rough(2, 12).rough(60, 71)

def hoist(p, x_from, x_to, row, ring_dy=5):
    # a hoist beam jutting from a tower top, a ring hanging under its end
    a, b = min(x_from, x_to), max(x_from, x_to)
    p.plat(a, b, row, '=')
    p.at(x_to, row + ring_dy, 'o')

@extra('ramp_walk')
def _(p, v):
    p.rough(28, 45).rough(57, 66)
    hoist(p, 26, 30, 7)
    hoist(p, 47, 43, 5, 6)
    # a raised battlement between the towers: an upper route
    p.stairs(30, 20, 3, 1, 2).stairs(45, 20, 3, 1, 2, dir=-1)
    p.rect(33, 14, 42, 15, 'M')

@extra('ramp_bastion')
def _(p, v):
    p.rough(14, 24).rough(39, 49)

@extra('ramp_breach')
def _(p, v):
    p.rough(18, 39, salt=1)
    p.mound(30, 9, 1)

@extra('ramp_stairs')
def _(p, v):
    p.rough(36, 52)
    ruin_arch(p, 26, 37, 3, 17, ring=(31, 7))

@extra('ramp_court')
def _(p, v):
    p.rough(15, 56)
    hoist(p, 14, 19, 14)

@extra('ramp_crane')
def _(p, v):
    p.rough(56, 66)

@extra('ramp_watch')
def _(p, v):
    p.rough(0, 8).rough(33, 41)

@extra('ramp_chapel')
def _(p, v):
    p.rough(0, 7).rough(36, 43)

for name in ('well_sluice', 'well_drop', 'well_rest', 'hall_chapel'):
    def mk(name):
        def f(p, v):
            p.ceiling(0, p.W - 1, salt=1).ceiling(0, p.W - 1, salt=11, clear=6)
            p.rough(salt=2)
        return f
    EXTRA[name] = mk(name)

# ---- chain anchors and upper routes indoors ----
def _indoor(p):
    p.ceiling(0, p.W - 1, salt=1).ceiling(0, p.W - 1, salt=11, clear=6)
    p.rough(salt=2)

@extra('well_hall')
def _(p, v):
    _indoor(p)
    for x in (12, 54): p.at(x, 12, 'o')

@extra('well_cistern')
def _(p, v):
    _indoor(p)
    p.at(20, 11, 'o').at(44, 11, 'o')

@extra('well_pipes')
def _(p, v):
    _indoor(p)
    p.at(18, 10, 'o').at(42, 10, 'o')

@extra('hall_gallery')
def _(p, v):
    # balconies over the gallery: an upper route, the rings to swing between them
    p.plat(8, 16, 13, 'M').plat(W_ := p.W - 17, p.W - 9, 13, 'M')
    p.plat(3, 6, 17, 'M').plat(p.W - 7, p.W - 4, 17, 'M')
    _indoor(p)
    p.at(26, 11, 'o').at(p.W - 27, 11, 'o')

@extra('hall_stair')
def _(p, v):
    _indoor(p)
    p.at(20, 10, 'o')

@extra('hall_crypt')
def _(p, v):
    _indoor(p)
    p.at(24, 11, 'o').at(37, 11, 'o')

@extra('hall_library')
def _(p, v):
    _indoor(p)
    p.at(14, 9, 'o').at(46, 9, 'o')

@extra('bridge_house')
def _(p, v):
    p.rough(2, 12).rough(33, 43)

emit(yard_wake, [0, 1], mirror=False)
emit(yard_bowl, [0, 1])
emit(yard_terraces, [0, 1])
emit(yard_moat, [0, 1])
emit(yard_tower, [0, 1])
emit(yard_camp, [0])
emit(yard_chapel, [0, 1])
emit(yard_aqueduct, [0, 1])
emit(yard_graves, [0, 1])
emit(yard_cliff, [0])
emit(bridge_span, [0, 1])
emit(bridge_scaffold, [0, 1])
emit(bridge_house, [0], mirror=False)
emit(bridge_lower, [0, 1])
emit(bridge_pylon, [0])
emit(bridge_fallen, [0, 1])
emit(bridge_guard, [0, 1])
emit(bridge_highway, [0, 1])
emit(bridge_niche, [0], mirror=False)
emit(ramp_walk, [0, 1])
emit(ramp_breach, [0])
emit(ramp_stairs, [0])
emit(ramp_bastion, [0, 1])
emit(ramp_watch, [0], mirror=False)
emit(ramp_court, [0, 1], mirror=False)
emit(ramp_crane, [0, 1])
emit(ramp_chapel, [0], mirror=False)
emit(well_hall, [0, 1])
emit(well_pipes, [0])
emit(well_sluice, [0])
emit(well_drop, [0])
emit(well_rest, [0], mirror=False)
emit(well_cistern, [0, 1])
emit(hall_gallery, [0, 1])
emit(hall_library, [0])
emit(hall_crypt, [0])
emit(hall_stair, [0])
emit(hall_chapel, [0], mirror=False)
emit(hall_throne, [0], mirror=False)
emit(shaft_scaffold, [0])
emit(shaft_bell, [0, 1])
emit(shaft_collapse, [0])
emit(shaft_gallery, [0])
emit(shaft_ledge, [0])
emit(shaft_chimney, [0])
emit(shaft_cavern, [0, 1])
pieces += JOINS

out = sys.argv[1] if len(sys.argv) > 1 else 'src/gen/pieces.js'
with open(out, 'w') as f:
    f.write('// GENERATED by tools/pieces.py: hand-authored set pieces and biome joins.\n')
    f.write('export const PIECES = [\n' + ',\n'.join(p.js() for p in pieces) + ',\n];\n')
print(len(pieces), 'pieces')
