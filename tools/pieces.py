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
    def at(s, x, y, c): s.g[y][x] = c; return s
    def top(s, x):
        for y in range(s.H):
            if s.g[y][x] in '#M-=x': return y
        raise SystemExit(f'{s.id}: no ground at {x}')
    def on(s, x, c):
        s.g[s.top(x) - 1][x] = c
        return s
    def mirror(s):
        s.g = [list(reversed(r)) for r in s.g]
        s.edges = {'L': s.edges['R'], 'R': s.edges['L']}
        s.id += '~m'
        return s

    def check(s):
        for side, x in (('L', 0), ('R', s.W - 1)):
            if s.edges[side] != 'open': continue
            col = [s.g[y][x] for y in range(s.H)]
            f = next((y for y, c in enumerate(col) if c in '#M-=x'), None)
            if f is None: raise SystemExit(f'{s.id}: open edge {side} has no floor')
            if any(c not in '.' for c in col[:f]): raise SystemExit(f'{s.id}: open edge {side} is not open sky above its floor')
            if f < 8: raise SystemExit(f'{s.id}: open edge {side} floor too high ({f})')
        return s

    def js(s):
        s.check()
        rows = ',\n      '.join(json.dumps(''.join(r)) for r in s.g)
        meta = {'type': s.type, 'biomes': s.biomes, 'piece': True, 'edges': s.edges, **s.meta}
        m = ', '.join(f'{k}: {json.dumps(v)}' for k, v in meta.items())
        return f"  {{ id: {json.dumps(s.id)}, {m},\n    rows: [\n      {rows},\n    ] }}"

pieces = []

def emit(fn, variants, mirror=True):
    for v in variants:
        p = fn(*v) if isinstance(v, tuple) else fn(v)
        pieces.append(p)
        if mirror:
            q = fn(*v) if isinstance(v, tuple) else fn(v)
            pieces.append(q.mirror())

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
    p.rect(52, 5, 59, 18)
    p.back(52, 16, 59, 18)                                   # the tunnel
    p.rect(43, 5, 51, 6)                                     # the lip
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
    p.rect(30, 7, 37, 19)                                    # the crag
    p.back(30, 17, 37, 19)                                   # a tunnel through its foot
    p.rect(14, 7, 29, 9)                                     # its overhang
    p.on(22, 'S').on(18, 'n').on(26, '?')
    p.at(20, 10, 'h').at(26, 10, 'h')
    p.at(33, 6, '$')
    p.on(8, 'r').on(42, 'r')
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
        p.rect(a, D, b, H - 1)
        if a - 1 >= 0: p.rect(a - 1, D + 3, a - 1, D + 3)      # arch springing
        if b + 1 < W: p.rect(b + 1, D + 3, b + 1, D + 3)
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
    p.on(22, 'S').on(18, 'n').on(27, '?')
    p.at(20, 11, 'L').at(25, 11, 'b')
    return p

def bridge_lower(v):
    # The deck has fallen in. Drop to the old maintenance walk slung between the
    # piers, cross under the ruin, and climb the far pier back up.
    W = 74
    p = bridge_base(f'bridge_lower{v}', W, 'traverse', [(0, 21), (52, W - 1)], [(14, 21), (52, 59)])
    p.plat(22, 51, 31, '=')                                     # the walk
    p.plat(47, 51, 27).plat(48, 51, 24)                         # ledges up the far pier face
    p.plat(22, 25, 24)                                          # and a foothold under the near deck
    p.on(30, 'e').on(42, 'e')
    p.at(36, 24, 'a')
    # a relic in a niche cut into the near pier, behind cracked stone
    p.back(17, 27, 20, 30)
    for y in (28, 29, 30): p.at(21, y, 'x')
    p.at(18, 30, '$')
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
    p.on(31, 'E').on(18, 'e').on(45, 'e')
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
    p.on(20, 'S').on(15, 'n').on(26, '?')
    p.at(18, 8, 'L').at(24, 8, 'b')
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
    p.back(W - 1, 53, W - 1, 56)                                 # its door on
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
    for x in (22, 36, 60, 74): p.at(x, 14, 'L')
    for x in (29, 53, 67): p.at(x, 14, 'b')
    p.at(48, 18, 'Z')
    if role == 'exit': p.at(52, 19, 'X')
    else: p.at(78, 19, 'P').at(70, 19, 'S')

JOINS = []
JOINS += join('gatehouse', 'yard', 'bridge', 84, 30, 'open', 'open', 'x', [36, 18, 1, 6], gatehouse)
JOINS += join('wellhouse', 'bridge', 'well', 62, 58, 'open', 'door', 'y', [24, 20, 6, 1], wellhouse)
JOINS += join('cistern', 'well', 'shaft', 58, 51, 'door', 'wall', 'y-', [0, 46, 1, 4], cistern_climb)
JOINS += join('towerstair', 'shaft', 'rampart', 58, 56, 'wall', 'open', 'y-', [26, 55, 4, 1], tower_stair)
JOINS += join('hallgate', 'rampart', 'hall', 88, 26, 'open', 'door', 'x', [42, 14, 1, 6], hall_gate)

emit(yard_wake, [0, 1], mirror=False)
emit(yard_bowl, [0, 1])
emit(yard_terraces, [0, 1])
emit(yard_moat, [0, 1])
emit(yard_tower, [0, 1])
emit(yard_camp, [0])
emit(bridge_span, [0, 1])
emit(bridge_scaffold, [0, 1])
emit(bridge_house, [0], mirror=False)
emit(bridge_lower, [0, 1])
emit(bridge_pylon, [0])
emit(ramp_walk, [0, 1])
emit(ramp_breach, [0])
emit(ramp_stairs, [0])
emit(ramp_bastion, [0, 1])
emit(ramp_watch, [0], mirror=False)
pieces += JOINS

out = sys.argv[1] if len(sys.argv) > 1 else 'src/gen/pieces.js'
with open(out, 'w') as f:
    f.write('// GENERATED by tools/pieces.py: hand-authored set pieces and biome joins.\n')
    f.write('export const PIECES = [\n' + ',\n'.join(p.js() for p in pieces) + ',\n];\n')
print(len(pieces), 'pieces')
