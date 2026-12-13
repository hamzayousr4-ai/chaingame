// "The Moonlit Keep": the arena, designed around the chain.
// 480x270 internal pixels, single screen.
//
// Layout logic:
//  - Two ruined towers frame the fight. Their inner faces are tall walls for
//    wall slides and wall jumps; each has a balcony and an overhanging beam.
//  - Three iron rings are the swing network: one hangs under each beam and
//    one hangs from a broken aqueduct span over the centre. All are reachable
//    from the floor (about 125-150 px) and their swings cross each other,
//    so you can chain swing -> release -> swing across the whole room.
//  - The spike pit sits under the centre ring: swinging a hooked enemy, or
//    tethering one to the centre ring, brings it over the spikes.
//  - Beams and balconies give corners for the chain to wrap around, and lips
//    to slam enemies into. Wood crates (movable) on the floor and a balcony.
//  - Enemies step out of four tower doorways (floor and balcony level);
//    flyers come down out of the moonlit sky.
//
// Visual language: stone = solid, iron ring = anchor, wood = movable,
// red-tipped spikes = death. Everything else is decoration.

export const W = 480, H = 270;
export const GROUND_Y = 238;
export const WALL_L = 28, WALL_R = 452;
export const PIT = { x: 216, w: 48, floor: 262 };

export function buildArena() {
  const solids = [
    // floor, split by the spike pit
    { x: -40, y: GROUND_Y, w: PIT.x + 40, h: 60, mat: 'ground' },
    { x: PIT.x + PIT.w, y: GROUND_Y, w: 480 - PIT.x - PIT.w + 40, h: 60, mat: 'ground' },
    { x: PIT.x, y: PIT.floor, w: PIT.w, h: 40, mat: 'pitfloor' },
    // tower walls
    { x: -80, y: -200, w: 80 + WALL_L, h: GROUND_Y + 200, mat: 'tower', side: -1 },
    { x: WALL_R, y: -200, w: 80 + 480 - WALL_R, h: GROUND_Y + 200, mat: 'tower', side: 1 },
    // balconies
    { x: WALL_L, y: 152, w: 70, h: 10, mat: 'ledge' },
    { x: WALL_R - 70, y: 152, w: 70, h: 10, mat: 'ledge' },
    // overhanging beams (the side rings hang from these)
    { x: WALL_L, y: 38, w: 122, h: 12, mat: 'beam' },
    { x: WALL_R - 122, y: 38, w: 122, h: 12, mat: 'beam' },
    // broken aqueduct span over the centre (the centre ring hangs from it)
    { x: 198, y: -60, w: 84, h: 84, mat: 'aqueduct' },
    // invisible ceiling high above the screen
    { x: -60, y: -260, w: 600, h: 60, mat: 'bound' },
  ];
  const rings = [
    { x: 128, y: 100, r: 5, hangFrom: 50 },
    { x: 240, y: 96, r: 5, hangFrom: 24 },
    { x: 352, y: 100, r: 5, hangFrom: 50 },
  ];
  const spikes = { x: PIT.x + 1, y: PIT.floor - 9, w: PIT.w - 2, h: 9 };
  const crateSpots = [{ x: 160, y: GROUND_Y - 8 }, { x: 414, y: 152 - 8 }];
  // enemy entrances: tower doorways at floor and balcony level
  const doors = {
    floorL: { x: WALL_L + 8, y: GROUND_Y, side: -1 },
    floorR: { x: WALL_R - 8, y: GROUND_Y, side: 1 },
    balcL: { x: WALL_L + 8, y: 152, side: -1 },
    balcR: { x: WALL_R - 8, y: 152, side: 1 },
  };
  // decoration (no collision)
  const decor = {
    banners: [{ x: 72, y: 50, h: 34 }, { x: 408, y: 50, h: 34 }],
    lanterns: [{ x: 100, top: 50, len: 20 }, { x: 380, top: 50, len: 20 }, { x: 206, top: 24, len: 16 }],
    statue: { x: 440, y: 152 },
    brazier: { x: 394, y: 152 },
    hangingChains: [{ x: 44, top: 50, len: 30 }, { x: 146, top: 50, len: 12 }, { x: 436, top: 50, len: 26 }, { x: 274, top: 24, len: 22 }],
  };
  return { solids, rings, spikes, crateSpots, doors, decor };
}
