// Cube model written from scratch for this entry.
//
// Faces are ordered U R F D L B (indices 0..5). A cube state is four arrays:
//   cp[8], co[8] -- which corner cubie sits at each corner position, and its twist
//   ep[12], eo[12] -- which edge cubie sits at each edge position, and its flip
// Corner positions: 0 URF, 1 UFL, 2 ULB, 3 UBR, 4 DFR, 5 DLF, 6 DBL, 7 DRB.
// Edge positions:   0 UR, 1 UF, 2 UL, 3 UB, 4 DR, 5 DF, 6 DL, 7 DB,
//                   8 FR, 9 FL, 10 BL, 11 BR.
// A move is an index 0..17: face * 3 + power, power 0 = quarter, 1 = half,
// 2 = counter-quarter, in the half-turn metric (each counts one move).
//
// The six quarter-turn moves are NOT written down by hand here. They are
// derived from the geometry of the 54 facelets: each facelet has a 3D
// position, a face turn rotates the facelets of that layer by -90 degrees
// about the face's outward normal (clockwise as seen from outside), and the
// resulting facelet string of the solved cube, decoded back into cubies,
// IS the move. Half and counter-quarter turns are compositions of that.

export const FACES = 'URFDLB';
export const FACE_COUNT = 6;
export const MOVE_COUNT = 18;

export const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) {
  for (const s of ['', '2', "'"]) MOVE_NAMES.push(FACES[f] + s);
}

export function moveFace(m: number): number {
  return (m / 3) | 0;
}
export function movePower(m: number): number {
  return m % 3;
}

// ---------------------------------------------------------------- facelets
// Facelet index = face * 9 + row * 3 + col, rows/cols read as the face is
// seen from outside, U up for the side faces, F at the bottom of U's picture
// and F at the top of D's. Each facelet's position is its sticker centre,
// scaled by 3: 2 * (cubie centre) + (face normal), so all 54 are distinct
// (a corner cubie's three stickers share a cubie centre but not a normal).
function faceletCoord(idx: number): [number, number, number] {
  const face = (idx / 9) | 0;
  const k = idx % 9;
  const r = (k / 3) | 0;
  const c = k % 3;
  let p: [number, number, number];
  let n: [number, number, number];
  switch (face) {
    case 0: p = [c - 1, 1, r - 1]; n = [0, 1, 0]; break; // U: row 0 is the B side
    case 1: p = [1, 1 - r, 1 - c]; n = [1, 0, 0]; break; // R: col 0 is the F side
    case 2: p = [c - 1, 1 - r, 1]; n = [0, 0, 1]; break; // F
    case 3: p = [c - 1, -1, 1 - r]; n = [0, -1, 0]; break; // D: row 0 is the F side
    case 4: p = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; break; // L: col 0 is the B side
    default: p = [1 - c, 1 - r, -1]; n = [0, 0, -1]; break; // B: col 0 is the R side
  }
  return [2 * p[0] + n[0], 2 * p[1] + n[1], 2 * p[2] + n[2]];
}

const COORD_KEY = new Map<string, number>();
for (let i = 0; i < 54; i++) COORD_KEY.set(faceletCoord(i).join(','), i);

// Outward normal of each face, in (x, y, z).
const NORMALS: [number, number, number][] = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
];

// Rotate a 3D point by +90 degrees about one coordinate axis (right-hand rule).
function rotPlus90(p: [number, number, number], axis: number): [number, number, number] {
  const [x, y, z] = p;
  if (axis === 0) return [x, -z, y];
  if (axis === 1) return [z, y, -x];
  return [-y, x, z];
}
function rotMinus90(p: [number, number, number], axis: number): [number, number, number] {
  const [x, y, z] = p;
  if (axis === 0) return [x, z, -y];
  if (axis === 1) return [-z, y, x];
  return [y, -x, z];
}

