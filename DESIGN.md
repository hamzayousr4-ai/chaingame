# Untitled chain game: design doc (the reset, Dec 16 2026)

This is the doc every future chat continues from. The previous game (The Keeper:
a castle descent in procedurally generated biomes) is archived in
`docs/DESIGN-keeper-v1.md`, and its code is on the `tuesday` branch. The reset lives on
the `reset` branch.

## What carries over, what is new
- **Kept:** every system: the hero and his full movement kit, the chain (rope physics,
  hook, yank, reel, tether, anchor, throw), collision-only damage, impact feedback
  (hit-stop, shake, debris, impact frames), the tuning panel, camera, audio, the
  renderer's fine pixel grid, the asset pipeline (prompts → generated images →
  `tools/process_*.py` → baked art), and the test harness.
- **Kept:** the hero's look (the canonical idle sprite). The game gets a **new name**
  (to choose).
- **New:** the world, its idea, every environment, all enemies, and the progression.

## The game in one line
An open world you explore with a chain: huge, fluid movement through beautiful,
atmospheric places; rare, dangerous enemies you fight with chain physics; each enemy
you beat gives the chain a new ability that opens new ways to move and fight.

## The three pillars (everything is judged against these)
1. **Movement: fluid and satisfying.** Momentum is kept and rewarded; nothing stops
   you dead; every surface and anchor is something to move off. The chain is as much a
   movement tool as a weapon.
2. **Environmental beauty.** Light, atmosphere, depth. Every screen should be worth a
   screenshot.
3. **Chain physics.** The chain is a real rope with a heavy, sharp head: it wraps, swings,
   snags, pulls and flings, and everything it touches reacts believably.

## World
- **One handmade world**, the same every time (no seeds, no portals): one continuous
  map of connected areas, learned by exploring, Hollow Knight style.
- Abilities gate areas: you see places you can't reach yet and come back later.
- **Dying** returns you to the last checkpoint (a resting place in the world). The
  world remembers what you've beaten and found.
- **Enemies are rare.** Each one is an event you see coming, placed with intent. Most
  of the time is spent moving and exploring.
- **Enemies drop chain abilities** (some are bigger enemies guarding a region; lesser
  ones drop smaller upgrades).
- Areas (first ideas, from the references): a misty drowned forest (the first area);
  an overgrown cathedral; more to come. Each area has its own colour family and light.

## Art direction (references in `art/style/`)
- `reference.png`: a backlit forest in a near-monochrome teal ramp. `inspo-swamp.png`:
  a misty forest over still water, with one warm accent. `inspo-cathedral.png`: a green,
  glowing ruined cathedral.
- **Rules:**
  - **One colour family per area:** about 16-20 shades from the deepest tone to a warm near-white, and never black.
  - **One warm accent per area**, used sparingly (leaves, fungus, a lantern, the enemy that matters).
  - **Light comes from the sky / the back:** bright, glowing distance, darkening toward the viewer.
  - **Aerial perspective:** every layer further back is lighter, lower in contrast, and closer to the sky colour. Fog sits between the layers.
  - **Big, simple, organic shapes** with detail only at the lit edges. The playfield reads first; the background stays quiet.
  - **The foreground is darkest:** near-silhouettes framing the view.
  - **One pixel size everywhere**, the same level of detail throughout, and no black outlines (kept from before).
  - **The code adds the atmosphere:** sky glow, light shafts, drifting fog, particles (motes, leaves, rain), reflections in water, gentle wind sway.

## The first area: the drowned forest (vertical slice)
Goal: prove the whole idea in one finished area before going wide.
- **Space:** a wide stretch of misty forest with height: still water with reflections at the bottom; roots, fallen trunks and branches to run, swing and climb; a canopy layer above to reach; one hidden spot that needs the new ability.
- **Movement overhaul:** tuned for flow (momentum through slopes, slides, swings and launches).
- **Chain physics upgrade:** wrapping around branches, a heavier and more physical feel.
- **Two new enemies** designed for chain physics (to design), one rare and dangerous.
- **One chain ability** dropped by the second enemy, which opens the hidden spot.
- **A checkpoint** resting place.
- **The art:** generated from the prompts in the chat (sky, far, mid and near layers, ground and edge pieces, foreground silhouettes, water), processed in like the earlier biomes.

## Name
To choose. Working ideas: *Tether*, *Hollow Chain*, *Linkfall*, *Driftwood*, *Anchorborn*.
