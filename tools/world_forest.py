# THE DROWNED FOREST: the first area of the open world, authored by hand.
# One continuous stretch of misty forest over still water, about ten screens wide
# and four tall. Usage: python3 tools/world_forest.py  (writes src/world/forest-map.js)
#
# Left to right:
#   1. The clearing      a resting stone (checkpoint) under a great tree; you wake here
#   2. The roots         rolling ground down to the water's edge, roots to vault
#   3. The fallen log    a trunk lies across the water, broken in the middle: swing
#                        across on the ring under the old branch
#   4. The islands       stumps standing out of the water, rings between them
#   5. The great tree    a trunk you climb by wall jumps and branches, up into
#   6. The canopy        a high run of branches and boughs, long jumps and swings
#   7. The low path      muddy ground under the canopy, pools between
#   8. The far bank      rising ground; cracked bark high on the last tree hides a
#                        hollow (opened later by the chain ability)
#
# Cells are 8 px. '#' earth and wood, '-' branches you can stand on from above,
# 'o' a ring to hook, 'P' where you wake, 'S' the resting stone, '$' a reward,
# 'x' cracked bark, 'X' the way on. Below the water line is water (falling in costs
# a heart and puts you back on the bank).
import os, json
W, H = 300, 66
WATER = 55                                   # the water's surface row
g = [['.'] * W for _ in range(H)]

def rect(x0, y0, x1, y1, c='#'):
    for y in range(max(0, y0), min(H, y1 + 1)):
        for x in range(max(0, x0), min(W, x1 + 1)): g[y][x] = c
def ground(x0, x1, top):                     # earth from top down to the lake bed
    rect(x0, top, x1, H - 1)
def slope(x0, y0, x1, y1):                   # ground from (x0,y0) to (x1,y1), one row per column at most
    n = x1 - x0
    for i in range(n + 1):
        ground(x0 + i, x0 + i, round(y0 + (y1 - y0) * i / max(1, n)))
TRUNKS, FG, SECRETS, FOES = [], [], [], []
def foe(kind, x, y, x0, x1): FOES.append([kind, x, y, x0, x1])   # stands on cell (x, y), patrols x0..x1
def trunk(x0, x1, y0, y1):
    rect(x0, y0, x1, y1); TRUNKS.append([x0, y0, x1, y1])
def fg(kind, x, y, flip=False): FG.append([kind, x, y, flip])   # a foreground piece standing at cell (x, y)
def branch(x0, x1, y): rect(x0, y, x1, y, '-')
def at(x, y, c): g[y][x] = c

# 1. the clearing (0-34): ground at row 44 under the great tree on the left edge
trunk(0, 5, 0, 43)
ground(0, 34, 44)
branch(6, 14, 30)                            # a low bough over the resting stone
at(10, 43, 'S'); at(16, 43, 'P')
# 2. the roots (35-66): rolling ground down to the water's edge
slope(35, 44, 44, 47); ground(45, 52, 47); slope(53, 47, 58, 46); slope(59, 46, 66, 52)
rect(48, 44, 50, 46)                         # a knot of roots to vault
# 3. the fallen log over the water (67-112), broken in the middle
rect(67, 50, 84, 52)                         # the near half, resting on the bank
rect(95, 51, 112, 53)                        # the far half
trunk(86, 89, 18, 41)                        # a dead tree standing in the water...
branch(76, 99, 28)                           # ...its old branch reaching over the break
at(90, 32, 'o')                              # the ring under it: swing the gap
rect(86, 42, 89, H - 1)                      # its foot in the water
# 4. the islands (113-150): stumps in the water, rings between
for x, top in ((114, 53), (124, 50), (135, 52), (146, 49)):
    rect(x, top, x + 4, H - 1)
