# Builds src/gen/rooms.js: hand-designed room templates, laid out with a few
# drawing helpers so every row is exact. Edit here, re-run, commit both.
import json, sys
class R:
    def __init__(s, id, W, H, top=':', **meta):
        s.id, s.W, s.H, s.meta = id, W, H, meta
        s.g = [['.' for _ in range(W)] for _ in range(H)]
        for x in range(W): s.g[0][x] = top; s.g[H-1][x] = '#'
        for y in range(H): s.g[y][0] = '#'; s.g[y][W-1] = '#'
    def fill(s, x0, y0, x1, y1, c='#'):
        for y in range(y0, y1+1):
            for x in range(x0, x1+1): s.g[y][x] = c
        return s
    def put(s, x, y, c): s.g[y][x] = c; return s
    def ground(s, y, c='#'): return s.fill(1, y, s.W-2, s.H-1, c)
    def door(s, side, at):
        if side == 'L': s.fill(0, at, 0, at+3, '.')
        if side == 'R': s.fill(s.W-1, at, s.W-1, at+3, '.')
        if side == 'U': s.fill(at, 0, at+3, 0, '.')
        if side == 'D': s.fill(at, s.H-1, at+3, s.H-1, '.')
        return s
    def js(s):
        rows = ',\n      '.join(json.dumps(''.join(r)) for r in s.g)
        meta = ', '.join(f'{k}: {json.dumps(v)}' for k, v in s.meta.items())
        return f"  {{ id: {json.dumps(s.id)}, {meta},\n    rows: [\n      {rows},\n    ] }}"

rooms = []
def add(r): rooms.append(r); return r

# ---------------- shared: start / exit / shrine ----------------
r = add(R('start_out', 40, 18, ':', type='start', biomes=['yard', 'bridge', 'rampart']))
r.ground(16).door('R', 12)
r.fill(28, 15, 33, 15).fill(30, 14, 32, 14).fill(20, 11, 27, 11, '-')
r.put(2, 15, 'P').put(6, 15, 'S').put(12, 15, 'T').put(17, 15, 'r').put(24, 10, '?')

r = add(R('start_in', 36, 18, '#', type='start', biomes=['well', 'hall']))
r.ground(16).door('R', 12)
r.fill(1, 1, 34, 2).fill(12, 3, 13, 7).fill(24, 3, 25, 7)            # vaulted ceiling with two hanging piers
r.fill(26, 15, 30, 15)
r.put(3, 15, 'P').put(7, 15, 'S').put(16, 15, 'n').put(10, 3, 'L').put(20, 3, 'b').put(30, 5, 'w')

r = add(R('start_out_ledge', 44, 18, ':', type='start', biomes=['yard', 'bridge', 'rampart']))
r.ground(16).door('R', 12)
r.fill(1, 13, 10, 15)                                                 # you wake on a raised ledge and drop in
r.fill(18, 10, 25, 10, '-')
r.put(3, 12, 'P').put(7, 12, 'S').put(30, 15, 'T').put(36, 15, 'r').put(21, 9, '?')

r = add(R('start_out_ruin', 38, 18, ':', type='start', biomes=['yard', 'bridge', 'rampart']))
r.ground(16).door('R', 12)
r.fill(18, 13, 23, 15)                                                # a fallen block to climb over
r.fill(8, 10, 13, 10, '-')
r.put(2, 15, 'P').put(6, 15, 'S').put(20, 12, 'T').put(30, 15, 'r').put(10, 9, '?')

r = add(R('start_in_dais', 34, 18, '#', type='start', biomes=['well', 'hall']))
r.ground(16).door('R', 12)
r.fill(1, 1, 32, 3).fill(17, 4, 18, 9)                                # low vault, one hanging pier
r.fill(1, 14, 8, 15)                                                  # a dais by the wall
r.put(3, 13, 'P').put(6, 13, 'S').put(14, 15, 'n').put(24, 4, 'L').put(11, 4, 'b')

