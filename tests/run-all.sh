#!/bin/sh
# Every headless check. Run from the repo root: sh tests/run-all.sh
set -e
for t in room-lint piece-lint join-seam placement-audit geology-continuity gen-negative gen-determinism gen-encounters critters camera-fuzz camera-fuzz-run; do echo "== $t"; node tests/$t.mjs | tail -2; done
echo "== gen-seeds (40 per biome)"; node tests/gen-seeds.mjs 40
echo "== route-physics (3 seeds per biome)"; node tests/route-physics.mjs 3 | tail -3