for x in (120, 131, 142): at(x, 38, 'o')
branch(113, 145, 30)                         # a long bough the rings hang from
trunk(110, 112, 22, H - 1)                   # its tree, rooted in the lake bed
# 5. the great tree (151-170): climb it by wall jumps and branches
ground(150, 172, 48)
at(168, 47, 'S')                             # a resting stone at the great tree's foot
trunk(156, 163, 6, H - 1)                    # the trunk itself
branch(164, 172, 40); branch(147, 155, 33); branch(164, 174, 25); branch(148, 155, 18)
branch(164, 178, 11)                         # the top bough: onto the canopy
branch(149, 155, 6)                          # a lip off the tree's crown...
at(150, 13, 'o')                             # ...with a chain and ring hanging from its edge
# 6. the canopy (171-250): high branches and boughs
trunk(196, 199, 9, H - 1); trunk(226, 229, 0, H - 1)
branch(178, 195, 12); branch(200, 212, 16); at(206, 6, 'o')
branch(214, 225, 10); branch(230, 246, 14)
branch(204, 225, 3)                          # a high bough from the tree, the ring hangs from it
# 7. the low path (171-250): muddy ground under the canopy, pools between
ground(173, 186, 49); ground(190, 210, 50); ground(214, 232, 49); ground(236, 250, 51)
for x0, x1 in ((187, 189), (211, 213), (233, 235)): rect(x0, 53, x1, H - 1)   # pool beds
# 8. the far bank (251-299): rising ground; the last tree hides a hollow
slope(251, 51, 262, 45); ground(263, 299, 45)
at(266, 44, 'S')                             # and one on the far bank
trunk(276, 284, 6, H - 1)
branch(268, 275, 34); branch(285, 294, 26); branch(268, 275, 18)
for y in (20, 21, 22): at(276, y, 'x')       # cracked bark: the hollow is behind it
rect(277, 18, 282, 23, '.'); at(280, 23, '$')   # the hollow
SECRETS.append([277, 18, 282, 23])              # hidden behind bark until the crack is torn out
rect(277, 24, 282, 24)
at(296, 44, 'X')                            # the far end: the level checker's goal (not drawn: the world has no portals)

# the forest's creatures, few and placed: Mire Leeches in the open water (the log's
# break, between the islands) and the Hanging Widow under the long bough the island
# rings hang from. She carries Rend.
GIFTS = []
foe('leech', 92, 54, 90, 94)
foe('leech', 121, 54, 119, 123)
foe('leech', 142, 54, 140, 145)
foe('widow', 128, 31, 114, 144)

# foreground: dark pieces in front of the playfield, framing the view (never over a
# route's landing): reeds at the water's edges, ferns in the clearing, the old post,
# leafy branches hanging into the top of the view
fg('fern', 3, 44); fg('reeds_a', 24, 44); fg('reeds_b', 63, 52, True)
fg('post', 113, WATER); fg('reeds_c', 119, WATER); fg('reeds_a', 140, WATER, True)
fg('fern', 152, 48, True); fg('reeds_b', 186, 53); fg('reeds_c', 212, 53, True)
fg('fern', 248, 51); fg('reeds_a', 270, 45); fg('fern', 292, 45, True)
# open sky above everything: the level's top edge sits far higher than any jump,
# swing or throw can carry you, so you never bump into it
SKY = 40
g = [['.'] * W for _ in range(SKY)] + g
TRUNKS = [[x0, y0 + SKY, x1, y1 + SKY] for x0, y0, x1, y1 in TRUNKS]
SECRETS = [[x0, y0 + SKY, x1, y1 + SKY] for x0, y0, x1, y1 in SECRETS]
FG = [[k, x, y + SKY, f] for k, x, y, f in FG]
FOES = [[k, x, y + SKY, a, b] for k, x, y, a, b in FOES]
GIFTS = [[i, x, y + SKY] for i, x, y in GIFTS]
WATER += SKY
rows = [''.join(r) for r in g]
out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src/world/forest-map.js')
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w') as f:
    f.write('// Generated by tools/world_forest.py: do not edit by hand.\n')
    f.write('export const FOREST = ' + json.dumps({'id': 'drowned_forest', 'water': WATER, 'trunks': TRUNKS, 'fg': FG, 'secrets': SECRETS, 'foes': FOES, 'gifts': GIFTS, 'rows': rows}, indent=0) + ';\n')
print('forest', W, 'x', H, 'water at row', WATER)
