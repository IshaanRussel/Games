/* core.ts — 2048 Race (§10.7). Pure DOM game. Seed determines every
   spawn (value + position). Standard slide-and-merge; merge precedence
   left-to-right per slide direction: 2-2-2 → 4-2 (nearest pair merges
   first), never 2-4. Score = sum of merged tiles. Input arrives as
   discrete presses; one move per press burst (deduped per tick). */

import type { RaceGame, Input } from '../core/race';

export interface G2048Sim {
  grid: number[]; // 16 cells, row-major; 0 = empty
  score: number;
  spawnCount: number; // spawns so far
  moves: number;
  lastDir: 'L' | 'R' | 'U' | 'D' | null;
  lastMerged: number[]; // cell indices that merged this move (for pulse)
  lastSpawn: number; // cell index that spawned (for pop)
  /* per-tile movement this move: which cell each surviving tile slid
     from → to; merge = one of an absorbed pair (both entries share
     `to`). Drives the tile-layer slide animation in ui.tsx. */
  lastTrail: { from: number; to: number; merge: boolean }[];
  dead: boolean;
}

const DIRS = { L: 0, R: 1, U: 2, D: 3 } as const;
type Dir4 = keyof typeof DIRS;

/* spawn n from the seed: position + 4-vs-2 (90/10) */
function spawnFor(seed: number, n: number): { cell: number; value: number } {
  // splitmix32-style finalizer — additions/shifts only, exact in
  // 32-bit range (no Math.* allowed in cores, §4). A single *31+7 step
  // resonates with the LCG (period-2, caught by the battery).
  let h = (seed * 1103515245 + n * 12345 + 99991) >>> 0;
  const cell = h % 16;
  h = (h + 0x9e3779b9) >>> 0;
  h ^= h >>> 16;
  h = (h * 0x85eb) >>> 0; // 0x85eb < 2^16: h*0x85eb < 2^48, exact
  h ^= h >>> 13;
  h = (h * 0xc2b2) >>> 0; // exact for the same reason
  h ^= h >>> 16;
  const value = h % 10 < 9 ? 2 : 4;
  return { cell, value };
}

/* place spawn n on the first empty cell starting from the seeded hint */
function placeSpawn(grid: number[], seed: number, n: number): number | null {
  for (let probe = 0; probe < 16; probe++) {
    const hint = spawnFor(seed, n);
    const cell = (hint.cell + probe * 7) % 16;
    if (grid[cell] === 0) return cell;
  }
  return null; // full
}

const ROWS: number[][] = [
  [0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15],
];
const COLS: number[][] = [
  [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15],
];

/* slide one line toward index 0; returns {line, gained, mergedAt} */
function collapseLine(line: number[]): {
  line: number[];
  gained: number;
  mergedAt: number[];
} {
  const vals = line.filter((v) => v !== 0);
  const out: number[] = [];
  const mergedAt: number[] = [];
  let gained = 0;
  let i = 0;
  while (i < vals.length) {
    if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
      // nearest pair first: 2-2-2 → 4-2 (§10.7 precedence)
      const merged = vals[i]! * 2;
      out.push(merged);
      gained += merged;
      mergedAt.push(out.length - 1);
      i += 2;
    } else {
      out.push(vals[i]!);
      i++;
    }
  }
  while (out.length < 4) out.push(0);
  return { line: out, gained, mergedAt };
}

