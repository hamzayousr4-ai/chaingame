# Draws grids as a contact sheet: tools/sheet.py in.json out.png
import json, sys
from PIL import Image, ImageDraw
COL = {'#': (92, 82, 98), '-': (150, 130, 90), '=': (160, 110, 60), 'x': (130, 60, 60), ':': (60, 60, 80),
       '.': (24, 22, 36), ' ': (44, 46, 78), ',': (48, 40, 52), ';': (52, 44, 36), '^': (230, 60, 60), '~': (60, 110, 170),
       'o': (250, 220, 80), '$': (90, 250, 120), 'P': (255, 255, 255), 'X': (80, 200, 255), 'Z': (255, 80, 255),
       'e': (255, 120, 90), 'E': (255, 60, 40), 'a': (255, 170, 200), 'S': (200, 120, 255)}
items = json.load(open(sys.argv[1])); s = int(sys.argv[3]) if len(sys.argv) > 3 else 4
ims = []
for it in items:
    rows = it['rows']; H = len(rows); W = len(rows[0])
    im = Image.new('RGB', (W * s, H * s + 12), (10, 10, 14)); px = im.load()
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            cc = COL.get(c, (180, 180, 120))
            for i in range(s):
                for j in range(s): px[x * s + i, y * s + j + 12] = cc
    ImageDraw.Draw(im).text((2, 0), it['id'], fill=(255, 255, 255))
    ims.append(im)
Wmax = max(i.width for i in ims); Ht = sum(i.height + 6 for i in ims)
out = Image.new('RGB', (Wmax, Ht), (0, 0, 0)); y = 0
for i in ims: out.paste(i, (0, y)); y += i.height + 6
out.save(sys.argv[2])
