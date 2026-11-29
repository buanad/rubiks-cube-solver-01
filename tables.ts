// Kociemba coordinates and tables, all computed at runtime from the cubie
// model in cube.ts -- nothing is pasted in from any table or solver.
//   twist  3^7   = 2187   corner orientation (first 7 corners, base 3)
//   flip   2^11  = 2048   edge orientation   (first 11 edges, base 2)
//   slice  C(12,4) = 495  which 4 edge positions hold the UD-slice edges
//   cp     8!    = 40320  corner permutation
//   ep     8!    = 40320  permutation of the 8 non-slice (UD) edges
//   sp     4!    = 24     permutation of the 4 slice edges
// Phase 1 (all 18 moves) is guided by max(twist x slice, flip x slice)
// pruning tables; phase 2 (the 10 moves U,D quarters and R,L,F,B halves)
// by max(corner-perm x slice-perm, edge-perm x slice-perm).
import { MOVE_CO, MOVE_CP, MOVE_EO, MOVE_EP, type CubeState } from './cube.ts';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_CP = 40320;
export const N_EP = 40320;
export const N_SP = 24;

// Slice edges are ep values 8..11 (FR, FL, BL, BR); the solved slice
// coordinate is the combination {8,9,10,11} (see SLICE_SOLVED_INDEX below).

// ------------------------------------------------------------- combinatorics
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800];
const CNK: number[][] = [];
for (let n = 0; n <= 12; n++) {
  CNK.push([]);
  for (let k = 0; k <= 12; k++) {
    if (k < 0 || k > n) CNK[n].push(0);
    else if (k === 0 || k === n) CNK[n].push(1);
    else CNK[n].push(CNK[n - 1][k - 1] + CNK[n - 1][k]);
  }
}

// Permutation <-> factoradic index (values 0..n-1, length n).
export function permToIndex(a: number[]): number {
  const n = a.length;
  let idx = 0;
  const used = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let v = 0; v < a[i]; v++) if (!used[v]) smaller++;
    idx = idx * (n - i) + smaller;
    used[a[i]] = true;
  }
  return idx;
}
export function indexToPerm(idx: number, n: number, out: number[]): void {
  const avail: number[] = [];
  for (let v = 0; v < n; v++) avail.push(v);
  let rest = idx;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (rest / f) | 0;
    rest -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
}

// Slice: positions (ascending) of the 4 slice edges -> rank 0..494.
export function slicePositionsToIndex(pos: number[]): number {
  let idx = 0;
  for (let j = 0; j < 4; j++) idx += CNK[pos[j]][j + 1];
  return idx;
}
export function indexToSlicePositions(idx: number, out: number[]): void {
  // Unrank in the combinatorial number system: peel off the largest
  // element first, since rank = C(p3,4) + C(p2,3) + C(p1,2) + C(p0,1).
  let rest = idx;
  let upper = 12; // p_j must be < upper
  for (let j = 3; j >= 0; j--) {
    let p = upper - 1;
    while (p >= 0 && CNK[p][j + 1] > rest) p--;
    out[j] = p;
    rest -= CNK[p][j + 1];
    upper = p;
  }
}

// ------------------------------------------------------- state -> coordinates
export function twistOf(s: CubeState): number {
  let idx = 0;
  for (let i = 6; i >= 0; i--) idx = idx * 3 + s.co[i];
  return idx;
}
export function flipOf(s: CubeState): number {
  let idx = 0;
  for (let i = 10; i >= 0; i--) idx = idx * 2 + s.eo[i];
  return idx;
}
export function sliceOf(s: CubeState): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (s.ep[i] >= 8) pos.push(i);
  return slicePositionsToIndex(pos);
}
export function cpOf(s: CubeState): number {
  return permToIndex(s.cp);
}
// Permutation of the 8 UD edges (values 0..7) over positions 0..7.
export function epOf(s: CubeState): number {
  return permToIndex(s.ep.slice(0, 8));
}
// Permutation of the 4 slice edges (values 8..11 -> 0..3) over positions 8..11.
export function spOf(s: CubeState): number {
  return permToIndex(s.ep.slice(8, 12).map((v) => v - 8));
}

// ------------------------------------------------------------- move tables
export interface Tables {
  twistMove: Uint16Array; // [2187 * 18]
  flipMove: Uint16Array; // [2048 * 18]
  sliceMove: Uint16Array; // [495 * 18]
  cpMove2: Uint16Array; // [40320 * 10] phase-2 moves only
  epMove2: Uint16Array; // [40320 * 10]
  spMove2: Uint8Array; // [24 * 10]
  p1TwistSlice: Uint8Array; // [2187 * 495]
  p1FlipSlice: Uint8Array; // [2048 * 495]
  p2CpSlice: Uint8Array; // [40320 * 24]
  p2EpSlice: Uint8Array; // [40320 * 24]
}

// Phase-2 moves in 18-move numbering: U,U2,U', D,D2,D', R2, L2, F2, B2.
export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

function buildTwistMove(): Uint16Array {
  const t = new Uint16Array(N_TWIST * 18);
  const co = new Array<number>(8);
  const nco = new Array<number>(8);
  for (let idx = 0; idx < N_TWIST; idx++) {
    let rest = idx;
    let sum = 0;
    for (let i = 0; i < 7; i++) {
      co[i] = rest % 3;
      rest = (rest / 3) | 0;
      sum += co[i];
    }
    co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      for (let to = 0; to < 8; to++) {
        nco[to] = (co[MOVE_CP[m * 8 + to]] + MOVE_CO[m * 8 + to]) % 3;
      }
      let ni = 0;
      for (let i = 6; i >= 0; i--) ni = ni * 3 + nco[i];
      t[idx * 18 + m] = ni;
    }
  }
  return t;
}