// dest[i] = facelet index that the facelet at i moves to under a clockwise
// quarter turn of `face` (clockwise seen from outside that face).
function faceTurnDest(face: number): number[] {
  const n = NORMALS[face];
  const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
  const sign = n[axis]; // +1 or -1
  const dest = new Array<number>(54);
  for (let i = 0; i < 54; i++) {
    const p = faceletCoord(i);
    // In the face's layer when the cubie sits on the face's side: the
    // sticker coordinate along the normal is 3 (own face) or 2 (side face).
    const along = p[axis] * sign;
    if (along < 2) {
      dest[i] = i;
      continue;
    }
    // Clockwise from outside = -90 deg about the outward normal.
    // About the positive axis that is -90 deg; about the negative axis
    // the same physical rotation is +90 deg about the positive axis.
    const q = sign === 1 ? rotMinus90(p, axis) : rotPlus90(p, axis);
    dest[i] = COORD_KEY.get(q.join(',')) as number;
  }
  return dest;
}

// ------------------------------------------------------- cubie slot tables
// Corner facelet slots (in U/D, then the other two faces, clockwise) and
// edge facelet slots, per the Kociemba facelet order above. Written from
// the net: e.g. the URF corner owns U9, R1, F3.
function slot(face: string, n: number): number {
  return 9 * FACES.indexOf(face) + n - 1;
}
export const CORNER_FACELET: number[][] = [
  [slot('U', 9), slot('R', 1), slot('F', 3)],
  [slot('U', 7), slot('F', 1), slot('L', 3)],
  [slot('U', 1), slot('L', 1), slot('B', 3)],
  [slot('U', 3), slot('B', 1), slot('R', 3)],
  [slot('D', 3), slot('F', 9), slot('R', 7)],
  [slot('D', 1), slot('L', 9), slot('F', 7)],
  [slot('D', 7), slot('B', 9), slot('L', 7)],
  [slot('D', 9), slot('R', 9), slot('B', 7)],
];
export const EDGE_FACELET: number[][] = [
  [slot('U', 6), slot('R', 2)],
  [slot('U', 8), slot('F', 2)],
  [slot('U', 4), slot('L', 2)],
  [slot('U', 2), slot('B', 2)],
  [slot('D', 6), slot('R', 8)],
  [slot('D', 2), slot('F', 8)],
  [slot('D', 4), slot('L', 8)],
  [slot('D', 8), slot('B', 8)],
  [slot('F', 6), slot('R', 4)],
  [slot('F', 4), slot('L', 6)],
  [slot('B', 6), slot('L', 4)],
  [slot('B', 4), slot('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

// ---------------------------------------------------------------- cubie state
export interface CubeState {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

export function solvedState(): CubeState {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneState(s: CubeState): CubeState {
  return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() };
}

export function isSolvedState(s: CubeState): boolean {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}

// Composition a after b (apply b, then a): the state you get by doing b's
// permutation first. cp[to] is the cubie that ends up at position `to`.
export function multiply(a: CubeState, b: CubeState): CubeState {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

export function toFacelets(s: CubeState): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) {
      out[CORNER_FACELET[i][(n + s.co[i]) % 3]] = CORNER_COLOR[s.cp[i]][n];
    }
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) {
      out[EDGE_FACELET[i][(n + s.eo[i]) % 2]] = EDGE_COLOR[s.ep[i]][n];
    }
  }
  return out.join('');
}

// Decode a 54-letter facelet string into cubies, or null if it names no cube.
export function fromFacelets(s: string): CubeState | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedState();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ------------------------------------------------------------ derived moves
// The six quarter turns, as cubie states, derived from facelet geometry.
function deriveQuarterMoves(): CubeState[] {
  const out: CubeState[] = [];
  for (let f = 0; f < 6; f++) {
    const dest = faceTurnDest(f);
    const moved = new Array<string>(54);
    for (let i = 0; i < 54; i++) moved[dest[i]] = SOLVED_FACELETS[i];
    const st = fromFacelets(moved.join(''));
    if (st === null) throw new Error('derived move for face ' + FACES[f] + ' is not a cube');
    out.push(st);
  }
  return out;
}

const QUARTER: CubeState[] = deriveQuarterMoves();

// All 18 moves as flat permutation/orientation tables, indexed [move * n + to].
export const MOVE_CP = new Int32Array(18 * 8);
export const MOVE_CO = new Int32Array(18 * 8);
export const MOVE_EP = new Int32Array(18 * 12);
export const MOVE_EO = new Int32Array(18 * 12);
{
  for (let f = 0; f < 6; f++) {
    let cur: CubeState = QUARTER[f];
    for (let p = 0; p < 3; p++) {
      const m = f * 3 + p;
      for (let i = 0; i < 8; i++) {
        MOVE_CP[m * 8 + i] = cur.cp[i];
        MOVE_CO[m * 8 + i] = cur.co[i];
      }
      for (let i = 0; i < 12; i++) {
        MOVE_EP[m * 12 + i] = cur.ep[i];
        MOVE_EO[m * 12 + i] = cur.eo[i];
      }
      cur = multiply(QUARTER[f], cur);
    }
  }
}

// Apply move m to a state, returning a new state.
export function applyMove(s: CubeState, m: number): CubeState {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 8; to++) {
    const from = MOVE_CP[m * 8 + to];
    cp[to] = s.cp[from];
    co[to] = (s.co[from] + MOVE_CO[m * 8 + to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = MOVE_EP[m * 12 + to];
    ep[to] = s.ep[from];
    eo[to] = (s.eo[from] + MOVE_EO[m * 12 + to]) % 2;
  }
  return { cp, co, ep, eo };
}

export function applyMoves(s: CubeState, moves: number[]): CubeState {
  let cur = s;
  for (const m of moves) cur = applyMove(cur, m);
  return cur;
}

export function parseMoveToken(tok: string): number {
  const mm = /^([URFDLB])([2']?)$/.exec(tok);
  if (mm === null) return -1;
  return FACES.indexOf(mm[1]) * 3 + (mm[2] === '' ? 0 : mm[2] === '2' ? 1 : 2);
}

export function movesToString(moves: number[]): string {
  return moves.map((m) => MOVE_NAMES[m]).join(' ');
}

// ------------------------------------------------- whole-cube rotations
// Rotating the whole cube so a different axis becomes the U/D axis lets the
// two-phase search run with a different subgroup. Rotation Rx: +90 deg about
// the R axis (x): U -> F, F -> D, D -> B, B -> U. Rotation Rz: +90 deg about
// the F axis (z): U -> L, L -> D, D -> R, R -> U.
// For orientation o, FACE_MAP[o][old face] = new face, and INV_FACE[o][new
// face] = old face (used to map a solution move back to the original cube).
export const ORIENTATIONS: { name: string; rot: (p: [number, number, number]) => [number, number, number]; faceMap: number[] }[] = [
  { name: 'UD', rot: (p) => p, faceMap: [0, 1, 2, 3, 4, 5] },
  { name: 'FB', rot: (p) => [p[0], -p[2], p[1]], faceMap: [2, 1, 3, 5, 4, 0] },
  { name: 'RL', rot: (p) => [-p[1], p[0], p[2]], faceMap: [4, 0, 2, 1, 3, 5] },
];

export function rotateFacelets(s: string, o: number): string {
  if (o === 0) return s;
  const rot = ORIENTATIONS[o].rot;
  const faceMap = ORIENTATIONS[o].faceMap;
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    const q = rot(faceletCoord(i));
    // The sticker moves to a new face; relabel its colour by the face it
    // came from -> the face it now sits on, so the centres read U R F D L B
    // again and the result parses as an ordinary cube state.
    out[COORD_KEY.get(q.join(',')) as number] =
      FACES[faceMap[FACES.indexOf(s[i])]];
  }
  return out.join('');
}

// Map a move found on the rotated cube back to the original cube's frame.
export function unrotateMove(m: number, o: number): number {
  if (o === 0) return m;
  const faceMap = ORIENTATIONS[o].faceMap;
  // invFace[new] = old: find old with faceMap[old] === new face of m.
  const newFace = moveFace(m);
  let oldFace = 0;
  for (let f = 0; f < 6; f++) if (faceMap[f] === newFace) oldFace = f;
  return oldFace * 3 + movePower(m);
}

export function unrotateMoves(moves: number[], o: number): number[] {
  if (o === 0) return moves.slice();
  return moves.map((m) => unrotateMove(m, o));
}