r = add(R('shaft_start', 36, 26, '#', type='start', biomes=['shaft'], flow='U'))
r.ground(23).door('U', 16)
r.fill(1, 1, 15, 1).fill(20, 1, 34, 1)
r.fill(22, 19, 30, 19, '=').fill(8, 14, 16, 14, '=').fill(20, 9, 28, 9, '=').fill(12, 5, 22, 5, '=')
r.put(3, 22, 'P').put(8, 22, 'S').put(26, 18, 'r').put(18, 13, 'o').put(30, 3, 'L').put(4, 6, 'p')

r = add(R('exit_out', 26, 18, ':', type='exit', biomes=['yard', 'bridge', 'rampart']))
r.ground(16).door('L', 12)
r.fill(14, 15, 24, 15).fill(17, 14, 24, 14)
r.put(21, 13, 'X').put(10, 15, 'T').put(15, 14, 'r')

r = add(R('exit_in', 26, 18, '#', type='exit', biomes=['well']))
r.ground(16).door('L', 12)
r.fill(1, 1, 24, 2).fill(16, 15, 24, 15)
r.put(20, 14, 'X').put(8, 15, 'n').put(12, 3, 'L').put(22, 3, 'b')

r = add(R('shaft_exit', 34, 24, '#', type='exit', biomes=['shaft'], flow='U'))
r.door('D', 15)
r.fill(1, 22, 14, 22).fill(19, 22, 32, 22)                          # floor around the hole
r.fill(20, 17, 32, 17, '=').fill(2, 12, 13, 12, '=').fill(18, 7, 32, 7)
r.put(28, 6, 'X').put(6, 11, 'r').put(16, 9, 'o').put(25, 2, 'L').put(10, 21, 'n')

r = add(R('shrine_rest', 30, 18, '#', type='shrine', biomes=['yard', 'bridge', 'well', 'rampart', 'hall']))
r.ground(16).door('L', 12).door('R', 12)
r.fill(1, 1, 28, 2).fill(11, 15, 18, 15)
r.put(15, 14, 'S').put(12, 14, 'n').put(18, 14, 'n').put(8, 3, 'L').put(22, 3, 'L').put(15, 3, 'b').put(4, 15, '?')

# ---------------- yard: rubble, mounds, broken walls ----------------
r = add(R('yard_mounds', 48, 20, ':', type='combat', biomes=['yard']))
r.ground(16).door('L', 12).door('R', 12)
r.fill(8, 15, 13, 15).fill(10, 14, 12, 14)
r.fill(31, 15, 39, 15).fill(33, 14, 37, 14).fill(34, 13, 36, 13)
r.fill(17, 10, 25, 10, '-')
r.fill(24, 2, 32, 3)                                                  # a fallen aqueduct span, ring under it
r.put(28, 7, 'o').put(7, 15, 'e').put(22, 15, 'E').put(21, 9, 'e').put(42, 6, 'a')
r.put(16, 15, 'r').put(43, 15, 'T').put(27, 15, 'r')

r = add(R('yard_wall', 46, 20, ':', type='combat', biomes=['yard']))
r.ground(16).door('L', 12).door('R', 12)
r.fill(16, 13, 19, 15).fill(20, 8, 23, 15).fill(24, 12, 27, 15)       # a broken curtain wall with rubble slopes
r.fill(29, 1, 35, 2)
r.put(32, 6, 'o').put(7, 15, 'e').put(21, 7, 'e').put(36, 15, 'e').put(38, 8, 'a')
r.put(13, 15, 'r').put(42, 15, '?').put(3, 15, 'r')

r = add(R('yard_ruin_up', 48, 22, ':', type='combat', biomes=['yard', 'rampart'], extra=['U']))
r.ground(18).door('L', 14).door('R', 14).door('U', 22)
r.fill(1, 1, 18, 1).fill(29, 1, 46, 1)                                 # broken roof around an opening
r.fill(19, 5, 23, 5, '-')                                              # a perch under the opening
r.fill(6, 17, 12, 17).fill(34, 17, 41, 17).fill(36, 16, 39, 16)
r.fill(14, 11, 20, 11, '-').fill(28, 11, 33, 11, '-')
r.put(28, 7, 'o').put(9, 16, 'e').put(25, 17, 'E').put(17, 10, 'e').put(38, 15, 'e').put(8, 6, 'a')
r.put(44, 17, 'r').put(10, 3, 'h').put(38, 3, 'h')