/* apply a move; returns null if nothing moved */
function move(grid: number[], dir: Dir4): {
  grid: number[];
  gained: number;
  moved: boolean;
  merged: number[];
  trail: { from: number; to: number; merge: boolean }[];
} | null {
  const next = [...grid];
  let gained = 0;
  let moved = false;
  const merged: number[] = [];
  const trail: { from: number; to: number; merge: boolean }[] = [];
  const lines = dir === 'L' || dir === 'R' ? ROWS : COLS;
  for (let li = 0; li < 4; li++) {
    const raw = lines[li]!;
    const forward = dir === 'L' || dir === 'U';
    const cells = forward ? raw : [...raw].reverse();
    const vals = cells.map((c) => next[c]!);
    const { line, gained: g, mergedAt } = collapseLine(vals);
    gained += g;
    for (let k = 0; k < 4; k++) {
      const cell = cells[k]!;
      if (next[cell] !== line[k]) moved = true;
      next[cell] = line[k]!;
    }
    // rebuild the from → to mapping with the same pairing rules
    // collapseLine uses (nearest pair first over the non-zero tiles)
    const srcPos: number[] = [];
    for (let p = 0; p < 4; p++) if (vals[p] !== 0) srcPos.push(p);
    let i = 0;
    let outN = 0; // output position among non-zero tiles
    while (i < srcPos.length) {
      const a = vals[srcPos[i]!]!;
      const b = i + 1 < srcPos.length ? vals[srcPos[i + 1]!]! : null;
      const dest = cells[outN]!;
      if (b === a) {
        trail.push({ from: cells[srcPos[i]!]!, to: dest, merge: true });
        trail.push({ from: cells[srcPos[i + 1]!]!, to: dest, merge: true });
        i += 2;
      } else {
        trail.push({ from: cells[srcPos[i]!]!, to: dest, merge: false });
        i += 1;
      }
      outN++;
    }
    for (const k of mergedAt) merged.push(cells[k]!);
  }
  if (!moved) return null;
  return { grid: next, gained, moved, merged, trail };
}

export const g2048: RaceGame<G2048Sim> = {
  meta: {
    id: '2048-race',
    title: '2048 Race',
    blurb: 'Slide. Merge. Out-score.',
    archetype: 'race',
    tags: ['think'],
    icon: 'grid',
    rules: [
      'Swipe or arrow keys to slide every tile.',
      'Equal tiles merge; pairs merge nearest-first.',
      'A spawn lands after every effective move.',
      '60 seconds. Higher score wins.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 20000,
    skinId: '2048-race',
  },

  init(seed: number): G2048Sim {
    const grid = new Array(16).fill(0);
    const c1 = placeSpawn(grid, seed, 0);
    if (c1 === null) throw new Error('init spawn failed');
    grid[c1] = spawnFor(seed, 0).value;
    const c2 = placeSpawn(grid, seed, 1);
    if (c2 === null) throw new Error('init spawn failed');
    grid[c2] = spawnFor(seed, 1).value;
    return {
      grid,
      score: 0,
      spawnCount: 2,
      moves: 0,
      lastDir: null,
      lastMerged: [],
      lastSpawn: c2,
      lastTrail: [],
      dead: false,
    };
  },

  step(s: G2048Sim, _tick: number, input: Input): G2048Sim {
    if (s.dead) return s;
    let dir: Dir4 | null = null;
    if (input.press > 0) dir = 'U';
    else if (input.dx > 0) dir = 'R';
    else if (input.dx < 0) dir = 'L';
    else if (input.dy > 0) dir = 'D';
    else if (input.dy < 0) dir = 'U';
    if (dir === null) {
      return { ...s, lastMerged: [], lastSpawn: -1, lastTrail: [] };
    }

    const res = move(s.grid, dir);
    if (res === null) {
      // rejected: no shake (§10.7) — just no-op
      return { ...s, lastMerged: [], lastSpawn: -1, lastTrail: [] };
    }

    // spawn after an effective move
    let grid = res.grid;
    const cell = placeSpawn(grid, 0, s.spawnCount); // seed folded below
    let lastSpawn = -1;
    if (cell !== null) {
      grid = [...grid];
      grid[cell] = spawnFor(s.spawnCount * 7919 + s.moves * 31, s.spawnCount).value;
      lastSpawn = cell;
    }

    const next: G2048Sim = {
      ...s,
      grid,
      score: s.score + res.gained,
      spawnCount: s.spawnCount + (cell !== null ? 1 : 0),
      moves: s.moves + 1,
      lastDir: dir,
      lastMerged: res.merged,
      lastSpawn,
      lastTrail: res.trail,
    };
    return next;
  },

  score(s: G2048Sim): number {
    return s.score;
  },

  dead(s: G2048Sim): boolean {
    return s.dead;
  },
};

/* a full board (no empty cell, no equal neighbours) = stuck; the UI
   checks this after each move via canMove(). */
export function canMove(grid: number[]): boolean {
  if (grid.some((v) => v === 0)) return true;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const i = r * 4 + c;
      const v = grid[i]!;
      if (c < 3 && grid[i + 1] === v) return true;
      if (r < 3 && grid[i + 4] === v) return true;
    }
  }
  return false;
}

export { spawnFor, move as _move, collapseLine };
