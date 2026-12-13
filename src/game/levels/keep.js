// THE KEEP: the main game. A connected ruin about four screens wide and three
// tall (the view is 320x180), climbed in one continuous route:
//
//   F  Keeper's Hall (top left)  <-- GF --  E  Rampart (top, over the bridge)
//                                                    ^ GD
//   A  Outer Yard  -- GA -->  B  Broken Bridge -- GB -->  C  The Well (shaft base)
//                                                        D  The Shaft (climb)
//                                                    [cracked wall] -> secret cell
//
// Every area is a set encounter. Enemies start on patrol and only notice you
// inside their own area. Entering may seal the gate behind you; clearing the
// area opens the way on, lights a shrine or reveals a relic. Rewards:
//   B -> Iron Grip (the tether)   D -> Long Links (+25 chain)   secret -> Heart Vessel
//
// Design notes per area:
//   A teaches throw/hook/fling on two patrolling grunts, with a ring over the yard.
//   B is a spike chasm with one ring over it: swing across, or pull enemies
//     into it. A cage hangs over the far landing; cut its chain to drop it.
//   C is a tight shaft base with a brute and a crate beside cracked stone:
//     slam the brute (or the crate) into the crack to open the secret cell.
//   D is a vertical climb (ledges, wall jumps, one ring) while flyers harass you.
//   E is a high walkway with a gap and a ring above it; falling drops you back
//     into the bridge.
//   F is the final hall: a spike pit, three rings and a cage, then three waves.
//
// Units: world pixels. The floor tops: bottom row y=500, top row y=210.

export const W = 1240, H = 580;