r = add(R('yard_steps', 40, 24, ':', type='traverse', biomes=['yard', 'rampart']))
r.ground(20).door('L', 16).door('R', 4)
for k in range(1, 13):
    r.fill(10 + 2 * (k - 1), 20 - k, 38, 20 - k)
r.fill(2, 13, 7, 13, '-')
r.put(26, 10, 'e').put(4, 19, 'c').put(5, 12, '?').put(20, 14, 'r')

r = add(R('yard_drop', 40, 24, ':', type='traverse', biomes=['yard', 'bridge', 'rampart']))
r.ground(20).door('L', 4).door('R', 16)
r.fill(1, 8, 9, 19).fill(10, 12, 12, 19)
r.fill(15, 13, 21, 13, '-').fill(26, 9, 31, 9, '-')
r.fill(30, 19, 34, 19)
r.put(18, 12, 'c').put(28, 8, '$').put(32, 18, 'r').put(24, 19, 'e').put(36, 19, 'T')

# ---------------- bridge: chasms, arches, spans ----------------
r = add(R('bridge_chasm', 52, 24, ':', type='combat', biomes=['bridge']))
r.ground(16).door('L', 12).door('R', 12)
r.fill(18, 16, 33, 21, '.')
r.fill(18, 21, 33, 21, '^')
r.fill(25, 14, 27, 21)                                                 # a broken pier: the stepping stone
r.fill(21, 2, 30, 4)
r.put(23, 9, 'o').put(30, 6, 'u').put(8, 15, 'e').put(42, 15, 'e').put(40, 7, 'a').put(14, 15, 'r').put(46, 15, 'r')

r = add(R('bridge_arches', 56, 26, ':', type='combat', biomes=['bridge']))
r.door('L', 8).door('R', 8)
r.fill(1, 12, 6, 24).fill(12, 12, 15, 24).fill(23, 11, 26, 24).fill(34, 13, 37, 24).fill(44, 12, 54, 24)
r.fill(7, 24, 11, 24, '^').fill(16, 24, 22, 24, '^').fill(27, 24, 33, 24, '^').fill(38, 24, 43, 24, '^')
r.fill(16, 3, 22, 3, '=').fill(37, 3, 43, 3, '=')
r.put(19, 6, 'o').put(40, 6, 'o').put(13, 11, 'e').put(25, 10, 'e').put(48, 11, 'e').put(31, 5, 'a').put(3, 11, 'r')

r = add(R('bridge_span', 54, 22, ':', type='combat', biomes=['bridge'], extra=['U']))
r.ground(18).door('L', 10).door('R', 10).door('U', 26)
r.fill(1, 14, 52, 15)                                                  # the bridge deck
r.fill(1, 16, 52, 17, '.')
r.fill(1, 16, 4, 17).fill(49, 16, 52, 17)
r.fill(20, 14, 25, 15, '.')                                            # collapsed: a hole in the deck
r.fill(5, 17, 48, 17, '^')
r.fill(22, 1, 25, 1).fill(30, 1, 33, 1).fill(23, 6, 27, 6, '-')
r.put(32, 6, 'o').put(10, 13, 'e').put(38, 13, 'e').put(44, 13, 'E').put(16, 5, 'a').put(34, 13, 'c').put(3, 13, 'r')

# ---------------- well: flooded cisterns, pipes, wet stairs ----------------
r = add(R('well_cistern', 48, 22, '#', type='combat', biomes=['well'], extra=['D']))
r.ground(17).door('L', 13).door('R', 13).door('D', 22)
r.fill(1, 1, 46, 2)
r.fill(16, 17, 31, 19, '.')
r.fill(16, 19, 21, 19, '~').fill(26, 19, 31, 19, '~').fill(22, 20, 25, 20, '.')
r.fill(6, 12, 12, 12, '-').fill(35, 12, 41, 12, '-')
r.put(24, 8, 'o').put(8, 16, 'e').put(38, 16, 'e').put(18, 19, 'E').put(3, 5, 'p').put(44, 6, 'p')
r.put(24, 3, 'L').put(10, 3, 'b').put(38, 3, 'b').put(9, 11, 'n')

