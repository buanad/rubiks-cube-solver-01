# Near-optimal Rubik's Cube solver

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/buanad/rubiks-cube-solver-01/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/buanad/rubiks-cube-solver-01/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

A Kociemba two-phase solver written from scratch for the make.fun
`rubiks-cube-solver-01` bounty — [Build the best Rubik's Cube solver, 29 November 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129). It finds short solutions (typically
15-20 moves in the half-turn metric) for random 16-18-move scrambles.

## How it works

- **Cubie model** (`cube.ts`): corners `cp/co`, edges `ep/eo`. The six
  quarter turns are *derived from 3D facelet geometry*, not written down
  by hand: each facelet has a sticker-centre position, a face turn
  rotates that layer by -90 degrees about the face normal, and decoding
  the resulting facelet string gives the move. Half and counter-quarter
  turns are compositions of the quarter turn.
- **Coordinates and tables** (`tables.ts`): twist (3^7), flip (2^11),
  UD-slice positions (C(12,4)), corner permutation (8!), UD-edge
  permutation (8!), slice-edge permutation (4!). Every move table and
  pruning table is computed at runtime from the cubie model by BFS
  (about 1 s); nothing is pasted in from any table or solver.
- **Search** (`search.ts`): two-phase IDA*. Phase 1 (all 18 moves)
  reaches the `<U, D, R2, L2, F2, B2>` subgroup, guided by
  max(twist x slice, flip x slice) pruning tables; phase 2 (10 moves)
  solves within it, guided by max(corner-perm x slice-perm,
  edge-perm x slice-perm). Phase-1 depth is iterated from its lower
  bound upward, phase 2 runs only at exactly that depth. Children are
  tried best-first (by the combined heuristic, ties by move index).
- **Orientations** (`solver.ts`): the search runs with all three axes
  as the subgroup axis (U/D, F/B, R/L, via whole-cube rotations) and
  keeps the shortest solution.
- **Budgets**: node counts only -- never the wall clock, no randomness
  -- so two runs produce byte-identical output. Per-attempt budgets:
  first 1M, improve 1M, other orientations 2.5M nodes; a shared
  80M-node budget caps the whole run inside the 60 s wall.

## Practice-set result

| cube | moves | points | baseline |
|------|-------|--------|----------|
| i001 | 16 | 812.5 | 21 / 555.6 |
| i002 | 19 | 698.6 | 22 / 571.9 |
| i003 | 16 | 812.5 | 22 / 524.0 |
| i004 | 15 | 896.9 | 22 / 524.0 |
| i005 | 17 | 908.7 | 22 / 623.1 |
| i006 | 20 | 592.0 | 22 / 524.0 |
| i007 | 20 | 592.0 | 22 / 524.0 |
| i008 | 19 | 698.6 | 22 / 571.9 |
| i009 | 20 | 712.0 | 22 / 623.1 |
| i010 | 19 | 698.6 | 21 / 608.2 |

**Score 742,238 vs the house baseline's 564,967** (practice set,
verified with the kit scorer). Two runs of the entry on the practice
set produce byte-identical outputs. Runtime about 37 s for the set
of 10 on one core.

## Run

```
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, type stripping, standard library only. `main.ts` reads
`<id>/cube.txt` per instance and writes `<id>/solution.txt`, creating
`<id>/` itself (never removing the output directory), then re-reads
each answer file and checks its size (<= 1,024 bytes) and SHA-256
against what was written.

## Licence

MIT -- see LICENSE.