export function buildKeep() {
  const solids = [
    { x: -60, y: -160, w: 1400, h: 60, mat: 'bound' },
    { x: -80, y: -100, w: 96, h: 780, mat: 'tower' },            // west wall (face at x=16)
    // bottom row floors and the spike chasm
    { x: 16, y: 500, w: 544, h: 80, mat: 'ground' },
    { x: 560, y: 570, w: 120, h: 20, mat: 'pitfloor' },
    { x: 680, y: 500, w: 560, h: 80, mat: 'ground' },
    // top row: hall floor (with its spike pit) = the yard's ceiling
    { x: 16, y: 210, w: 154, h: 40, mat: 'ground' },
    { x: 170, y: 244, w: 60, h: 6, mat: 'pitfloor' },
    { x: 230, y: 210, w: 178, h: 40, mat: 'ground' },
    // pillar between yard and bridge (gate GA under it) and the hall's east pillar (gate GF under it)
    { x: 392, y: 250, w: 16, h: 170, mat: 'tower' },
    { x: 392, y: -100, w: 16, h: 230, mat: 'tower' },
    // rampart walkway = the bridge's ceiling, with a gap
    { x: 408, y: 210, w: 312, h: 26, mat: 'rampart' },
    { x: 804, y: 210, w: 96, h: 26, mat: 'rampart' },
    { x: 588, y: 236, w: 64, h: 64, mat: 'aqueduct' },          // broken span over the chasm
    { x: 520, y: 446, w: 40, h: 54, mat: 'ground' },            // a raised step at the chasm's lip: swing from here
    // yard
    { x: 150, y: 440, w: 80, h: 10, mat: 'ledge' },
    { x: 250, y: 330, w: 110, h: 10, mat: 'beam' },
    // bridge far side
    { x: 760, y: 430, w: 80, h: 10, mat: 'ledge' },
    // pillar between bridge and shaft (gate GB under it), and the shaft's west wall above the rampart (gate GD under it)
    { x: 884, y: 236, w: 16, h: 184, mat: 'tower' },
    { x: 884, y: -100, w: 24, h: 240, mat: 'tower' },
    // the shaft: east wall (cracked at its foot), ledges, a beam with a ring
    { x: 1100, y: -100, w: 160, h: 510, mat: 'tower' },
    { x: 1030, y: 440, w: 70, h: 10, mat: 'ledge' },
    { x: 908, y: 380, w: 72, h: 10, mat: 'ledge' },
    { x: 1020, y: 320, w: 80, h: 10, mat: 'ledge' },
    { x: 908, y: 260, w: 62, h: 10, mat: 'ledge' },
    { x: 960, y: 150, w: 80, h: 10, mat: 'beam' },
    { x: 1240, y: -100, w: 80, h: 780, mat: 'tower' },          // east bound
    // rampart: a high beam over the gap (ring)
    { x: 732, y: 50, w: 60, h: 10, mat: 'beam' },
    // hall
    { x: 330, y: 140, w: 62, h: 10, mat: 'ledge' },
    { x: 60, y: 60, w: 100, h: 10, mat: 'beam' },
    { x: 240, y: 60, w: 100, h: 10, mat: 'beam' },
    { x: 180, y: 30, w: 40, h: 8, mat: 'beam' },
  ];

  return {
    id: 'keep', name: 'The Keep', mode: 'keep', w: W, h: H,
    solids,
    gates: [
      { id: 'GA', x: 394, y: 420, w: 12, h: 80, closed: true },
      { id: 'GB', x: 886, y: 420, w: 12, h: 80, closed: true },
      { id: 'GD', x: 892, y: 140, w: 12, h: 70, closed: true },
      { id: 'GF', x: 394, y: 130, w: 12, h: 80, closed: true },
    ],
    breakables: [{ id: 'CR', x: 1100, y: 410, w: 16, h: 90, need: 1250 }],
    rings: [
      { x: 305, y: 400, r: 5, hangFrom: 340 },
      { x: 620, y: 372, r: 5, hangFrom: 300 },
      { x: 1000, y: 225, r: 5, hangFrom: 160 },
      { x: 762, y: 120, r: 5, hangFrom: 60 },
      { x: 110, y: 112, r: 5, hangFrom: 70 },
      { x: 290, y: 112, r: 5, hangFrom: 70 },
      { x: 200, y: 96, r: 5, hangFrom: 38 },
    ],
    spikes: [{ x: 561, y: 561, w: 118, h: 9 }, { x: 171, y: 235, w: 58, h: 9 }],
    crates: [{ x: 500, y: 492 }, { x: 1076, y: 492 }, { x: 110, y: 202 }],
    cages: [{ x: 730, top: 236, len: 130 }, { x: 70, top: 70, len: 40 }],
    doors: {
      F_L: { x: 24, y: 210, side: -1, wall: 16 },
      F_R: { x: 384, y: 140, side: 1, wall: 392 },
    },
    shrines: [
      { id: 'S0', x: 48, y: 500, lit: true },
      { id: 'S1', x: 852, y: 500 },
      { id: 'S2', x: 440, y: 210 },
    ],
    relics: [
      { id: 'grip', kind: 'grip', x: 812, y: 478, from: 'B' },
      { id: 'heart', kind: 'heart', x: 1184, y: 482, from: null },
      { id: 'links', kind: 'links', x: 930, y: 244, from: 'D' },
    ],
    spawn: { x: 48, y: 490 },
    encounters: [
      { id: 'A', name: 'The Outer Yard', area: { x: 16, y: 300, w: 376, h: 200 }, tier: 1,
        requires: [], closeOnEnter: [], opens: ['GA'],
        waves: [[
          { type: 'grunt', x: 300, y: 500, patrol: [236, 372] },
          { type: 'grunt', x: 190, y: 440, patrol: [160, 220] },
        ]] },
      { id: 'B', name: 'The Broken Bridge', area: { x: 408, y: 236, w: 476, h: 264 }, tier: 2,
        requires: ['A'], closeOnEnter: ['GA'], opens: ['GA', 'GB'],
        waves: [[
          { type: 'grunt', x: 790, y: 500, patrol: [700, 872] },
          { type: 'grunt', x: 800, y: 430, patrol: [768, 832] },
          { type: 'flyer', x: 720, y: 330, patrol: [650, 860] },
        ], [
          { type: 'grunt', drop: [726, 798, 250] },
          { type: 'grunt', drop: [726, 798, 250] },
          { type: 'flyer', sky: [640, 860, 250] },
        ]] },
      { id: 'C', name: 'The Well', area: { x: 900, y: 300, w: 200, h: 200 }, tier: 3,
        requires: ['B'], closeOnEnter: ['GB'], opens: ['GB'],
        waves: [[
          { type: 'brute', x: 1000, y: 500, patrol: [930, 1080] },
          { type: 'grunt', x: 1070, y: 440, patrol: [1048, 1094] },
        ], [
          { type: 'grunt', drop: [988, 1022, 400], breaker: true },
          { type: 'grunt', drop: [988, 1022, 400] },
          { type: 'flyer', sky: [930, 1080, 300] },
        ]] },
      { id: 'D', name: 'The Shaft', area: { x: 900, y: 140, w: 200, h: 196 }, tier: 3,
        requires: ['C'], closeOnEnter: [], opens: ['GD'],
        waves: [[
          { type: 'flyer', sky: [930, 1080, 120] },
          { type: 'flyer', sky: [930, 1080, 120] },
        ], [
          { type: 'flyer', sky: [930, 1080, 120] },
          { type: 'flyer', sky: [930, 1080, 120] },
          { type: 'grunt', drop: [1048, 1094, 300] },
        ]] },
      { id: 'E', name: 'The Rampart', area: { x: 408, y: 30, w: 476, h: 180 }, tier: 3,
        requires: ['D'], closeOnEnter: [], opens: ['GF'],
        waves: [[
          { type: 'grunt', x: 620, y: 210, patrol: [450, 710] },
          { type: 'grunt', x: 860, y: 210, patrol: [828, 878] },
          { type: 'flyer', x: 560, y: 130, patrol: [460, 700] },
        ]] },
      { id: 'F', name: "The Keeper's Hall", area: { x: 16, y: -40, w: 376, h: 250 }, tier: 4,
        requires: ['E'], closeOnEnter: ['GF'], opens: [], final: true,
        waves: [[
          { type: 'grunt', x: 110, y: 210, patrol: [40, 160] },
          { type: 'grunt', x: 300, y: 210, patrol: [240, 380], breaker: true },
          { type: 'grunt', x: 360, y: 140, patrol: [338, 380] },
        ], [
          { type: 'brute', door: 'F_L' },
          { type: 'flyer', sky: [60, 340, -10] },
          { type: 'flyer', sky: [60, 340, -10] },
        ], [
          { type: 'brute', door: 'F_L' },
          { type: 'grunt', door: 'F_R' },
          { type: 'grunt', door: 'F_L' },
          { type: 'flyer', sky: [60, 340, -10] },
        ]] },
    ],
    // one-time hint lines, shown at the bottom of the screen in their zone
    hints: [
      { id: 'move', zone: { x: 16, y: 400, w: 130, h: 100 }, kbm: 'A D move   W jump   S fall faster', pad: 'stick move   A jump' },
      { id: 'plant', zone: { x: 16, y: 300, w: 120, h: 200 }, after: 'A', kbm: 'throw at stone to drive in a spike: swing or tether from it', pad: 'throw at stone to drive in a spike: swing or tether from it' },
      { id: 'chain', zone: { x: 150, y: 360, w: 242, h: 140 }, kbm: 'left click throw the chain   hold to stay hooked', pad: 'RT throw the chain   hold to stay hooked' },
      { id: 'yank', event: 'hookEnemy', kbm: 'the blade only stuns: swing or yank them into stone', pad: 'the blade only stuns: swing or yank them into stone' },
      { id: 'chasm', zone: { x: 470, y: 400, w: 90, h: 100 }, kbm: 'from the step, hook the ring and swing across', pad: 'from the step, hook the ring and swing across' },
      { id: 'slow', zone: { x: 600, y: 236, w: 280, h: 264 }, kbm: 'in the air, hold right click to slow time', pad: 'in the air, hold LT to slow time' },
      { id: 'cage', zone: { x: 660, y: 380, w: 140, h: 120 }, kbm: 'hook a cage and yank to drop it on them', pad: 'hook a cage and yank to drop it on them' },
      { id: 'crack', zone: { x: 1000, y: 400, w: 100, h: 100 }, kbm: 'cracked stone breaks under something heavy', pad: 'cracked stone breaks under something heavy' },
      { id: 'climb', zone: { x: 900, y: 300, w: 200, h: 200 }, after: 'C', kbm: 'hold into a wall to slide   jump to kick off', pad: 'hold into a wall to slide   jump to kick off' },
      { id: 'breaker', event: 'breaker', kbm: 'it has your chain: yank to tear it free', pad: 'it has your chain: RB to tear it free' },
      { id: 'tether', zone: { x: 408, y: 236, w: 150, h: 264 }, kbm: 'E tether   link what you hooked to something else', pad: 'LB tether   link what you hooked to something else' },
    ],
    decor: {
      banners: [{ x: 100, y: 250, h: 34 }, { x: 352, y: 250, h: 30 }, { x: 470, y: 236, h: 34 }, { x: 846, y: 236, h: 30 },
        { x: 116, y: 70, h: 28 }, { x: 302, y: 70, h: 28 }],
      lanterns: [{ x: 210, top: 250, len: 24 }, { x: 520, top: 236, len: 20 }, { x: 700, top: 236, len: 30 },
        { x: 1072, top: 160, len: 44 }, { x: 200, top: 38, len: 18 }, { x: 1170, top: 430, len: 10 }],
      statues: [{ x: 116, y: 500 }, { x: 860, y: 210 }],
      braziers: [],
      hangingChains: [{ x: 440, top: 236, len: 20 }, { x: 560, top: 236, len: 14 }, { x: 870, top: 236, len: 22 },
        { x: 90, top: 70, len: 14 }, { x: 330, top: 70, len: 20 }, { x: 930, top: 160, len: 30 }, { x: 1020, top: 160, len: 12 }],
      windows: [{ x: 4, y: 300 }, { x: 4, y: 110 }, { x: 1104, y: 60 }, { x: 1104, y: 250 }, { x: 397, y: 300 }, { x: 889, y: 300 }],
      foliage: [{ x: 30, y: 520, r: 20, n: 120 }, { x: 1230, y: 520, r: 22, n: 120 }, { x: 420, y: 230, r: 16, n: 60 }],
    },
  };
}
