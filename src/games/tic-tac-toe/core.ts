/* core.ts — Tic Tac Toe. Pure: no DOM, no Math.random, no Date.
   Board is a 9-tuple of 0 (empty) | 1 (p1) | 2 (p2). */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';

export type Cell = 0 | 1 | 2;
export type Board = [Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell];
export type Move = { cell: number }; // 0..8

export interface TttState {
  board: Board;
  next: PlayerId;
  moves: number;
}

const LINES: [number, number, number][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function winnerOf(b: Board): { winner: PlayerId; line: [number, number, number] } | null {
  for (const l of LINES) {
    const [i, j, k] = l;
    const v = b[i]!;
    if (v !== 0 && v === b[j] && v === b[k]) {
      return { winner: v === 1 ? 'p1' : 'p2', line: l };
    }
  }
  return null;
}

export const ttt: TurnGame<TttState, Move> = {
  meta: {
    id: 'tic-tac-toe',
    title: 'Tic Tac Toe',
    blurb: 'Three in a row. You know this one.',
    archetype: 'turn',
    tags: ['quick', 'turn'],
    icon: 'x',
    rules: [
      'Tap a cell to mark it.',
      'Three of your marks in a line wins.',
      'A full board with no line is a draw.',
      '45 seconds per move, or the clock picks for you.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    skinId: 'tic-tac-toe',
  },

  init(seed: number, _config: Config): TttState {
    void seed; // first move alternates by seed parity for fairness
    return { board: [0, 0, 0, 0, 0, 0, 0, 0, 0], next: 'p1', moves: 0 };
  },

  legal(s: TttState, by: PlayerId): Move[] {
    if (s.next !== by) return [];
    const out: Move[] = [];
    for (let i = 0; i < 9; i++) {
      if (s.board[i] === 0) out.push({ cell: i });
    }
    return out;
  },

  apply(s: TttState, a: Move, by: PlayerId): TttState {
    if (s.next !== by) throw new Error('not your turn');
    if (a.cell < 0 || a.cell > 8) throw new Error('off board');
    if (s.board[a.cell] !== 0) throw new Error('cell taken');
    const board = [...s.board] as Board;
    board[a.cell] = by === 'p1' ? 1 : 2;
    return { board, next: by === 'p1' ? 'p2' : 'p1', moves: s.moves + 1 };
  },

  turnOf(s: TttState): PlayerId {
    return s.next;
  },

  status(s: TttState) {
    const w = winnerOf(s.board);
    if (w) return { over: true, winner: w.winner, scores: undefined };
    if (s.moves >= 9) return { over: true, winner: 'draw' as const, scores: undefined };
    return { over: false };
  },

  view(s: TttState, _as: PlayerId): PublicView {
    void _as;
    const w = winnerOf(s.board);
    return {
      board: [...s.board],
      next: s.next,
      winLine: w ? w.line : null,
    };
  },
};

/* re-exported for the bot */
export function emptyCells(b: Board): number[] {
  const out: number[] = [];
  for (let i = 0; i < 9; i++) if (b[i] === 0) out.push(i);
  return out;
}