r = add(R('well_descent', 42, 28, '#', type='traverse', biomes=['well']))
r.ground(24).door('L', 4).door('R', 20)
r.fill(1, 1, 40, 1)
r.fill(1, 8, 10, 23).fill(11, 12, 13, 23)
r.fill(17, 13, 24, 13, '-').fill(28, 17, 34, 17, '-').fill(16, 21, 22, 21, '-')
r.fill(26, 23, 33, 23, '~')
r.put(20, 12, 'c').put(31, 16, 'e').put(24, 23, 'e').put(38, 5, 'p').put(6, 7, 'n').put(18, 20, '?').put(30, 3, 'L')

r = add(R('well_pipes', 46, 22, '#', type='combat', biomes=['well']))
r.ground(17).door('L', 13).door('R', 9)
r.fill(1, 1, 44, 2)
r.fill(32, 13, 44, 16).fill(28, 15, 31, 16)
r.fill(8, 11, 14, 11, '=').fill(18, 7, 24, 7, '=')
r.fill(36, 3, 37, 8)
r.put(22, 11, 'o').put(9, 16, 'e').put(20, 16, 'e').put(36, 12, 'e').put(30, 5, 'a').put(3, 6, 'p').put(42, 5, 'p').put(26, 16, 'r')

# ---------------- shaft: scaffolding climbs (flow up) ----------------
# Rule for climbing rooms: platforms 4-5 cells apart, and a platform under
# the top opening no lower than row 5, so the jump up into the next room is
# at most 6 cells (the hero clears about 9).
r = add(R('shaft_climb', 36, 30, '#', type='combat', biomes=['shaft'], flow='U'))
r.door('D', 16).door('U', 16)
# a zigzag of scaffolds, 4 rows apart and offset 3 cells, so no jump has a plank over it
for y, x0, x1 in [(25, 22, 31), (21, 10, 19), (17, 22, 31), (13, 10, 19), (9, 22, 31), (5, 14, 21)]: r.fill(x0, y, x1, y, '=')
r.put(6, 10, 'o').put(28, 24, 'e').put(26, 16, 'e').put(5, 6, 'a').put(30, 3, 'a').put(4, 3, 'L').put(3, 20, 'p').put(14, 12, 'r')

r = add(R('shaft_ruin', 38, 30, '#', type='traverse', biomes=['shaft'], flow='U'))
r.door('D', 6).door('U', 26)
r.fill(12, 24, 22, 24, '=').fill(24, 20, 36, 20).fill(10, 16, 20, 16, '=').fill(22, 12, 32, 12, '=').fill(26, 5, 33, 5, '=').fill(14, 8, 22, 8, '=')
r.put(8, 10, 'o').put(30, 19, 'e').put(16, 15, 'c').put(4, 8, 'L').put(34, 25, 'p').put(18, 7, '?')

r = add(R('shaft_bell', 40, 32, '#', type='combat', biomes=['shaft'], flow='U'))
r.door('D', 18).door('U', 6)
for y, x0, x1 in [(27, 24, 33), (23, 12, 21), (19, 24, 33), (15, 12, 21), (11, 24, 33), (7, 12, 21), (5, 4, 11)]: r.fill(x0, y, x1, y, '=')
r.fill(18, 1, 21, 1)                                                   # the broken bell's yoke
r.put(19, 3, 'u').put(28, 7, 'o').put(30, 26, 'e').put(16, 22, 'e').put(34, 15, 'a').put(6, 12, 'a').put(28, 18, 'r').put(35, 3, 'L')

# ---------------- rampart: wall-walks, merlons, stairs ----------------
r = add(R('rampart_walk', 56, 20, ':', type='combat', biomes=['rampart']))
r.ground(14).door('L', 10).door('R', 10)
r.fill(24, 14, 31, 17, '.').fill(24, 17, 31, 17, '^')
r.fill(10, 12, 11, 13).fill(42, 12, 43, 13)                            # merlons: cover to vault over
r.fill(25, 2, 31, 2, '=')
r.put(28, 6, 'o').put(6, 13, 'e').put(17, 13, 'e').put(48, 13, 'E').put(20, 6, 'a').put(36, 5, 'a').put(52, 13, 'r')

