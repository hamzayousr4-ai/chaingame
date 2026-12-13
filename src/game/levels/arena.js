// "The Moonlit Keep" arena: the single-room endless-waves side mode.
// 480x270 world units; the camera (320x180 view) scrolls inside it.
//
// Layout logic:
//  - Two ruined towers frame the fight. Their inner faces are tall walls for
//    wall slides and wall jumps; each has a balcony and an overhanging beam.
//  - Three iron rings are the swing network, all reachable from the floor.
//  - The spike pit sits under the centre ring.
//  - Enemies step out of four tower doorways; flyers come out of the sky.
//
// Visual language: stone = solid, iron ring = anchor, wood = movable,
// red-tipped spikes = death, cracked stone = breakable, iron bars = gate.

export const W = 480, H = 270;
export const GROUND_Y = 238;
export const WALL_L = 28, WALL_R = 452;
export const PIT = { x: 216, w: 48, floor: 262 };

export function buildArena() {
  const solids = [
    { x: -40, y: GROUND_Y, w: PIT.x + 40, h: 60, mat: 'ground' },
    { x: PIT.x + PIT.w, y: GROUND_Y, w: 480 - PIT.x - PIT.w + 40, h: 60, mat: 'ground' },
    { x: PIT.x, y: PIT.floor, w: PIT.w, h: 40, mat: 'pitfloor' },
    { x: -80, y: -200, w: 80 + WALL_L, h: GROUND_Y + 200, mat: 'tower' },
    { x: WALL_R, y: -200, w: 80 + 480 - WALL_R, h: GROUND_Y + 200, mat: 'tower' },
    { x: WALL_L, y: 152, w: 70, h: 10, mat: 'ledge' },
    { x: WALL_R - 70, y: 152, w: 70, h: 10, mat: 'ledge' },
    { x: WALL_L, y: 38, w: 122, h: 12, mat: 'beam' },
    { x: WALL_R - 122, y: 38, w: 122, h: 12, mat: 'beam' },
    { x: 198, y: -60, w: 84, h: 84, mat: 'aqueduct' },
    { x: -60, y: -260, w: 600, h: 60, mat: 'bound' },
  ];
  return {
    id: 'arena', name: 'The Moonlit Keep', mode: 'endless', w: W, h: H,
    solids,
    gates: [], breakables: [], cages: [], shrines: [], relics: [], encounters: [], hints: [],
    rings: [
      { x: 128, y: 100, r: 5, hangFrom: 50 },
      { x: 240, y: 96, r: 5, hangFrom: 24 },
      { x: 352, y: 100, r: 5, hangFrom: 50 },
    ],
    spikes: [{ x: PIT.x + 1, y: PIT.floor - 9, w: PIT.w - 2, h: 9 }],
    crates: [{ x: 160, y: GROUND_Y - 8 }, { x: 414, y: 152 - 8 }],
    doors: {
      floorL: { x: WALL_L + 8, y: GROUND_Y, side: -1, wall: WALL_L },
      floorR: { x: WALL_R - 8, y: GROUND_Y, side: 1, wall: WALL_R },
      balcL: { x: WALL_L + 8, y: 152, side: -1, wall: WALL_L },
      balcR: { x: WALL_R - 8, y: 152, side: 1, wall: WALL_R },
    },
    sky: { x0: 150, x1: 330, y: -14 },
    spawn: { x: 320, y: 228 },
    decor: {
      banners: [{ x: 72, y: 50, h: 34 }, { x: 408, y: 50, h: 34 }],
      lanterns: [{ x: 100, top: 50, len: 20 }, { x: 380, top: 50, len: 20 }, { x: 206, top: 24, len: 16 }],
      statues: [{ x: 440, y: 152 }],
      braziers: [{ x: 394, y: 152 }],
      hangingChains: [{ x: 44, top: 50, len: 30 }, { x: 146, top: 50, len: 12 }, { x: 436, top: 50, len: 26 }, { x: 274, top: 24, len: 22 }],
      windows: [{ x: 13, y: 12 }, { x: 13, y: 98 }, { x: 465, y: 12 }, { x: 465, y: 98 }],
      merlons: [],
      foliage: [{ x: 10, y: 258, r: 26, n: 220 }, { x: 470, y: 262, r: 22, n: 180 }],
    },
  };
}
