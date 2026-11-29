// Near-optimal Rubik's Cube solver: Kociemba two-phase IDA* with
// runtime-computed coordinate/pruning tables, searched in all three axis
// orientations, keeping the shortest solution found. Node-count budgets
// only (no clock, no randomness), so two runs produce identical output.
//
// Usage: node main.ts   (Node 22, type stripping; stdlib only)
//   MAKEFUN_INPUT_DIR  default /input   -- <id>/cube.txt per instance
//   MAKEFUN_OUTPUT_DIR default /output  -- writes <id>/solution.txt
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { movesToString } from './cube.ts';
import { TwoPhaseSearch } from './search.ts';
import { solveCube, GLOBAL_NODE_BUDGET } from './solver.ts';
import { buildTables } from './tables.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const tables = buildTables();
const searcher = new TwoPhaseSearch(tables);
// One node budget for the whole run (see solver.ts): deterministic, and
// it bounds the total work inside the 60 s wall even on a harder set.
const shared = { left: GLOBAL_NODE_BUDGET };

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const result = solveCube(facelets, tables, searcher, undefined, shared);
  const text = result === null ? '' : movesToString(result.moves);
  const bytes = Buffer.from(text + '\n', 'utf8');
  const outPath = join(O, id, 'solution.txt');
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(outPath, bytes);
  // Post-write integrity check: the answer file must be within the
  // 1,024-byte limit and byte-identical to what was written. If the
  // write was truncated or corrupted, fail loudly instead of handing
  // the scorer a bad file.
  const back = readFileSync(outPath);
  if (back.length > 1024) throw new Error(`${id}/solution.txt is ${back.length} bytes, over the 1,024-byte limit`);
  const want = createHash('sha256').update(bytes).digest('hex');
  const got = createHash('sha256').update(back).digest('hex');
  if (want !== got) throw new Error(`${id}/solution.txt failed its post-write SHA-256 check`);
}