r = add(R('rampart_tower', 44, 26, ':', type='combat', biomes=['rampart']))
r.ground(22).door('L', 18).door('R', 6)
r.fill(1, 1, 3, 3).fill(40, 1, 42, 3)
for k in range(1, 7): r.fill(8 + 2 * (k - 1), 22 - k, 20, 22 - k)
r.fill(21, 16, 30, 21).fill(31, 10, 42, 21)
r.fill(24, 11, 28, 11, '-')
r.put(25, 5, 'o').put(7, 21, 'e').put(26, 15, 'e').put(36, 9, 'e').put(14, 8, 'a').put(18, 15, 'r')

# ---------------- hall: pews, altar, pillars, throne ----------------
r = add(R('hall_nave', 56, 22, '#', type='combat', biomes=['hall'], extra=['U']))
r.ground(17).door('L', 13).door('R', 13).door('U', 10)
r.fill(1, 1, 9, 1).fill(14, 1, 54, 1)
r.fill(8, 16, 12, 16, '-').fill(15, 16, 19, 16, '-').fill(36, 16, 40, 16, '-').fill(43, 16, 47, 16, '-')
r.fill(25, 14, 30, 16)
r.fill(21, 3, 22, 9).fill(33, 3, 34, 9).fill(6, 6, 12, 6, '-')
r.put(16, 7, 'o').put(40, 7, 'o').put(7, 16, 'e').put(48, 16, 'e').put(28, 13, 'n').put(30, 11, 'a')
r.put(18, 3, 'b').put(44, 3, 'b').put(27, 3, 'L').put(23, 16, 'e')

r = add(R('hall_crypt', 50, 22, '#', type='combat', biomes=['hall']))
r.ground(17).door('L', 13).door('R', 13)
r.fill(1, 1, 48, 3)
r.fill(14, 14, 18, 16).fill(31, 14, 35, 16)                            # sarcophagi
r.fill(6, 9, 11, 9, '-').fill(38, 9, 43, 9, '-')
r.put(24, 8, 'o').put(8, 16, 'e').put(24, 16, 'E').put(42, 16, 'e').put(16, 13, '?').put(33, 13, 'n')
r.put(25, 4, 'L').put(9, 8, 'c').put(4, 4, 'w').put(45, 4, 'w')

r = add(R('hall_throne', 64, 28, '#', type='boss', biomes=['hall']))
r.ground(23).door('L', 19)
r.fill(1, 1, 62, 3)
r.fill(20, 23, 27, 24, '.').fill(20, 24, 27, 24, '^')
r.fill(48, 20, 62, 22).fill(45, 21, 47, 22).fill(42, 22, 44, 22)       # the throne dais
r.fill(2, 14, 9, 14, '-').fill(54, 12, 61, 12, '-')
r.put(16, 10, 'o').put(32, 8, 'o').put(42, 10, 'o').put(24, 6, 'u')
r.put(10, 22, 'e').put(36, 22, 'e').put(52, 19, 'E').put(30, 6, 'a').put(46, 7, 'a')
r.put(57, 19, 'T').put(12, 4, 'b').put(30, 4, 'L').put(50, 4, 'b').put(40, 4, 'L')

# ---------------- more rooms (Dec 15, second set) ----------------
r = add(R('yard_hollow', 50, 20, ':', type='combat', biomes=['yard']))
r.ground(16).door('L', 12).door('R', 12)
r.fill(10, 15, 16, 15).fill(12, 14, 14, 14)
r.fill(20, 16, 27, 17, '.')                                            # a sunken lane
r.fill(34, 12, 46, 15)                                                 # a raised ruin
r.fill(26, 2, 32, 3)
r.put(29, 7, 'o').put(8, 15, 'e').put(23, 17, 'e').put(40, 11, 'E').put(18, 6, 'a').put(31, 15, 'r').put(44, 11, '?').put(3, 15, 'T')

r = add(R('yard_court', 44, 22, ':', type='traverse', biomes=['yard']))
r.ground(18).door('L', 14).door('R', 14)
r.fill(19, 15, 24, 17)                                                 # the old well-head
r.fill(30, 10, 38, 10, '-')
r.put(34, 9, '$').put(21, 14, 'c').put(34, 17, 'e').put(8, 17, '?').put(40, 17, 'T').put(14, 17, 'r')

