// The one test arena. 480x270 internal pixels.
// Visual language: stone = solid, iron ring = anchor, wood = movable, red rows = spikes.

export const W = 480, H = 270;
export const GROUND_Y = 238;
export const PIT = { x: 150, w: 48, floor: 262 };

export function buildArena() {
  const solids = [
    // ground, split by the spike pit
    { x: -40, y: GROUND_Y, w: PIT.x + 40, h: 60, mat: 'ground' },
    { x: PIT.x + PIT.w, y: GROUND_Y, w: 480 - PIT.x - PIT.w + 40, h: 60, mat: 'ground' },
    { x: PIT.x, y: PIT.floor, w: PIT.w, h: 40, mat: 'pitfloor' },
    // ledges: left-high, right-low
    { x: 40, y: 140, w: 88, h: 10, mat: 'ledge' },
    { x: 330, y: 182, w: 88, h: 10, mat: 'ledge' },
    // central broken pillar: its base has crumbled away, leaving a gap to walk under
    { x: 262, y: 124, w: 20, h: 74, mat: 'pillar' },
    // right wall
    { x: 448, y: -200, w: 80, h: GROUND_Y + 200, mat: 'wall' },
    // left wall (wall-jumpable, like the right one)
    { x: -80, y: -200, w: 92, h: GROUND_Y + 200, mat: 'wall' },
    // invisible bound: a high ceiling
    { x: -60, y: -260, w: 600, h: 60, mat: 'bound' },
  ];
  const rings = [{ x: 272, y: 92, r: 5 }]; // on an iron post above the pillar
  const spikes = { x: PIT.x + 1, y: PIT.floor - 9, w: PIT.w - 2, h: 9 };
  const crateSpots = [{ x: 222, y: GROUND_Y - 8 }, { x: 392, y: 182 - 8 }];
  const spawns = {
    left: { x: 26, y: -16 },
    right: { x: 420, y: -16 },
    leftLedge: { x: 80, y: -16 },
    rightLedge: { x: 374, y: -16 },
  };
  return { solids, rings, spikes, crateSpots, spawns };
}
