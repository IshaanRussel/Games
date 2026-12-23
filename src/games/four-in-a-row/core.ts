/* core.ts — Four in a Row. Pure. Grid 7 wide × 6 tall, column-major
   from the bottom: cell (col,row), row 0 = bottom. */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';

export type Disc = 0 | 1 | 2;
export type Grid = Disc[][]; // grid[col][row], grid[c] has 6 rows

export interface FirState {
  grid: Grid; // 7 columns × 6 rows
  next: PlayerId;
  moves: number;
}

export type Drop = { col: number };

const W = 7;
const H = 6;

function emptyGrid(): Grid {
  const g: Grid = [];
  for (let c = 0; c < W; c++) {
    const col: Disc[] = [];
    for (let r = 0; r < H; r++) col.push(0);
    g.push(col);
  }
  return g;
}

export function landingRow(g: Grid, col: number): number | null {
  if (col < 0 || col >= W) return null;
  for (let r = 0; r < H; r++) {
    if (g[col]![r] === 0) return r; // lowest empty row
  }
  return null; // full
}

const DIRS: [number, number][] = [
  [1, 0], [0, 1], [1, 1], [1, -1],
];

export function findLine(g: Grid): { winner: PlayerId; cells: [number, number][] } | null {
  for (let c = 0; c < W; c++) {
    for (let r = 0; r < H; r++) {
      const v = g[c]![r]!;
      if (v === 0) continue;
      for (const [dc, dr] of DIRS) {
        const cells: [number, number][] = [[c, r]];
        let ok = true;
        for (let k = 1; k < 4; k++) {
          const nc = c + dc * k;
          const nr = r + dr * k;
          if (nc < 0 || nc >= W || nr < 0 || nr >= H || g[nc]![nr] !== v) {
            ok = false;
            break;
          }
          cells.push([nc, nr]);
        }
        if (ok) return { winner: v === 1 ? 'p1' : 'p2', cells };
      }
    }
  }
  return null;
}

export const fir: TurnGame<FirState, Drop> = {
  meta: {
    id: 'four-in-a-row',
    title: 'Four in a Row',
    blurb: 'Drop discs. Line up four first.',
    archetype: 'turn',
    tags: ['quick', 'turn', 'think'],
    icon: 'plus',
    rules: [
      'Tap a column to drop a disc.',
      'Gravity pulls it to the lowest empty cell.',
      'Four of your discs in any line wins.',
      'A full board with no line is a draw.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    skinId: 'four-in-a-row',
  },

  init(seed: number, _config: Config): FirState {
    void seed;
    return { grid: emptyGrid(), next: 'p1', moves: 0 };
  },

  legal(s: FirState, by: PlayerId): Drop[] {
    if (s.next !== by) return [];
    const out: Drop[] = [];
    for (let c = 0; c < W; c++) {
      if (landingRow(s.grid, c) !== null) out.push({ col: c });
    }
    return out;
  },

  apply(s: FirState, a: Drop, by: PlayerId): FirState {
    if (s.next !== by) throw new Error('not your turn');
    const r = landingRow(s.grid, a.col);
    if (r === null) throw new Error('column full or off board');
    const grid = s.grid.map((col) => [...col] as Disc[]);
    grid[a.col]![r] = by === 'p1' ? 1 : 2;
    return { grid, next: by === 'p1' ? 'p2' : 'p1', moves: s.moves + 1 };
  },

  turnOf(s: FirState): PlayerId {
    return s.next;
  },

  status(s: FirState) {
    const l = findLine(s.grid);
    if (l) return { over: true, winner: l.winner };
    if (s.moves >= W * H) return { over: true, winner: 'draw' as const };
    return { over: false };
  },

  view(s: FirState, _as: PlayerId): PublicView {
    void _as;
    const l = findLine(s.grid);
    return {
      columns: s.grid.map((col) => [...col]),
      heights: s.grid.map((col) => col.filter((d) => d !== 0).length),
      next: s.next,
      winCells: l ? l.cells : null,
    };
  },
};

export const WIDTH = W;
export const HEIGHT = H;