r = add(R('bridge_collapse', 54, 24, ':', type='combat', biomes=['bridge']))
r.door('L', 12).door('R', 8)
r.fill(1, 16, 14, 23).fill(15, 22, 40, 23).fill(15, 21, 40, 21, '^').fill(41, 12, 52, 23)
r.fill(18, 14, 22, 14, '-').fill(27, 12, 31, 12, '-')                  # what is left of the deck
r.fill(21, 2, 27, 2, '=')
r.put(24, 6, 'o').put(6, 15, 'e').put(46, 11, 'e').put(20, 13, 'e').put(34, 7, 'a').put(10, 15, 'r')

r = add(R('bridge_pylons', 50, 26, ':', type='traverse', biomes=['bridge']))
r.door('L', 8).door('R', 8)
r.fill(1, 12, 6, 25).fill(12, 13, 15, 25).fill(22, 12, 25, 25).fill(32, 14, 35, 25).fill(41, 12, 48, 25)
r.fill(7, 24, 11, 24, '^').fill(16, 24, 21, 24, '^').fill(26, 24, 31, 24, '^').fill(36, 24, 40, 24, '^')
r.fill(15, 2, 21, 2, '=').fill(25, 3, 31, 3, '=')
r.put(18, 6, 'o').put(28, 7, 'u').put(24, 11, 'e').put(42, 11, 'e').put(38, 6, 'a').put(3, 11, 'r')

r = add(R('well_sluice', 46, 24, '#', type='combat', biomes=['well']))
r.ground(17).door('L', 13).door('R', 13)
r.fill(1, 1, 44, 2)
r.fill(14, 17, 31, 19, '.').fill(14, 19, 19, 19, '~').fill(26, 19, 31, 19, '~')
r.fill(22, 3, 25, 11)                                                  # the sluice gate, hung from the vault
r.fill(4, 12, 10, 12, '-').fill(36, 12, 42, 12, '-')
r.put(16, 7, 'o').put(7, 11, 'e').put(39, 16, 'e').put(22, 19, 'E').put(32, 6, 'a').put(3, 6, 'p').put(42, 5, 'p').put(28, 3, 'L')

r = add(R('well_climb', 40, 30, '#', type='traverse', biomes=['well']))
r.ground(24).door('L', 20).door('R', 4)
r.fill(1, 1, 38, 1)
r.fill(10, 21, 16, 23).fill(19, 18, 24, 23).fill(25, 14, 29, 14, '-').fill(18, 10, 24, 10, '-').fill(30, 8, 38, 23)
r.fill(3, 23, 8, 23, '~')
r.put(13, 20, 'c').put(21, 17, 'e').put(6, 6, 'p').put(34, 5, 'L').put(22, 9, '?').put(33, 7, 'n')

r = add(R('shaft_chains', 36, 34, '#', type='combat', biomes=['shaft'], flow='U'))
r.door('D', 6).door('U', 26)
for y, x0, x1 in [(29, 12, 20), (25, 22, 30), (21, 10, 18), (17, 20, 28), (13, 8, 16), (9, 18, 26), (5, 24, 31)]: r.fill(x0, y, x1, y, '=')
r.put(32, 15, 'o').put(26, 24, 'e').put(14, 12, 'e').put(5, 8, 'a').put(31, 20, 'a').put(4, 1, 'h').put(14, 1, 'h').put(3, 26, 'p')

r = add(R('shaft_lift', 34, 30, '#', type='traverse', biomes=['shaft'], flow='U'))
r.door('D', 14).door('U', 4)
for y, x0, x1 in [(25, 18, 27), (21, 6, 15), (17, 18, 27), (13, 6, 15), (9, 17, 25), (5, 2, 9)]: r.fill(x0, y, x1, y, '=')
r.put(28, 10, 'o').put(20, 24, 'c').put(24, 16, 'e').put(10, 12, '?').put(30, 3, 'L').put(30, 20, 'p')