function buildFlipMove(): Uint16Array {
  const t = new Uint16Array(N_FLIP * 18);
  const eo = new Array<number>(12);
  const neo = new Array<number>(12);
  for (let idx = 0; idx < N_FLIP; idx++) {
    let rest = idx;
    let sum = 0;
    for (let i = 0; i < 11; i++) {
      eo[i] = rest % 2;
      rest = (rest / 2) | 0;
      sum += eo[i];
    }
    eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) {
      for (let to = 0; to < 12; to++) {
        neo[to] = (eo[MOVE_EP[m * 12 + to]] + MOVE_EO[m * 12 + to]) % 2;
      }
      let ni = 0;
      for (let i = 10; i >= 0; i--) ni = ni * 2 + neo[i];
      t[idx * 18 + m] = ni;
    }
  }
  return t;
}

function buildSliceMove(): Uint16Array {
  const t = new Uint16Array(N_SLICE * 18);
  const pos = new Array<number>(4);
  const isSlice = new Array<boolean>(12);
  const npos: number[] = [];
  for (let idx = 0; idx < N_SLICE; idx++) {
    indexToSlicePositions(idx, pos);
    for (let i = 0; i < 12; i++) isSlice[i] = false;
    for (const p of pos) isSlice[p] = true;
    for (let m = 0; m < 18; m++) {
      npos.length = 0;
      for (let to = 0; to < 12; to++) {
        if (isSlice[MOVE_EP[m * 12 + to]]) npos.push(to);
      }
      t[idx * 18 + m] = slicePositionsToIndex(npos);
    }
  }
  return t;
}

function buildCpMove2(): Uint16Array {
  const t = new Uint16Array(N_CP * 10);
  const perm = new Array<number>(8);
  const nperm = new Array<number>(8);
  for (let idx = 0; idx < N_CP; idx++) {
    indexToPerm(idx, 8, perm);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      for (let to = 0; to < 8; to++) nperm[to] = perm[MOVE_CP[m * 8 + to]];
      t[idx * 10 + k] = permToIndex(nperm);
    }
  }
  return t;
}

function buildEpMove2(): Uint16Array {
  const t = new Uint16Array(N_EP * 10);
  const perm = new Array<number>(8);
  const nperm = new Array<number>(8);
  for (let idx = 0; idx < N_EP; idx++) {
    indexToPerm(idx, 8, perm);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      for (let to = 0; to < 8; to++) nperm[to] = perm[MOVE_EP[m * 12 + to]];
      t[idx * 10 + k] = permToIndex(nperm);
    }
  }
  return t;
}

function buildSpMove2(): Uint8Array {
  const t = new Uint8Array(N_SP * 10);
  const perm = new Array<number>(4);
  const nperm = new Array<number>(4);
  for (let idx = 0; idx < N_SP; idx++) {
    indexToPerm(idx, 4, perm);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      for (let to = 0; to < 4; to++) nperm[to] = perm[MOVE_EP[m * 12 + 8 + to] - 8];
      t[idx * 10 + k] = permToIndex(nperm);
    }
  }
  return t;
}

// Breadth-first distances from the solved combined coordinate (`root`).
// The subgroup is a single point in each projection (twist 0 + slice
// solved, etc.), so distance from that point IS the projected distance
// to the subgroup -- an admissible heuristic. (Root is not index 0 for
// the phase-1 tables: slice rank 0 is the combination {0,1,2,3}, while
// the solved slice {8,9,10,11} ranks 494.)
function buildPruning(
  moveA: Uint16Array | Uint8Array,
  nA: number,
  moveB: Uint16Array | Uint8Array,
  nB: number,
  moveCols: number[],
  root: number,
): Uint8Array {
  const size = nA * nB;
  const dist = new Uint8Array(size);
  dist.fill(255);
  dist[root] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = root;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    const a = (cur / nB) | 0;
    const b = cur % nB;
    for (const col of moveCols) {
      const na = moveA[a * (moveA.length / nA) + col];
      const nb = moveB[b * (moveB.length / nB) + col];
      const ns = na * nB + nb;
      if (dist[ns] === 255) {
        dist[ns] = d + 1;
        queue[tail++] = ns;
      }
    }
  }
  return dist;
}

const ALL18: number[] = [];
for (let m = 0; m < 18; m++) ALL18.push(m);
const ALL10: number[] = [];
for (let k = 0; k < 10; k++) ALL10.push(k);

export function buildTables(): Tables {
  const twistMove = buildTwistMove();
  const flipMove = buildFlipMove();
  const sliceMove = buildSliceMove();
  const cpMove2 = buildCpMove2();
  const epMove2 = buildEpMove2();
  const spMove2 = buildSpMove2();
  const p1TwistSlice = buildPruning(twistMove, N_TWIST, sliceMove, N_SLICE, ALL18, SLICE_SOLVED_INDEX);
  const p1FlipSlice = buildPruning(flipMove, N_FLIP, sliceMove, N_SLICE, ALL18, SLICE_SOLVED_INDEX);
  const p2CpSlice = buildPruning(cpMove2, N_CP, spMove2, N_SP, ALL10, 0);
  const p2EpSlice = buildPruning(epMove2, N_EP, spMove2, N_SP, ALL10, 0);
  return {
    twistMove, flipMove, sliceMove, cpMove2, epMove2, spMove2,
    p1TwistSlice, p1FlipSlice, p2CpSlice, p2EpSlice,
  };
}

// The solved slice coordinate (combination {8,9,10,11}).
export const SLICE_SOLVED_INDEX: number = slicePositionsToIndex([8, 9, 10, 11]);
