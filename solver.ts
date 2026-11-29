// Per-cube driver: run the two-phase search in all three axis orientations
// (U/D, F/B, R/L as the subgroup axis) and keep the shortest solution.
// Budgets are fixed node counts, so the result is deterministic.
import { fromFacelets, rotateFacelets, unrotateMoves, type CubeState } from './cube.ts';
import { TwoPhaseSearch } from './search.ts';
import type { Tables } from './tables.ts';

export interface SolveBudget {
  first: number; // nodes for the first (<= 22) search, orientation 0
  improve: number; // nodes per attempt to beat the current best, orientation 0
  orient: number; // nodes per attempt in the other orientations
  escalate: number; // nodes for the <= 24 / <= 26 retries if <= 22 fails
}

export const DEFAULT_BUDGET: SolveBudget = {
  first: 1000000,
  improve: 1000000,
  orient: 2500000,
  escalate: 1000000,
};

// Shared node budget across the whole run: a safety valve. Node counts
// (not wall time) bound the total work, so the cap is deterministic.
// 80M nodes is about 42 s at the slowest observed node rate, plus ~1 s
// of table building -- inside the 60 s wall with margin. On a set like
// the practice set (~71M nodes) it never binds.
export const GLOBAL_NODE_BUDGET = 80000000;

export interface SharedBudget {
  left: number;
}

export interface SolveResult {
  moves: number[];
  nodes: number;
}

export function solveCube(
  facelets: string,
  tables: Tables,
  searcher: TwoPhaseSearch,
  budget: SolveBudget = DEFAULT_BUDGET,
  shared?: SharedBudget,
): SolveResult | null {
  let best: number[] | null = null;
  let nodesUsed = 0;
  // One search call, clamped to the shared budget. `minimum` keeps a
  // small guaranteed attempt for the very first search of a cube, so a
  // cube is never left without a solution attempt even if the shared
  // budget ran out on earlier cubes.
  const findCapped = (
    state: CubeState,
    limit: number,
    b: number,
    ordered: boolean,
    minimum: boolean,
  ): number[] | null => {
    let use = b;
    if (shared !== undefined) use = Math.min(b, shared.left);
    if (use < 1000) {
      if (!minimum) return null;
      use = 300000;
    }
    const r = searcher.find(state, limit, use, ordered);
    if (shared !== undefined) shared.left -= searcher.nodes;
    nodesUsed += searcher.nodes;
    return r;
  };
  for (let o = 0; o < 3; o++) {
    if (o > 0 && (best === null || best.length <= 16)) continue;
    const state = fromFacelets(rotateFacelets(facelets, o));
    if (state === null) return null;
    if (o === 0) {
      // All searches use best-first order: it finds the short solutions
      // this solver is built for, and the loose limit-22 search is cheap
      // either way.
      let sol = findCapped(state, 22, budget.first, true, true);
      if (sol === null) {
        sol = findCapped(state, 24, budget.escalate, true, false);
      }
      if (sol === null) {
        sol = findCapped(state, 26, budget.escalate, true, false);
      }
      if (sol === null) continue;
      best = sol;
      while (best.length > 14) {
        const better = findCapped(state, best.length - 1, budget.improve, true, false);
        if (better === null) break;
        best = better;
      }
    } else {
      // Work in this orientation's frame; only unrotate at the end.
      let cur = findCapped(state, best.length - 1, budget.orient, true, false);
      if (cur === null) continue;
      while (cur.length > 14) {
        const better = findCapped(state, cur.length - 1, budget.orient, true, false);
        if (better === null) break;
        cur = better;
      }
      const mapped = unrotateMoves(cur, o);
      if (mapped.length < best.length) best = mapped;
    }
  }
  if (best === null) return null;
  return { moves: best, nodes: nodesUsed };
}