r = add(R('rampart_gate', 52, 22, ':', type='combat', biomes=['rampart']))
r.ground(16).door('L', 12).door('R', 12)
for k in range(1, 5): r.fill(6 + 2 * k, 16 - k, 15, 15)                # steps up to the gate walk
r.fill(16, 8, 35, 8).fill(20, 7, 21, 7).fill(28, 7, 29, 7)             # the broken walkway with two merlons
r.fill(22, 1, 27, 1)
r.put(25, 4, 'o').put(7, 15, 'e').put(24, 15, 'e').put(32, 7, 'e').put(42, 5, 'a').put(44, 15, 'E').put(40, 15, 'r')

r = add(R('rampart_breach', 48, 24, ':', type='traverse', biomes=['rampart']))
r.door('L', 8).door('R', 14)
r.fill(1, 12, 18, 23).fill(19, 14, 21, 23).fill(22, 16, 24, 23).fill(25, 18, 46, 23)
r.fill(4, 11, 5, 11).fill(10, 11, 11, 11)
r.fill(31, 3, 37, 3, '=')
r.put(34, 8, 'o').put(30, 17, 'e').put(40, 17, 'e').put(12, 5, 'a').put(23, 15, 'r').put(15, 11, '?')

r = add(R('hall_library', 52, 24, '#', type='combat', biomes=['hall']))
r.ground(19).door('L', 15).door('R', 15)
r.fill(1, 1, 50, 2)
r.fill(10, 15, 13, 18).fill(38, 15, 41, 18)                            # bookcases
r.fill(16, 10, 24, 10, '-').fill(28, 10, 36, 10, '-')                  # reading balconies
r.put(26, 6, 'o').put(6, 18, 'e').put(25, 18, 'e').put(20, 9, 'e').put(45, 6, 'a').put(30, 18, 'E')
r.put(11, 14, 'n').put(40, 14, 'n').put(25, 3, 'b').put(33, 3, 'L').put(18, 3, 'L')

r = add(R('hall_ossuary', 46, 24, '#', type='traverse', biomes=['hall']))
r.ground(19).door('L', 15).door('R', 11)
r.fill(1, 1, 44, 1)
r.fill(16, 17, 23, 18).fill(24, 15, 44, 18)
r.put(20, 8, 'o').put(28, 14, 'e').put(10, 18, 'e').put(14, 7, 'a').put(8, 18, '?').put(36, 14, 'T').put(30, 14, 'n').put(19, 16, 'n').put(40, 3, 'L')

# ---------------- branches: treasure, elite (dead ends) ----------------
# Vaults above are reached by a perch under the opening in the room below;
# pits below always keep a ledge under their opening so you can climb back out.
r = add(R('vault_up', 22, 14, '#', type='treasure', biomes=['*']))
r.door('D', 9)
r.fill(14, 7, 20, 7, '-')
r.put(10, 4, 'o').put(17, 6, '$').put(4, 12, '?').put(6, 2, 'L').put(18, 12, 'n')

r = add(R('vault_down', 24, 16, '#', type='treasure', biomes=['*']))
r.ground(13).door('U', 10)
r.fill(1, 1, 9, 1).fill(14, 1, 22, 1)
r.fill(3, 9, 8, 9, '-').fill(12, 5, 19, 5, '-')
r.put(17, 8, 'o').put(5, 12, '$').put(19, 12, '?').put(5, 8, 'n').put(15, 12, 'c')

r = add(R('elite_pit', 40, 20, '#', type='elite', biomes=['*']))
r.ground(17).door('U', 6)
r.fill(1, 1, 5, 1).fill(10, 1, 38, 1)
r.fill(12, 12, 18, 12, '-').fill(4, 5, 10, 5, '-').fill(28, 11, 34, 11, '-')
r.put(31, 6, 'o').put(24, 16, 'E').put(36, 16, '$').put(20, 16, 'r').put(31, 10, 'n').put(20, 3, 'L')

out = sys.argv[1]
with open(out, 'w') as f:
    f.write('// GENERATED by tools/rooms.py (the readable source of truth is the grids\n')
    f.write('// below; edit them here or in rooms.py, then run the room lint test).\n')
    f.write('// Legend and rules: see room.js.\n')
    f.write('export const ROOMS = [\n' + ',\n'.join(r.js() for r in rooms) + ',\n];\n')
print(len(rooms), 'rooms')
